import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTurnSeries, interpretFight } from './combat-insights-logic.ts';
import type { NativeEnemyCard, NativeFight, NativeFighter } from './combat-native.ts';

function makeFighter(overrides: Partial<NativeFighter>): NativeFighter {
  return {
    name: 'Tyma',
    isAlly: true,
    local: true,
    breedId: 13,
    classKey: 'rogue',
    classIcon: null,
    damage: 0,
    healing: 0,
    armor: 0,
    taken: 0,
    casts: 0,
    crits: 0,
    blocks: 0,
    elements: [],
    damageOutside: [],
    healOutside: [],
    shieldOutside: [],
    turns: [],
    ...overrides,
  };
}

function makeFight(fighters: NativeFighter[], elements: { element: string; amount: number }[] = []): NativeFight {
  return {
    id: 1,
    wakfuFightId: null,
    live: false,
    startedAt: 0,
    endedAt: 60_000,
    durationSec: 60,
    victory: true,
    isNew: false,
    totalDamage: fighters.filter(f => f.isAlly).reduce((s, f) => s + f.damage, 0),
    totalHealing: 0,
    totalArmor: 0,
    waves: 1,
    isBreach: false,
    challenges: [],
    foes: ['Jefe'],
    enemies: [{ name: 'Jefe', breedId: 1, count: 1 }],
    mobCount: 1,
    foeTotals: [],
    elements,
    fighters,
    loot: [],
    kamas: 0,
  };
}

test('buildTurnSeries sums direct and indirect damage per turn and locates peak', () => {
  const ally = makeFighter({
    damage: 4500,
    turns: [
      {
        turnId: 1,
        spells: [{ name: 'Disparo', crit: false, summon: false, caster: 'Tyma', icon: null, hits: [{ amount: 1000, element: 'fire', target: 'Jefe', blocked: false }], heals: [], shields: [] }],
        others: [{ label: 'Bomba', amount: 200 }],
        healOthers: [],
        shieldOthers: [],
      },
      {
        turnId: 2,
        spells: [{ name: 'Disparo', crit: true, summon: false, caster: 'Tyma', icon: null, hits: [{ amount: 2500, element: 'fire', target: 'Jefe', blocked: false }], heals: [], shields: [] }],
        others: [{ label: 'Bomba', amount: 800 }],
        healOthers: [],
        shieldOthers: [],
      },
    ],
  });
  const series = buildTurnSeries(makeFight([ally]), 'allies');
  assert.equal(series.turns.length, 2);
  assert.deepEqual(series.turns[0], { index: 1, direct: 1000, indirect: 200, total: 1200 });
  assert.deepEqual(series.turns[1], { index: 2, direct: 2500, indirect: 800, total: 3300 });
  assert.equal(series.peakIndex, 2);
  assert.equal(series.peakDamage, 3300);
  assert.equal(series.average, 2250);
});

test('interpretFight highlights peak turn, top spell, crit rate and enemy weakness mismatch', () => {
  const ally = makeFighter({
    damage: 4500,
    damageDirect: 3500,
    damageIndirect: 1000,
    casts: 4,
    crits: 2,
    turns: [
      {
        turnId: 1,
        spells: [{ name: 'Pulsar', crit: false, summon: false, caster: 'Tyma', icon: null, hits: [{ amount: 1000, element: 'fire', target: 'Jefe', blocked: false }], heals: [], shields: [] }],
        others: [{ label: 'Bomba', amount: 200 }],
        healOthers: [],
        shieldOthers: [],
      },
      {
        turnId: 2,
        spells: [{ name: 'Pulsar', crit: true, summon: false, caster: 'Tyma', icon: null, hits: [{ amount: 2500, element: 'fire', target: 'Jefe', blocked: false }], heals: [], shields: [] }],
        others: [{ label: 'Bomba', amount: 800 }],
        healOthers: [],
        shieldOthers: [],
      },
    ],
  });
  const card: NativeEnemyCard = {
    name: 'Jefe',
    level: 170,
    hp: 10000,
    hpMax: 10000,
    ap: [10, 10],
    mp: [5, 5],
    resistances: [
      { element: 'fire', flat: 400, percent: 59 },
      { element: 'water', flat: 200, percent: 36 },
      { element: 'earth', flat: 300, percent: 49 },
      { element: 'air', flat: 300, percent: 49 },
    ],
    weakest: ['water'],
  };
  const insights = interpretFight(makeFight([ally], [{ element: 'fire', amount: 4500 }]), { Jefe: card });
  assert.ok(insights.some(i => i.id === 'peak-turn' && i.label === 'Pico en T2'));
  assert.ok(insights.some(i => i.id === 'top-spell' && i.label === 'Pulsar'));
  assert.ok(insights.some(i => i.id === 'crit-rate' && i.label === '50% críticos'));
  assert.ok(insights.length <= 4);
});
