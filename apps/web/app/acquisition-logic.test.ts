import assert from 'node:assert/strict';
import test from 'node:test';
import { acquisitionPlan } from './acquisition-logic.ts';

test('several builds: shared pieces add up, what is held is left out, groups by how to get them', () => {
  const names: Record<number, string> = { 1: 'Anillo A', 2: 'Casco B', 3: 'Botas C', 4: 'Capa D' };
  const plan = acquisitionPlan(
    [
      { id: 'a', title: 'Iop fuego', equipped: { 3: 1, 4: 1, 9: 2 } },
      { id: 'b', title: 'Cra agua', equipped: { 3: 1, 5: 3, 7: 4 } },
    ],
    id => ({ 1: 1, 4: 5 } as Record<number, number>)[id] ?? 0,
    id => (id === 2 || id === 3 ? 'drop' : 'craft'),
    id => names[id],
  );
  assert.equal(plan.missing, 4, 'three rings needed, one held → 2; plus casco and botas');
  assert.equal(plan.owned, 2, 'one ring and the cape');
  assert.deepEqual(plan.groups.map(group => group.origin), ['drop', 'craft'], 'the group with more pieces first');
  const ring = plan.groups[1].items[0];
  assert.deepEqual([ring.name, ring.needed, ring.owned, ring.builds], ['Anillo A', 3, 1, ['Iop fuego', 'Cra agua']]);
  assert.equal(plan.groups.some(group => group.items.some(item => item.id === 4)), false, 'a held piece is not listed');
});

test('no builds or everything held: nothing to get', () => {
  assert.deepEqual(acquisitionPlan([], () => 0, () => 'buy', String), { groups: [], missing: 0, owned: 0 });
  assert.equal(acquisitionPlan([{ id: 'a', title: 'A', equipped: { 1: 7 } }], () => 1, () => 'buy', String).missing, 0);
});
