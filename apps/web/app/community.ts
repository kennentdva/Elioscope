'use client';

/**
 * Talks to the community Supabase project: adds anonymous lines (only when
 * the player turned sharing on) and downloads the aggregated summary, kept
 * locally so the Constructor still shows it offline.
 */
const URL_BASE = 'https://ndqaptldjharlkybiidu.supabase.co/rest/v1';
/**
 * Publishable key, meant to ship inside the app: it can only add lines and
 * read summaries (see supabase/migrations/002_community.sql). Empty = the
 * community features stay off.
 */
const KEY = 'sb_publishable_ImalaSGwIqQbITlMCjCKhw_kp_K8bml';

const installKey = 'elioscope-install';
const optKey = 'elioscope-share';
const sentKey = 'elioscope-shared-lines';
const summaryKey = 'elioscope-community-summary';
const SUMMARY_TTL = 6 * 3600_000;

export const communityReady = () => KEY.length > 0;

export function sharingOn() {
  return typeof localStorage !== 'undefined' && localStorage.getItem(optKey) === '1';
}
/** The player already answered (yes or no) whether to share. */
export function sharingAsked() {
  return typeof localStorage === 'undefined' || localStorage.getItem(optKey) !== null;
}
export function setSharing(on: boolean) {
  localStorage.setItem(optKey, on ? '1' : '0');
}

export function installId() {
  let id = localStorage.getItem(installKey);
  if (!id || !/^[0-9a-f]{32}$/.test(id)) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(installKey, id);
  }
  return id;
}

function sentLines(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(sentKey) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** Lines not sent before from this install (kept to the last 2000). */
export function unsent(lines: string[]) {
  const sent = sentLines();
  return [...new Set(lines)].filter(line => !sent.has(line));
}

/** Sends up to 20 new lines; does nothing unless sharing is on and the server is set up. */
export async function share(lines: string[]) {
  if (!communityReady() || !sharingOn()) return 0;
  const fresh = unsent(lines).slice(0, 20);
  if (!fresh.length) return 0;
  const install = installId();
  const response = await fetch(`${URL_BASE}/shared_lines?on_conflict=install,line`, {
    method: 'POST',
    headers: { apikey: KEY, 'Content-Type': 'application/json', Prefer: 'return=minimal,resolution=ignore-duplicates' },
    body: JSON.stringify(fresh.map(line => ({ kind: line[0], line, install }))),
  });
  if (!response.ok) throw new Error(`El servidor de la comunidad respondió ${response.status}.`);
  localStorage.setItem(sentKey, JSON.stringify([...sentLines(), ...fresh].slice(-2000)));
  return fresh.length;
}

export type SetSummary = { sets: number; players: number; slots: Record<string, [number, number][]> };
export type CompSummary = { fights: number; players: number; win_rate: number; minutes: number };
export type CommunitySummary = { at: number; entries: Record<string, unknown> };

export function cachedSummary(): CommunitySummary | null {
  try {
    const value = JSON.parse(localStorage.getItem(summaryKey) ?? 'null') as CommunitySummary | null;
    return value && typeof value.at === 'number' && value.entries && typeof value.entries === 'object' ? value : null;
  } catch {
    return null;
  }
}

/** The summary, downloaded at most every 6 hours; the saved copy when offline. */
export async function loadSummary(force = false): Promise<CommunitySummary | null> {
  const cached = cachedSummary();
  if (!communityReady() || (!force && cached && Date.now() - cached.at < SUMMARY_TTL)) return cached;
  try {
    const response = await fetch(`${URL_BASE}/community_summary?select=key,body`, { headers: { apikey: KEY } });
    if (!response.ok) return cached;
    const rows = await response.json() as { key: string; body: unknown }[];
    const summary = { at: Date.now(), entries: Object.fromEntries(rows.map(row => [row.key, row.body])) };
    localStorage.setItem(summaryKey, JSON.stringify(summary));
    return summary;
  } catch {
    return cached;
  }
}

const band = (level: number) => Math.floor(level / 20) * 20;

/** What players of this class wear in this role near this level (role code from share-format, or * for any). */
export function setsFor(summary: CommunitySummary | null, job: number, role: string, level: number) {
  return (summary?.entries[`sets:${job}:${role}:${band(level)}`] ?? null) as SetSummary | null;
}

/** Party compositions seen near this level, most played first. */
export function compositionsAt(summary: CommunitySummary | null, level: number) {
  const prefix = `comp:${band(level)}:`;
  return Object.entries(summary?.entries ?? {})
    .filter(([key]) => key.startsWith(prefix))
    .map(([key, body]) => ({ jobs: key.slice(prefix.length).split('.').map(Number), ...(body as CompSummary) }))
    .sort((a, b) => b.fights - a.fights);
}

/** A request to the community project with the publishable key (also used by market-share). */
export function communityRequest(path: string, init: RequestInit = {}) {
  return fetch(`${URL_BASE}/${path}`, { ...init, headers: { apikey: KEY, ...(init.headers as Record<string, string> | undefined) } });
}
