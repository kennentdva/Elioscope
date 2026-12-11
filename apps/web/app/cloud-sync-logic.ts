import type { Workspace } from './builder-data.ts';

export type SyncDecision = 'upload' | 'download' | 'in_sync' | 'conflict';

export interface WorkspaceSummaryCounts {
  builds: number;
  characters: number;
  equippedPieces: number;
  jobs: number;
}

/** Max JSON payload sent to `public.user_workspaces` (matches the 2 MB DB check with margin). */
export const MAX_CLOUD_WORKSPACE_BYTES = 1_800_000;

export function validateCredentials(
  email: string,
  password: string,
  mode: 'login' | 'signup',
): string | null {
  const cleanEmail = email.trim();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return 'Escribe un correo electrónico válido.';
  }
  if (!password) return 'Escribe una contraseña.';
  if (mode === 'signup' && password.length < 6) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  return null;
}

export function workspaceStats(workspace: Workspace): WorkspaceSummaryCounts {
  const savedEntries = Object.entries(workspace.savedBuilds ?? {});
  const builds = Math.max(1, savedEntries.length);
  const characters = workspace.characters?.length ?? 0;
  const equippedIds = new Set<string>();
  const activeEquipped = workspace.equipped ?? {};
  for (const [slot, id] of Object.entries(activeEquipped)) {
    if (typeof id === 'number' && id > 0) equippedIds.add(`active:${slot}:${id}`);
  }
  for (const [buildId, build] of savedEntries) {
    if (buildId === workspace.activeBuildId) continue;
    for (const [slot, id] of Object.entries(build.equipped ?? {})) {
      if (typeof id === 'number' && id > 0) equippedIds.add(`${buildId}:${slot}:${id}`);
    }
  }
  const jobs = Object.values(workspace.jobLevels ?? {}).filter(level => level > 0).length;
  return { builds, characters, equippedPieces: equippedIds.size, jobs };
}

/**
 * True when the workspace contains real player progress beyond a brand-new default profile.
 */
export function workspaceHasData(workspace: Workspace): boolean {
  const stats = workspaceStats(workspace);
  if (stats.builds > 1 || stats.characters > 0 || stats.equippedPieces > 0 || stats.jobs > 0) {
    return true;
  }
  if (Object.values(workspace.inventory ?? {}).some(qty => qty > 0)) return true;
  if ((workspace.records?.length ?? 0) > 0) return true;
  if ((workspace.journal?.length ?? 0) > 0) return true;
  if ((workspace.deck?.spells?.length ?? 0) > 0) return true;
  if (Object.keys(workspace.pins ?? {}).length > 0) return true;
  return false;
}

/**
 * Produces a stable string signature of the workspace content so we can tell whether
 * local and cloud copies match without noisy false positives.
 */
export function workspaceFingerprint(workspace: Workspace): string {
  const payload = {
    title: workspace.title,
    level: workspace.level,
    job: workspace.job ?? null,
    roles: workspace.roles ?? [],
    equipped: workspace.equipped ?? {},
    pins: workspace.pins ?? {},
    excluded: workspace.excluded ?? [],
    enchantments: workspace.enchantments ?? {},
    deck: workspace.deck ?? null,
    activeBuildId: workspace.activeBuildId ?? null,
    savedBuilds: Object.entries(workspace.savedBuilds ?? {})
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([id, b]) => ({
        id,
        title: b.title,
        level: b.level,
        job: b.job ?? null,
        equipped: b.equipped ?? {},
        pins: b.pins ?? {},
        excluded: b.excluded ?? [],
        characterId: b.characterId ?? null,
      })),
    characters: (workspace.characters ?? []).map(c => ({
      id: c.id,
      name: c.name,
      server: c.server,
      level: c.level,
    })),
    activeCharacterId: workspace.activeCharacterId ?? null,
    jobLevels: workspace.jobLevels ?? {},
    inventory: workspace.inventory ?? {},
    craftPrices: workspace.craftPrices ?? {},
    recordsCount: workspace.records?.length ?? 0,
    journalCount: workspace.journal?.length ?? 0,
  };
  return JSON.stringify(payload);
}

/**
 * Chooses the safe automatic sync action on sign-in. Never overwrites non-empty data
 * on either side without asking the player first.
 */
export function decideSyncAction(local: Workspace, remote: Workspace | null): SyncDecision {
  if (!remote || !workspaceHasData(remote)) {
    return workspaceHasData(local) ? 'upload' : 'in_sync';
  }
  if (!workspaceHasData(local)) {
    return 'download';
  }
  if (workspaceFingerprint(local) === workspaceFingerprint(remote)) {
    return 'in_sync';
  }
  return 'conflict';
}

export function formatCloudError(status: number, rawMessage?: string): string {
  const msg = (rawMessage ?? '').toLowerCase();
  if (status === 0) return 'Sin conexión a internet. Tus datos siguen guardados en este navegador.';
  if (status === 521 || status === 522 || status === 523 || status === 524) {
    return 'El servidor de cuentas está pausado o temporalmente inaccesible. Tus datos siguen seguros en este navegador.';
  }
  if (msg.includes('invalid login credentials') || msg.includes('invalid_grant')) {
    return 'Correo o contraseña incorrectos.';
  }
  if (msg.includes('user already registered') || msg.includes('already been registered')) {
    return 'Ese correo ya tiene una cuenta. Prueba a iniciar sesión.';
  }
  if (msg.includes('email not confirmed')) {
    return 'Revisa tu correo para confirmar tu cuenta antes de iniciar sesión.';
  }
  if (msg.includes('password should be at least')) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (msg.includes('rate limit') || status === 429) {
    return 'Demasiados intentos seguidos. Espera un minuto y vuelve a intentarlo.';
  }
  if (msg.includes('user_workspaces') && (status === 404 || msg.includes('does not exist'))) {
    return 'La sincronización en la nube aún no está activada en el servidor (falta aplicar la migración 004).';
  }
  return rawMessage?.trim()
    ? `No se pudo completar la operación (${status}): ${rawMessage.trim()}`
    : `No se pudo conectar con el servidor de cuentas (${status}).`;
}
