import assert from 'node:assert/strict';
import test from 'node:test';
import type { ProfessionsIndex } from './builder-data.ts';
import { jobHarvestRows, jobMonsterResources, jobRecipeRows, jobsByLevel, paginate } from './job-window-logic.ts';

const index: ProfessionsIndex = {
  version: 'prueba',
  items: [
    { id: 1, name: 'Pluma ficticia', level: 1, rarity: 1, harvest: [74, 1] },
    { id: 2, name: 'Lana ficticia', level: 20, rarity: 1, harvest: [74, 20] },
    { id: 10, name: 'Esencia tosca', level: 1, rarity: 1 },
    { id: 11, name: 'Bálsamo de babas', level: 6, rarity: 1 },
    { id: 12, name: 'Jaula de bolsillo', level: 60, rarity: 2 },
  ],
  recipes: [
    { id: 100, job_id: 74, level: 1, xp: 40, upgrade: false, result_id: 10, result_qty: 1, ingredients: [[1, 5], [2, 5]] },
    { id: 101, job_id: 74, level: 6, xp: 60, upgrade: false, result_id: 11, result_qty: 1, ingredients: [[1, 20]] },
    { id: 102, job_id: 74, level: 60, xp: 300, upgrade: false, result_id: 12, result_qty: 1, ingredients: [[2, 1]] },
    { id: 103, job_id: 40, level: 1, xp: 10, upgrade: false, result_id: 10, result_qty: 1, ingredients: [] },
  ],
};

test('rows show missing (✕) and partial (!) ingredients and which recipes are possible', () => {
  const rows = jobRecipeRows(index, 74, 40, { 1: 20, 2: 3 }, undefined);
  assert.deepEqual(rows.map(row => row.recipe.id), [100, 101, 102], 'only this job, by level');
  assert.deepEqual(rows[0].ingredients.map(i => i.state), ['ok', 'partial']);
  assert.equal(rows[0].possible, false);
  assert.equal(rows[1].possible, true);
  assert.equal(rows[2].possible, false, 'job level below the recipe');
  assert.deepEqual(jobRecipeRows(index, 74, 40, { 1: 20, 2: 3 }, undefined, { possibleOnly: true }).map(r => r.recipe.id), [101]);
  assert.equal(jobRecipeRows(index, 74, 1, {}, undefined)[0].ingredients[1].state, 'missing');
});

test('XP uses the bonuses and is 0 for recipes 30+ levels below, like the game', () => {
  const rows = jobRecipeRows(index, 74, 40, {}, { guild: 0, booster: true, potion: false, extra: 0 });
  assert.equal(rows[0].xp, 0, '39 levels above: no XP');
  assert.equal(rows[0].band, 'low');
  assert.equal(rows[1].xp, 0, '34 levels above: no XP');
  assert.equal(rows[2].xp, 450, '300 × 1.5 Booster');
  assert.equal(rows[2].band, 'locked');
  assert.deepEqual(jobRecipeRows(index, 74, 40, {}, undefined, { sort: 'xp-desc' }).map(r => r.recipe.id)[0], 102);
});

test('filters by name and level range, and pages of 10', () => {
  assert.deepEqual(jobRecipeRows(index, 74, 40, {}, undefined, { query: 'balsamo' }).map(r => r.name), ['Bálsamo de babas']);
  assert.deepEqual(jobRecipeRows(index, 74, 40, {}, undefined, { min: 2, max: 59 }).map(r => r.recipe.id), [101]);
  const many = Array.from({ length: 51 }, (_, i) => i);
  assert.deepEqual(paginate(many, 6), { page: 6, pages: 6, rows: [50] });
  assert.equal(paginate(many, 99).page, 6);
  assert.equal(paginate([], 1).pages, 1);
});

test('harvests («Cultivos») of a job, with what is unlocked', () => {
  const rows = jobHarvestRows(index, 74, 10, { 2: 4 });
  assert.deepEqual(rows.map(row => [row.item.name, row.unlocked, row.have]), [['Pluma ficticia', true, 0], ['Lana ficticia', false, 4]]);
});

test('jobs go from highest level to lowest, and alphabetically on a tie', () => {
  const jobs = [{ id: 1, name: 'Minero' }, { id: 2, name: 'Campesino' }, { id: 3, name: 'Peletero' }, { id: 4, name: 'Herbolario' }, { id: 5, name: 'Leñador' }];
  const levels = { 1: 163, 3: 173, 4: 24, 5: 24 };
  assert.deepEqual(jobsByLevel(jobs, levels).map(job => job.name), ['Peletero', 'Minero', 'Herbolario', 'Leñador', 'Campesino']);
});

test('a job that gathers from monsters (Peletero) gets the dropped raw ingredients as «Cultivos»', () => {
  const peletero: ProfessionsIndex = {
    version: 'prueba',
    items: [
      { id: 1, name: 'Lana ficticia', level: 10, rarity: 1 },
      { id: 2, name: 'Pluma ficticia', level: 3, rarity: 1 },
      { id: 3, name: 'Madera ficticia', level: 5, rarity: 1, harvest: [71, 5] },
      { id: 4, name: 'Esencia ficticia', level: 1, rarity: 1 },
      { id: 5, name: 'Baba sin monstruo', level: 1, rarity: 1 },
      { id: 9, name: 'Resultado', level: 20, rarity: 1 },
    ],
    recipes: [
      { id: 1, job_id: 74, level: 1, xp: 1, upgrade: false, result_id: 4, result_qty: 1, ingredients: [[2, 1]] },
      { id: 2, job_id: 74, level: 20, xp: 1, upgrade: false, result_id: 9, result_qty: 1, ingredients: [[1, 5], [3, 1], [4, 1], [5, 1]] },
    ],
  };
  const drops = new Map([[1, { monsters: 3, bestRate: 0.25 }], [2, { monsters: 1, bestRate: 0.5 }]]);
  const rows = jobMonsterResources(peletero, 74, { 1: 7 }, '', drops);
  assert.deepEqual(rows.map(row => [row.item.name, row.have, row.drop?.monsters]), [['Pluma ficticia', 0, 1], ['Lana ficticia', 7, 3]],
    'crafted (Esencia), harvested (Madera) and undropped ingredients stay out');
  assert.equal(jobMonsterResources(peletero, 74, {}, '').length, 3, 'before the drop table loads, every raw ingredient');
});
