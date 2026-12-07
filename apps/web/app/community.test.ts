import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeWorkspace, openBuild } from './builder-logic.ts';
import { compositionsAt, setsFor } from './community.ts';

test('each set keeps its class and detailed roles, and drops unknown ones', () => {
  const workspace = normalizeWorkspace({ job: 4, roles: ['tank', 'dmg_melee', 'dancer'] });
  assert.equal(workspace.job, 4);
  assert.deepEqual(workspace.roles, ['dmg_melee', 'tank']);
  const other = openBuild(workspace, 'b', 'Otro');
  assert.equal(other.job, undefined, 'a new set starts without a class');
  assert.equal(openBuild(other, workspace.activeBuildId ?? 'current-build').job, 4, 'and the first one keeps its own');
  assert.equal(normalizeWorkspace({ job: 'Sram' }).job, undefined);
});

test('the summary is read by class, role and 20-level band, and parties by popularity', () => {
  const summary = { at: 1, entries: {
    'sets:4:t:200': { sets: 9, players: 6, slots: { 1: [[28228, 0.8]] } },
    'comp:200:1.4.7': { fights: 12, players: 5, win_rate: 0.9, minutes: 14 },
    'comp:200:4.4.8': { fights: 30, players: 7, win_rate: 0.7, minutes: 18 },
    'comp:220:1.2': { fights: 99, players: 9, win_rate: 1, minutes: 5 },
  } };
  assert.equal(setsFor(summary, 4, 't', 219)?.players, 6);
  assert.equal(setsFor(summary, 4, 't', 220), null);
  assert.deepEqual(compositionsAt(summary, 205).map(c => c.jobs.join('.')), ['4.4.8', '1.4.7']);
});
