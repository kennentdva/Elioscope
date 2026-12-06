import assert from 'node:assert/strict';
import test from 'node:test';
import {
  aggregateFighterSpells,
  buildMarketPriceBook,
  buildNativeFightJournalInput,
  compareFights,
  estimateFightLootValue,
  fightTitle,
  formatFightDuration,
  type NativeFight,
  type NativeFighter,
} from './combat-native.ts';

const sampleFighter: NativeFighter = {
  name: 'Kensra',
  isAlly: true,
  local: true,
  breedId: 4,
  classKey: 'sram',
  classIcon: 'https://vertylo.github.io/wakassets/breedsIcons/4.png',
  damage: 13118,
  healing: 0,
  armor: 2058,
  taken: 0,
  casts: 2,
  crits: 2,
  blocks: 0,
  elements: [
    { element: 'light', amount: 8946 },
    { element: 'fire', amount: 4172 },
  ],
  damageOutside: [{ label: 'Hemofilia', amount: 8946, element: 'light' }],
  healOutside: [],
  shieldOutside: [],
  turns: [
    {
      turnId: 1,
      spells: [
        {
          name: 'Sangría Mortal',
          crit: true,
          summon: false,
          caster: 'Kensra',
          icon: 'https://static.ankama.com/wakfu/portal/game/spell/2425.png',
          hits: [{ amount: 4172, element: 'fire', target: 'Gorkoko', blocked: false }],
          heals: [],
          shields: [{ amount: 2058, element: 'earth', target: 'Kensra', blocked: false }],
        },
      ],
      others: [],
      healOthers: [],
      shieldOthers: [],
    },
  ],
};

const sampleFight: NativeFight = {
  id: 1,
  wakfuFightId: '1600036389',
  live: false,
  saved: false,
  startedAt: Date.UTC(2026, 11, 6, 15, 23, 47),
  endedAt: Date.UTC(2026, 11, 6, 15, 25, 13),
  durationSec: 86,
  victory: true,
  isNew: false,
  totalDamage: 13118,
  totalHealing: 0,
  totalArmor: 2058,
  foes: ['Gorkoko', 'Kokoko'],
  foeTotals: [{ name: 'Gorkoko', damage: 13118 }],
  enemies: [
    { name: 'Gorkoko', breedId: 4641, count: 2 },
    { name: 'Kokoko', breedId: 4642, count: 1 },
  ],
  mobCount: 3,
  waves: 1,
  challenges: [{ name: 'Tsunami', passed: false }],
  elements: [
    { element: 'light', amount: 8946 },
    { element: 'fire', amount: 4172 },
  ],
  fighters: [sampleFighter],
  loot: [{ name: 'Pluma de Kokoko', quantity: 3, gfxId: 2011718, icon: null }],
  kamas: 145,
};

test('aggregateFighterSpells combines turn spells and outside DoTs sorted by impact', () => {
  const rows = aggregateFighterSpells(sampleFighter);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Hemofilia');
  assert.equal(rows[0].isDot, true);
  assert.equal(rows[0].damage, 8946);
  assert.equal(rows[1].name, 'Sangría Mortal');
  assert.equal(rows[1].armor, 2058);
  assert.equal(rows[1].icon, 'https://static.ankama.com/wakfu/portal/game/spell/2425.png');
});

test('fightTitle, formatFightDuration and journal handoff summarize enemies and challenges', () => {
  assert.equal(fightTitle(sampleFight), 'Gorkoko +1');
  assert.equal(formatFightDuration(86), '1:26');
  const journal = buildNativeFightJournalInput(sampleFight, '');
  assert.equal(journal.dungeon, 'Gorkoko +1');
  assert.equal(journal.kamasLoot, 145);
  assert.equal(journal.outcome, 'victory');
  assert.match(journal.notes, /2× Gorkoko, Kokoko/);
  assert.match(journal.notes, /Tsunami \(Fallado\)/);
});

test('buildMarketPriceBook and estimateFightLootValue price drops from user ledger without inventing unknown prices', () => {
  const names = new Map<number, string>([[501, 'Pluma de Kokoko']]);
  const book = buildMarketPriceBook(
    [
      { kind: 'sale', item_id: 501, quantity: 10, kamas: 45_000, occurred_at: 1000 },
      { kind: 'sale', item_id: 501, quantity: 5, kamas: 25_000, occurred_at: 2000 },
    ],
    names,
  );
  assert.equal(book.get('pluma de kokoko'), 5000);
  const val = estimateFightLootValue(sampleFight, book);
  assert.equal(val.totalEstimatedKamas, 15_000);
  assert.equal(val.pricedCount, 1);
  assert.equal(val.totalCount, 1);
});

test('compareFights computes percentage deltas and per-spell damage diffs', () => {
  const fightB: NativeFight = {
    ...sampleFight,
    id: 2,
    totalDamage: 10_000,
    fighters: [
      {
        ...sampleFighter,
        damage: 10_000,
        damageOutside: [{ label: 'Hemofilia', amount: 5_000, element: 'light' }],
      },
    ],
  };
  const cmp = compareFights(sampleFight, fightB);
  assert.equal(cmp.metrics[0].delta, 3118);
  assert.equal(cmp.metrics[0].deltaPct, 31.2);
  const hemo = cmp.spells.find(s => s.name === 'Hemofilia');
  assert.equal(hemo?.delta, 3946);
});
