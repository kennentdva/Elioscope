export type Stats = { ap: number; mp: number; critical: number; resistance: number[] };
export type SetProposal = {
  catalogVersion: string;
  sample: boolean;
  level: number;
  items: { item_id: number; slot: number }[];
  stats: Stats;
};
export type Aptitudes = { ap: number; mp: number; critical: number; resistance: number };
export type Candidate = {
  item_id: number;
  rarity?: 'ordinary' | 'relic' | 'epic';
  blocked_slots?: number[];
  unique_group?: number | null;
  criteria?: unknown;
  option: {
    slot: number;
    required_level: number;
    kamas: number | null;
    shards?: number;
    rune_level?: number;
    sublimation?: 'none' | 'standard' | 'special';
    stats: Stats;
  };
};
export type Catalog = {
  version: string;
  candidates: Candidate[];
  equipment: { item_id: number; name: { es?: string }; gfx_id?: number }[];
};
export type Movement =
  | { kind: 'purchase'; id: string; occurred_at: number; item_id: number; quantity: number; kamas: number }
  | { kind: 'sale'; id: string; occurred_at: number; item_id: number; quantity: number; kamas: number; fee?: number | null; notice_id?: string | null }
  | { kind: 'sale_notice'; id: string; occurred_at: number; quantity: number; kamas: number }
  | { kind: 'set_purchase'; id: string; purchase_id: string; set_id: string; slot: string; quantity: number }
  | { kind: 'reconcile_sale'; id: string; sale_id: string; notice_id: string };
export type Trade = Extract<Movement, { kind: 'purchase' | 'sale' }>;
export type TradeCorrection = Pick<Trade, 'kamas' | 'quantity'>;
/** Wakfu characteristics of a piece, keyed as in scripts/prepare-solver-catalog.ts. Zero values are omitted. */
export type Characteristics = Partial<Record<
  | 'hp' | 'ap' | 'mp' | 'wp' | 'range' | 'critical' | 'block' | 'dodge' | 'tackle' | 'initiative' | 'willpower'
  | 'mastery_elemental' | 'mastery_fire' | 'mastery_water' | 'mastery_earth' | 'mastery_air'
  | 'mastery_melee' | 'mastery_distance' | 'mastery_critical' | 'mastery_rear' | 'mastery_berserk' | 'mastery_heal'
  | 'res_elemental' | 'res_fire' | 'res_water' | 'res_earth' | 'res_air' | 'res_critical' | 'res_rear'
  | 'armor_given' | 'armor_received' | 'wisdom' | 'prospecting', number>> & {
  /** Mastery spread over N elements the player picks. */
  random_masteries?: { value: number; elements: number }[];
  random_resistances?: { value: number; elements: number }[];
};
export type IndexItem = {
  item_id: number;
  gfx_id?: number;
  name: string;
  level: number;
  rarity: 'ordinary' | 'relic' | 'epic';
  /** Wakfu rarity 0–7: común, inusual, raro, mítico, legendario, reliquia, recuerdo, épico. */
  quality?: number;
  equipment_type_id?: number;
  slot_ids: number[];
  blocked_slots: number[];
  stats: Stats;
  characteristics?: Characteristics;
  /** Nation weapon or ring: needs a nation and a PvP rank. */
  nation?: boolean;
  /** Innate states or scaled effects Elioscope does not compute: its stats are a lower bound. */
  passives?: string[];
  /** True on special pieces in main slots that cannot hold shard sockets. */
  no_shards?: boolean;
};
export type SocketColor = 1 | 2 | 3 | 4;
export type SublimationItem = {
  id: number;
  name: string;
  gfx_id?: number;
  pattern: (1 | 2 | 3)[];
  epic?: boolean;
  relic?: boolean;
  level: number;
  state_id?: number;
  max_stack?: number;
};
export type ShardSocket = {
  color: SocketColor;
  shard?: number;
  level?: number;
};
export type PieceEnchantment = {
  sockets: ShardSocket[];
  sublimation?: number;
  specialSublimation?: number;
  /** Elements chosen in the game for «Dominio/Resistencia de N elementos» (0 fire, 1 water, 2 earth, 3 air). */
  masteryElements?: number[];
  resistanceElements?: number[];
};
export type CatalogIndex = {
  version: string;
  equipment_types?: Record<number, string>;
  items: IndexItem[];
  sublimations?: SublimationItem[];
};
export type ConsumedItem = { name: string; quantity: number; uses: number; icon?: string | null };
export type TurnPace = { seconds: number; turns: number };
export type DevotionEntry = { key: string; at: number; points: number };

export type DungeonEntry = {
  id: string;
  occurred_at: number;
  dungeon: string;
  stasis: number;
  duration_min: number;
  outcome: 'victory' | 'defeat';
  kamas_loot: number;
  notes: string;
  /** Saved on its own when the fight ended (absent on manual entries). */
  source?: 'auto' | 'manual';
  /** Identifies the fight so it is saved only once. */
  fight_key?: string;
  ended_at?: number;
  enemies?: { name: string; count: number; icon?: string | null }[];
  allies?: {
    name: string; damage: number; healing: number; classIcon?: string | null;
    xp?: number; levelsGained?: number; level?: number | null; xpToNext?: number | null; kills?: number;
    turnPace?: TurnPace;
  }[];
  loot?: { name: string; quantity: number; icon?: string | null }[];
  consumed?: ConsumedItem[];
  party?: string[];
  devotionPoints?: number;
  challenges?: { name: string; passed: boolean; turnOf?: string | null; spell?: string | null; allyTurn?: boolean }[];
  xp?: number;
  total_damage?: number;
  kills?: number;
  breach?: boolean;
  /** The dungeon badge was on screen (true), absent (false) or never read (undefined). */
  in_dungeon?: boolean;
  /** Stasis read from the badge, when its digit was readable. */
  seen_stasis?: number;
  /** The boss dropped the dungeon chest: proof of a dungeon, stronger than the badge. */
  seen_chest?: boolean;
  /** Recognised by its monsters (learned from an earlier chest), without a chest this time. */
  roster_match?: boolean;
};

/** What the Diario learned: which dungeon each monster belongs to, and the stasis used there. */
/** Items broken into Polvo / Esquirlas, read from the log. */
export type BreakEntry = {
  key: string;
  at: number;
  objects: number;
  items: { name: string; quantity: number; icon?: string | null }[];
};

export type JournalLearning = {
  enemies: Record<string, string>;
  stasis: Record<string, number>;
  /** Fights deleted from the Diario, so they are not saved again. */
  ignored?: string[];
  /** Levels told by the player (the log only states a level on level-up): level at `at`. */
  levels?: Record<string, { level: number; at: number }>;
  /**
   * Monsters of each dungeon, learned from fights that dropped its chest. Since update 1.93 the
   * chest has a per-account limit, so later runs may bring none: the monsters still tell the dungeon.
   */
  rosters?: Record<string, string[]>;
};
export type ProfessionItem = {
  id: number;
  name: string;
  gfx_id?: number;
  level: number;
  rarity: number;
  harvest?: [number, number];
};
export type ProfessionRecipe = {
  id: number;
  job_id: number;
  level: number;
  xp: number;
  upgrade: boolean;
  blueprint?: boolean;
  result_id: number;
  result_qty: number;
  ingredients: [number, number][];
};
export type ProfessionsIndex = {
  version: string;
  items: ProfessionItem[];
  recipes: ProfessionRecipe[];
};
export type MarketItem = {
  id: number;
  name: string;
  level: number;
};
export type MarketItemsIndex = {
  version: string;
  items: MarketItem[];
};
export type OcrWord = {
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
};
export type OcrLine = {
  text: string;
  words: OcrWord[];
};
/** A mark of the Mercadillo's «Encantamiento» column: colour 1 red, 2 green, 3 blue, 4 gold. */
export type OcrMark = { x: number; y: number; w: number; h: number; color: number; full: boolean };
export type OcrCapture = {
  width: number;
  height: number;
  lines: OcrLine[];
  marks?: OcrMark[];
};
export type Workspace = {
  inventoryTrades?: Record<string, boolean>;
  jobLevels?: Record<number, number>;
  /** Craft XP bonuses (guild, Booster, Turbo Craft potion, other %). */
  craftBonuses?: import('./professions-logic.ts').CraftBonuses;
  /** Job level ups from the log already added to `jobLevels` ("job|clock"), so none counts twice. */
  jobLevelUpsSeen?: string[];
  /** Unit prices the player set in Oficios (kamas), by item id. They win over Libro trades. */
  craftPrices?: Record<number, number>;
  /** Epoch ms timestamp when each manual price in `craftPrices` was entered. */
  craftPriceDates?: Record<number, number>;
  activeBuildId?: string;
  savedBuilds?: Record<string, BuildPlan>;
  /** The player's characters (see characters-logic.ts). The active one's progress is in the fields above. */
  characters?: import('./characters-logic.ts').Character[];
  activeCharacterId?: string;
  /** Job levels and inventory of «Sin personaje» while a character is open. */
  looseProgress?: import('./characters-logic.ts').Progress;
  /** Bank stock per account and server (`bankKey`). */
  banks?: Record<string, Record<number, number>>;
  inventoryScope?: import('./characters-logic.ts').InventoryScope;
  /** Character this build belongs to; none for «Otras builds». */
  characterId?: string;
  /** Deleted builds: their Libro purchases stay but the build is not listed again. */
  hiddenBuilds?: string[];
  ledgerScope?: { server: string; profile: string };
  title: string;
  level: number;
  ap: number;
  mp: number;
  critical: number;
  resistance: number;
  budget: number | null;
  aptitudes: Aptitudes;
  inventory: Record<number, number>;
  pins: Record<number, number>;
  excluded: number[];
  equipped?: Record<number, number>;
  savedProposal?: SetProposal;
  /** Class (Wakfu breed id) and detailed roles the set is meant for. */
  job?: number;
  roles?: PlayRole[];
  /** Character sex for the build card: 0 male, 1 female (Wakfu's own order). */
  sex?: 0 | 1;
  elements?: number[];
  deck?: import('./build-deck.ts').BuildDeck;
  /** Characteristic points per line id (see characteristics-logic.ts). */
  points?: Record<string, number>;
  /** Shards and sublimations per equipment slot (1–15). */
  enchantments?: Record<number, PieceEnchantment>;
  /** Free notes of the build (rotation, when to use it), up to 2000 characters. */
  notes?: string;
  /** Local change history for this build (initial OCR baseline → upgrades). */
  history?: import('./build-history-logic.ts').BuildSnapshot[];
  records: Movement[];
  journal: DungeonEntry[];
  journalLearning?: JournalLearning;
  breaks?: BreakEntry[];
  devotion?: DevotionEntry[];
  catalog: Catalog | null;
};

export type BuildPlan = Pick<Workspace, 'title' | 'characterId' | 'level' | 'ap' | 'mp' | 'critical' | 'resistance' | 'budget' | 'aptitudes' | 'pins' | 'excluded' | 'equipped' | 'savedProposal' | 'job' | 'roles' | 'sex' | 'elements' | 'deck' | 'points' | 'enchantments' | 'history' | 'notes'>;

/** What a set does in a group. */
export const playRoles = ['dmg_melee', 'dmg_distance', 'tank', 'support', 'heal', 'placement'] as const;
export type PlayRole = typeof playRoles[number];
export const playRoleNames: Record<PlayRole, string> = {
  dmg_melee: 'Daño melé', dmg_distance: 'Daño distancia', tank: 'Tanque',
  support: 'Apoyo', heal: 'Curación', placement: 'Posicionamiento',
};
/** Game characteristic icon for each role (Wakassets `characteristics/<code>.png`). */
export const playRoleIcons: Record<PlayRole, string> = {
  dmg_melee: 'MELEE_DMG', dmg_distance: 'RANGED_DMG', tank: 'RES_IN_PERCENT',
  support: 'WP', heal: 'HEAL_IN_PERCENT', placement: 'MP',
};
export const legacyBuildId = 'current-build';

export const slotNames: Record<number, string> = {
  1: 'Arma principal', 2: 'Segunda mano', 3: 'Anillo izquierdo', 4: 'Anillo derecho',
  5: 'Botas', 6: 'Amuleto', 7: 'Capa', 8: 'Cinturón', 9: 'Casco', 10: 'Coraza',
  11: 'Hombreras', 12: 'Accesorio', 13: 'Mascota', 14: 'Montura', 15: 'Traje',
};

const sample = [
  { id: 9257, name: 'Amuleto de Jalató Real', slot: 6, level: 15, ap: 1, critical: 2, res: 0 },
  { id: 9495, name: 'Capa de Jalató Real', slot: 7, level: 17, ap: 1, critical: 2, res: 5 },
  { id: 9483, name: 'Casco de Jalató Real', slot: 9, level: 15, ap: 0, critical: 0, res: 5 },
  { id: 9489, name: 'Botas de Jalató Real', slot: 5, level: 13, ap: 0, critical: 0, res: 5 },
  { id: 9392, name: 'Hombreras de Jalató Real', slot: 11, level: 13, ap: 0, critical: 2, res: 0 },
  { id: 9507, name: 'Coraza de Jalató Real', slot: 10, level: 12, ap: 0, critical: 0, res: 0 },
];

// Statistics from the 1.94.3.65 snapshot. These sample pieces use simulated condition review.
export const exampleCatalog: Catalog = {
  version: '1.94.3.65',
  equipment: sample.map(item => ({ item_id: item.id, name: { es: item.name } })),
  candidates: sample.map(item => ({
    item_id: item.id,
    rarity: 'ordinary', blocked_slots: [], unique_group: null, criteria: null,
    option: {
      slot: item.slot, required_level: item.level, kamas: null,
      shards: 0, rune_level: 0, sublimation: 'none',
      stats: { ap: item.ap, mp: 0, critical: item.critical, resistance: Array(4).fill(item.res) },
    },
  })),
};

export const initialAptitudes: Aptitudes = { ap: 0, mp: 0, critical: 0, resistance: 0 };

export const initialWorkspace: Workspace = {
  title: 'Mi conjunto', level: 20, ap: 8, mp: 3, critical: 0, resistance: 3, budget: null,
  aptitudes: { ...initialAptitudes },
  inventory: {}, pins: {}, excluded: [], records: [], journal: [], catalog: null,
};

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('elioscope-builder', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('workspace');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function readWorkspace(): Promise<Workspace | undefined> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction('workspace').objectStore('workspace').get('current');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function changeWorkspace(change: (stored: unknown) => Workspace): Promise<Workspace> {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('workspace', 'readwrite');
      const store = transaction.objectStore('workspace');
      const read = store.get('current');
      transaction.onabort = () => reject(transaction.error);
      read.onsuccess = () => {
        try {
          const value = change(read.result);
          store.put(value, 'current');
          transaction.oncomplete = () => resolve(value);
        } catch (error) {
          reject(error);
          transaction.abort();
        }
      };
    });
  } finally {
    db.close();
  }
}

export type BuildResult = {
  status: 'optimal' | 'infeasible' | 'limit_reached' | 'pending_quote';
  build: null | {
    items: { item_id: number; slot: number; source: 'owned' | 'market' | 'pending_quote' }[];
    stats: Stats; known_kamas: number; budget_verified: boolean;
  };
  assessments: { metric: string; requested_target: number; effective_target: number; adjusted: boolean }[];
  condition_failure?: { item_id: number } | null;
};

import type { CombatEngine } from './combat-logic.ts';

type Engine = CombatEngine & {
  default: () => Promise<unknown>;
  solveInventoryBuild: (input: string) => string;
  summarizeMarketLedger: (input: string) => string;
  parseMarketSaleNotices: (log: Uint8Array, end_day_midnight_utc: bigint) => string;
  planCraft: (input: string) => string;
};

const ASSET_BASE = (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, '');

let engine: Promise<Engine> | undefined;
export function loadEngine() {
  engine ??= (async () => {
    const url = `${ASSET_BASE}/engine/elioscope_core.js`;
    const module = await import(/* webpackIgnore: true */ url) as Engine;
    await module.default();
    return module;
  })().catch(error => {
    engine = undefined;
    throw error;
  });
  return engine;
}

let catalogIndexPromise: Promise<CatalogIndex> | undefined;
export function loadCatalogIndex() {
  catalogIndexPromise ??= fetch(`${ASSET_BASE}/engine/catalog-index.json`)
    .then(async response => {
      if (!response.ok) throw new Error('Índice del catálogo local no disponible.');
      return await response.json() as CatalogIndex;
    })
    .catch(error => {
      catalogIndexPromise = undefined;
      throw error;
    });
  return catalogIndexPromise;
}

let professionsIndexPromise: Promise<ProfessionsIndex> | undefined;
export function loadProfessionsIndex() {
  professionsIndexPromise ??= fetch(`${ASSET_BASE}/engine/professions-index.json`)
    .then(async response => {
      if (!response.ok) throw new Error('Índice local de oficios y recetas no disponible.');
      return await response.json() as ProfessionsIndex;
    })
    .catch(error => {
      professionsIndexPromise = undefined;
      throw error;
    });
  return professionsIndexPromise;
}

let marketItemsPromise: Promise<MarketItemsIndex> | undefined;
export function loadMarketItems() {
  marketItemsPromise ??= fetch(`${ASSET_BASE}/engine/market-items.json`)
    .then(async response => {
      if (!response.ok) throw new Error('Catálogo local de artículos comerciables no disponible.');
      return await response.json() as MarketItemsIndex;
    })
    .catch(error => {
      marketItemsPromise = undefined;
      throw error;
    });
  return marketItemsPromise;
}
