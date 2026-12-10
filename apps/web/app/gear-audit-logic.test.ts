import assert from 'node:assert/strict';
import test from 'node:test';
import { auditGear } from './gear-audit-logic.ts';

const stats = (ap: number, mp: number, critical: number, resistance: number[]) => ({ ap, mp, critical, resistance });

test('the score caps each stat at the proposal and lists the gaps, worst first', () => {
  const audit = auditGear({ 1: 10 }, stats(12, 4, 40, [300, 200, 250, 260]), stats(11, 5, 20, [400, 400, 400, 400]));
  // PA 100 % (surplus doesn't count), PM 80 %, crítico 100 %, resistencia mínima 50 %.
  assert.equal(audit.score, 83);
  assert.deepEqual(audit.short.map(row => row.label), ['Resistencia mínima', 'PM']);
});

test('without a proposal there is no score, but empty core slots are still named', () => {
  const audit = auditGear({ 1: 10, 2: 11, 13: 12 }, stats(6, 3, 0, [0, 0, 0, 0]), null);
  assert.equal(audit.score, null);
  assert.equal(audit.empty.length, 10);
  assert.ok(!audit.empty.includes('Segunda mano') && !audit.empty.includes('Mascota'), 'optional slots are not gaps');
  assert.equal(auditGear({}, stats(6, 3, 0, []), stats(0, 0, 0, [])).score, null, 'nothing to compare');
});
