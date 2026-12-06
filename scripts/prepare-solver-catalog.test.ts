import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareSolverCatalog } from './prepare-solver-catalog.ts';

const effect = (actionId: number, ...params: number[]) => ({ effect: { definition: { actionId, params } } });
const types = [{ id: 101, equipmentPositions: ['FIRST_WEAPON'], equipmentDisabledPositions: ['SECOND_WEAPON'] }];
const actions = [
  { id: 31, description: { en: '[#charac AP] [#1] AP' } },
  { id: 168, description: { en: '[#charac FEROCITY] -[#1]% Critical Hit' } },
  { id: 80, description: { en: '[#charac RES_IN_PERCENT] [#1] Elemental Resistance' } },
  { id: 1069, description: { en: '[#charac RES_IN_PERCENT] [#1] Resistance to [#2] elements' } },
];
const item = {
  id: 42, level: 15, name: { en: 'Fixture' }, baseParameters: { rarity: 7, itemTypeId: 101 },
  equipEffects: [effect(31, 1, 0), effect(168, 9, 0), effect(80, 20, 0)], properties: [12],
};
const review = { item_id: 42, criteria: null, unique_group: null };

test('decodes signed stats and slot blockers, requiring explicit condition review', () => {
  const preview = prepareSolverCatalog('1.94.3.65', [item], types, actions);
  assert.deepEqual(preview.equipment[0].stats, { ap: 1, mp: 0, critical: -9, resistance: [20, 20, 20, 20] });
  assert.deepEqual(preview.equipment[0].reasons, ['conditions_unverified']);
  assert.deepEqual(preview.candidates, []);

  const approved = prepareSolverCatalog('1.94.3.65', [item], types, actions, [review], {
    server: 'test', prices: [{ item_id: 42, median_price_7d: 500 }],
  });
  assert.equal(approved.server, 'test');
  assert.equal(approved.candidates[0].option.kamas, 500);
  assert.equal(approved.candidates[0].rarity, 'epic');
  assert.deepEqual(approved.candidates[0].blocked_slots, [approved.slots.SECOND_WEAPON]);
});

test('keeps unpriced items unknown and withholds effects whose stats are unresolved', () => {
  assert.equal(prepareSolverCatalog('1.94.3.65', [item], types, actions, [review]).candidates[0].option.kamas, null);
  const unresolved = { ...item, equipEffects: [...item.equipEffects, effect(1069, 18, 0, 2, 0)] };
  const catalog = prepareSolverCatalog('1.94.3.65', [unresolved], types, actions, [review]);
  assert.deepEqual(catalog.equipment[0].unresolved_action_ids, [1069]);
  assert.deepEqual(catalog.candidates, []);
  assert.throws(() => prepareSolverCatalog('1.94.3.65', [item], types, actions, [review, review]), /duplicada/);
});
