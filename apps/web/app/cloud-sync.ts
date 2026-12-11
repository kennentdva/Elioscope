'use client';

import type { Workspace } from './builder-data';
import { normalizeWorkspace } from './builder-logic';
import { formatCloudError, MAX_CLOUD_WORKSPACE_BYTES } from './cloud-sync-logic';

const PROJECT_URL = 'https://ndqaptldjharlkybiidu.supabase.co';
const API_KEY = 'sb_publishable_ImalaSGwIqQbITlMCjCKhw_kp_K8bml';
const SESSION_KEY = 'elioscope.cloud-session';

export interface CloudSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds when accessToken expires. */
  expiresAt: number;
  user: {
    id: string;
    email: string;
  };
}

export interface CloudWorkspaceRecord {
  workspace: Workspace;
  updatedAt: string;
}

export function loadStoredSession(): CloudSession | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Partial<CloudSession> | null;
    if (
      raw &&
      typeof raw.accessToken === 'string' &&
      typeof raw.refreshToken === 'string' &&
      typeof raw.expiresAt === 'number' &&
      raw.user &&
      typeof raw.user.id === 'string' &&
      typeof raw.user.email === 'string'
    ) {
      return raw as CloudSession;
    }
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

function storeSession(session: CloudSession | null) {
  if (typeof localStorage === 'undefined') return;
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore quota errors */
  }
}

async function parseErrorMessage(response: Response): Promise<string | undefined> {
  try {
    const data = (await response.json()) as {
      msg?: string;
      message?: string;
      error_description?: string;
      error?: string;
    };
    return data.msg ?? data.error_description ?? data.message ?? data.error;
  } catch {
    return undefined;
  }
}

function parseAuthSession(data: Record<string, unknown>): CloudSession | null {
  const accessToken = typeof data.access_token === 'string' ? data.access_token : '';
  const refreshToken = typeof data.refresh_token === 'string' ? data.refresh_token : '';
  const expiresIn = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  const userObj = (data.user ?? null) as { id?: unknown; email?: unknown } | null;
  const id = typeof userObj?.id === 'string' ? userObj.id : '';
  const email = typeof userObj?.email === 'string' ? userObj.email : '';
  if (!accessToken || !refreshToken || !id || !email) return null;
  return {
    accessToken,
    refreshToken,
    expiresAt: Date.now() + Math.max(60, expiresIn - 30) * 1000,
    user: { id, email },
  };
}

export async function signInWithEmail(email: string, password: string): Promise<CloudSession> {
  let response: Response;
  try {
    response = await fetch(`${PROJECT_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch {
    throw new Error(formatCloudError(0));
  }
  if (!response.ok) {
    throw new Error(formatCloudError(response.status, await parseErrorMessage(response)));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const session = parseAuthSession(data);
  if (!session) throw new Error('Respuesta inesperada del servidor de cuentas.');
  storeSession(session);
  return session;
}

export async function signUpWithEmail(
  email: string,
  password: string,
): Promise<{ session: CloudSession | null; needsEmailConfirm: boolean }> {
  let response: Response;
  try {
    response = await fetch(`${PROJECT_URL}/auth/v1/signup`, {
      method: 'POST',
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    });
  } catch {
    throw new Error(formatCloudError(0));
  }
  if (!response.ok) {
    throw new Error(formatCloudError(response.status, await parseErrorMessage(response)));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const session = parseAuthSession(data);
  if (session) {
    storeSession(session);
    return { session, needsEmailConfirm: false };
  }
  return { session: null, needsEmailConfirm: true };
}

export async function refreshSessionIfNeeded(session: CloudSession): Promise<CloudSession> {
  if (Date.now() < session.expiresAt) return session;
  let response: Response;
  try {
    response = await fetch(`${PROJECT_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    });
  } catch {
    throw new Error(formatCloudError(0));
  }
  if (!response.ok) {
    if (response.status === 400 || response.status === 401) storeSession(null);
    throw new Error(formatCloudError(response.status, await parseErrorMessage(response)));
  }
  const data = (await response.json()) as Record<string, unknown>;
  const fresh = parseAuthSession(data);
  if (!fresh) {
    storeSession(null);
    throw new Error('Tu sesión ha caducado. Inicia sesión de nuevo.');
  }
  storeSession(fresh);
  return fresh;
}

export async function signOutCloud(session: CloudSession | null): Promise<void> {
  storeSession(null);
  if (!session) return;
  try {
    await fetch(`${PROJECT_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: {
        apikey: API_KEY,
        Authorization: `Bearer ${session.accessToken}`,
      },
    });
  } catch {
    /* local session is already cleared */
  }
}

export async function fetchCloudWorkspace(
  session: CloudSession,
): Promise<{ session: CloudSession; record: CloudWorkspaceRecord | null }> {
  const active = await refreshSessionIfNeeded(session);
  let response: Response;
  try {
    const url = `${PROJECT_URL}/rest/v1/user_workspaces?user_id=eq.${encodeURIComponent(active.user.id)}&select=workspace,updated_at`;
    response = await fetch(url, {
      headers: {
        apikey: API_KEY,
        Authorization: `Bearer ${active.accessToken}`,
      },
    });
  } catch {
    throw new Error(formatCloudError(0));
  }
  if (!response.ok) {
    throw new Error(formatCloudError(response.status, await parseErrorMessage(response)));
  }
  const rows = (await response.json()) as { workspace?: unknown; updated_at?: string }[];
  const row = rows[0];
  if (!row || !row.workspace) return { session: active, record: null };
  return {
    session: active,
    record: {
      workspace: normalizeWorkspace(row.workspace),
      updatedAt: row.updated_at ?? new Date().toISOString(),
    },
  };
}

/** The cloud copy changed since this browser last read or wrote it (another device saved). */
export class CloudConflictError extends Error {
  constructor() {
    super('Tu cuenta tiene cambios de otro equipo. Elige qué copia conservar.');
    this.name = 'CloudConflictError';
  }
}

/**
 * Saves the workspace. `expected` is the cloud's `updated_at` this browser last saw (null: no
 * cloud copy yet): the write only lands if the cloud still holds that version, so two devices
 * never silently overwrite each other. `'force'` overwrites, for when the player chose this copy.
 */
export async function saveCloudWorkspace(
  session: CloudSession,
  workspace: Workspace,
  expected: string | null | 'force',
): Promise<{ session: CloudSession; updatedAt: string }> {
  const updatedAt = new Date().toISOString();
  const body = JSON.stringify({ user_id: session.user.id, workspace, updated_at: updatedAt });
  // The database caps the column in bytes; accents and symbols take more than one byte.
  if (new TextEncoder().encode(body).length > MAX_CLOUD_WORKSPACE_BYTES) {
    throw new Error('Tu respaldo supera el límite de 1.8 MB para sincronización en la nube.');
  }
  const active = await refreshSessionIfNeeded(session);
  const headers = {
    apikey: API_KEY,
    Authorization: `Bearer ${active.accessToken}`,
    'Content-Type': 'application/json',
  };
  const user = encodeURIComponent(active.user.id);
  let response: Response;
  try {
    if (expected === 'force') {
      response = await fetch(`${PROJECT_URL}/rest/v1/user_workspaces?on_conflict=user_id&select=updated_at`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify({ user_id: active.user.id, workspace, updated_at: updatedAt }),
      });
    } else if (expected === null) {
      // Plain insert: if another device created the row meanwhile, it fails with 409.
      response = await fetch(`${PROJECT_URL}/rest/v1/user_workspaces?select=updated_at`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'return=representation' },
        body: JSON.stringify({ user_id: active.user.id, workspace, updated_at: updatedAt }),
      });
    } else {
      response = await fetch(
        `${PROJECT_URL}/rest/v1/user_workspaces?user_id=eq.${user}&updated_at=eq.${encodeURIComponent(expected)}&select=updated_at`,
        {
          method: 'PATCH',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify({ workspace, updated_at: updatedAt }),
        },
      );
    }
  } catch {
    throw new Error(formatCloudError(0));
  }
  if (response.status === 409) throw new CloudConflictError();
  if (!response.ok) {
    throw new Error(formatCloudError(response.status, await parseErrorMessage(response)));
  }
  const rows = (await response.json()) as { updated_at?: string }[];
  if (!rows.length) throw new CloudConflictError();
  // The server's own spelling of the time, so the next conditional save matches it exactly.
  return { session: active, updatedAt: rows[0].updated_at ?? updatedAt };
}
