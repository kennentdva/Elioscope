/** Farming session (kamas, XP and gathering) read from the Wakfu log by the desktop app. */
export type FarmProgress = { name: string; xp: number; levels: number; toNext: number | null };
export type FarmSession = {
  startedClock: number | null;
  lastClock: number | null;
  elapsedMs: number;
  kamasWon: number;
  kamasLost: number;
  fights: number;
  characters: FarmProgress[];
  jobs: FarmProgress[];
  items: { name: string; quantity: number; icon?: string | null }[];
  /** Job level ups the game announced ("+1 nivel"), with the log clock of each. */
  jobLevelUps?: { job: string; clock: number; levels: number }[];
};

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
/** Same pause as the desktop side: after this the next event starts a new session. */
export const SESSION_GAP_MS = 30 * 60 * 1000;
/** Rates over less than this swing too much to be useful. */
const MIN_RATE_MS = 5 * 60 * 1000;

/** Local time of day in ms, the clock the Wakfu log writes. */
export function clockOf(date: Date): number {
  return ((date.getHours() * 60 + date.getMinutes()) * 60 + date.getSeconds()) * 1000 + date.getMilliseconds();
}

/** The last event was less than the session gap ago (log clocks wrap at midnight). */
export function sessionActive(session: Pick<FarmSession, 'lastClock'>, nowClock: number): boolean {
  if (session.lastClock === null) return false;
  let delta = nowClock - session.lastClock;
  if (delta < 0) delta += DAY_MS;
  return delta <= SESSION_GAP_MS;
}

export function perHour(value: number, elapsedMs: number): number | null {
  if (elapsedMs < MIN_RATE_MS || value <= 0) return null;
  return value * HOUR_MS / elapsedMs;
}

/** Time left to the next level at the session's pace, or null when it can't be told. */
export function timeToLevel(progress: FarmProgress, elapsedMs: number): number | null {
  const rate = perHour(progress.xp, elapsedMs);
  if (!rate || progress.toNext === null || progress.toNext <= 0) return null;
  return progress.toNext / rate * HOUR_MS;
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.round(hours / 24)} días`;
  return `${hours} h ${String(minutes % 60).padStart(2, '0')} min`;
}
