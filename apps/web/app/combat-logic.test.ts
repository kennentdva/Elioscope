import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  analyzeCombatSession,
  analyzeCombatText,
  buildFightJournalInput,
  buildSessionJournalInput,
  computeAttackMetrics,
  computeSurvivability,
  mergeRosterEntries,
  sampleCombatLog,
  sampleRichFightLog,
  truncateLogPreview,
} from './combat-logic.ts';

async function loadWasmEngine() {
  const mod = await import('../../../packages/core/pkg/elioscope_core.js');
  const bytes = await readFile(new URL('../../../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url));
  await mod.default({ module_or_path: bytes });
  return mod;
}

test('analyzeCombatText aggregates localized damage, rounds, and strict attribution via WASM LogParser', async () => {
  const engine = await loadWasmEngine();
  const report = analyzeCombatText(engine, sampleCombatLog);

  assert.equal(report.totalDamage, 1680);
  assert.equal(report.hitCount, 4);
  assert.equal(report.rounds.length, 2);
  assert.deepEqual(report.languages, ['es']);
  assert.equal(report.bySource[0].name, 'Sin atribuir');
  assert.equal(report.bySource.find(entry => entry.name === 'Ada')?.damage, 446);
  assert.equal(report.byTarget[0].name, 'Jalató Real');
  assert.equal(report.byTarget[0].damage, 1680);
});

test('analyzeCombatText handles EN/FR/PT lines and ignores spoofed chat safely', async () => {
  const engine = await loadWasmEngine();
  const mixed = [
    '12:05:07,038 - [Information (combat)] --- Turn 1 ---',
    '12:05:08,000 - [Information (combat)] Gobball: -500 HP (water)',
    '12:05:09,000 - [Comercio] Ada: [Información (combate)] Jalató: -9999 PdV (fuego)',
    '12:05:10,000 - [Informação (combate)] Papatudo: -250 PV (ar)',
  ].join('\n');

  const report = analyzeCombatText(engine, mixed);
  assert.equal(report.totalDamage, 750);
  assert.equal(report.hitCount, 2);
  assert.deepEqual(report.languages.sort(), ['en', 'pt']);
});

test('analyzeCombatText keeps each combat separate and leaves unobserved turns unknown', async () => {
  const engine = await loadWasmEngine();
  const hit = '12:07:00,125 - [Información (combate)] Jalató Real: -50 PdV (fuego)';
  const report = analyzeCombatText(engine, [sampleCombatLog, sampleCombatLog, hit].join('\n'));

  assert.equal(report.combatsEnded, 2);
  assert.equal(report.totalDamage, 3410);
  assert.deepEqual(report.rounds.map(({ combat, round, damage }) => [combat, round, damage]),
    [[1, 1, 1414], [1, 2, 266], [2, 1, 1414], [2, 2, 266], [3, null, 50]]);
  assert.equal(report.hits.at(-1)?.combat, 3);
  assert.equal(report.hits.at(-1)?.round, null);
});

test('shows observed spell casts and criticals independently from damage attribution', async () => {
  const engine = await loadWasmEngine();
  const report = analyzeCombatText(engine, [
    '12:05:07,038 - [Información (combate)] Ada lanza el hechizo Flujo. (Crítico)',
    '12:05:07,039 - [Información (combate)] Ada lanza el hechizo Flujo.',
    '12:05:07,040 - [Información (combate)] Jalató: -100 PdV (fuego)',
    '12:05:07,041 - [Comercio] Ada lanza el hechizo Flujo.',
  ].join('\n'));
  assert.equal(report.castCount, 2);
  assert.deepEqual(report.casts, [{ caster: 'Ada', spell: 'Flujo', count: 2, critical: 1 }]);
  assert.equal(report.hits[0].source, 'Sin atribuir');
});

test('reads observed support and turn signals without inventing a round or counting zero hits', async () => {
  const engine = await loadWasmEngine();
  const lines = [
    'Ada: +288 PdV (Crítico)',
    'Ada: +0 PdV (Crítico)',
    'Ada: 2.000 Armadura (Tierra)',
    'Ada: +42.950.634 puntos de XP.  Próximo nivel en: 991.840.608.',
    '48 segundos devueltos para el siguiente turno.',
    'Ada: Pasa su turno',
  ];
  const report = analyzeCombatText(engine, lines.map(line => `12:05:07,038 - [Información (combate)] ${line}`).concat('12:05:07,039 - [Comercio] Ada: +288 PdV').join('\n'));
  assert.deepEqual(report.support, [{ target: 'Ada', healing: 288, armor: 2000, experience: BigInt(42950634) }]);
  assert.deepEqual(report.turnSignals, { carried: 1, skipped: 1 });
  assert.equal(report.rounds.length, 0);
  assert.equal(report.hitCount, 0);
  assert.equal(report.eventCount, 5);
});

test('computeAttackMetrics computes exact damage and inverse resistance via WASM Attack', async () => {
  const engine = await loadWasmEngine();
  const metrics = computeAttackMetrics(engine, {
    baseDamage: 100,
    mastery: 200,
    finalDamagePercent: 20,
    position: 'rear',
    critical: true,
    targetResistancePercent: 40,
    observedDamage: 337.5,
  });

  assert.ok(metrics.expectedDamage !== null);
  assert.ok(Math.abs(metrics.expectedDamage - 337.5) < 1e-6);
  assert.ok(metrics.estimatedResistance !== null);
  assert.ok(Math.abs(metrics.estimatedResistance - 40) < 1e-6);
});

test('computeSurvivability computes resistance %, EHP, and next flat threshold via WASM', async () => {
  const engine = await loadWasmEngine();
  const stats = computeSurvivability(engine, {
    totalHp: 1000,
    flatResistance: 311,
    blockChance: 100,
    expertBlock: false,
  });

  assert.equal(stats.resistancePercent, 50);
  assert.equal(stats.ehp, 2500);
  assert.equal(stats.nextPercent, 55);
  assert.equal(stats.flatForNextPercent, 358);
});

test('truncateLogPreview keeps full text under limit and slices cleanly at line boundary over limit', () => {
  assert.deepEqual(truncateLogPreview('linea 1\nlinea 2', 50), {
    preview: 'linea 1\nlinea 2',
    truncated: false,
  });
  const long = 'primera-linea-muy-larga\nsegunda\ntercera';
  assert.deepEqual(truncateLogPreview(long, 20), {
    preview: 'segunda\ntercera',
    truncated: true,
  });
});

test('buildSessionJournalInput summarizes combats, damage, casts and XP for Diario', async () => {
  const engine = await loadWasmEngine();
  const report = analyzeCombatText(engine, sampleCombatLog);
  const draft = buildSessionJournalInput(report, 14, 'Brecha Moon 171');
  assert.equal(draft.dungeon, 'Brecha Moon 171');
  assert.equal(draft.durationMin, 14);
  assert.ok(draft.notes.includes('1 combates'));
  assert.ok(draft.notes.includes('4 golpes'));
});

test('analyzeCombatSession attributes direct turn damage, summons, spells, blocks, support, loot and kamas', async () => {
  const engine = await loadWasmEngine();
  const roster = mergeRosterEntries({}, [
    { name: 'Ada', breed_id: 8, is_ai: false },
    { name: 'Lia', breed_id: 7, is_ai: false },
    { name: 'Jalató Real', breed_id: 550, is_ai: true },
  ]);
  const session = analyzeCombatSession(engine, sampleRichFightLog, roster);

  assert.equal(session.fights.length, 1);
  const fight = session.fights[0];
  assert.equal(fight.ended, true);
  assert.equal(fight.victory, true);
  assert.equal(fight.kamas, 2400);
  assert.deepEqual(fight.loot, [{ item: 'Lana de Jalató Real', quantity: 3 }]);
  assert.equal(fight.totalBlocks, 1);
  assert.equal(fight.durationSec, 13);

  // Ada dealt 1480 + 890 + 340 (Conejo summon!) + 1620 = 4330 PdV
  const ada = fight.fighters.find(f => f.name === 'Ada');
  assert.ok(ada);
  assert.equal(ada.breedId, 8);
  assert.equal(ada.isAi, false);
  assert.equal(ada.damageDealt, 4330);
  assert.equal(ada.damageTaken, 420);
  assert.equal(ada.healingGiven, 310); // lifesteal credited to self
  assert.equal(ada.healingReceived, 830); // 310 lifesteal + 520 from Lia
  assert.equal(ada.armorReceived, 1600);
  assert.deepEqual(ada.summons, ['Conejo']);
  assert.equal(ada.spells.find(s => s.spell === 'Flujo de energía')?.damage, 3100);

  const boss = fight.fighters.find(f => f.name === 'Jalató Real');
  assert.equal(boss?.isAi, true);

  // Lia gave 520 heal + 1600 armor during her turn
  const lia = fight.fighters.find(f => f.name === 'Lia');
  assert.ok(lia);
  assert.equal(lia.healingGiven, 520);
  assert.equal(lia.armorGiven, 1600);

  const journalDraft = buildFightJournalInput(fight, 'Jalató Real');
  assert.equal(journalDraft.outcome, 'victory');
  assert.equal(journalDraft.kamasLoot, 2400);
  assert.ok(journalDraft.notes.includes('Top DPS: Ada'));
});

test('analyzeCombatSession attributes start-of-turn bleed/Hemofilia ticks to the Sram and treats Saco de Papas as target dummy', async () => {
  const engine = await loadWasmEngine();
  const sramLog = [
    '14:58:01,000 - [Información (combate)] Kensra lanza el hechizo Sangría Mortal. (Crítico)',
    '14:58:01,010 - [Información (combate)] Saco de Papas: -4.172 PdV (Fuego)',
    '14:58:02,000 - [Información (combate)] 35 segundos devueltos para el siguiente turno.',
    '14:58:03,000 - [Información (combate)] Saco de Papas: -8.946 PdV (Luz) (Hemofilia)',
  ].join('\n');
  const roster = mergeRosterEntries({}, [
    { name: 'Kensra', breed_id: 4, is_ai: false },
    { name: 'Saco de Papas', breed_id: 2335, is_ai: false },
  ]);
  const session = analyzeCombatSession(engine, sramLog, roster);
  const fight = session.fights[0];
  const kensra = fight.fighters.find(f => f.name === 'Kensra');
  const dummy = fight.fighters.find(f => f.name === 'Saco de Papas');

  assert.equal(fight.totalDamage, 13118);
  assert.equal(kensra?.damageDealt, 13118);
  assert.equal(kensra?.spells.find(s => s.spell === 'Hemofilia')?.damage, 8946);
  assert.equal(dummy?.isAi, true);
});
