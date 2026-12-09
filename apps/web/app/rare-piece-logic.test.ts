import assert from 'node:assert/strict';
import test from 'node:test';
import { keyLosses, rarePieceCheck, type SheetSummary } from './rare-piece-logic.ts';

const base: SheetSummary = { ap: 11, mp: 5, range: 0, wp: 6, mastery: 2000, resistance: 300, hp: 5000, critical: 20 };
const sheets: Record<number, SheetSummary> = {
  1: { ...base, ap: 12, mp: 6, mastery: 1700, resistance: 260 }, // relic chest: PA and PM
  2: { ...base, ap: 12, mastery: 1950, resistance: 320 }, // legendary chest with PA
  3: { ...base, mp: 6, mastery: 2010 }, // legendary chest with PM
  4: { ...base, ap: 12, mastery: 1990, resistance: 340 }, // too low level to compare
};
const sheetWith = (id: number) => sheets[id];

test('a PA+PM relic chest is a trade against the best legendary: +1 PM for mastery and resistance', () => {
  const check = rarePieceCheck({ id: 1, level: 200, quality: 5 },
    [{ id: 2, level: 200, quality: 4 }, { id: 3, level: 200, quality: 4 }, { id: 4, level: 140, quality: 4 }], 200, sheetWith);
  assert.equal(check?.alternative, 2, 'keeps the PA, then most mastery; the level 140 piece is out of range');
  assert.equal(check?.verdict, 'trade');
  assert.deepEqual([check?.diff.ap, check?.diff.mp, check?.diff.mastery, check?.diff.resistance], [0, 1, -250, -60]);
});

test('a relic that gives nothing more than a legendary is flagged as worse; ordinary pieces are not checked', () => {
  const worse = rarePieceCheck({ id: 3, level: 200, quality: 7 }, [{ id: 2, level: 200, quality: 4 }], 200,
    id => (id === 3 ? { ...base, ap: 12, mastery: 1800 } : sheets[id]));
  assert.equal(worse?.verdict, 'worse');
  assert.equal(rarePieceCheck({ id: 2, level: 200, quality: 4 }, [{ id: 3, level: 200, quality: 4 }], 200, sheetWith), null);
  assert.equal(rarePieceCheck({ id: 1, level: 200, quality: 5 }, [], 200, sheetWith), null);
});

test('equipping a piece warns about the PA and PM it takes away', () => {
  assert.deepEqual(keyLosses({ ...base, ap: 12 }, { ...base, mp: 6 }), ['1 PA']);
  assert.deepEqual(keyLosses(base, { ...base, ap: 10, range: -1 }), ['1 PA', '1 alcance']);
  assert.deepEqual(keyLosses(base, base), []);
});
