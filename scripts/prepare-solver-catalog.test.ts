import { existsSync } from 'node:fs';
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

// The Ankama game data dump is downloaded locally (gitignored), not in CI.
const localGameData = existsSync(new URL('../apps/web/public/gamedata/1.94.3.65/items.json', import.meta.url))
  ? false : 'sin volcado local de gamedata 1.94.3.65';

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
  // A per-level growth (pets, mounts) can't be read without the piece's level: withheld.
  const unresolved = { ...item, equipEffects: [...item.equipEffects, effect(1069, 18, 0.5, 2, 0)] };
  const catalog = prepareSolverCatalog('1.94.3.65', [unresolved], types, actions, [review]);
  assert.deepEqual(catalog.equipment[0].unresolved_action_ids, [1069]);
  assert.deepEqual(catalog.candidates, []);
  assert.throws(() => prepareSolverCatalog('1.94.3.65', [item], types, actions, [review, review]), /duplicada/);
});

test('random-element resistances are read for the player to place, leaving the guaranteed stats untouched', () => {
  const spread = { ...item, equipEffects: [...item.equipEffects, effect(1069, 18, 0, 2, 0)] };
  const catalog = prepareSolverCatalog('1.94.3.65', [spread], types, actions, [review]);
  assert.deepEqual(catalog.equipment[0].unresolved_action_ids, []);
  assert.deepEqual(catalog.equipment[0].characteristics, {
    ap: 1, critical: -9, res_elemental: 20, random_resistances: [{ value: 18, elements: 2 }],
  });
  assert.deepEqual(catalog.equipment[0].stats.resistance, [20, 20, 20, 20]);
  assert.equal(catalog.candidates.length, 1);
});

test('real 1.94.3.65 gear exposes masteries, HP and random elements, and joins the catalog', { skip: localGameData }, async () => {
  const { readFile } = await import('node:fs/promises');
  const dir = new URL('../apps/web/public/gamedata/1.94.3.65/', import.meta.url);
  const read = async (name: string) => JSON.parse(await readFile(new URL(`${name}.json`, dir), 'utf8'));
  const [items, types, realActions] = await Promise.all([read('items'), read('equipmentItemTypes'), read('actions')]);
  const { equipment } = prepareSolverCatalog('1.94.3.65', items, types, realActions);
  const withRandom = equipment.filter(piece => piece.characteristics.random_masteries?.length);
  assert.ok(withRandom.length > 2000, 'about 2.900 pieces spread a mastery over chosen elements');
  assert.ok(withRandom.every(piece => !piece.unresolved_action_ids.includes(1068)));
  const staff = equipment.find(piece => piece.item_id === 21206);
  assert.ok(staff);
  assert.equal(staff.characteristics.ap, 2);
  assert.equal(staff.characteristics.critical, 7);
  assert.ok((staff.characteristics.hp ?? 0) > 0);
  const reviewable = equipment.filter(piece => piece.reasons.length === 1 && piece.reasons[0] === 'conditions_unverified');
  assert.ok(reviewable.length > 7000, `the Constructor index grows from 6.708 pieces (now ${reviewable.length})`);
});

test('pets and mounts are read at their maximum level 50 and join the catalog', { skip: localGameData }, async () => {
  const { readFile } = await import('node:fs/promises');
  const dir = new URL('../apps/web/public/gamedata/1.94.3.65/', import.meta.url);
  const read = async (name: string) => JSON.parse(await readFile(new URL(`${name}.json`, dir), 'utf8'));
  const [items, types, realActions] = await Promise.all([read('items'), read('equipmentItemTypes'), read('actions')]);
  const { equipment, slots } = prepareSolverCatalog('1.94.3.65', items, types, realActions);
  // Miaumiau angora: 15 + 1.5 × level HP and 10 + 1 × level initiative.
  const pet = equipment.find(piece => piece.item_id === 12127);
  assert.ok(pet);
  assert.equal(pet.characteristics.hp, 90);
  assert.equal(pet.characteristics.initiative, 60);
  assert.deepEqual(pet.reasons, ['conditions_unverified']);
  const companions = equipment.filter(piece => piece.slot_ids.some(slot => slot === slots.PET || slot === slots.MOUNT)
    && piece.reasons.length === 1);
  assert.ok(companions.length >= 140, `pets and mounts reach the Constructor (${companions.length})`);
});

test('armor given/received come from params[4] of the generic gain/loss actions', () => {
  const generic = [{ id: 39, description: { en: '[#1]{[~2]?%:} [#3]' } }, { id: 40, description: { en: '[#1]{[~2]?%:} [#3]' } }];
  const armored = { ...item, equipEffects: [effect(39, 10, 0, 0, 0, 120, 0), effect(39, 5, 0, 0, 0, 121, 0), effect(40, 3, 0, 0, 0, 120, 0)] };
  const catalog = prepareSolverCatalog('1.94.3.65', [armored], types, [...actions, ...generic], [review]);
  assert.deepEqual(catalog.equipment[0].characteristics, { armor_given: 7, armor_received: 5 });
  assert.deepEqual(catalog.equipment[0].unresolved_action_ids, []);
  const unknown = { ...item, equipEffects: [effect(39, 10, 0, 0, 0, 999, 0)] };
  assert.deepEqual(prepareSolverCatalog('1.94.3.65', [unknown], types, [...actions, ...generic], [review]).equipment[0].unresolved_action_ids, [39]);
});
