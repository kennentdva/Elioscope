import assert from 'node:assert/strict';
import test from 'node:test';
import { teamCoverage, teamNeeds } from './team-comp.ts';

test('a damage build asks for a tank and a healer first', () => {
  const needs = teamNeeds(['dmg_melee'], 13);
  assert.deepEqual(needs.map(need => need.role), ['Tanque', 'Curación', 'Apoyo']);
  assert.deepEqual(needs[0].classes, [11, 1]);
});

test('the build own class is never suggested and a tank does not ask for a tank', () => {
  const needs = teamNeeds(['tank'], 11);
  assert.equal(needs[0].role, 'Curación');
  assert.ok(needs.every(need => !need.classes.includes(11)));
});

import { usualClasses } from './team-comp.ts';
import type { DungeonEntry } from './builder-data.ts';

test('your usual group fills a need when one of its classes plays that role', () => {
  const fight = (icons: string[]) => ({ allies: icons.map((icon, i) => ({ name: `a${i}`, damage: 0, healing: 0, classIcon: icon })) }) as unknown as DungeonEntry;
  const keys: Record<string, number> = { sacrier: 11, eniripsa: 7, cra: 9 };
  const usual = usualClasses([
    fight(['https://x/logo-sacrier.png', 'https://x/logo-eniripsa.png']),
    fight(['https://x/logo-sacrier.png', 'https://x/logo-cra.png']),
    fight(['http://127.0.0.1:9/icons/class/eniripsa.png']),
  ], key => keys[key]);
  assert.deepEqual(usual, [11, 7]);
  const needs = teamNeeds(['dmg_melee'], 13, usual);
  assert.equal(needs[0].usual, 11);
  assert.equal(needs[1].usual, 7);
  assert.equal(needs[2].usual, undefined);
});

test('a group shows who covers each role and suggests classes not already in it for the gaps', () => {
  const { roles, missing } = teamCoverage([
    { title: 'Muro', roles: ['tank'], job: 11 },
    { title: 'Flechas', roles: ['dmg_distance'], job: 9 },
    { title: 'Golpes', roles: ['dmg_melee', 'support'], job: 8 },
  ]);
  assert.deepEqual(roles.find(role => role.role === 'Daño')?.by, ['Flechas', 'Golpes']);
  assert.deepEqual(missing.map(role => role.role), ['Curación', 'Posicionamiento']);
  assert.ok(!missing.some(role => role.classes.some(id => [11, 9, 8].includes(id))), 'no class already in the group');
  assert.equal(teamCoverage(Array.from({ length: 8 }, (_, i) => ({ title: `B${i}`, roles: ['heal' as const] }))).roles[1].by.length, 6, 'six at most');
});
