import { playRoles, slotNames, type DungeonEntry, type PlayRole } from './builder-data.ts';

/**
 * One line of plain text per shared set or fight: small to send and store,
 * readable by people, and parsed strictly (anything off is rejected). Never
 * carries names, accounts or chat.
 *
 * Set:   s1|<class>|<roles>|<level>|<source>|<slot>:<item>,…|<elements>
 *        s1|4|m|219|m|1:28228,2:28221,5:27817|02
 * Fight: f1|<level>|<stasis>|<won>|<minutes>|<dungeon>|<class>:<dmg %>:<heal %>,…
 *        f1|219|7|1|14|Guarida del Kwakwa|4:62:0,7:5:81,1:33:19
 */

const roleCode: Record<PlayRole, string> = { dmg_melee: 'm', dmg_distance: 'd', tank: 't', support: 's', heal: 'h', placement: 'p' };
const codeRole = Object.fromEntries(Object.entries(roleCode).map(([role, code]) => [code, role])) as Record<string, PlayRole>;

/** Where the pieces came from: chosen by hand, forged by the engine untouched, or read from the game. */
export type SetSource = 'm' | 'f' | 'r';

export type SharedSet = {
  job: number;
  roles: PlayRole[];
  level: number;
  source: SetSource;
  pieces: Record<number, number>;
  elements: number[];
};

export type SharedFight = {
  level: number;
  stasis: number;
  won: boolean;
  minutes: number;
  dungeon: string;
  party: { job: number; damage: number; healing: number }[];
};

const MAX_LINE = 400;
const int = (text: string, min: number, max: number) => {
  if (!/^\d{1,6}$/.test(text)) return null;
  const value = Number(text);
  return value >= min && value <= max ? value : null;
};

export function encodeSet(set: SharedSet): string {
  const pieces = Object.entries(set.pieces)
    .map(([slot, item]) => [Number(slot), item] as const)
    .filter(([slot, item]) => slotNames[slot] && Number.isInteger(item) && item > 0)
    .sort((a, b) => a[0] - b[0])
    .map(([slot, item]) => `${slot}:${item}`).join(',');
  const roles = playRoles.filter(role => set.roles.includes(role)).map(role => roleCode[role]).join('');
  return ['s1', set.job, roles, set.level, set.source, pieces, [...new Set(set.elements)].sort().join('')].join('|');
}

export function decodeSet(line: string): SharedSet | null {
  if (line.length > MAX_LINE) return null;
  const parts = line.split('|');
  if (parts.length !== 7 || parts[0] !== 's1') return null;
  const [, jobText, roleText, levelText, source, pieceText, elementText] = parts;
  const job = int(jobText, 1, 99), level = int(levelText, 1, 999);
  if (job == null || level == null || !/^[mdtshp]{1,6}$/.test(roleText) || !['m', 'f', 'r'].includes(source)) return null;
  if (!/^[0-3]{0,4}$/.test(elementText)) return null;
  const pieces: Record<number, number> = {};
  for (const pair of pieceText ? pieceText.split(',') : []) {
    const match = /^(\d{1,2}):(\d{1,7})$/.exec(pair);
    if (!match || !slotNames[Number(match[1])] || pieces[Number(match[1])]) return null;
    pieces[Number(match[1])] = Number(match[2]);
  }
  if (Object.keys(pieces).length < 4) return null;
  return {
    job, level, source: source as SetSource, pieces,
    roles: [...new Set(roleText.split(''))].map(code => codeRole[code]),
    elements: [...new Set(elementText.split('').map(Number))],
  };
}

const cleanDungeon = (name: string) => name.replace(/[|,\n\r]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);

export function encodeFight(fight: SharedFight): string {
  const party = fight.party.map(member => `${member.job}:${member.damage}:${member.healing}`).join(',');
  return ['f1', fight.level, fight.stasis, fight.won ? 1 : 0, fight.minutes, cleanDungeon(fight.dungeon), party].join('|');
}

export function decodeFight(line: string): SharedFight | null {
  if (line.length > MAX_LINE) return null;
  const parts = line.split('|');
  if (parts.length !== 7 || parts[0] !== 'f1') return null;
  const level = int(parts[1], 1, 999), stasis = int(parts[2], 0, 10), minutes = int(parts[4], 0, 600);
  if (level == null || stasis == null || minutes == null || !/^[01]$/.test(parts[3])) return null;
  const dungeon = parts[5];
  if (dungeon !== cleanDungeon(dungeon)) return null;
  const party = [];
  for (const member of parts[6].split(',')) {
    const match = /^(\d{1,2}):(\d{1,3}):(\d{1,3})$/.exec(member);
    if (!match) return null;
    const [job, damage, healing] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (job < 1 || damage > 100 || healing > 100) return null;
    party.push({ job, damage, healing });
  }
  if (party.length < 2 || party.length > 6) return null;
  return { level, stasis, won: parts[3] === '1', minutes, dungeon, party };
}

/** Class id from the class icon the combat reader stores ("…/breedsIcons/4.png"). */
export const jobFromIcon = (icon?: string | null) => {
  const match = /breedsIcons\/(\d{1,2})\.png/.exec(icon ?? '');
  return match ? Number(match[1]) : null;
};

/**
 * A finished group fight from the Diario, as shared: classes and each one's
 * share of the party's damage and healing (which tells roles apart), never
 * names. Fights with an unknown class or alone are not shared.
 */
export function fightFromEntry(entry: DungeonEntry, level: number): SharedFight | null {
  if (entry.source !== 'auto' || !entry.allies || entry.allies.length < 2 || entry.allies.length > 6) return null;
  const jobs = entry.allies.map(ally => jobFromIcon(ally.classIcon));
  if (jobs.some(job => job == null)) return null;
  const damage = entry.allies.reduce((sum, ally) => sum + Math.max(0, ally.damage), 0) || 1;
  const healing = entry.allies.reduce((sum, ally) => sum + Math.max(0, ally.healing), 0) || 1;
  return {
    level, stasis: entry.seen_stasis ?? entry.stasis ?? 0, won: entry.outcome === 'victory',
    minutes: Math.min(600, Math.max(0, Math.round(entry.duration_min))),
    dungeon: entry.in_dungeon === false ? '' : cleanDungeon(entry.dungeon),
    party: entry.allies.map((ally, n) => ({
      job: jobs[n]!,
      damage: Math.round(Math.max(0, ally.damage) * 100 / damage),
      healing: Math.round(Math.max(0, ally.healing) * 100 / healing),
    })).sort((a, b) => a.job - b.job || b.damage - a.damage),
  };
}
