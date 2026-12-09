/**
 * The player's characters: account › server › (shared bank + characters). Builds may belong to a
 * character or to nobody («Otras builds», for a friend or theory).
 *
 * Like builds, the active character's progress (job levels, craft bonuses, inventory) lives in the
 * top-level workspace fields, so every screen keeps reading `workspace.jobLevels` and
 * `workspace.inventory`; the other characters keep theirs in `characters[]`. Progress entered before
 * characters existed stays in `looseProgress` and is offered to the first character.
 */
import type { CraftBonuses } from './professions-logic.ts';
import { normalizeCraftBonuses } from './professions-logic.ts';

export type Progress = {
  jobLevels?: Record<number, number>;
  craftBonuses?: CraftBonuses;
  jobLevelUpsSeen?: string[];
  inventory: Record<number, number>;
};

export type Character = {
  id: string;
  /** Name in the game, as the log writes it (to recognise it in fights). */
  name: string;
  job?: number;
  sex?: 0 | 1;
  level?: number;
  account: string;
  server: string;
  /** Saved progress; empty for the active character (its progress is in the workspace). */
  progress?: Progress;
};

/** How much of the player's stock counts as «tengo». */
export const inventoryScopes = ['character', 'bank', 'server', 'account'] as const;
export type InventoryScope = typeof inventoryScopes[number];
export const inventoryScopeLabels: Record<InventoryScope, string> = {
  character: 'Este PJ',
  bank: '+ Banco',
  server: 'Servidor',
  account: 'Cuenta',
};

/** The part of the workspace this module reads and writes. */
export type CharacterState = Progress & {
  characters?: Character[];
  activeCharacterId?: string;
  /** Progress from before characters, or of «Sin personaje». */
  looseProgress?: Progress;
  /** Bank stock by `bankKey(account, server)`. */
  banks?: Record<string, Record<number, number>>;
  inventoryScope?: InventoryScope;
};

export const bankKey = (account: string, server: string) => `${account.trim().toLowerCase()}|${server.trim().toLowerCase()}`;

const MAX_CHARACTERS = 60;
const text = (raw: unknown, max: number) => (typeof raw === 'string' ? raw.trim().slice(0, max) : '');

function stock(raw: unknown): Record<number, number> {
  if (!raw || typeof raw !== 'object') return {};
  return Object.fromEntries(Object.entries(raw)
    .filter(([id, n]) => /^\d+$/.test(id) && Number.isSafeInteger(n) && (n as number) > 0)
    .slice(0, 20_000)
    .map(([id, n]) => [Number(id), n as number]));
}

function levels(raw: unknown): Record<number, number> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return Object.fromEntries(Object.entries(raw)
    .filter(([id, level]) => /^\d+$/.test(id) && Number.isInteger(level) && (level as number) >= 0)
    .map(([id, level]) => [Number(id), Math.min(245, level as number)]));
}

export function normalizeProgress(raw: unknown): Progress | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const data = raw as Record<string, unknown>;
  return {
    jobLevels: levels(data.jobLevels),
    craftBonuses: normalizeCraftBonuses(data.craftBonuses),
    jobLevelUpsSeen: Array.isArray(data.jobLevelUpsSeen) ? data.jobLevelUpsSeen.filter((key): key is string => typeof key === 'string').slice(-50) : undefined,
    inventory: stock(data.inventory),
  };
}

export function normalizeCharacters(raw: unknown): Character[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  const out: Character[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const data = item as Record<string, unknown>;
    const id = text(data.id, 40);
    const name = text(data.name, 40);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      name,
      ...(Number.isInteger(data.job) && (data.job as number) > 0 && (data.job as number) < 100 ? { job: data.job as number } : {}),
      ...(data.sex === 0 || data.sex === 1 ? { sex: data.sex } : {}),
      ...(Number.isInteger(data.level) && (data.level as number) >= 1 && (data.level as number) <= 245 ? { level: data.level as number } : {}),
      account: text(data.account, 40) || 'Mi cuenta',
      server: text(data.server, 40) || 'Servidor',
      ...(data.progress ? { progress: normalizeProgress(data.progress) } : {}),
    });
    if (out.length >= MAX_CHARACTERS) break;
  }
  return out;
}

export function normalizeBanks(raw: unknown): Record<string, Record<number, number>> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  return Object.fromEntries(Object.entries(raw).filter(([key]) => key.includes('|')).slice(0, 100).map(([key, value]) => [key, stock(value)]));
}

export const normalizeInventoryScope = (raw: unknown): InventoryScope | undefined =>
  inventoryScopes.includes(raw as InventoryScope) ? raw as InventoryScope : undefined;

const currentProgress = (state: CharacterState): Progress => ({
  jobLevels: state.jobLevels,
  craftBonuses: state.craftBonuses,
  jobLevelUpsSeen: state.jobLevelUpsSeen,
  inventory: state.inventory,
});
const progressFields = (progress: Progress | undefined): Progress => ({
  jobLevels: progress?.jobLevels,
  craftBonuses: progress?.craftBonuses,
  jobLevelUpsSeen: progress?.jobLevelUpsSeen,
  inventory: progress?.inventory ?? {},
});

export function activeCharacter(state: CharacterState): Character | undefined {
  return state.activeCharacterId ? state.characters?.find(character => character.id === state.activeCharacterId) : undefined;
}

/**
 * Makes another character (or nobody, `undefined`) the active one: its progress moves to the
 * top-level fields and the progress shown until now is saved where it belongs.
 */
export function switchCharacter<T extends CharacterState>(state: T, id: string | undefined): T {
  const target = id ? state.characters?.find(character => character.id === id) : undefined;
  if (id && !target) return state;
  if ((state.activeCharacterId ?? undefined) === (target?.id ?? undefined)) return state;
  const shown = currentProgress(state);
  const characters = (state.characters ?? []).map(character => {
    if (character.id === state.activeCharacterId) return { ...character, progress: shown };
    if (character.id === target?.id) return { ...character, progress: undefined };
    return character;
  });
  return {
    ...state,
    ...progressFields(target ? target.progress : state.looseProgress),
    characters,
    activeCharacterId: target?.id,
    looseProgress: state.activeCharacterId ? state.looseProgress : shown,
  };
}

export type CharacterDraft = Pick<Character, 'name' | 'job' | 'sex' | 'level' | 'account' | 'server'>;

/**
 * Adds a character and opens it. With `takeShown`, it keeps the job levels and inventory on screen
 * (what the player typed before having characters); otherwise it starts empty.
 */
export function addCharacter<T extends CharacterState>(state: T, draft: CharacterDraft, id: string, takeShown: boolean): T {
  const name = draft.name.trim().slice(0, 40);
  if (!name || (state.characters?.length ?? 0) >= MAX_CHARACTERS || state.characters?.some(character => character.id === id)) return state;
  const character: Character = {
    id, name,
    ...(draft.job ? { job: draft.job } : {}),
    ...(draft.sex === 0 || draft.sex === 1 ? { sex: draft.sex } : {}),
    ...(draft.level ? { level: Math.max(1, Math.min(245, Math.round(draft.level))) } : {}),
    account: draft.account.trim().slice(0, 40) || 'Mi cuenta',
    server: draft.server.trim().slice(0, 40) || 'Servidor',
    progress: takeShown ? undefined : progressFields(undefined),
  };
  const withCharacter = { ...state, characters: [...(state.characters ?? []), character] };
  if (takeShown && !state.activeCharacterId) {
    // The shown progress becomes this character's: nothing to move, nothing left loose.
    return { ...withCharacter, activeCharacterId: id, looseProgress: undefined };
  }
  if (takeShown) {
    character.progress = currentProgress(state);
  }
  return switchCharacter(withCharacter, id);
}

export function editCharacter<T extends CharacterState>(state: T, id: string, draft: Partial<CharacterDraft>): T {
  if (!state.characters?.some(character => character.id === id)) return state;
  return {
    ...state,
    characters: state.characters.map(character => character.id !== id ? character : {
      ...character,
      ...(draft.name !== undefined && draft.name.trim() ? { name: draft.name.trim().slice(0, 40) } : {}),
      ...(draft.job !== undefined ? { job: draft.job || undefined } : {}),
      ...(draft.sex !== undefined ? { sex: draft.sex } : {}),
      ...(draft.level !== undefined ? { level: draft.level ? Math.max(1, Math.min(245, Math.round(draft.level))) : undefined } : {}),
      ...(draft.account !== undefined ? { account: draft.account.trim().slice(0, 40) || 'Mi cuenta' } : {}),
      ...(draft.server !== undefined ? { server: draft.server.trim().slice(0, 40) || 'Servidor' } : {}),
    }),
  };
}

/** Removes a character; its builds stay as «Otras builds». */
export function removeCharacter<T extends CharacterState & { savedBuilds?: Record<string, { characterId?: string }>; characterId?: string }>(state: T, id: string): T {
  const left = state.activeCharacterId === id ? switchCharacter(state, undefined) : state;
  const savedBuilds = left.savedBuilds
    ? Object.fromEntries(Object.entries(left.savedBuilds).map(([key, plan]) => [key, plan.characterId === id ? { ...plan, characterId: undefined } : plan]))
    : undefined;
  return {
    ...left,
    characters: (left.characters ?? []).filter(character => character.id !== id),
    ...(savedBuilds ? { savedBuilds } : {}),
    ...(left.characterId === id ? { characterId: undefined } : {}),
  };
}

/** Account › server › characters, in the order the player added them. */
export function groupCharacters(characters: readonly Character[]): { account: string; servers: { server: string; characters: Character[] }[] }[] {
  const accounts: { account: string; servers: { server: string; characters: Character[] }[] }[] = [];
  for (const character of characters) {
    let account = accounts.find(group => group.account.toLowerCase() === character.account.toLowerCase());
    if (!account) accounts.push(account = { account: character.account, servers: [] });
    let server = account.servers.find(group => group.server.toLowerCase() === character.server.toLowerCase());
    if (!server) account.servers.push(server = { server: character.server, characters: [] });
    server.characters.push(character);
  }
  return accounts;
}

function addStock(into: Record<number, number>, from: Record<number, number> | undefined) {
  for (const [id, n] of Object.entries(from ?? {})) into[Number(id)] = (into[Number(id)] ?? 0) + n;
}

/**
 * What the player has, in the chosen scope. Without an active character only the shown inventory
 * counts (there is no bank or server to add).
 */
export function scopedInventory(state: CharacterState, scope: InventoryScope = state.inventoryScope ?? 'character'): Record<number, number> {
  const me = activeCharacter(state);
  if (!me || scope === 'character') return state.inventory;
  const total: Record<number, number> = {};
  addStock(total, state.inventory);
  const sameAccount = (character: Character) => character.account.toLowerCase() === me.account.toLowerCase();
  const sameServer = (character: Character) => character.server.toLowerCase() === me.server.toLowerCase();
  if (scope === 'bank') {
    addStock(total, state.banks?.[bankKey(me.account, me.server)]);
    return total;
  }
  const others = (state.characters ?? []).filter(character => character.id !== me.id
    && (scope === 'server' ? sameServer(character) : sameAccount(character)));
  for (const character of others) addStock(total, character.progress?.inventory);
  const banks = new Set([bankKey(me.account, me.server)]);
  for (const character of others) banks.add(bankKey(character.account, character.server));
  for (const key of banks) addStock(total, state.banks?.[key]);
  return total;
}

/** Who holds an item, for «ya la tienes» on a build piece. */
export function whoHas(state: CharacterState, itemId: number): { where: string; count: number }[] {
  const out: { where: string; count: number }[] = [];
  const me = activeCharacter(state);
  const mine = state.inventory[itemId] ?? 0;
  if (mine > 0) out.push({ where: me ? me.name : 'Tu inventario', count: mine });
  for (const character of state.characters ?? []) {
    if (character.id === me?.id) continue;
    const count = character.progress?.inventory[itemId] ?? 0;
    if (count > 0) out.push({ where: character.name, count });
  }
  for (const [key, bank] of Object.entries(state.banks ?? {})) {
    const count = bank[itemId] ?? 0;
    if (count > 0) {
      const owner = state.characters?.find(character => bankKey(character.account, character.server) === key);
      out.push({ where: owner ? `Banco de ${owner.account} (${owner.server})` : 'Banco', count });
    }
  }
  return out;
}

/** Adds read stock to the active character or to its bank. */
export function storeStock<T extends CharacterState>(state: T, items: Record<number, number>, where: 'character' | 'bank'): T {
  const me = activeCharacter(state);
  if (where === 'bank' && me) {
    const key = bankKey(me.account, me.server);
    return { ...state, banks: { ...state.banks, [key]: { ...state.banks?.[key], ...items } } };
  }
  return { ...state, inventory: { ...state.inventory, ...items } };
}

/**
 * Names of the player's own characters seen in the Diario that are not characters yet, most
 * frequent first, to suggest them when creating one.
 */
export function suggestCharacterNames(seen: readonly string[], characters: readonly Character[], limit = 8): string[] {
  const known = new Set(characters.map(character => character.name.toLowerCase()));
  const counts = new Map<string, number>();
  for (const raw of seen) {
    const name = raw.trim();
    if (!name || known.has(name.toLowerCase())) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([name]) => name);
}

/**
 * The character the player is fighting with, when the fight shows exactly one of theirs on the
 * player's side and it isn't the active one: Elioscope suggests switching, it never switches alone.
 * Two or more of theirs (multi-account) is not guessed: the player picks.
 */
export function fightCharacter(characters: readonly Character[], activeId: string | undefined, allies: readonly string[]): Character | undefined {
  const names = new Set(allies.map(name => name.trim().toLowerCase()));
  const mine = characters.filter(character => names.has(character.name.trim().toLowerCase()));
  return mine.length === 1 && mine[0].id !== activeId ? mine[0] : undefined;
}
