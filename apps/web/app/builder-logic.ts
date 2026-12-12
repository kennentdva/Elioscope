import { aptitudesFromPoints, characteristicLines, clampPoints } from './characteristics-logic.ts';
import { normalizeCraftBonuses } from './professions-logic.ts';
import { normalizeBanks, normalizeCharacters, normalizeInventoryScope, normalizeProgress } from './characters-logic.ts';
import { normalizeEnchantments } from './enchantments-logic.ts';
import { normalizeBuildHistory } from './build-history-logic.ts';
import {
  initialAptitudes,
  initialWorkspace,
  exampleCatalog,
  legacyBuildId,
  playRoles,
  slotNames,
  type Aptitudes,
  type BuildPlan,
  type BuildResult,
  type Candidate,
  type Catalog,
  type CatalogIndex,
  type Characteristics,
  type BreakEntry,
  type DevotionEntry,
  type DungeonEntry,
  type IndexItem,
  type Movement,
  type SetProposal,
  type Stats,
  type Trade,
  type TradeCorrection,
  type Workspace,
  type JournalLearning,
} from './builder-data.ts';
import type { PieceEnchantment } from './builder-data.ts';
import { normalizeBuildDeck, normalizeBuildElements } from './build-deck.ts';

const numberFormat = new Intl.NumberFormat('es-CO');
const DAY_MS = 86_400_000;
const MAJOR_LEVELS = [25, 75, 125, 175] as const;
const baseBuildStats: Stats = { ap: 6, mp: 3, critical: 0, resistance: [0, 0, 0, 0] };
export const fmt = (value: number) => numberFormat.format(value);
export const currency = (value: number) => `${fmt(value)} K`;

export function aptitudeLimitWarnings(level: number, aptitudes: Aptitudes): string[] {
  const warnings: string[] = [];
  const majorPoints = MAJOR_LEVELS.filter(milestone => level >= milestone).length;
  const maxAp = Math.min(1, majorPoints);
  const maxMp = Math.min(1, majorPoints);
  if (aptitudes.ap > maxAp) {
    warnings.push(`PA en aptitudes (+${aptitudes.ap}) supera el máximo del nivel ${level} (+${maxAp}).`);
  }
  if (aptitudes.mp > maxMp) {
    warnings.push(`PM en aptitudes (+${aptitudes.mp}) supera el máximo del nivel ${level} (+${maxMp}).`);
  }
  if (aptitudes.ap <= 1 && aptitudes.mp <= 1 && aptitudes.ap + aptitudes.mp > majorPoints) {
    warnings.push(`PA + PM en aptitudes requiere ${aptitudes.ap + aptitudes.mp} puntos mayores y el nivel ${level} dispone de ${majorPoints}.`);
  }
  const intPoints = Math.max(0, Math.floor((level + 2) / 4));
  const maxResistance = Math.min(10, intPoints) * 10;
  if (aptitudes.resistance > maxResistance) {
    warnings.push(`Resistencia plana en aptitudes (+${aptitudes.resistance}) supera el máximo del nivel ${level} (+${maxResistance}).`);
  }
  const chancePoints = Math.max(0, Math.floor((level - 1) / 4));
  const maxCritical = Math.min(20, chancePoints);
  if (aptitudes.critical > maxCritical) {
    warnings.push(`Crítico en aptitudes (+${aptitudes.critical}%) supera el máximo del nivel ${level} (+${maxCritical}%).`);
  }
  return warnings;
}

export function findShiftedSaleNotices(
  existing: Movement[],
  incoming: Movement[],
  maxDaysApart = 2,
): {
  existing: Extract<Movement, { kind: 'sale_notice' }>;
  incoming: Extract<Movement, { kind: 'sale_notice' }>;
}[] {
  const existingNotices = existing.filter(
    (record): record is Extract<Movement, { kind: 'sale_notice' }> => record.kind === 'sale_notice',
  );
  const existingIds = new Set(existingNotices.map(record => record.id));
  const maxOffset = maxDaysApart * DAY_MS;
  const matches: {
    existing: Extract<Movement, { kind: 'sale_notice' }>;
    incoming: Extract<Movement, { kind: 'sale_notice' }>;
  }[] = [];

  for (const notice of incoming) {
    if (notice.kind !== 'sale_notice' || existingIds.has(notice.id)) continue;
    const conflict = existingNotices.find(saved => {
      if (saved.quantity !== notice.quantity || saved.kamas !== notice.kamas) return false;
      const delta = Math.abs(saved.occurred_at - notice.occurred_at);
      return delta > 0 && delta <= maxOffset && delta % DAY_MS === 0;
    });
    if (conflict) matches.push({ existing: conflict, incoming: notice });
  }
  return matches;
}

export function suggestMarketKamas(line: string): string {
  const markers = [...line.matchAll(/\bkamas?\b|§/gi)];
  if (markers.length !== 1) return '';

  const prefix = line.slice(0, markers[0].index).trimEnd();
  const raw = prefix.match(/(?:^|[^\p{L}\p{N}.,+−\-])([+−\-]?\d[\d., \u00a0\u202f]*)$/u)?.[1];
  if (!raw || !/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)$/.test(raw)) return '';
  const value = Number(raw.replace(/[. \u00a0\u202f]/g, ''));
  return Number.isSafeInteger(value) && value > 0 ? String(value) : '';
}

export function formatCount(count: number, singular: string, plural: string): string {
  return `${fmt(count)} ${count === 1 ? singular : plural}`;
}

export function formatAdjustment(assessment: BuildResult['assessments'][number]): string {
  const from = fmt(assessment.requested_target);
  const to = fmt(assessment.effective_target);
  switch (assessment.metric) {
    case 'ap':
      return `Meta ajustada de ${from} a ${to} PA.`;
    case 'mp':
      return `Meta ajustada de ${from} a ${to} PM.`;
    case 'critical':
      return `Meta ajustada de ${from}% a ${to}% de crítico.`;
    case 'all_resistances':
      return `Meta ajustada de ${from}% a ${to}% de resistencia.`;
    default:
      return `Meta ajustada de ${from} a ${to}.`;
  }
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeAptitudes(raw: unknown): Aptitudes {
  const source = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    ap: clampInt(source.ap, initialAptitudes.ap, 0, 10),
    mp: clampInt(source.mp, initialAptitudes.mp, 0, 10),
    critical: clampInt(source.critical, initialAptitudes.critical, 0, 100),
    resistance: clampInt(source.resistance, initialAptitudes.resistance, 0, 500),
  };
}

function validSlotItem(slot: number, item: unknown): item is number {
  return Object.hasOwn(slotNames, slot) && typeof item === 'number'
    && Number.isSafeInteger(item) && item > 0 && item <= 0xffffffff;
}

function normalizeSetProposal(raw: unknown): SetProposal | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const value = raw as SetProposal;
  if (typeof value.catalogVersion !== 'string' || typeof value.sample !== 'boolean'
      || !Number.isSafeInteger(value.level) || value.level < 1
      || !Array.isArray(value.items) || !value.stats || !Array.isArray(value.stats.resistance)
      || value.stats.resistance.length !== 4
      || ![value.stats.ap, value.stats.mp, value.stats.critical, ...value.stats.resistance].every(Number.isSafeInteger)
      || !value.items.every(item => item && validSlotItem(item.slot, item.item_id))
      || new Set(value.items.map(item => item.slot)).size !== value.items.length) return undefined;
  return {
    catalogVersion: value.catalogVersion,
    sample: value.sample,
    level: value.level,
    items: value.items.map(({ item_id, slot }) => ({ item_id, slot })),
    stats: { ap: value.stats.ap, mp: value.stats.mp, critical: value.stats.critical, resistance: [...value.stats.resistance] },
  };
}

function normalizeBuildPlan(data: Record<string, unknown>): BuildPlan {
  const budget = typeof data.budget === 'number' && Number.isInteger(data.budget) && data.budget >= 0
    ? Math.min(999_999_999_999, data.budget)
    : null;
  const pins = data.pins && typeof data.pins === 'object'
    ? Object.fromEntries(Object.entries(data.pins).filter(([slot, item]) => String(Number(slot)) === slot && validSlotItem(Number(slot), item)))
    : {};
  const excluded = Array.isArray(data.excluded)
    ? data.excluded.filter((id): id is number => Number.isSafeInteger(id) && id > 0)
    : [];
  const level = clampInt(data.level, initialWorkspace.level, 1, 999);
  const job = Number.isInteger(data.job) && (data.job as number) > 0 && (data.job as number) < 100 ? data.job as number : undefined;
  const rawAptitudes = normalizeAptitudes(data.aptitudes);
  const points = normalizePoints(data.points, rawAptitudes);
  const aptitudes = data.points && typeof data.points === 'object'
    ? aptitudesFromPoints(clampPoints(points, level))
    : rawAptitudes;
  return {
    title: typeof data.title === 'string' ? data.title.slice(0, 60) : initialWorkspace.title,
    ...(typeof data.notes === 'string' && data.notes.trim() ? { notes: data.notes.slice(0, 2000) } : {}),
    ...(typeof data.characterId === 'string' && data.characterId ? { characterId: data.characterId.slice(0, 40) } : {}),
    level,
    ap: clampInt(data.ap, initialWorkspace.ap, 0, 99),
    mp: clampInt(data.mp, initialWorkspace.mp, 0, 99),
    critical: clampInt(data.critical, initialWorkspace.critical, 0, 100),
    resistance: clampInt(data.resistance, initialWorkspace.resistance, 0, 90),
    budget,
    aptitudes,
    pins,
    excluded,
    equipped: data.equipped && typeof data.equipped === 'object'
      ? Object.fromEntries(Object.entries(data.equipped).filter(([slot, item]) => String(Number(slot)) === slot && validSlotItem(Number(slot), item)))
      : {},
    savedProposal: normalizeSetProposal(data.savedProposal),
    job,
    ...(Array.isArray(data.roles) ? { roles: playRoles.filter(role => (data.roles as unknown[]).includes(role)) } : {}),
    ...(data.sex === 0 || data.sex === 1 ? { sex: data.sex } : {}),
    deck: normalizeBuildDeck(data.deck, job),
    elements: normalizeBuildElements(data.elements),
    points,
    enchantments: normalizeEnchantments(data.enchantments),
    ...(normalizeBuildHistory(data.history) ? { history: normalizeBuildHistory(data.history) } : {}),
  };
}

/** Known lines with whole positive points; older sets only had the four aptitudes, turned into points here. */
function normalizePoints(raw: unknown, aptitudes: Aptitudes): Record<string, number> {
  if (raw && typeof raw === 'object') {
    const known = new Set(characteristicLines.map(line => line.id));
    return Object.fromEntries(Object.entries(raw).filter(([id, n]) => known.has(id) && Number.isInteger(n) && (n as number) > 0 && (n as number) <= 250)) as Record<string, number>;
  }
  const points: Record<string, number> = {};
  if (aptitudes.ap > 0) points.major_ap = 1;
  if (aptitudes.mp > 0) points.major_mp = 1;
  if (aptitudes.critical > 0) points.luck_crit = Math.min(20, aptitudes.critical);
  if (aptitudes.resistance > 0) points.int_res = Math.min(10, Math.round(aptitudes.resistance / 10));
  return points;
}

export function normalizeWorkspace(raw: unknown): Workspace {
  const data = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  const inventory = data.inventory && typeof data.inventory === 'object' ? data.inventory as Record<number, number> : {};
  const records = Array.isArray(data.records) ? data.records as Movement[] : [];
  const journal = Array.isArray(data.journal)
    ? data.journal.filter((entry): entry is DungeonEntry =>
      Boolean(entry && typeof entry === 'object'
        && typeof (entry as DungeonEntry).id === 'string'
        && typeof (entry as DungeonEntry).dungeon === 'string'
        && Number.isSafeInteger((entry as DungeonEntry).stasis)))
    : [];
  const catalog = data.catalog && typeof data.catalog === 'object' ? data.catalog as Catalog : null;
  const savedBuilds = data.savedBuilds && typeof data.savedBuilds === 'object'
    ? Object.fromEntries(Object.entries(data.savedBuilds).filter(([, plan]) => plan && typeof plan === 'object')
      .map(([id, plan]) => [id, normalizeBuildPlan(plan as Record<string, unknown>)]))
    : undefined;
  const jobLevels = data.jobLevels && typeof data.jobLevels === 'object'
    ? Object.fromEntries(
      Object.entries(data.jobLevels)
        .filter(([id, level]) => /^\d+$/.test(id) && typeof level === 'number' && Number.isInteger(level) && level >= 0)
        .map(([id, level]) => [Number(id), Math.min(245, level as number)]),
    )
    : undefined;
  return {
    ...normalizeBuildPlan(data),
    inventoryTrades: data.inventoryTrades && typeof data.inventoryTrades === 'object'
      ? Object.fromEntries(Object.entries(data.inventoryTrades).filter(([, affectsInventory]) => typeof affectsInventory === 'boolean'))
      : undefined,
    jobLevels,
    craftBonuses: normalizeCraftBonuses(data.craftBonuses),
    jobLevelUpsSeen: Array.isArray(data.jobLevelUpsSeen)
      ? data.jobLevelUpsSeen.filter((key): key is string => typeof key === 'string').slice(-50)
      : undefined,
    craftPrices: data.craftPrices && typeof data.craftPrices === 'object'
      ? Object.fromEntries(Object.entries(data.craftPrices)
        .filter(([id, kamas]) => Number.isSafeInteger(Number(id)) && Number.isFinite(kamas) && (kamas as number) > 0)
        .slice(0, 5000)) as Record<number, number>
      : undefined,
    craftPriceDates: data.craftPriceDates && typeof data.craftPriceDates === 'object'
      ? Object.fromEntries(Object.entries(data.craftPriceDates)
        .filter(([id, at]) => Number.isSafeInteger(Number(id)) && Number.isFinite(at) && (at as number) > 0)
        .slice(0, 5000)) as Record<number, number>
      : undefined,
    activeBuildId: typeof data.activeBuildId === 'string' ? data.activeBuildId : undefined,
    savedBuilds,
    characters: normalizeCharacters(data.characters),
    activeCharacterId: typeof data.activeCharacterId === 'string' && normalizeCharacters(data.characters)?.some(c => c.id === data.activeCharacterId)
      ? data.activeCharacterId : undefined,
    looseProgress: normalizeProgress(data.looseProgress),
    banks: normalizeBanks(data.banks),
    inventoryScope: normalizeInventoryScope(data.inventoryScope),
    hiddenBuilds: Array.isArray(data.hiddenBuilds)
      ? data.hiddenBuilds.filter((id): id is string => typeof id === 'string').slice(-500)
      : undefined,
    ledgerScope: validLedgerScope(data.ledgerScope) ? data.ledgerScope : undefined,
    inventory,
    records,
    journal,
    journalLearning: normalizeJournalLearning(data.journalLearning),
    breaks: Array.isArray(data.breaks)
      ? (data.breaks as BreakEntry[]).filter(entry => entry && typeof entry.key === 'string' && Number.isFinite(entry.at) && Array.isArray(entry.items)).slice(0, 3000)
      : undefined,
    devotion: Array.isArray(data.devotion)
      ? (data.devotion as DevotionEntry[]).filter(entry => entry && typeof entry.key === 'string' && Number.isFinite(entry.at) && Number.isSafeInteger(entry.points) && entry.points > 0).slice(0, 3000)
      : undefined,
    catalog,
  };
}

function normalizeJournalLearning(raw: unknown): JournalLearning | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const source = raw as Record<string, unknown>;
  const enemies = source.enemies && typeof source.enemies === 'object'
    ? Object.fromEntries(Object.entries(source.enemies).filter(([, name]) => typeof name === 'string' && name.trim()))
    : {};
  const stasis = source.stasis && typeof source.stasis === 'object'
    ? Object.fromEntries(Object.entries(source.stasis).filter(([, level]) => Number.isInteger(level) && (level as number) >= 1 && (level as number) <= 10))
    : {};
  const ignored = Array.isArray(source.ignored)
    ? source.ignored.filter((key): key is string => typeof key === 'string').slice(-3000)
    : [];
  const levels = source.levels && typeof source.levels === 'object'
    ? Object.fromEntries(Object.entries(source.levels).filter(([, value]) => {
      const v = value as { level?: unknown; at?: unknown };
      return Number.isInteger(v?.level) && (v.level as number) >= 1 && (v.level as number) <= 300 && Number.isFinite(v?.at);
    }))
    : undefined;
  // Dungeon monsters learned from boss chests; dropping them would forget every dungeon on reload.
  const rosters = source.rosters && typeof source.rosters === 'object'
    ? Object.fromEntries(Object.entries(source.rosters)
      .filter(([dungeon, names]) => dungeon.trim() && Array.isArray(names))
      .map(([dungeon, names]) => [dungeon, (names as unknown[]).filter((name): name is string => typeof name === 'string').slice(-40)]))
    : undefined;
  return {
    enemies: enemies as Record<string, string>, stasis: stasis as Record<string, number>, ignored,
    ...(levels ? { levels: levels as JournalLearning['levels'] } : {}),
    ...(rosters ? { rosters } : {}),
  };
}

export function listBuilds(workspace: Workspace) {
  const current = workspace.activeBuildId ?? legacyBuildId;
  const builds = new Map(Object.entries(workspace.savedBuilds ?? {}).map(([id, plan]) => [id, plan.title]));
  builds.set(current, workspace.title);
  const hidden = new Set(workspace.hiddenBuilds ?? []);
  for (const record of workspace.records) {
    if (record.kind === 'set_purchase' && !builds.has(record.set_id) && !hidden.has(record.set_id)) builds.set(record.set_id, record.set_id);
  }
  return [...builds].map(([id, title]) => ({ id, title: title.trim() || 'Conjunto sin nombre' }));
}

/**
 * Deletes a build. If it is the open one, the next build opens instead; the last build cannot
 * go (there is always one to work on). Libro purchases keep their records; the build only
 * stops being listed. Returns null when it cannot be deleted.
 */
export function deleteBuild(workspace: Workspace, id: string): Workspace | null {
  const active = workspace.activeBuildId ?? legacyBuildId;
  const hiddenBuilds = [...new Set([...(workspace.hiddenBuilds ?? []), id])].slice(-500);
  if (id !== active) {
    if (!workspace.savedBuilds || !Object.hasOwn(workspace.savedBuilds, id)) return null;
    const savedBuilds = { ...workspace.savedBuilds };
    delete savedBuilds[id];
    return { ...workspace, savedBuilds, hiddenBuilds };
  }
  const next = Object.keys(workspace.savedBuilds ?? {})[0];
  if (!next) return null;
  const savedBuilds = { ...workspace.savedBuilds };
  const plan = savedBuilds[next];
  delete savedBuilds[next];
  return { ...workspace, ...plan, ...planOnlyFields(plan), activeBuildId: next, savedBuilds, hiddenBuilds };
}

/**
 * Fields a plan may leave out (`normalizeBuildPlan` only writes them when set): spread on their
 * own, the open build would keep the previous build's character, sex and history.
 */
function planOnlyFields(plan: BuildPlan): Pick<BuildPlan, 'roles' | 'characterId' | 'sex' | 'history' | 'notes'> {
  return { roles: plan.roles, characterId: plan.characterId, sex: plan.sex, history: plan.history, notes: plan.notes };
}

export function openBuild(workspace: Workspace, id: string, newTitle?: string): Workspace {
  const active = workspace.activeBuildId ?? legacyBuildId;
  if (active === id) return workspace;
  const savedBuilds = { ...workspace.savedBuilds, [active]: normalizeBuildPlan(workspace) };
  // A new build starts for the character being played; an existing one keeps its own owner.
  const plan = Object.hasOwn(savedBuilds, id)
    ? savedBuilds[id]
    : normalizeBuildPlan({ title: newTitle ?? id, level: workspace.level, characterId: workspace.characterId });
  delete savedBuilds[id];
  return {
    ...workspace,
    ...plan,
    ...planOnlyFields(plan),
    activeBuildId: id,
    savedBuilds,
  };
}

export function parseCatalog(text: string): Catalog {
  if (text.length > 10_000_000) throw new Error('El catálogo supera 10 MB.');
  const data = JSON.parse(text) as Catalog;
  if (
    !data || typeof data !== 'object'
    || typeof data.version !== 'string'
    || !/^\d+(?:\.\d+){1,3}$/.test(data.version)
    || !Array.isArray(data.equipment)
    || !Array.isArray(data.candidates)
    || !data.candidates.length
    || data.equipment.some(item =>
      !Number.isSafeInteger(item?.item_id)
      || !item.name
      || (item.name.es !== undefined && typeof item.name.es !== 'string'))
    || data.candidates.some(item =>
      !Number.isSafeInteger(item?.item_id)
      || !slotNames[item.option?.slot]
      || !Number.isSafeInteger(item.option.required_level)
      || !item.option.stats
      || !Array.isArray(item.option.stats.resistance)
      || item.option.stats.resistance.length !== 4)
  ) {
    throw new Error('Selecciona un catálogo del solver con candidatos revisados.');
  }
  return data;
}

export function saveSetProposal(workspace: Workspace, catalog: Catalog, build: NonNullable<BuildResult['build']>): Workspace {
  const savedProposal = normalizeSetProposal({
    catalogVersion: catalog.version,
    sample: !workspace.catalog,
    level: workspace.level,
    items: build.items,
    stats: build.stats,
  });
  if (!savedProposal) throw new Error('La propuesta contiene piezas o estadísticas inválidas.');
  return { ...workspace, savedProposal };
}

export type SetEquipmentRow = {
  id: number; slot: number; name: string; level: number; stats: Stats; reviewed: boolean; publicItem?: IndexItem;
  characteristics?: Characteristics;
  equipmentTypeId?: number;
  /** Wakfu rarity 0–7 when the index knows it. */
  quality?: number;
};

export function listSetEquipment(catalog: Catalog | null, index: CatalogIndex | null, level: number, slot: number, query: string): SetEquipmentRow[] {
  const key = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');
  const needle = key(query.trim());
  const rows: SetEquipmentRow[] = [];
  const names = new Map(catalog?.equipment.map(item => [item.item_id, item.name.es]));
  const indexed = new Map(index?.items.map(item => [item.item_id, item]));
  const reviewed = new Set<string>();
  // The search also reads the game type («Arco (Dos manos)»), and «2 manos» / «1 mano» as players write them.
  const typeText = (typeId?: number) => {
    const name = typeId === undefined ? '' : index?.equipment_types?.[typeId] ?? '';
    return key(`${name} ${/Dos manos/.test(name) ? '2 manos arma a 2 manos dos manos' : /Una mano/.test(name) ? '1 mano arma a 1 mano una mano' : ''}`);
  };
  const matches = (id: number, position: number, name: string, typeId?: number) =>
    (!slot || slot === position) && (!needle || key(name).includes(needle) || String(id) === needle || typeText(typeId).includes(needle));

  for (const candidate of catalog?.candidates ?? []) {
    const { item_id: id, option } = candidate;
    const name = names.get(id) ?? `Objeto ${id}`;
    reviewed.add(`${id}:${option.slot}`);
    if (matches(id, option.slot, name, indexed.get(id)?.equipment_type_id)) {
      const info = indexed.get(id);
      rows.push({ id, slot: option.slot, name, level: option.required_level, stats: option.stats, reviewed: true,
        quality: info?.quality, characteristics: info?.characteristics, equipmentTypeId: info?.equipment_type_id });
    }
  }
  for (const item of index?.items ?? []) {
    for (const position of item.slot_ids) {
      if (!reviewed.has(`${item.item_id}:${position}`) && matches(item.item_id, position, item.name, item.equipment_type_id)) {
        rows.push({ id: item.item_id, slot: position, name: item.name, level: item.level, stats: item.stats, reviewed: false,
          publicItem: item, quality: item.quality, characteristics: item.characteristics, equipmentTypeId: item.equipment_type_id });
      }
    }
  }
  return rows.sort((left, right) => Number(left.level > level) - Number(right.level > level)
    || Math.abs(level - left.level) - Math.abs(level - right.level)
    || left.name.localeCompare(right.name, 'es') || left.id - right.id || left.slot - right.slot);
}

export const equipmentStatFilters = [
  ['any', 'Cualquier estadística'], ['ap', 'PA'], ['mp', 'PM'], ['wp', 'PW'], ['range', 'Alcance'],
  ['hp', 'PdV'], ['critical', 'Golpe crítico'], ['block', 'Anticipación'], ['resistance', 'Resistencia elemental'],
  ['mastery_elemental', 'Dominio elemental'], ['mastery_melee', 'Dominio de melé'], ['mastery_distance', 'Dominio distancia'],
  ['mastery_critical', 'Dominio crítico'], ['mastery_rear', 'Dominio espalda'], ['mastery_berserk', 'Dominio berserker'],
  ['mastery_heal', 'Dominio cura'], ['dodge', 'Esquiva'], ['tackle', 'Placaje'], ['willpower', 'Voluntad'],
] as const;

export type EquipmentFilters = {
  minLevel: number | null;
  maxLevel: number | null;
  /** Wakfu rarities 0–7 to keep; empty keeps all. */
  qualities: number[];
  typeId?: number;
  /** Several game types at once, e.g. every «(Dos manos)» weapon for «Arma a 2 manos». */
  typeIds?: number[];
  /** Masteries the player doesn't want: pieces that add any of them are left out. */
  exclude?: ExcludableMastery[];
  /** Keep only pieces that add this statistic. */
  stat: typeof equipmentStatFilters[number][0];
};

export const excludableMasteries = [
  ['mastery_melee', 'Melé', 'MELEE_DMG'], ['mastery_distance', 'Distancia', 'RANGED_DMG'], ['mastery_berserk', 'Berserker', 'BERSERK_DMG'],
  ['mastery_rear', 'Espalda', 'BACKSTAB_BONUS'], ['mastery_critical', 'Crítico', 'CRITICAL_BONUS'], ['mastery_heal', 'Cura', 'HEAL_IN_PERCENT'],
] as const;
export type ExcludableMastery = typeof excludableMasteries[number][0];

/**
 * How much of a statistic a piece adds; for elemental mastery, the best single element.
 * Resistance counts all four elements together: «+50 in 3 elements» (150) is worth more than
 * «+50 in 1 element» (50), because defence needs every element, unlike damage.
 */
export function equipmentStatValue(row: SetEquipmentRow, stat: typeof equipmentStatFilters[number][0]): number {
  const c = row.characteristics;
  if (stat === 'any') return 0;
  if (stat === 'ap' || stat === 'mp' || stat === 'critical') return row.stats[stat];
  if (stat === 'resistance') return row.stats.resistance.reduce((sum, value) => sum + value, 0)
    + (c?.random_resistances ?? []).reduce((sum, entry) => sum + entry.value * entry.elements, 0);
  if (stat === 'mastery_elemental') {
    const fixed = (c?.mastery_elemental ?? 0) + Math.max(c?.mastery_fire ?? 0, c?.mastery_water ?? 0, c?.mastery_earth ?? 0, c?.mastery_air ?? 0);
    return fixed + Math.max(0, ...(c?.random_masteries ?? []).map(entry => entry.value));
  }
  return (c?.[stat] as number | undefined) ?? 0;
}

export function sortByStat(rows: SetEquipmentRow[], stat: typeof equipmentStatFilters[number][0]): SetEquipmentRow[] {
  return [...rows].sort((a, b) => equipmentStatValue(b, stat) - equipmentStatValue(a, stat) || b.level - a.level);
}

export const noEquipmentFilters: EquipmentFilters = { minLevel: null, maxLevel: null, qualities: [], stat: 'any' };

/**
 * Type filter options. Main-hand weapons collapse into «Arma a 1 mano» and «Arma a 2 manos»
 * (individual weapon kinds like Hacha, Bastón or Pala are noise when building), while off-hand
 * keeps its meaningful subtypes («Escudo», «Daga»). Types without any of `present` are left out.
 */
export function equipmentTypeGroups(types: Record<number, string>, present: Set<number>): { key: string; label: string; ids: number[]; group?: string }[] {
  const families: [string, RegExp, string, boolean][] = [
    ['Arma a 1 mano', /\s*\(Una mano\)$/, 'Arma a 1 mano', false],
    ['Arma a 2 manos', /\s*\(Dos manos\)$/, 'Arma a 2 manos', false],
    ['Segunda mano', /\s*\(Segunda mano\)$/, 'Toda la segunda mano', true],
  ];
  const entries = Object.entries(types).map(([id, name]) => [Number(id), name] as const).filter(([id]) => present.has(id));
  const out: { key: string; label: string; ids: number[]; group?: string }[] = [];
  for (const [group, pattern, all, keepMembers] of families) {
    const members = entries.filter(([, name]) => pattern.test(name))
      .map(([id, name]) => ({ key: String(id), label: name.replace(pattern, ''), ids: [id], group }))
      .sort((a, b) => a.label.localeCompare(b.label, 'es'));
    if (!members.length) continue;
    const allIds = members.flatMap(member => member.ids).sort((a, b) => a - b);
    if (keepMembers) {
      out.push({ key: `g:${group}`, label: all, ids: allIds, group }, ...members);
    } else {
      out.push({ key: `g:${group}`, label: all, ids: allIds });
    }
  }
  const familyNames = new Set(families.map(([label]) => label));
  const grouped = new Set(out.flatMap(option => option.ids));
  out.push(...entries.filter(([id, name]) => !grouped.has(id) && !familyNames.has(name))
    .map(([id, name]) => ({ key: String(id), label: name, ids: [id] }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es')));
  return out;
}

export function filterSetEquipment(rows: SetEquipmentRow[], filters: EquipmentFilters): SetEquipmentRow[] {
  const { stat } = filters;
  return rows.filter(row => (filters.minLevel === null || row.level >= filters.minLevel)
    && (filters.maxLevel === null || row.level <= filters.maxLevel)
    && (!filters.qualities.length || (row.quality !== undefined && filters.qualities.includes(row.quality)))
    && (filters.typeId === undefined || row.equipmentTypeId === filters.typeId)
    && (!filters.typeIds || (row.equipmentTypeId !== undefined && filters.typeIds.includes(row.equipmentTypeId)))
    && !(filters.exclude ?? []).some(key => (row.characteristics?.[key] ?? 0) > 0)
    && (stat === 'any' || (stat === 'resistance'
      ? row.stats.resistance.some(value => value > 0) || row.characteristics?.random_resistances?.some(entry => entry.value > 0)
      : stat === 'ap' || stat === 'mp' || stat === 'critical'
        ? row.stats[stat] > 0
        : (row.characteristics?.[stat] ?? 0) > 0 || (stat === 'mastery_elemental' && Boolean(row.characteristics && (
          [row.characteristics.mastery_fire, row.characteristics.mastery_water, row.characteristics.mastery_earth, row.characteristics.mastery_air].some(value => (value ?? 0) > 0)
          || row.characteristics.random_masteries?.some(entry => entry.value > 0)))))));
}

export type EquipPreview = {
  /** Totals of the set as it is now: base and aptitudes when nothing is equipped. */
  before: Stats | null;
  /** Totals after equipping, or null when they cannot be computed. */
  after: Stats | null;
  /** Item that leaves the slot. */
  replaced?: number;
  /**
   * Equipped pieces that leave with the new one, as in Wakfu: a two-handed weapon and the
   * second hand, a second epic or relic, the same ring twice. `after` already counts them out.
   */
  conflicts: { slot: number; item_id: number }[];
  reason?: 'level' | 'unverified';
};

/** Totals of the equipped set; base and aptitudes when nothing is equipped yet. */
export function currentSetStats(workspace: Workspace, catalog: Catalog, index?: CatalogIndex | null): Stats | null {
  if (Object.keys(workspace.equipped ?? {}).length) return summarizeEquippedSet(workspace, catalog, index);
  const { ap, mp, critical, resistance } = workspace.aptitudes;
  return { ap: baseBuildStats.ap + ap, mp: baseBuildStats.mp + mp, critical, resistance: Array<number>(4).fill(resistance) };
}

const indexItemsCache = new WeakMap<CatalogIndex, Map<number, IndexItem>>();
function indexById(index: CatalogIndex | null | undefined): Map<number, IndexItem> | undefined {
  if (!index) return undefined;
  let map = indexItemsCache.get(index);
  if (!map) {
    map = new Map(index.items.map(item => [item.item_id, item]));
    indexItemsCache.set(index, map);
  }
  return map;
}

/** Compares the equipped set with the same set after placing `itemId` in `slot`. Changes nothing. */
export function previewEquip(workspace: Workspace, catalog: Catalog, index: CatalogIndex | null | undefined, slot: number, itemId: number): EquipPreview {
  const equipped = workspace.equipped ?? {};
  const byId = indexById(index);
  const before = currentSetStats(workspace, catalog, index);
  const replaced = equipped[slot] !== undefined && equipped[slot] !== itemId ? equipped[slot] : undefined;
  const blockedBy = (id: number, position: number) => {
    const fromCat = catalog.candidates.find(c => c.item_id === id && c.option.slot === position)?.blocked_slots;
    if (fromCat) return fromCat;
    const item = byId?.get(id);
    return item && item.slot_ids.includes(position) ? item.blocked_slots : [];
  };
  const rarityOf = (id: number) => catalog.candidates.find(c => c.item_id === id)?.rarity
    ?? byId?.get(id)?.rarity ?? 'ordinary';
  const nameOf = (id: number) => byId?.get(id)?.name;
  const blocks = blockedBy(itemId, slot);
  const rarity = rarityOf(itemId);
  const conflicts = Object.entries(equipped)
    .map(([position, id]) => ({ slot: Number(position), item_id: id }))
    .filter(other => other.slot !== slot && (blocks.includes(other.slot)
      || blockedBy(other.item_id, other.slot).includes(slot)
      || other.item_id === itemId
      // Two rarities of one item (same name) can't be worn together either.
      || (nameOf(other.item_id) !== undefined && nameOf(other.item_id) === nameOf(itemId))
      || (rarity !== 'ordinary' && rarityOf(other.item_id) === rarity)));
  const next = equipWith(equipped, slot, itemId, conflicts);
  const after = summarizeEquippedSet({ ...workspace, equipped: next }, catalog, index);
  const level = catalog.candidates.find(c => c.item_id === itemId && c.option.slot === slot)?.option.required_level
    ?? byId?.get(itemId)?.level ?? 0;
  const reason = after ? undefined : level > workspace.level ? 'level' : 'unverified';
  return { before, after, replaced, conflicts, ...(reason ? { reason } : {}) };
}

/** The equipped set after placing `itemId` in `slot` and taking out what can't stay with it. */
export function equipWith(equipped: Record<number, number>, slot: number, itemId: number, conflicts: EquipPreview['conflicts']) {
  const next = { ...equipped, [slot]: itemId };
  for (const conflict of conflicts) delete next[conflict.slot];
  return next;
}

/**
 * Maps each blocked slot (e.g. slot 2 = Segunda mano) to the equipped item ID that blocks it
 * (e.g. a 2-hand weapon in slot 1), so the UI mirrors the weapon in both hand slots like Wakfu.
 */
export function blockedSlotsMap(
  equipped: Record<number, number>,
  index: CatalogIndex | null,
  catalog: Catalog | null,
): Record<number, number> {
  const out: Record<number, number> = {};
  const byId = new Map((index?.items ?? []).map(item => [item.item_id, item]));
  for (const [slotText, itemId] of Object.entries(equipped)) {
    const slot = Number(slotText);
    const fromCat = catalog?.candidates.find(c => c.item_id === itemId && c.option.slot === slot)?.blocked_slots;
    const fromIndex = byId.get(itemId)?.blocked_slots;
    const blocked = fromCat ?? fromIndex ?? [];
    for (const target of blocked) {
      if (equipped[target] === undefined) out[target] = itemId;
    }
  }
  return out;
}

/** An enchantment belongs to a specific piece, even when another item takes its slot. */
export function equipmentEnchantmentsAfterChange(
  before: Record<number, number>, after: Record<number, number>, enchantments?: Record<number, PieceEnchantment>,
): Record<number, PieceEnchantment> {
  return Object.fromEntries(Object.entries(enchantments ?? {}).filter(([slot]) =>
    after[Number(slot)] !== undefined && after[Number(slot)] === before[Number(slot)]));
}

export function summarizeEquippedSet(workspace: Workspace, catalog: Catalog, index?: CatalogIndex | null): Stats | null {
  const pieces = Object.entries(workspace.equipped ?? {});
  if (!pieces.length) return null;
  const byId = indexById(index);
  const picked: Candidate[] = [];
  const { ap, mp, critical, resistance } = workspace.aptitudes;
  const total = { ap: baseBuildStats.ap + ap, mp: baseBuildStats.mp + mp, critical, resistance: Array<number>(4).fill(resistance) };

  for (const [slot, id] of pieces) {
    const variants = catalog.candidates.filter(candidate => candidate.item_id === id
      && candidate.option.slot === Number(slot)
      && !candidate.option.rune_level
      && (!candidate.option.sublimation || candidate.option.sublimation === 'none'));
    const candidateItem = variants.length === 0 ? byId?.get(id) : undefined;
    const publicItem = candidateItem && candidateItem.slot_ids.includes(Number(slot)) ? candidateItem : undefined;
    const piece = publicItem ? candidateFromIndex(publicItem, Number(slot), null) : variants[0];
    if (!piece || variants.length > 1 || piece.option.required_level > workspace.level) return null;
    if (picked.some(other => (piece.blocked_slots ?? []).includes(other.option.slot)
      || (other.blocked_slots ?? []).includes(piece.option.slot)
      || ((piece.rarity === 'epic' || piece.rarity === 'relic') && piece.rarity === other.rarity)
      || (piece.unique_group != null && piece.unique_group === other.unique_group))) return null;

    const { stats } = piece.option;
    total.ap += stats.ap;
    total.mp += stats.mp;
    total.critical += stats.critical;
    total.resistance = total.resistance.map((value, index) => value + stats.resistance[index]);
    picked.push(piece);
  }
  return total;
}

export function buildSolvePayload(workspace: Workspace, catalog: Catalog) {
  const aptitudes = {
    ap: workspace.aptitudes.ap,
    mp: workspace.aptitudes.mp,
    critical: workspace.aptitudes.critical,
    resistance: [
      workspace.aptitudes.resistance,
      workspace.aptitudes.resistance,
      workspace.aptitudes.resistance,
      workspace.aptitudes.resistance,
    ],
  };
  const goals: { metric: string; target: number; mode: 'strict' | 'preferred' }[] = [
    { metric: 'ap', target: workspace.ap, mode: 'strict' },
    { metric: 'mp', target: workspace.mp, mode: 'strict' },
    { metric: 'all_resistances', target: workspace.resistance, mode: 'preferred' },
  ];
  if (workspace.critical > 0) {
    goals.push({ metric: 'critical', target: workspace.critical, mode: 'preferred' });
  }
  const equipped: Record<number, number> = {};
  for (const [slot, id] of Object.entries(workspace.equipped ?? {})) {
    if (catalog.candidates.some(candidate => candidate.item_id === id && candidate.option.slot === Number(slot))) {
      equipped[id] = (equipped[id] ?? 0) + 1;
    }
  }
  const stock = { ...workspace.inventory };
  for (const [id, count] of Object.entries(equipped)) {
    stock[Number(id)] = Math.max(stock[Number(id)] ?? 0, count);
  }
  return {
    request: {
      context: {
        level: workspace.level,
        kamas_budget: workspace.budget,
        max_rune_level: 0,
        allow_standard_sublimations: false,
        allow_special_sublimations: false,
        base: baseBuildStats,
        aptitude_ceiling: aptitudes,
      },
      aptitudes,
      candidates: catalog.candidates,
      goals,
      pinned: Object.entries(workspace.pins).map(([slot, item_id]) => ({ slot: Number(slot), item_id })),
      banned: workspace.excluded,
      max_nodes: 25000,
    },
    inventory: Object.entries(stock)
      .filter(([, quantity]) => quantity > 0)
      .map(([item_id, quantity]) => ({ item_id: Number(item_id), quantity })),
  };
}

const allowedKinds = new Set(['purchase', 'sale', 'sale_notice', 'set_purchase', 'reconcile_sale']);
const defaultLedgerScope = { server: 'local', profile: 'principal' };

function validLedgerScope(value: unknown): value is typeof defaultLedgerScope {
  if (!value || typeof value !== 'object') return false;
  const { server, profile } = value as Record<string, unknown>;
  return typeof server === 'string' && /^[\p{L}\p{N}_-]{1,24}$/u.test(server)
    && typeof profile === 'string' && /^[\p{L}\p{N}_ -]{1,64}$/u.test(profile) && Boolean(profile.trim());
}

export function parseLedgerImport(text: string): { server: string; profile: string; records: Movement[] } {
  if (text.length > 5_000_000) throw new Error('El libro de movimientos supera 5 MB.');
  const raw = JSON.parse(text, (_key, value) => {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) {
      throw new Error('Los importes y las cantidades deben ser enteros seguros.');
    }
    return value;
  }) as { server?: unknown; profile?: unknown; records?: unknown };
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records) || !raw.records.length) {
    throw new Error('Selecciona un archivo JSON con una lista no vacía en "records".');
  }
  for (const record of raw.records) {
    if (
      !record || typeof record !== 'object'
      || typeof (record as { id?: unknown }).id !== 'string'
      || typeof (record as { kind?: unknown }).kind !== 'string'
      || !allowedKinds.has((record as { kind: string }).kind)
    ) {
      throw new Error('Uno o más movimientos no cumplen el formato del libro local.');
    }
  }
  const scope = {
    server: typeof raw.server === 'string' && raw.server.trim() ? raw.server.trim().toLowerCase() : 'local',
    profile: typeof raw.profile === 'string' && raw.profile.trim() ? raw.profile.trim() : 'principal',
  };
  if (!validLedgerScope(scope)) throw new Error('Servidor o perfil inválido.');
  return { ...scope, records: raw.records as Movement[] };
}

function stableStringify(record: Movement): string {
  const keys = Object.keys(record).sort();
  return JSON.stringify(record, keys);
}

export function mergeLedgerRecords(
  current: Movement[],
  incoming: Movement[],
): { records: Movement[]; added: number } {
  const byId = new Map<string, { record: Movement; canonical: string }>();
  for (const record of current) {
    byId.set(record.id, { record, canonical: stableStringify(record) });
  }
  let added = 0;
  for (const record of incoming) {
    const canonical = stableStringify(record);
    const existing = byId.get(record.id);
    if (existing) {
      if (existing.canonical !== canonical) {
        throw new Error(`Conflicto en el movimiento "${record.id}": ya existe con datos distintos.`);
      }
      continue;
    }
    byId.set(record.id, { record, canonical });
    added += 1;
  }
  return { records: [...byId.values()].map(entry => entry.record), added };
}

export function buildLedgerExport(
  workspace: Workspace,
) {
  return {
    ...(workspace.ledgerScope ?? defaultLedgerScope),
    records: workspace.records,
  };
}

export function importScopedLedger(workspace: Workspace, imported: ReturnType<typeof parseLedgerImport>) {
  const scope = workspace.ledgerScope ?? (workspace.records.length ? defaultLedgerScope : imported);
  if (scope.server !== imported.server || scope.profile !== imported.profile) {
    throw new Error(`El libro abierto pertenece a ${scope.server} / ${scope.profile}. El archivo es de ${imported.server} / ${imported.profile}.`);
  }
  const { records, added } = mergeLedgerRecords(workspace.records, imported.records);
  return { workspace: { ...workspace, ledgerScope: { server: scope.server, profile: scope.profile }, records }, added };
}

export function applyMarketTrade(
  workspace: Workspace,
  trade: Trade,
  allocation: Extract<Movement, { kind: 'set_purchase' }> | undefined,
  deductStock: boolean,
) {
  const affectsInventory = trade.kind === 'purchase' || deductStock;
  return {
    ...workspace,
    inventory: adjustInventory(workspace.inventory, trade, affectsInventory ? trade.quantity : 0),
    inventoryTrades: { ...workspace.inventoryTrades, [trade.id]: affectsInventory },
    records: [...workspace.records, trade, ...(allocation ? [allocation] : [])],
  };
}

function adjustInventory(inventory: Workspace['inventory'], trade: Trade, delta: number) {
  if (delta === 0) return inventory;
  const quantity = (inventory[trade.item_id] ?? 0) + (trade.kind === 'purchase' ? delta : -delta);
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 4294967295) {
    throw new Error('La operación dejaría una cantidad de inventario inválida.');
  }
  return { ...inventory, [trade.item_id]: quantity };
}

export function affectsInventory(workspace: Workspace, id: string): boolean | undefined {
  const history = workspace.inventoryTrades;
  return history && Object.hasOwn(history, id) ? history[id] : undefined;
}

export function correctMarketTrade(workspace: Workspace, previous: Trade, next: TradeCorrection, adjustUnknown = false) {
  const { quantity, kamas } = next;
  if (!Number.isSafeInteger(kamas) || kamas <= 0) throw new Error('Indica un importe entero positivo en kamas.');
  if (!Number.isInteger(quantity) || quantity <= 0 || quantity > 4294967295) throw new Error('Indica una cantidad válida de unidades.');
  const trade = workspace.records.find(record => record.id === previous.id);
  if (trade?.kind !== 'purchase' && trade?.kind !== 'sale') {
    throw new Error('Selecciona una compra o una venta detallada.');
  }
  if (stableStringify(trade) !== stableStringify(previous)) {
    throw new Error('El movimiento cambió en otra pestaña. Recarga el libro y vuelve a revisarlo.');
  }
  const track = affectsInventory(workspace, trade.id) ?? adjustUnknown;
  return {
    ...workspace,
    inventory: adjustInventory(workspace.inventory, trade, track ? quantity - trade.quantity : 0),
    records: workspace.records.map(record => record === trade ? { ...trade, quantity, kamas } : record),
  };
}

export function deleteMarketRecord(
  workspace: Workspace,
  target: Extract<Movement, { kind: 'purchase' | 'sale' | 'sale_notice' }>,
  revertUnknown = false,
): Workspace {
  const existing = workspace.records.find(record => record.id === target.id);
  if (!existing || (existing.kind !== 'purchase' && existing.kind !== 'sale' && existing.kind !== 'sale_notice')) {
    throw new Error('No se encontró el movimiento en el libro local.');
  }
  if (stableStringify(existing) !== stableStringify(target)) {
    throw new Error('El movimiento cambió en otra pestaña. Recarga el libro y vuelve a revisarlo.');
  }

  if (existing.kind === 'sale_notice') {
    const linked = workspace.records.some(record =>
      (record.kind === 'sale' && record.notice_id === existing.id)
      || (record.kind === 'reconcile_sale' && record.notice_id === existing.id));
    if (linked) {
      throw new Error('Este aviso tiene ventas detalladas conciliadas. Elimina primero esas ventas.');
    }
    return {
      ...workspace,
      records: workspace.records.filter(record => record.id !== existing.id),
    };
  }

  const track = affectsInventory(workspace, existing.id) ?? revertUnknown;
  const nextInventory = adjustInventory(workspace.inventory, existing, track ? -existing.quantity : 0);
  if (nextInventory[existing.item_id] === 0) {
    delete nextInventory[existing.item_id];
  }
  const nextInventoryTrades = workspace.inventoryTrades ? { ...workspace.inventoryTrades } : undefined;
  if (nextInventoryTrades) delete nextInventoryTrades[existing.id];

  const nextRecords = workspace.records.filter(record => {
    if (record.id === existing.id) return false;
    if (existing.kind === 'purchase' && record.kind === 'set_purchase' && record.purchase_id === existing.id) {
      return false;
    }
    if (existing.kind === 'sale' && record.kind === 'reconcile_sale' && record.sale_id === existing.id) {
      return false;
    }
    return true;
  });

  return {
    ...workspace,
    inventory: nextInventory,
    inventoryTrades: nextInventoryTrades,
    records: nextRecords,
  };
}

export function hasMatchingTrade(records: Movement[], trade: Trade): boolean {
  return records.some(record => (record.kind === 'purchase' || record.kind === 'sale')
    && record.kind === trade.kind && record.item_id === trade.item_id
    && record.quantity === trade.quantity && record.kamas === trade.kamas
    && Math.floor(record.occurred_at / 60000) === Math.floor(trade.occurred_at / 60000));
}

export const duplicateTradeMessage = 'Ya hay una operación con el mismo tipo, objeto, minuto, cantidad e importe.';

export function extractLedgerTotals(
  summary: {
    purchase_kamas?: number;
    sales_kamas?: number;
    sale_units?: number;
    sets?: { set_id: string; paid_kamas: number }[];
  },
  setId: string,
) {
  return {
    purchaseKamas: summary.purchase_kamas ?? 0,
    setSpent: summary.sets?.find(set => set.set_id === setId)?.paid_kamas ?? 0,
    salesKamas: summary.sales_kamas ?? 0,
    saleUnits: summary.sale_units ?? 0,
  };
}

function candidateFromIndex(item: IndexItem, slot: number, kamas: number | null): Candidate {
  return {
    item_id: item.item_id,
    rarity: item.rarity,
    blocked_slots: item.blocked_slots,
    unique_group: null,
    criteria: null,
    option: {
      slot,
      required_level: item.level,
      kamas,
      shards: 0,
      rune_level: 0,
      sublimation: 'none' as const,
      stats: {
        ap: item.stats.ap,
        mp: item.stats.mp,
        critical: item.stats.critical,
        resistance: [...item.stats.resistance],
      },
    },
  };
}

export function promoteIndexItemToCatalog(
  current: Catalog | null,
  version: string,
  item: IndexItem,
  kamas: number | null,
): Catalog {
  const safeKamas = kamas !== null && Number.isSafeInteger(kamas) && kamas > 0 ? kamas : null;
  const baseEquipment = current && current.version === version
    ? current.equipment.filter(entry => entry.item_id !== item.item_id)
    : [];
  const baseCandidates = current && current.version === version
    ? current.candidates.filter(entry => entry.item_id !== item.item_id)
    : [];
  const nextCandidates = item.slot_ids.map(slot => candidateFromIndex(item, slot, safeKamas));
  return {
    version,
    equipment: [...baseEquipment, { item_id: item.item_id, name: { es: item.name }, ...(item.gfx_id ? { gfx_id: item.gfx_id } : {}) }],
    candidates: [...baseCandidates, ...nextCandidates],
  };
}

export function removeCatalogItem(catalog: Catalog, itemId: number): Catalog | null {
  const candidates = catalog.candidates.filter(entry => entry.item_id !== itemId);
  if (!candidates.length) return null;
  const equipment = catalog.equipment.filter(entry => entry.item_id !== itemId);
  return { ...catalog, equipment, candidates };
}

export function localOffsetString(date = new Date()): string {
  const offsetMin = -date.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const hours = String(Math.floor(abs / 60)).padStart(2, '0');
  const minutes = String(abs % 60).padStart(2, '0');
  return `${sign}${hours}:${minutes}`;
}

export function localMidnightUtcMs(dateIso: string, offset = localOffsetString()): bigint {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    || !(offset === 'Z' || /^[+-](?:(?:0\d|1[0-3]):[0-5]\d|14:00)$/.test(offset))) {
    throw new Error('Indica una fecha válida (AAAA-MM-DD) y zona horaria (por ejemplo, -05:00).');
  }
  const calendar = new Date(`${dateIso}T00:00:00Z`);
  const utc = Date.parse(`${dateIso}T00:00:00${offset}`);
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== dateIso || !Number.isSafeInteger(utc) || utc < 0) {
    throw new Error('Fecha final del log inválida.');
  }
  return BigInt(utc);
}

export function createDungeonEntry(input: {
  dungeon: string;
  stasis: number;
  durationMin: number;
  outcome: 'victory' | 'defeat';
  kamasLoot: number;
  notes: string;
}): DungeonEntry {
  const dungeon = input.dungeon.trim().slice(0, 80);
  if (!dungeon) throw new Error('Indica el nombre de la mazmorra.');
  return {
    id: crypto.randomUUID(),
    occurred_at: Date.now(),
    dungeon,
    stasis: clampInt(input.stasis, 1, 1, 10),
    duration_min: clampInt(input.durationMin, 0, 0, 999),
    outcome: input.outcome === 'defeat' ? 'defeat' : 'victory',
    kamas_loot: clampInt(input.kamasLoot, 0, 0, 999_999_999_999),
    notes: input.notes.trim().slice(0, 240),
  };
}
