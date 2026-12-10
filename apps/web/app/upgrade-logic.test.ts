import assert from 'node:assert/strict';
import test from 'node:test';
import type { IndexItem } from './builder-data.ts';
import { defaultForm } from './set-forge-logic.ts';
import { planResistancePreparation, preparationQuote, shortlistUpgrades, suggestUpgrades, upgradeSheets, valueForMoney, type UpgradeInput } from './upgrade-logic.ts';

// Made-up pieces: ids, names and stats are fictitious.
const piece = (item_id: number, slot: number, characteristics: IndexItem['characteristics'], extra: Partial<IndexItem> = {}): IndexItem => ({
  item_id, name: `Pieza ${item_id}`, level: 150, rarity: 'ordinary', slot_ids: [slot], blocked_slots: [], stats: {} as IndexItem['stats'], characteristics, ...extra,
});
const items = [
  piece(1, 9, { mastery_elemental: 100 }),          // helmet worn
  piece(2, 9, { mastery_elemental: 180 }),          // better helmet
  piece(3, 9, { mastery_elemental: 400, ap: -1 }),  // big mastery, loses an AP
  piece(4, 10, { mastery_elemental: 50 }),          // cape worn
  piece(5, 10, { mastery_elemental: 90 }, { rarity: 'epic' }),
  piece(6, 6, { mastery_elemental: 60 }, { rarity: 'epic' }), // amulet worn, epic
  piece(7, 9, { mastery_elemental: 900 }, { level: 200 }),    // too high level
];
const input = (over: Partial<UpgradeInput> = {}): UpgradeInput => ({
  level: 160, equipped: { 9: 1, 10: 4, 6: 6 }, items, form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 7 } },
  base: { ap: 7, mp: 3, hp: 1000 }, shardsBySlot: {}, locked: new Set(), excluded: new Set(),
  prices: new Map([[2, 50_000]]), owned: () => false, ...over,
});

test('the best single changes, without breaking the AP goal, the epic rule or the level', () => {
  const changes = suggestUpgrades(input());
  assert.deepEqual(changes.map(change => change.to), [2], 'not 3 (drops AP under the goal), 5 (second epic) nor 7 (level 200)');
  assert.equal(changes[0].delta.mastery, 80);
  assert.equal(changes[0].kamas, 50_000);
});

test('without an AP goal the AP loss is weighed, not forbidden', () => {
  const changes = suggestUpgrades(input({ form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 0 } } }));
  assert.ok(changes.some(change => change.to === 3), '+300 mastery is worth more than 1 AP');
});

test('an unmet AP target still protects the AP already equipped', () => {
  const setup = input({ base: { ap: 7, mp: 3 }, form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 8 } } });
  const changes = suggestUpgrades(setup);
  assert.ok(changes.some(change => change.to === 2));
  assert.equal(changes.some(change => change.to === 3), false);
});

test('a locked slot is never touched; owned pieces cost nothing', () => {
  assert.deepEqual(suggestUpgrades(input({ locked: new Set([9]) })), []);
  const [change] = suggestUpgrades(input({ owned: id => id === 2 }));
  assert.equal(change.kamas, 0);
});

test('the shards of the piece that leaves count against the change', () => {
  const shards = { 9: { characteristics: { mastery_elemental: 120 }, count: 4 } };
  assert.deepEqual(suggestUpgrades(input({ shardsBySlot: shards })), [], '+80 from the piece is less than the 120 its shards give');
  const [change] = suggestUpgrades(input({ shardsBySlot: { 9: { characteristics: { mastery_elemental: 30 }, count: 2 } } }));
  assert.equal(change.lostShards, 2);
  assert.equal(change.delta.mastery, 50);
});

test('value for money: owned first, unpriced last', () => {
  assert.equal(valueForMoney({ gain: 10, kamas: 0 }), Number.POSITIVE_INFINITY);
  assert.equal(valueForMoney({ gain: 10, kamas: null }), -1);
  assert.equal(valueForMoney({ gain: 80, kamas: 2_000_000 }), 40);
});

test('plans keep affordable combined upgrades ahead of expensive and unpriced alternatives', () => {
  const prices = new Map([[2, 12_000], [3, 800_000], [5, 30_000]]);
  const setup = input({ equipped: { 9: 1, 10: 4 }, items: [
    piece(1, 9, { mastery_elemental: 100 }), piece(2, 9, { mastery_elemental: 140 }),
    piece(3, 9, { mastery_elemental: 230 }), piece(4, 10, { mastery_elemental: 50 }),
    piece(5, 10, { mastery_elemental: 100 }), piece(6, 10, { mastery_elemental: 130 }),
  ], plans: { budget: 50_000, cost: (_slot, id) => prices.get(id) ?? null } });
  const shown = shortlistUpgrades(suggestUpgrades(setup), 50_000, false);
  assert.deepEqual(shown[0].pieces, { 9: 2, 10: 5 });
  assert.equal(shown[0].kamas, 42_000);
  assert.equal(upgradeSheets(setup, shown[0]).after.mastery, 240);
  assert.ok(shown.some(change => change.kamas !== null && change.kamas > 50_000));
  assert.ok(shown.some(change => change.kamas === null));
});

test('strict minimums reject a one-piece compromise and still allow a combination that restores PA and resistance', () => {
  const setup = input({ equipped: { 9: 1, 7: 4 }, items: [
    piece(1, 9, { ap: 1, mastery_elemental: 100, res_water: 100 }),
    piece(2, 9, { mastery_elemental: 240 }),
    piece(4, 7, { mastery_elemental: 50 }),
    piece(5, 7, { ap: 1, mastery_elemental: 30, res_water: 100 }),
  ], base: { ap: 12, res_elemental: 400 }, plans: { budget: 60_000, cost: () => 20_000,
    minimums: { ap: 13, mp: 0, range: 0, wp: 0, resistance: 0, maxResistanceLoss: 0 } } });
  const changes = suggestUpgrades(setup);
  assert.equal(changes.some(change => change.pieces[9] === 2 && change.pieces[7] === 4), false);
  const result = changes.find(change => change.pieces[9] === 2 && change.pieces[7] === 5);
  assert.ok(result);
  assert.equal(upgradeSheets(setup, result).after.totals.ap, 13);
  assert.equal(result.kamas, 40_000);
});

test('the shortlist keeps an intermediate price option for a better combination under the budget', () => {
  const prices = new Map([[2, 15_000], [3, 25_000], [4, 100_000], [6, 20_000]]);
  const setup = input({ equipped: { 9: 1, 7: 5 }, items: [
    piece(1, 9, { mastery_elemental: 100 }), piece(2, 9, { mastery_elemental: 133 }),
    piece(3, 9, { mastery_elemental: 150 }), piece(4, 9, { mastery_elemental: 400 }),
    piece(5, 7, { mastery_elemental: 50 }), piece(6, 7, { mastery_elemental: 105 }),
  ], plans: { budget: 50_000, cost: (_slot, id) => prices.get(id) ?? null } });
  const [best] = shortlistUpgrades(suggestUpgrades(setup), 50_000, false);
  assert.deepEqual(best.pieces, { 9: 3, 7: 6 });
  assert.equal(best.kamas, 45_000);
  assert.equal(best.delta.mastery, 105);
});

test('the level-170 Multimonk with four empty sockets costs 11,101 more and needs no socket work for red, red, red, green', () => {
  const offers = [{ kamas: 8899, sockets: [], sublimation: false, at: 1 }, { kamas: 20_000, sockets: [10, 20, 40, 10], sublimation: false, at: 1 }];
  const wanted = [1, 1, 1, 2];
  const costs = { owned: false, socket: null, shard: 500 };
  const ready = preparationQuote(offers, wanted, 3, costs);
  assert.equal(ready.offer?.kamas, 20_000);
  assert.equal(ready.unidentified, false);
  assert.equal(ready.total, 21_500);
  assert.equal(ready.offer?.shards, 0);
  const cheap = preparationQuote(offers, wanted, 3, { ...costs, socket: 2775 });
  assert.equal(cheap.offer?.kamas, 8899);
  assert.equal(cheap.unidentified, true);
  assert.equal(preparationQuote(offers, wanted, 3, { ...costs, socket: 2776 }).offer?.kamas, 20_000);
});

test('pricing includes the offer, missing sockets and replacement shards without treating unknown fees as free', () => {
  const offers = [{ kamas: 3000, sockets: [], sublimation: false, at: 1 }, { kamas: 3990, sockets: [40, 30, 10], sublimation: false, at: 1 }];
  const wanted = [4, 4, 4, 4];
  const quote = preparationQuote(offers, wanted, 4, { owned: false, socket: 1000, shard: 500 });
  assert.equal(quote.offer?.kamas, 3990);
  assert.equal(quote.total, 6990);
  assert.equal(preparationQuote(offers, wanted, 4, { owned: false, socket: 1000, shard: null }).total, null);
  assert.equal(preparationQuote(offers, wanted, 4, { owned: false, socket: null, shard: 0 }).total, null);
  assert.equal(preparationQuote(offers, wanted, 4, { owned: false, socket: 0, shard: 0 }).total, 3000);
});

test('pieces that only miss resistance are kept as "cumple tras preparar" with exact resistance shards and rank after ready upgrades', () => {
  const prep = planResistancePreparation([520, 440, 520, 520], [68, 68, 68, 68], [{ slot: 11, level: 170 }]);
  assert.ok(prep && prep.shards.length > 0 && prep.shards.length <= 4);
  assert.equal(prep.shards[0].element, 1, 'water deficit covered first on Hombreras (doubled slot)');
  assert.ok(prep.esquirlas > 0);
  // Impossible when deficit exceeds 4 max-level shards on a single slot.
  assert.equal(planResistancePreparation([0, 0, 0, 0], [80, 80, 80, 80], [{ slot: 11, level: 170 }]), null);

  const setup = input({
    level: 170,
    equipped: { 11: 1, 9: 3 },
    items: [
      piece(1, 11, { mastery_elemental: 100, res_water: 100 }, { level: 170 }),
      piece(2, 11, { mastery_elemental: 240 }, { level: 170 }), // drops water resistance, recoverable with shards
      piece(3, 9, { mastery_elemental: 100 }, { level: 170 }),
      piece(4, 9, { mastery_elemental: 180 }, { level: 170 }), // ready as-is
    ],
    base: { ap: 13, res_elemental: 450 },
    plans: {
      budget: 50_000,
      cost: () => 10_000,
      minimums: { ap: 13, mp: 0, range: 0, wp: 0, resistance: 0, maxResistanceLoss: 3 },
    },
  });
  const ranked = shortlistUpgrades(suggestUpgrades(setup), 50_000, false);
  const ready = ranked.find(change => change.to === 4 && change.changedSlots.length === 1);
  const needsPrep = ranked.find(change => change.to === 2 && change.changedSlots.length === 1);
  assert.ok(ready && !ready.preparation, 'ready upgrade needs no resistance preparation');
  assert.ok(needsPrep && needsPrep.preparation && needsPrep.preparation.shards.length > 0, 'piece needing resistance shards is kept as "cumple tras preparar"');
  assert.ok(ranked.indexOf(ready) < ranked.indexOf(needsPrep), 'ready upgrades rank ahead of "cumple tras preparar"');
});

test('beam search builds complete 3+ piece set upgrades and respects mandatory required pieces', () => {
  const setup = input({
    level: 170,
    equipped: { 9: 1, 7: 2, 11: 3, 3: 4 },
    items: [
      piece(1, 9, { mastery_elemental: 100 }),
      piece(10, 9, { mastery_elemental: 180 }),
      piece(2, 7, { mastery_elemental: 100 }),
      piece(20, 7, { mastery_elemental: 170 }),
      piece(3, 11, { mastery_elemental: 100 }),
      piece(30, 11, { mastery_elemental: 160 }),
      piece(4, 3, { mastery_elemental: 80 }),
      piece(40, 3, { mastery_elemental: 120, ap: 1 }), // e.g. Sello fulgurante (mandatory)
    ],
    plans: { budget: 100_000, cost: () => 15_000 },
  });
  const fullPlans = shortlistUpgrades(suggestUpgrades(setup), 100_000, false);
  const best = fullPlans[0];
  assert.ok(best && best.changedSlots.length >= 3, 'best plan within budget upgrades 3+ slots together');
  assert.deepEqual(best.pieces, { 9: 10, 7: 20, 11: 30, 3: 40 });
  assert.equal(best.kamas, 60_000);

  // Building around a mandatory piece (slot 3 -> 40) keeps it in every returned plan.
  const aroundRequired = shortlistUpgrades(suggestUpgrades({ ...setup, required: { 3: 40 } }), 100_000, false);
  assert.ok(aroundRequired.length > 0);
  assert.ok(aroundRequired.every(plan => plan.pieces[3] === 40), 'every plan includes the mandatory required piece');
  // Pinning a required relic on another slot while wearing a relic still replaces the old relic cleanly.
  const relicSetup = input({
    level: 170,
    equipped: { 9: 1, 3: 4 },
    items: [
      piece(1, 9, { mastery_elemental: 100 }, { rarity: 'relic' }),
      piece(10, 9, { mastery_elemental: 140 }),
      piece(4, 3, { mastery_elemental: 80 }),
      piece(40, 3, { mastery_elemental: 150 }, { rarity: 'relic' }),
    ],
    plans: { budget: 100_000, cost: () => 20_000 },
    required: { 3: 40 },
  });
  const relicPlans = suggestUpgrades(relicSetup);
  assert.ok(relicPlans.some(plan => plan.pieces[3] === 40 && plan.pieces[9] === 10), 'required relic replaces old relic on another slot');

  // Beam search over a 2H weapon does not price the emptied offhand slot as undefined/null.
  const twoHandSetup = input({
    level: 170,
    equipped: { 1: 100, 2: 101, 9: 1, 7: 2 },
    items: [
      piece(100, 1, { mastery_elemental: 50 }),
      piece(101, 2, { mastery_elemental: 40 }),
      piece(102, 1, { mastery_elemental: 160 }, { blocked_slots: [2] }),
      piece(1, 9, { mastery_elemental: 100 }),
      piece(10, 9, { mastery_elemental: 170 }),
      piece(2, 7, { mastery_elemental: 100 }),
      piece(20, 7, { mastery_elemental: 170 }),
    ],
    plans: { budget: 100_000, cost: () => 15_000 },
  });
  const twoHandBest = shortlistUpgrades(suggestUpgrades(twoHandSetup), 100_000, false)[0];
  assert.ok(twoHandBest && twoHandBest.pieces[1] === 102 && twoHandBest.pieces[2] === undefined);
  assert.equal(twoHandBest.kamas, 45_000, 'emptied offhand slot must not make total kamas null');
});

for (const rarity of ['epic', 'relic'] as const) {
  test(`compares ${rarity} directly and only replaces it with a normal piece as part of a valid move`, () => {
    const candidates = [
      piece(1, 9, { ap: 1, mastery_elemental: 70 }, { rarity }),
      piece(2, 9, { ap: 1, mastery_elemental: 90 }, { rarity }),
      piece(3, 9, { mastery_elemental: 250 }),
      piece(4, 10, { mastery_elemental: 50 }),
      piece(5, 10, { ap: 1, mastery_elemental: 100 }, { rarity }),
      piece(6, 10, { mastery_elemental: 300 }, { rarity }),
    ];
    const setup = input({ items: candidates, equipped: { 9: 1, 10: 4 },
      form: { ...defaultForm, elements: [0], targets: { ...defaultForm.targets, ap: 8 } },
      prices: new Map([[3, 30_000], [5, 90_000]]),
      shardsBySlot: { 9: { characteristics: {}, count: 2 }, 10: { characteristics: {}, count: 1 } } });
    const changes = suggestUpgrades(setup);
    const direct = changes.find(change => change.to === 2 && !change.companion);
    assert.ok(direct);
    const move = changes.find(change => change.to === 3 && change.companion?.to === 5);
    assert.ok(move);
    assert.deepEqual(move.companion, { slot: 10, from: 4, to: 5, rarity });
    assert.deepEqual(move.pieces, { 9: 3, 10: 5 });
    assert.equal(move.delta.ap, 0);
    assert.equal(move.delta.mastery, 230);
    assert.equal(move.kamas, 120_000);
    assert.equal(move.lostShards, 3);
    assert.equal(changes.some(change => change.to === 3 && change.companion?.to !== 5), false);
    assert.equal(suggestUpgrades({ ...setup, locked: new Set([10]) }).some(change => change.companion || change.to === 3), false);
  });
}
