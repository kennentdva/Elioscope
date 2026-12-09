import assert from 'node:assert/strict';
import test from 'node:test';
import { guideSteps, nextBracket, type GuideInput } from './guide-logic.ts';

const base: GuideInput = {
  level: 175, job: 9, roles: ['dmg_melee'], equippedLevels: Array(10).fill(170), equippedSlots: [1, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  points: { spent: 10, total: 10 }, deckSpells: 8, jobLevels: { 40: 50 }, fights: 3, desktop: true, readerOn: true,
};
const ids = (input: GuideInput) => guideSteps(input).map(step => step.id);

test('without a class the guide only asks for a build', () => {
  assert.deepEqual(ids({ ...base, job: undefined }), ['build']);
});

test('a complete, up-to-date build has nothing urgent', () => {
  assert.deepEqual(ids(base), []);
});

test('missing gear, outgrown pieces and free points come first', () => {
  const steps = guideSteps({ ...base, equippedSlots: [1, 3, 4, 5, 6, 7, 8, 9, 10], equippedLevels: [170, 125, 110, 170], points: { spent: 4, total: 10 }, deckSpells: 0 });
  assert.deepEqual(steps.map(step => step.id), ['gear-missing', 'gear-old', 'points', 'deck']);
  assert.match(steps[1].title, /^2 piezas se quedaron atrás/);
  assert.match(steps[2].title, /6 puntos/);
});

test('the next gear bracket is announced a few levels before', () => {
  assert.equal(nextBracket(183), 185);
  assert.equal(nextBracket(245), null);
  assert.ok(ids({ ...base, level: 182 }).includes('bracket'));
  assert.ok(!ids({ ...base, level: 175 }).includes('bracket'));
});

test('jobs: ask for them, then point at profit or ready recipes', () => {
  assert.ok(ids({ ...base, jobLevels: {} }).includes('jobs'));
  assert.ok(ids({ ...base, readyRecipes: 4 }).includes('craft'));
  const profit = guideSteps({ ...base, readyRecipes: 4, bestProfit: { name: 'Pan', kamas: 1200 } });
  assert.deepEqual(profit.map(step => step.id), ['profit']);
});

test('desktop hints: first fight and reader mode', () => {
  assert.ok(ids({ ...base, fights: 0 }).includes('fight'));
  assert.ok(!ids({ ...base, fights: 0, desktop: false }).includes('fight'));
  assert.ok(ids({ ...base, readerOn: false, equippedSlots: [1, 3] }).includes('reader'));
  assert.ok(!ids({ ...base, readerOn: false }).includes('reader'), 'full gear: no reader hint');
});
