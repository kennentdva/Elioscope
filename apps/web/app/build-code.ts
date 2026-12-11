import { playRoles, slotNames, type PieceEnchantment, type PlayRole } from './builder-data.ts';
import type { Workspace } from './builder-data.ts';
import { openBuild } from './builder-logic.ts';
import { aptitudesFromPoints, characteristicLines, clampPoints } from './characteristics-logic.ts';
import { normalizeEnchantments } from './enchantments-logic.ts';
import { normalizeBuildDeck, normalizeBuildElements, type BuildDeck } from './build-deck.ts';

/**
 * A whole set as one line of text to paste into another Elioscope: class, roles, level,
 * pieces, characteristic points and shards/sublimations. Format `e1.<base64url JSON>`.
 * Strictly parsed: anything unknown or out of range is dropped or rejected. No names,
 * accounts or prices. (The anonymous community lines in share-format.ts stay `s1`.)
 */
export type BuildCode = {
  job?: number;
  roles: PlayRole[];
  level: number;
  pieces: Record<number, number>;
  points: Record<string, number>;
  enchantments: Record<number, PieceEnchantment>;
  deck?: BuildDeck;
  elements?: number[];
  pins?: Record<number, number>;
};

const PREFIX = 'e1.';
const MAX_CODE = 6000;
const lineIds = new Set(characteristicLines.map(line => line.id));
const validPiece = (slot: string, id: unknown) => String(Number(slot)) === slot && Object.hasOwn(slotNames, slot)
  && typeof id === 'number' && Number.isSafeInteger(id) && id > 0 && id <= 0xffffffff;

function validFixedPieces(raw: unknown): Record<number, number> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const fixed = Object.entries(raw).filter(([slot, id]) => validPiece(slot, id));
  return fixed.length ? Object.fromEntries(fixed) : undefined;
}

function equippedEnchantments(raw: unknown, pieces: Record<number, number>) {
  return Object.fromEntries(Object.entries(normalizeEnchantments(raw)).filter(([slot]) => Object.hasOwn(pieces, slot)));
}

const toBase64Url = (text: string) => btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const fromBase64Url = (text: string) => atob(text.replaceAll('-', '+').replaceAll('_', '/'));

export const PUBLIC_WEB_URL = 'https://kennentdva.github.io/Elioscope/';

/** Builds a direct shareable URL carrying `code` in its hash (`#build=e1....`). */
export function buildShareUrl(code: string, baseUrl = PUBLIC_WEB_URL): string {
  const cleanBase = baseUrl.split('#')[0].split('?')[0];
  return `${cleanBase}#build=${encodeURIComponent(code.trim())}`;
}

/** Extracts a valid `e1.…` build code from a URL hash (`#build=e1.…`), or null if absent/invalid. */
export function extractBuildCodeFromHash(hash: string): string | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const match = /(?:^|&)build=([^&]+)/.exec(raw);
  if (!match) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(match[1]);
  } catch {
    return null;
  }
  return decodeBuild(decoded) ? decoded : null;
}

export function encodeBuild(build: BuildCode): string {
  const pieces = Object.fromEntries(Object.entries(build.pieces).filter(([slot, id]) => validPiece(slot, id)));
  const points = Object.fromEntries(Object.entries(clampPoints(build.points, build.level)).filter(([id, n]) => lineIds.has(id) && n > 0));
  const payload = {
    j: build.job, r: playRoles.filter(role => build.roles.includes(role)), l: build.level,
    p: pieces, c: points, e: equippedEnchantments(build.enchantments, pieces),
    d: normalizeBuildDeck(build.deck, build.job), m: normalizeBuildElements(build.elements), f: validFixedPieces(build.pins),
  };
  return PREFIX + toBase64Url(JSON.stringify(payload));
}

export function decodeBuild(code: string): BuildCode | null {
  const text = code.trim();
  if (!text.startsWith(PREFIX) || text.length > MAX_CODE || !/^[A-Za-z0-9_-]+$/.test(text.slice(PREFIX.length))) return null;
  let raw: unknown;
  try { raw = JSON.parse(fromBase64Url(text.slice(PREFIX.length))); } catch { return null; }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const data = raw as Record<string, unknown>;
  const level = data.l;
  if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 999) return null;
  const job = typeof data.j === 'number' && Number.isInteger(data.j) && data.j > 0 && data.j < 100 ? data.j : undefined;
  const roles = Array.isArray(data.r) ? playRoles.filter(role => (data.r as unknown[]).includes(role)) : [];
  const pieces: Record<number, number> = {};
  if (!data.p || typeof data.p !== 'object' || Array.isArray(data.p)) return null;
  for (const [slot, id] of Object.entries(data.p)) {
    if (!validPiece(slot, id)) return null;
    pieces[Number(slot)] = id as number;
  }
  if (!Object.keys(pieces).length) return null;
  const points: Record<string, number> = {};
  for (const [id, n] of Object.entries(data.c && typeof data.c === 'object' ? data.c : {})) {
    if (lineIds.has(id) && Number.isInteger(n) && (n as number) > 0 && (n as number) <= 200) points[id] = n as number;
  }
  const deck = normalizeBuildDeck(data.d, job);
  const elements = normalizeBuildElements(data.m);
  const pins = validFixedPieces(data.f);
  return {
    ...(job ? { job } : {}), roles, level, pieces, points: clampPoints(points, level), enchantments: equippedEnchantments(data.e, pieces),
    ...(deck ? { deck } : {}), ...(elements ? { elements } : {}), ...(pins ? { pins } : {}),
  };
}

export function importBuild(workspace: Workspace, id: string, build: BuildCode): Workspace {
  return {
    ...openBuild(workspace, id, `Conjunto importado · Nv. ${build.level}`),
    level: build.level,
    job: build.job,
    roles: build.roles,
    deck: build.deck,
    elements: build.elements,
    pins: build.pins ?? {},
    equipped: build.pieces,
    points: build.points,
    aptitudes: aptitudesFromPoints(build.points),
    enchantments: build.enchantments,
  };
}

export type MissingBuildItem = { itemId: number; quantity: number };

export function missingBuildItems(pieces: Record<number, number>, inventory: Record<number, number>): MissingBuildItem[] {
  const counts = new Map<number, number>();
  for (const itemId of Object.values(pieces)) counts.set(itemId, (counts.get(itemId) ?? 0) + 1);
  return [...counts].flatMap(([itemId, count]) => {
    const quantity = count - (inventory[itemId] ?? 0);
    return quantity > 0 ? [{ itemId, quantity }] : [];
  });
}

const lootKey = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es').replace(/\s+/g, ' ').trim();

/**
 * Pieces of the player's builds found in a fight's loot (the log gives names, not ids).
 * `wanted` maps item id to its name; the result adds the dropped quantity per id.
 */
export function buildPiecesInLoot(loot: { name: string; quantity: number }[], wanted: Map<number, string>): { itemId: number; quantity: number }[] {
  const byName = new Map([...wanted].map(([id, name]) => [lootKey(name), id]));
  const found = new Map<number, number>();
  for (const drop of loot) {
    const id = byName.get(lootKey(drop.name));
    if (id !== undefined && drop.quantity > 0) found.set(id, (found.get(id) ?? 0) + drop.quantity);
  }
  return [...found].map(([itemId, quantity]) => ({ itemId, quantity }));
}
