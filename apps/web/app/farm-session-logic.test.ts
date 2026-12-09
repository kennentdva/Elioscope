import assert from 'node:assert/strict';
import test from 'node:test';
import { clockOf, formatDuration, perHour, sessionActive, timeToLevel } from './farm-session-logic.ts';

test('rates per hour wait for 5 minutes of play', () => {
  assert.equal(perHour(1000, 60_000), null);
  assert.equal(perHour(1000, 30 * 60_000), 2000);
  assert.equal(perHour(0, 3_600_000), null);
});

test('time to the next level follows the session pace', () => {
  // 200 XP in 30 min = 400/h; 1.420 missing ≈ 3 h 33 min.
  const ms = timeToLevel({ name: 'Peletero', xp: 200, levels: 0, toNext: 1420 }, 30 * 60_000);
  assert.equal(formatDuration(ms!), '3 h 33 min');
  assert.equal(timeToLevel({ name: 'X', xp: 200, levels: 0, toNext: null }, 30 * 60_000), null);
});

test('a session is active for 30 minutes after its last event, also past midnight', () => {
  assert.equal(sessionActive({ lastClock: 86_400_000 - 60_000 }, 5 * 60_000), true);
  assert.equal(sessionActive({ lastClock: 0 }, 31 * 60_000), false);
  assert.equal(sessionActive({ lastClock: null }, 0), false);
  assert.equal(clockOf(new Date(2026, 11, 9, 1, 2, 3, 4)), 3_723_004);
});
