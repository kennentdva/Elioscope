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
  chromatic: 'Cromático',
};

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
  | { language: string; kind: 'spell_cast'; caster: string; spell: string; critical: boolean }
  | { language: string; kind: 'healing_received' | 'armor_recorded' | 'experience_gained'; target: string; amount: number }
  | { language: string; kind: 'turn_time_carried'; seconds: number }
  | { language: string; kind: 'turn_skipped'; target: string }
  | { language: string; kind: 'combat_ended' }
  | { language: string; kind: 'round_started'; round: number }
  | { language: string; kind: 'state_applied'; source: string | null; target: string; effect: string }
  | { language: string; kind: 'state_removed'; target: string; effect: string }
  | { language: string; kind: 'effect_placed'; source: string; effect: string }
  | {
    language: string;
    kind: 'damage';
    source: string | null;
    target: string;
    amount: number;
    element: string | null;
    effect: string | null;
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
