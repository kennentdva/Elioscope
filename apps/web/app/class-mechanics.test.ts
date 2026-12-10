import assert from 'node:assert/strict';
import test from 'node:test';
import templates from './class-templates.json' with { type: 'json' };
import { allClassMechanics, classMechanic, classRecommendedRoles, classRolePlan } from './class-mechanics.ts';
import { applyTemplate, defaultForm, genericClass, type ClassTemplates } from './set-forge-logic.ts';

const EXPECTED_BREED_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 19, 20];

test('all 19 Wakfu 1.94 classes have mechanics, role order and valid role plans', () => {
  const all = allClassMechanics();
  assert.deepEqual(all.map(entry => entry.id), EXPECTED_BREED_IDS);
  for (const entry of all) {
    assert.ok(entry.name.length > 0, `class ${entry.id} has a mechanic name`);
    assert.ok(entry.summary.length > 0, `class ${entry.id} has a summary`);
    assert.ok(entry.roleOrder.length > 0, `class ${entry.id} has a role order`);
    for (const role of entry.roleOrder) {
      const plan = classRolePlan(entry.id, role);
      assert.ok(plan, `class ${entry.id} defines plan for ${role}`);
      assert.ok(plan.label.length > 0);
      assert.ok(plan.priorities.length >= 3);
      assert.ok(plan.note.length > 0);
    }
  }
});

test('applyTemplate uses class-specific priorities and recommended role order', () => {
  const data = templates as ClassTemplates;
  const roleOf = (classId: number, role: 'damage' | 'defensive' | 'healing' | 'support') => {
    const entry = data.classes.find(c => c.id === classId);
    const found = entry?.roles.find(r => r.role === role);
    assert.ok(found, `template exists for class ${classId} ${role}`);
    return found;
  };

  assert.equal(classRecommendedRoles(1)[0], 'defensive', 'Feca defaults to tank');
  assert.equal(classRecommendedRoles(7)[0], 'healing', 'Aniripsa defaults to healer');
  assert.equal(classRecommendedRoles(12)[0], 'defensive', 'Pandawa defaults to tank/positioner');

  const fecaTank = applyTemplate(defaultForm, roleOf(1, 'defensive'), 170, 1);
  assert.deepEqual(fecaTank.priorities, ['resistance', 'hp', 'tackle', 'wp']);

  const sramDpt = applyTemplate(defaultForm, roleOf(4, 'damage'), 170, 4);
  assert.deepEqual(sramDpt.priorities, ['mastery', 'critical', 'dodge', 'resistance']);

  const craDpt = applyTemplate(defaultForm, roleOf(9, 'damage'), 170, 9);
  assert.deepEqual(craDpt.priorities, ['mastery', 'critical', 'range', 'resistance']);

  const pandaTank = applyTemplate(defaultForm, roleOf(12, 'defensive'), 170, 12);
  assert.deepEqual(pandaTank.priorities, ['resistance', 'hp', 'tackle', 'initiative']);

  const beliade = genericClass(data.typical, 20, 'Belíade');
  const beliadeDpt = applyTemplate(defaultForm, beliade.roles[0], 170, 20);
  assert.deepEqual(beliadeDpt.priorities, ['mastery', 'critical', 'resistance', 'hp']);
  assert.deepEqual(beliadeDpt.extras, ['mastery_critical']);

  const tyma = classMechanic(13);
  assert.deepEqual(tyma?.alternateMastery, { melee: 'mastery_distance', distance: 'mastery_melee' });
  assert.deepEqual(tyma?.stance, { melee: 'Ruin', distance: 'Huidizo' });
});
