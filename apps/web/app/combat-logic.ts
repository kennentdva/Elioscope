export type CombatEngine = {
  LogParser: new () => {
    parseLine: (line: string) => string | undefined;
    reset: () => void;
    free: () => void;
  };
  Attack: new (
    base_damage: number,
    applicable_mastery: number,
    final_damage_percent: number,
    position: number,
    critical: boolean,
  ) => {
    damage: (resistance: number) => number | undefined;
    estimateResistance: (observed_damage: number) => number | undefined;
    free: () => void;
  };
  Position: { Front: number; Side: number; Rear: number };
  resistancePercent: (flat: number) => number;
  flatResistanceForPercent: (percent: number) => number | undefined;
  effectiveHp: (total_hp: number, resistance: number, block_chance: number, expert_block: boolean) => number | undefined;
};

export type CombatHit = {
  index: number;
  combat: number;
  round: number | null;
  source: string;
  target: string;
  amount: number;
  element: string | null;
  effect: string | null;
};

export type EntitySummary = {
  name: string;
  damage: number;
  hits: number;
};

export type RoundSummary = {
  combat: number;
  round: number | null;
  damage: number;
  hits: number;
};

export type CombatReport = {
  castCount: number;
  casts: { caster: string; spell: string; count: number; critical: number }[];
  support: { target: string; healing: number; armor: number; experience: bigint }[];
  turnSignals: { carried: number; skipped: number };
  totalDamage: number;
  hitCount: number;
  eventCount: number;
  combatsEnded: number;
  languages: string[];
  bySource: EntitySummary[];
  byTarget: EntitySummary[];
  rounds: RoundSummary[];
  hits: CombatHit[];
};

export const elementLabels: Record<string, string> = {
  fire: 'Fuego',
  water: 'Agua',
  earth: 'Tierra',
  air: 'Aire',
  light: 'Luz',
  stasis: 'Stasis',
  neutral: 'Neutral',
  chromatic: 'Cromático',
};

export const sampleRichFightLog = [
  '14:10:01,100 - [Información (combate)] --- Turno 1 ---',
  '14:10:02,050 - [Información (combate)] Ada lanza el hechizo Flujo de energía. (Crítico)',
  '14:10:02,060 - [Información (combate)] Jalató Real: -1.480 PdV (Fuego)',
  '14:10:03,120 - [Información (combate)] Ada lanza el hechizo Lanza solar.',
  '14:10:03,130 - [Información (combate)] Jalató Real: -890 PdV (Luz) (¡Anticipación!)',
  '14:10:03,400 - [Información (combate)] Ada: +310 PdV (Neutral - Robo de vida)',
  '14:10:04,000 - [Información (combate)] Ada: Invoca un(a) Conejo',
  '14:10:05,000 - [Información (combate)] 18 segundos devueltos para el siguiente turno.',
  '14:10:06,200 - [Información (combate)] Conejo lanza el hechizo Mordisco.',
  '14:10:06,210 - [Información (combate)] Jalató Real: -340 PdV (Agua)',
  '14:10:07,500 - [Información (combate)] Lia lanza el hechizo Escudo de Fe.',
  '14:10:07,510 - [Información (combate)] Ada: 1.600 Armadura (Tierra)',
  '14:10:07,600 - [Información (combate)] Ada: +520 PdV (Agua)',
  '14:10:08,000 - [Información (combate)] 24 segundos devueltos para el siguiente turno.',
  '14:10:09,100 - [Información (combate)] Jalató Real lanza el hechizo Embestida.',
  '14:10:09,110 - [Información (combate)] Ada: -420 PdV (Tierra)',
  '14:10:12,000 - [Información (combate)] --- Turno 2 ---',
  '14:10:13,050 - [Información (combate)] Ada lanza el hechizo Flujo de energía. (Crítico)',
  '14:10:13,060 - [Información (combate)] Jalató Real: -1.620 PdV (Fuego)',
  '14:10:14,100 - [Información (combate)] Ada: +18.450.200 puntos de XP.  Próximo nivel en: 90.000.000.',
  '14:10:14,200 - [Información (juego)] Has recogido 3x Lana de Jalató Real.',
  '14:10:14,250 - [Información (juego)] Has ganado 2.400 kamas.',
  '14:10:14,500 - [Información (combate)] Combate terminado, consulta el resumen de fin de combate.',
].join('\n');

export const sampleCombatLog = [
  '12:05:07,038 - [Información (combate)] --- Turno 1 ---',
  '12:05:08,120 - [Información (combate)] Ada: Jalató Real se encuentra bajo el estado \'Veneno lunar\'',
  '12:05:09,004 - [Información (combate)] Ada: Pone el glifo Llama',
  '12:05:10,200 - [Información (combate)] Jalató Real: -1.234 PdV (fuego)',
  '12:05:11,050 - [Información (combate)] Jalató Real: -180 PdV (luz) (Veneno lunar)',
  '12:05:12,300 - [Información (combate)] --- Turno 2 ---',
  '12:05:13,115 - [Información (combate)] Jalató Real: -210 PdV (fuego) (Llama)',
  '12:05:14,400 - [Información (combate)] Jalató Real: -56 PdV (luz) (Veneno lunar)',
  '12:05:15,000 - [Información (combate)] Combate terminado, consulta el resumen de fin de combate.',
].join('\n');

export function truncateLogPreview(text: string, maxChars = 50_000): { preview: string; truncated: boolean } {
  if (text.length <= maxChars) return { preview: text, truncated: false };
  const tail = text.slice(-maxChars);
  const newline = tail.indexOf('\n');
  return {
    preview: newline >= 0 ? tail.slice(newline + 1) : tail,
    truncated: true,
  };
}

type ParsedEvent =
  | { language: string; timestamp_ms?: number; kind: 'spell_cast'; caster: string; spell: string; critical: boolean }
  | { language: string; timestamp_ms?: number; kind: 'summon'; summoner: string; summon: string | null }
  | { language: string; timestamp_ms?: number; kind: 'healing_received'; target: string; amount: number; lifesteal?: boolean }
  | { language: string; timestamp_ms?: number; kind: 'armor_recorded' | 'experience_gained'; target: string; amount: number }
  | { language: string; timestamp_ms?: number; kind: 'turn_time_carried'; seconds: number }
  | { language: string; timestamp_ms?: number; kind: 'turn_skipped'; target: string }
  | { language: string; timestamp_ms?: number; kind: 'loot_picked'; item: string; quantity: number }
  | { language: string; timestamp_ms?: number; kind: 'kamas_won'; amount: number }
  | { language: string; timestamp_ms?: number; kind: 'combat_ended' }
  | { language: string; timestamp_ms?: number; kind: 'round_started'; round: number }
  | { language: string; timestamp_ms?: number; kind: 'state_applied'; source: string | null; target: string; effect: string }
  | { language: string; timestamp_ms?: number; kind: 'state_removed'; target: string; effect: string }
  | { language: string; timestamp_ms?: number; kind: 'effect_placed'; source: string; effect: string }
  | {
    language: string;
    timestamp_ms?: number;
    kind: 'damage';
    source: string | null;
    target: string;
    amount: number;
    element: string | null;
    effect: string | null;
    blocked?: boolean;
    tag?: string;
  };

export function analyzeCombatText(engine: CombatEngine, text: string): CombatReport {
  const parser = new engine.LogParser();
  try {
    let currentRound: number | null = null;
    let totalDamage = 0;
    let eventCount = 0;
    let combatsEnded = 0;
    let castCount = 0;
    const casts = new Map<string, CombatReport['casts'][number]>();
    const support = new Map<string, CombatReport['support'][number]>();
    const turnSignals = { carried: 0, skipped: 0 };
    const languages = new Set<string>();
    const sources = new Map<string, EntitySummary>();
    const targets = new Map<string, EntitySummary>();
    const rounds = new Map<string, RoundSummary>();
    const hits: CombatHit[] = [];

    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const raw = parser.parseLine(line);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as ParsedEvent;
      eventCount += 1;
      languages.add(parsed.language);

      if (parsed.kind === 'spell_cast') {
        const { caster, spell, critical } = parsed;
        const key = JSON.stringify([caster, spell]);
        const summary = casts.get(key) ?? { caster, spell, count: 0, critical: 0 };
        summary.count += 1;
        summary.critical += Number(critical);
        casts.set(key, summary);
        castCount += 1;
      } else if (parsed.kind === 'healing_received' || parsed.kind === 'armor_recorded' || parsed.kind === 'experience_gained') {
        const row = support.get(parsed.target) ?? { target: parsed.target, healing: 0, armor: 0, experience: BigInt(0) };
        if (parsed.kind === 'healing_received') row.healing += parsed.amount;
        else if (parsed.kind === 'armor_recorded') row.armor += parsed.amount;
        else row.experience += BigInt(parsed.amount);
        support.set(parsed.target, row);
      } else if (parsed.kind === 'turn_time_carried') {
        turnSignals.carried += 1;
      } else if (parsed.kind === 'turn_skipped') {
        turnSignals.skipped += 1;
      } else if (parsed.kind === 'round_started') {
        currentRound = parsed.round;
        const combat = combatsEnded + 1;
        const key = `${combat}:${currentRound}`;
        if (!rounds.has(key)) rounds.set(key, { combat, round: currentRound, damage: 0, hits: 0 });
      } else if (parsed.kind === 'combat_ended') {
        combatsEnded += 1;
        currentRound = null;
      } else if (parsed.kind === 'damage') {
        totalDamage += parsed.amount;
        const sourceName = parsed.source ?? 'Sin atribuir';
        const src = sources.get(sourceName) ?? { name: sourceName, damage: 0, hits: 0 };
        src.damage += parsed.amount;
        src.hits += 1;
        sources.set(sourceName, src);

        const tgt = targets.get(parsed.target) ?? { name: parsed.target, damage: 0, hits: 0 };
        tgt.damage += parsed.amount;
        tgt.hits += 1;
        targets.set(parsed.target, tgt);

        const combat = combatsEnded + 1;
        const key = `${combat}:${currentRound}`;
        const rnd = rounds.get(key) ?? { combat, round: currentRound, damage: 0, hits: 0 };
        rnd.damage += parsed.amount;
        rnd.hits += 1;
        rounds.set(key, rnd);

        hits.push({
          index: hits.length + 1,
          combat,
          round: currentRound,
          source: sourceName,
          target: parsed.target,
          amount: parsed.amount,
          element: parsed.element,
          effect: parsed.effect,
        });
      }
    }

    return {
      castCount,
      support: [...support.values()].sort((a, b) => a.target.localeCompare(b.target, 'es')),
      turnSignals,
      casts: [...casts.values()].sort((a, b) => b.count - a.count || a.caster.localeCompare(b.caster, 'es') || a.spell.localeCompare(b.spell, 'es')),
      totalDamage,
      hitCount: hits.length,
      eventCount,
      combatsEnded,
      languages: [...languages],
      bySource: [...sources.values()].sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name, 'es')),
      byTarget: [...targets.values()].sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name, 'es')),
      rounds: [...rounds.values()],
      hits,
    };
  } finally {
    parser.free();
  }
}

export function computeAttackMetrics(
  engine: CombatEngine,
  input: {
    baseDamage: number;
    mastery: number;
    finalDamagePercent: number;
    position: 'front' | 'side' | 'rear';
    critical: boolean;
    targetResistancePercent: number;
    observedDamage: number | null;
  },
) {
  const pos = input.position === 'rear'
    ? engine.Position.Rear
    : input.position === 'side'
      ? engine.Position.Side
      : engine.Position.Front;
  const attack = new engine.Attack(
    input.baseDamage,
    input.mastery,
    input.finalDamagePercent,
    pos,
    input.critical,
  );
  try {
    const expected = attack.damage(input.targetResistancePercent);
    const estimated = input.observedDamage !== null && input.observedDamage > 0
      ? attack.estimateResistance(input.observedDamage)
      : undefined;
    return {
      expectedDamage: expected ?? null,
      estimatedResistance: estimated ?? null,
    };
  } finally {
    attack.free();
  }
}

export function computeSurvivability(
  engine: CombatEngine,
  input: {
    totalHp: number;
    flatResistance: number;
    blockChance: number;
    expertBlock: boolean;
  },
) {
  const resPercent = engine.resistancePercent(input.flatResistance);
  const ehp = engine.effectiveHp(input.totalHp, resPercent, input.blockChance, input.expertBlock) ?? null;
  const nextPercent = Math.min(90, Math.floor(resPercent / 5) * 5 + 5);
  const flatForNextPercent = resPercent < 90
    ? (engine.flatResistanceForPercent(nextPercent) ?? null)
    : null;
  return {
    resistancePercent: resPercent,
    ehp,
    nextPercent: resPercent < 90 ? nextPercent : null,
    flatForNextPercent,
  };
}

export function buildSessionJournalInput(
  report: CombatReport,
  durationMin: number,
  label = 'Sesión en vivo',
): {
  dungeon: string;
  stasis: number;
  durationMin: number;
  outcome: 'victory' | 'defeat';
  kamasLoot: number;
  notes: string;
} {
  const totalXp = report.support.reduce((sum, row) => sum + row.experience, BigInt(0));
  const totalHealing = report.support.reduce((sum, row) => sum + row.healing, 0);
  const parts = [
    `${report.combatsEnded} combates`,
    `${report.hitCount} golpes (${report.totalDamage.toLocaleString('es-CO')} PdV)`,
    `${report.castCount} hechizos`,
  ];
  if (totalHealing > 0) parts.push(`${totalHealing.toLocaleString('es-CO')} PdV curados`);
  if (totalXp > BigInt(0)) parts.push(`${totalXp.toLocaleString('es-CO')} XP`);
  return {
    dungeon: label.trim().slice(0, 80) || 'Sesión en vivo',
    stasis: 1,
    durationMin: Math.max(0, Math.min(999, Math.round(durationMin))),
    outcome: 'victory',
    kamasLoot: 0,
    notes: parts.join(' · ').slice(0, 240),
  };
}

export type FighterSpellSummary = {
  spell: string;
  casts: number;
  castCrits: number;
  damage: number;
  hits: number;
  blocks: number;
  healing: number;
  armor: number;
  elements: Record<string, number>;
};

export type FighterTurnEntry = {
  turnNumber: number;
  round: number | null;
  spells: string[];
  damage: number;
  hits: number;
  healing: number;
  armor: number;
};

export type FighterRosterEntry = {
  name: string;
  breed_id: number;
  is_ai: boolean;
};

export type FighterRosterMap = Record<string, { breedId: number; isAi: boolean }>;

export function mergeRosterEntries(
  current: FighterRosterMap,
  entries: FighterRosterEntry[],
): FighterRosterMap {
  if (!entries.length) return current;
  const next = { ...current };
  for (const entry of entries) {
    next[entry.name] = { breedId: entry.breed_id, isAi: entry.is_ai };
  }
  return next;
}

export type FighterRecap = {
  name: string;
  breedId?: number;
  isAi: boolean;
  damageDealt: number;
  damageTaken: number;
  healingGiven: number;
  healingReceived: number;
  armorGiven: number;
  armorReceived: number;
  hits: number;
  blocks: number;
  casts: number;
  castCrits: number;
  turnsPlayed: number;
  avgDamagePerTurn: number;
  byElement: Record<string, number>;
  spells: FighterSpellSummary[];
  turns: FighterTurnEntry[];
  summons: string[];
};

export type FightHit = {
  index: number;
  round: number | null;
  caster: string;
  attribution: 'effect' | 'turn' | 'unattributed';
  spell: string | null;
  target: string;
  amount: number;
  element: string | null;
  blocked: boolean;
};

export type FightRecap = {
  id: number;
  startedMs: number | null;
  endedMs: number | null;
  durationSec: number;
  ended: boolean;
  victory: boolean;
  totalDamage: number;
  totalHealing: number;
  totalArmor: number;
  totalHits: number;
  totalCasts: number;
  totalCastCrits: number;
  totalBlocks: number;
  fighters: FighterRecap[];
  targets: { name: string; damage: number; hits: number; maxHit: number; lastHit: number; blocks: number }[];
  elements: { element: string; damage: number }[];
  xp: { target: string; amount: bigint }[];
  loot: { item: string; quantity: number }[];
  kamas: number;
  recentHits: FightHit[];
};

export type CombatSessionRecap = {
  fights: FightRecap[];
  combined: FightRecap;
  languages: string[];
  eventCount: number;
};

type MutableFighter = {
  name: string;
  damageDealt: number;
  damageTaken: number;
  healingGiven: number;
  healingReceived: number;
  armorGiven: number;
  armorReceived: number;
  hits: number;
  blocks: number;
  casts: number;
  castCrits: number;
  byElement: Record<string, number>;
  spells: Map<string, FighterSpellSummary>;
  turns: FighterTurnEntry[];
  summons: Set<string>;
};

type MutableFight = {
  id: number;
  startedMs: number | null;
  endedMs: number | null;
  ended: boolean;
  victory: boolean;
  totalDamage: number;
  totalHealing: number;
  totalArmor: number;
  totalHits: number;
  totalCasts: number;
  totalCastCrits: number;
  totalBlocks: number;
  fighters: Map<string, MutableFighter>;
  targets: Map<string, { name: string; damage: number; hits: number; maxHit: number; lastHit: number; blocks: number }>;
  elements: Map<string, number>;
  xp: Map<string, bigint>;
  loot: Map<string, number>;
  kamas: number;
  recentHits: FightHit[];
};

function makeMutableFight(id: number): MutableFight {
  return {
    id,
    startedMs: null,
    endedMs: null,
    ended: false,
    victory: false,
    totalDamage: 0,
    totalHealing: 0,
    totalArmor: 0,
    totalHits: 0,
    totalCasts: 0,
    totalCastCrits: 0,
    totalBlocks: 0,
    fighters: new Map(),
    targets: new Map(),
    elements: new Map(),
    xp: new Map(),
    loot: new Map(),
    kamas: 0,
    recentHits: [],
  };
}

function getFighter(fight: MutableFight, name: string): MutableFighter {
  let entry = fight.fighters.get(name);
  if (!entry) {
    entry = {
      name,
      damageDealt: 0,
      damageTaken: 0,
      healingGiven: 0,
      healingReceived: 0,
      armorGiven: 0,
      armorReceived: 0,
      hits: 0,
      blocks: 0,
      casts: 0,
      castCrits: 0,
      byElement: {},
      spells: new Map(),
      turns: [],
      summons: new Set(),
    };
    fight.fighters.set(name, entry);
  }
  return entry;
}

function getSpell(fighter: MutableFighter, spell: string): FighterSpellSummary {
  let entry = fighter.spells.get(spell);
  if (!entry) {
    entry = {
      spell,
      casts: 0,
      castCrits: 0,
      damage: 0,
      hits: 0,
      blocks: 0,
      healing: 0,
      armor: 0,
      elements: {},
    };
    fighter.spells.set(spell, entry);
  }
  return entry;
}

function computeDurationSec(startMs: number | null, endMs: number | null): number {
  if (startMs === null || endMs === null) return 0;
  let diff = endMs - startMs;
  if (diff < 0) diff += 86_400_000;
  return Math.max(0, Math.round(diff / 1000));
}

const TARGET_DUMMY_BREEDS = new Set([2335]);
const TARGET_DUMMY_NAMES = new Set(['saco de papas', 'sac à patates', 'punching ball', 'saco de batatas']);

function isTargetDummy(name: string, breedId?: number): boolean {
  return (breedId !== undefined && TARGET_DUMMY_BREEDS.has(breedId))
    || TARGET_DUMMY_NAMES.has(name.trim().toLowerCase());
}

function finalizeFight(fight: MutableFight, roster: FighterRosterMap): FightRecap {
  const fighters: FighterRecap[] = [...fight.fighters.values()]
    .map(f => {
      const info = roster[f.name];
      const dummy = isTargetDummy(f.name, info?.breedId);
      return {
        name: f.name,
        ...(info ? { breedId: info.breedId } : {}),
        isAi: dummy ? true : (info ? info.isAi : false),
        damageDealt: f.damageDealt,
        damageTaken: f.damageTaken,
        healingGiven: f.healingGiven,
        healingReceived: f.healingReceived,
        armorGiven: f.armorGiven,
        armorReceived: f.armorReceived,
        hits: f.hits,
        blocks: f.blocks,
        casts: f.casts,
        castCrits: f.castCrits,
        turnsPlayed: f.turns.length,
        avgDamagePerTurn: f.turns.length > 0 ? Math.round(f.damageDealt / f.turns.length) : f.damageDealt,
        byElement: f.byElement,
        spells: [...f.spells.values()].sort((a, b) => b.damage - a.damage || b.casts - a.casts || a.spell.localeCompare(b.spell, 'es')),
        turns: f.turns,
        summons: [...f.summons],
      };
    })
    .sort((a, b) => b.damageDealt - a.damageDealt || b.healingGiven - a.healingGiven || b.armorGiven - a.armorGiven || a.name.localeCompare(b.name, 'es'));

  return {
    id: fight.id,
    startedMs: fight.startedMs,
    endedMs: fight.endedMs,
    durationSec: computeDurationSec(fight.startedMs, fight.endedMs),
    ended: fight.ended,
    victory: fight.victory,
    totalDamage: fight.totalDamage,
    totalHealing: fight.totalHealing,
    totalArmor: fight.totalArmor,
    totalHits: fight.totalHits,
    totalCasts: fight.totalCasts,
    totalCastCrits: fight.totalCastCrits,
    totalBlocks: fight.totalBlocks,
    fighters,
    targets: [...fight.targets.values()].sort((a, b) => b.damage - a.damage || a.name.localeCompare(b.name, 'es')),
    elements: [...fight.elements.entries()]
      .map(([element, damage]) => ({ element, damage }))
      .sort((a, b) => b.damage - a.damage),
    xp: [...fight.xp.entries()]
      .map(([target, amount]) => ({ target, amount }))
      .sort((a, b) => a.target.localeCompare(b.target, 'es')),
    loot: [...fight.loot.entries()]
      .map(([item, quantity]) => ({ item, quantity }))
      .sort((a, b) => b.quantity - a.quantity || a.item.localeCompare(b.item, 'es')),
    kamas: fight.kamas,
    recentHits: fight.recentHits,
  };
}

function mergeFights(fights: FightRecap[], roster: FighterRosterMap): FightRecap {
  const merged = makeMutableFight(0);
  merged.ended = fights.length > 0 && fights.every(f => f.ended);
  merged.victory = fights.some(f => f.victory);
  let totalDurationSec = 0;

  for (const fight of fights) {
    totalDurationSec += fight.durationSec;
    merged.totalDamage += fight.totalDamage;
    merged.totalHealing += fight.totalHealing;
    merged.totalArmor += fight.totalArmor;
    merged.totalHits += fight.totalHits;
    merged.totalCasts += fight.totalCasts;
    merged.totalCastCrits += fight.totalCastCrits;
    merged.totalBlocks += fight.totalBlocks;
    merged.kamas += fight.kamas;

    for (const el of fight.elements) {
      merged.elements.set(el.element, (merged.elements.get(el.element) ?? 0) + el.damage);
    }
    for (const row of fight.xp) {
      merged.xp.set(row.target, (merged.xp.get(row.target) ?? BigInt(0)) + row.amount);
    }
    for (const row of fight.loot) {
      merged.loot.set(row.item, (merged.loot.get(row.item) ?? 0) + row.quantity);
    }
    for (const t of fight.targets) {
      const prev = merged.targets.get(t.name) ?? { name: t.name, damage: 0, hits: 0, maxHit: 0, lastHit: 0, blocks: 0 };
      prev.damage += t.damage;
      prev.hits += t.hits;
      prev.blocks += t.blocks;
      prev.maxHit = Math.max(prev.maxHit, t.maxHit);
      prev.lastHit = t.lastHit;
      merged.targets.set(t.name, prev);
    }
    for (const f of fight.fighters) {
      const dst = getFighter(merged, f.name);
      dst.damageDealt += f.damageDealt;
      dst.damageTaken += f.damageTaken;
      dst.healingGiven += f.healingGiven;
      dst.healingReceived += f.healingReceived;
      dst.armorGiven += f.armorGiven;
      dst.armorReceived += f.armorReceived;
      dst.hits += f.hits;
      dst.blocks += f.blocks;
      dst.casts += f.casts;
      dst.castCrits += f.castCrits;
      for (const s of f.summons) dst.summons.add(s);
      for (const [el, dmg] of Object.entries(f.byElement)) {
        dst.byElement[el] = (dst.byElement[el] ?? 0) + dmg;
      }
      for (const sp of f.spells) {
        const sdst = getSpell(dst, sp.spell);
        sdst.casts += sp.casts;
        sdst.castCrits += sp.castCrits;
        sdst.damage += sp.damage;
        sdst.hits += sp.hits;
        sdst.blocks += sp.blocks;
        sdst.healing += sp.healing;
        sdst.armor += sp.armor;
        for (const [el, dmg] of Object.entries(sp.elements)) {
          sdst.elements[el] = (sdst.elements[el] ?? 0) + dmg;
        }
      }
      for (const t of f.turns) {
        dst.turns.push({ ...t, turnNumber: dst.turns.length + 1 });
      }
    }
    for (const hit of fight.recentHits) {
      merged.recentHits.push({ ...hit, index: merged.recentHits.length + 1 });
    }
  }
  const out = finalizeFight(merged, roster);
  out.durationSec = totalDurationSec;
  return out;
}

/**
 * Turn-based fight recorder adapted from TakTik's MIT turn_tracker.rs & fight_recap.rs.
 * Copyright (c) 2026 Utruna. See THIRD_PARTY_NOTICES.md.
 */
export function analyzeCombatSession(
  engine: CombatEngine,
  text: string,
  roster: FighterRosterMap = {},
): CombatSessionRecap {
  const parser = new engine.LogParser();
  try {
    const fights: MutableFight[] = [];
    const languages = new Set<string>();
    let eventCount = 0;
    let current: MutableFight | null = null;
    let currentRound: number | null = null;
    let activeTurn: { actor: string; lastSpell: string | null; turn: FighterTurnEntry } | null = null;
    let summonOwners = new Map<string, string>();
    let effectOwners = new Map<string, string>();
    let alliesWhoActed = new Set<string>();
    let hitCounter = 0;

    const isKnownAi = (name: string) => {
      const info = roster[name];
      return isTargetDummy(name, info?.breedId) || Boolean(info?.isAi);
    };

    const ensureFight = (ts?: number) => {
      if (!current) {
        current = makeMutableFight(fights.length + 1);
        fights.push(current);
      }
      if (ts !== undefined) {
        if (current.startedMs === null) current.startedMs = ts;
        current.endedMs = ts;
      }
      return current;
    };

    const resolveRewardFight = (ts?: number): MutableFight | null => {
      if (current) {
        if (ts !== undefined) current.endedMs = ts;
        return current;
      }
      const prev = fights.at(-1);
      if (prev && prev.ended && prev.endedMs !== null && ts !== undefined) {
        let delta = ts - prev.endedMs;
        if (delta < 0) delta += 86_400_000;
        if (delta <= 3000) return prev;
      }
      return null;
    };

    for (const line of text.split(/\r?\n/)) {
      if (!line.trim()) continue;
      const raw = parser.parseLine(line);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as ParsedEvent;
      eventCount += 1;
      languages.add(parsed.language);
      const ts = parsed.timestamp_ms;

      if (parsed.kind === 'loot_picked') {
        const fight = resolveRewardFight(ts);
        if (fight) {
          fight.victory = true;
          fight.loot.set(parsed.item, (fight.loot.get(parsed.item) ?? 0) + parsed.quantity);
        }
        continue;
      }
      if (parsed.kind === 'kamas_won') {
        const fight = resolveRewardFight(ts);
        if (fight) {
          fight.victory = true;
          fight.kamas += parsed.amount;
        }
        continue;
      }

      if (parsed.kind === 'round_started') {
        const fight = ensureFight(ts);
        if (parsed.round === 1 && (fight.totalHits > 0 || fight.totalCasts > 0) && currentRound !== null && currentRound > 1) {
          // Implicit new fight if Turn 1 restarts after a higher round without an end line.
          fight.ended = true;
          current = null;
          activeTurn = null;
          summonOwners = new Map();
          effectOwners = new Map();
          alliesWhoActed = new Set();
          ensureFight(ts);
        }
        currentRound = parsed.round;
        continue;
      }

      if (parsed.kind === 'combat_ended') {
        const fight = ensureFight(ts);
        fight.ended = true;
        current = null;
        currentRound = null;
        activeTurn = null;
        summonOwners = new Map();
        effectOwners = new Map();
        alliesWhoActed = new Set();
        continue;
      }

      if (parsed.kind === 'state_applied') {
        ensureFight(ts);
        const owner = parsed.source
          ? (summonOwners.get(parsed.source) ?? parsed.source)
          : activeTurn?.actor;
        if (owner && !isKnownAi(owner)) {
          effectOwners.set(parsed.effect.toLowerCase(), owner);
        }
        continue;
      }

      if (parsed.kind === 'turn_time_carried' || parsed.kind === 'turn_skipped') {
        ensureFight(ts);
        activeTurn = null;
        continue;
      }

      if (parsed.kind === 'summon') {
        const fight = ensureFight(ts);
        const owner = summonOwners.get(parsed.summoner) ?? parsed.summoner;
        if (parsed.summon) {
          summonOwners.set(parsed.summon, owner);
          getFighter(fight, owner).summons.add(parsed.summon);
        }
        continue;
      }

      if (parsed.kind === 'spell_cast') {
        const fight = ensureFight(ts);
        const owner = summonOwners.get(parsed.caster) ?? parsed.caster;
        if (!isKnownAi(owner)) alliesWhoActed.add(owner);
        const fighter = getFighter(fight, owner);
        if (!activeTurn || activeTurn.actor !== owner) {
          const turn: FighterTurnEntry = {
            turnNumber: fighter.turns.length + 1,
            round: currentRound,
            spells: [],
            damage: 0,
            hits: 0,
            healing: 0,
            armor: 0,
          };
          fighter.turns.push(turn);
          activeTurn = { actor: owner, lastSpell: parsed.spell, turn };
        } else {
          activeTurn.lastSpell = parsed.spell;
        }
        if (!activeTurn.turn.spells.includes(parsed.spell)) {
          activeTurn.turn.spells.push(parsed.spell);
        }
        fighter.casts += 1;
        fight.totalCasts += 1;
        if (parsed.critical) {
          fighter.castCrits += 1;
          fight.totalCastCrits += 1;
        }
        const sp = getSpell(fighter, parsed.spell);
        sp.casts += 1;
        if (parsed.critical) sp.castCrits += 1;
        continue;
      }

      if (parsed.kind === 'experience_gained') {
        const fight = resolveRewardFight(ts) ?? ensureFight(ts);
        fight.victory = true;
        fight.xp.set(parsed.target, (fight.xp.get(parsed.target) ?? BigInt(0)) + BigInt(parsed.amount));
        continue;
      }

      if (parsed.kind === 'healing_received') {
        const fight = ensureFight(ts);
        fight.totalHealing += parsed.amount;
        const receiver = getFighter(fight, parsed.target);
        receiver.healingReceived += parsed.amount;
        const healerName = parsed.lifesteal
          ? parsed.target
          : (activeTurn?.actor ?? parsed.target);
        const healer = getFighter(fight, healerName);
        healer.healingGiven += parsed.amount;
        if (activeTurn && activeTurn.actor === healerName) {
          activeTurn.turn.healing += parsed.amount;
          if (activeTurn.lastSpell) {
            getSpell(healer, activeTurn.lastSpell).healing += parsed.amount;
          }
        }
        continue;
      }

      if (parsed.kind === 'armor_recorded') {
        const fight = ensureFight(ts);
        fight.totalArmor += parsed.amount;
        const receiver = getFighter(fight, parsed.target);
        receiver.armorReceived += parsed.amount;
        const giverName = activeTurn?.actor ?? parsed.target;
        const giver = getFighter(fight, giverName);
        giver.armorGiven += parsed.amount;
        if (activeTurn && activeTurn.actor === giverName) {
          activeTurn.turn.armor += parsed.amount;
          if (activeTurn.lastSpell) {
            getSpell(giver, activeTurn.lastSpell).armor += parsed.amount;
          }
        }
        continue;
      }

      if (parsed.kind === 'damage') {
        const fight = ensureFight(ts);
        const blocked = Boolean(parsed.blocked);
        fight.totalDamage += parsed.amount;
        fight.totalHits += 1;
        if (blocked) fight.totalBlocks += 1;
        if (parsed.element) {
          fight.elements.set(parsed.element, (fight.elements.get(parsed.element) ?? 0) + parsed.amount);
        }

        const targetFighter = getFighter(fight, parsed.target);
        targetFighter.damageTaken += parsed.amount;

        const targetRow = fight.targets.get(parsed.target) ?? {
          name: parsed.target,
          damage: 0,
          hits: 0,
          maxHit: 0,
          lastHit: 0,
          blocks: 0,
        };
        targetRow.damage += parsed.amount;
        targetRow.hits += 1;
        if (blocked) targetRow.blocks += 1;
        targetRow.maxHit = Math.max(targetRow.maxHit, parsed.amount);
        targetRow.lastHit = parsed.amount;
        fight.targets.set(parsed.target, targetRow);

        let dealerName = 'Sin atribuir';
        let attribution: FightHit['attribution'] = 'unattributed';
        let spellLabel: string | null = parsed.effect ?? parsed.tag ?? null;
        const tagKey = (parsed.effect ?? parsed.tag)?.toLowerCase();

        if (parsed.source) {
          dealerName = summonOwners.get(parsed.source) ?? parsed.source;
          attribution = 'effect';
          spellLabel = parsed.effect ?? parsed.tag ?? 'Efecto';
          if (tagKey && !isKnownAi(dealerName)) effectOwners.set(tagKey, dealerName);
        } else if (activeTurn && parsed.target !== activeTurn.actor) {
          dealerName = activeTurn.actor;
          attribution = 'turn';
          spellLabel = parsed.tag ?? activeTurn.lastSpell ?? 'Daño de turno';
          if (tagKey && !isKnownAi(dealerName)) effectOwners.set(tagKey, dealerName);
        } else if (tagKey && effectOwners.has(tagKey) && effectOwners.get(tagKey) !== parsed.target) {
          dealerName = effectOwners.get(tagKey)!;
          attribution = 'effect';
          spellLabel = parsed.effect ?? parsed.tag ?? 'Efecto';
        } else if (alliesWhoActed.size === 1) {
          const [soleAlly] = alliesWhoActed;
          if (parsed.target !== soleAlly) {
            dealerName = soleAlly;
            attribution = 'effect';
            spellLabel = parsed.effect ?? parsed.tag ?? 'Efecto de turno';
            if (tagKey) effectOwners.set(tagKey, soleAlly);
          }
        }

        if (attribution !== 'unattributed') {
          const dealer = getFighter(fight, dealerName);
          dealer.damageDealt += parsed.amount;
          dealer.hits += 1;
          if (blocked) dealer.blocks += 1;
          if (parsed.element) {
            dealer.byElement[parsed.element] = (dealer.byElement[parsed.element] ?? 0) + parsed.amount;
          }
          if (spellLabel) {
            const sp = getSpell(dealer, spellLabel);
            sp.damage += parsed.amount;
            sp.hits += 1;
            if (blocked) sp.blocks += 1;
            if (parsed.element) {
              sp.elements[parsed.element] = (sp.elements[parsed.element] ?? 0) + parsed.amount;
            }
          }
          if (activeTurn && activeTurn.actor === dealerName) {
            activeTurn.turn.damage += parsed.amount;
            activeTurn.turn.hits += 1;
          }
        }

        hitCounter += 1;
        fight.recentHits.push({
          index: hitCounter,
          round: currentRound,
          caster: dealerName,
          attribution,
          spell: spellLabel,
          target: parsed.target,
          amount: parsed.amount,
          element: parsed.element,
          blocked,
        });
      }
    }

    const finalized = fights
      .filter(f => f.totalHits > 0 || f.totalCasts > 0 || f.totalHealing > 0 || f.totalArmor > 0 || f.xp.size > 0)
      .map(f => finalizeFight(f, roster));

    return {
      fights: finalized,
      combined: mergeFights(finalized, roster),
      languages: [...languages],
      eventCount,
    };
  } finally {
    parser.free();
  }
}

export function buildFightJournalInput(
  fight: FightRecap,
  label = 'Sesión de combate',
): {
  dungeon: string;
  stasis: number;
  durationMin: number;
  outcome: 'victory' | 'defeat';
  kamasLoot: number;
  notes: string;
} {
  const totalXp = fight.xp.reduce((sum, row) => sum + row.amount, BigInt(0));
  const topDealer = fight.fighters.find(f => f.damageDealt > 0);
  const parts = [
    `${fight.totalHits} golpes (${fight.totalDamage.toLocaleString('es-CO')} PdV)`,
    `${fight.totalCasts} hechizos`,
  ];
  if (topDealer) parts.push(`Top DPS: ${topDealer.name} (${topDealer.damageDealt.toLocaleString('es-CO')})`);
  if (fight.totalHealing > 0) parts.push(`${fight.totalHealing.toLocaleString('es-CO')} curados`);
  if (totalXp > BigInt(0)) parts.push(`${totalXp.toLocaleString('es-CO')} XP`);
  if (fight.loot.length > 0) {
    parts.push(`Botín: ${fight.loot.slice(0, 3).map(l => `${l.quantity}x ${l.item}`).join(', ')}`);
  }
  return {
    dungeon: label.trim().slice(0, 80) || 'Sesión de combate',
    stasis: 1,
    durationMin: Math.max(0, Math.min(999, Math.round(fight.durationSec / 60))),
    outcome: fight.victory ? 'victory' : 'defeat',
    kamasLoot: Math.min(999_999_999_999, fight.kamas),
    notes: parts.join(' · ').slice(0, 240),
  };
}
