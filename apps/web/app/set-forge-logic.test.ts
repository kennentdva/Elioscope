import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  applyTemplate, baseCharacter, buildForgeRequest, defaultForm, describeShortfall, flatForPercent, percentForFlat, setSheet,
  type ClassRole, type ForgeResult,
} from './set-forge-logic.ts';

const loadIndex = async () => JSON.parse(await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8'));

test('resistance percent and flat points convert both ways like the game', () => {
  assert.equal(percentForFlat(0), 0);
  assert.equal(percentForFlat(100), 20);
  assert.equal(percentForFlat(277), 46);
  for (const percent of [10, 33, 50, 62, 76]) {
    const flat = flatForPercent(percent);
    assert.ok(percentForFlat(flat) >= percent && percentForFlat(flat - 1) < percent, `${percent} % needs ${flat} points`);
  }
});

test('the request carries the in-game base, characteristics and only the minimums asked for', async () => {
  const index = await loadIndex();
  const aptitudes = { ap: 1, mp: 1, critical: 20, resistance: 40 };
  const request = buildForgeRequest({ ...defaultForm, targets: { ap: 12, mp: 0, range: 0, wp: 0, critical: 40, resistance: 50 } }, index,
    { level: 200, aptitudes, pinned: { 1: 26494 }, banned: [3608] });
  assert.deepEqual(request.base, { hp: 2050, ap: 7, mp: 4, wp: 6, critical: 23, res_elemental: 40 });
  assert.deepEqual(request.minimums, [
    { target: { kind: 'stat', key: 'ap' }, value: 12 },
    { target: { kind: 'stat', key: 'range' }, value: 0 },
    { target: { kind: 'stat', key: 'critical' }, value: 40 },
    { target: { kind: 'resistance_min' }, value: flatForPercent(50) },
  ]);
  assert.equal(request.min_level, 170);
  assert.deepEqual(request.damage_masteries, ['mastery_melee']);
  assert.ok(request.pieces.some(piece => piece.nation), 'nation pieces travel flagged; the engine decides');
  assert.equal(request.allow_nation, false);
  assert.throws(() => buildForgeRequest({ ...defaultForm, elements: [] }, index, { level: 200, aptitudes }), /elemento/);
});

test('the sheet shown for a proposal matches what SetForge counted', async () => {
  const index = await loadIndex();
  const mod = await import('../../../packages/core/pkg/elioscope_core.js');
  await mod.default({ module_or_path: await readFile(new URL('../../../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url)) });
  const form = { ...defaultForm, elements: [0, 1], extras: ['mastery_critical' as const], targets: { ...defaultForm.targets, ap: 12, mp: 4 } };
  const aptitudes = { ap: 1, mp: 0, critical: 10, resistance: 0 };
  const request = buildForgeRequest(form, index, { level: 140, aptitudes });
  const result: ForgeResult = JSON.parse(mod.forgeSet(JSON.stringify(request)));
  assert.ok(result.proposals.length >= 2);
  assert.equal(result.proposals[0].style, 'priority');
  const byId = new Map(index.items.map((item: { item_id: number }) => [item.item_id, item]));
  for (const proposal of result.proposals) {
    const sheet = setSheet(proposal.items.map(item => byId.get(item.item_id) as never), form, baseCharacter(140, aptitudes));
    assert.equal(sheet.mastery, proposal.mastery);
    assert.deepEqual(sheet.resistance, proposal.resistance);
    assert.equal(sheet.totals.ap, proposal.totals.ap);
    assert.ok(proposal.shortfalls.length || sheet.totals.ap >= 12, 'the AP minimum holds on the sheet');
  }
});

test('shortfalls tell an impossible goal from one not found', () => {
  assert.match(describeShortfall({ target: { kind: 'stat', key: 'ap' }, wanted: 20, reached: 14, impossible: true }), /Imposible.*20 de PA.*14/);
  assert.match(describeShortfall({ target: { kind: 'resistance_min' }, wanted: flatForPercent(70), reached: 300, impossible: false }), /No encontré.*70 %.*Puede que exista/);
});

test('a class template fills the form from the nearest sampled level', () => {
  const role: ClassRole = { role: 'damage', builds: 40, reach: 'distance', extras: ['mastery_critical'], elements: 3,
    targets: [{ level: 140, ap: 12, mp: 4, range: 2, wp: 6, critical: 35 }, { level: 230, ap: 13, mp: 5, range: 3, wp: 8, critical: 60 }] };
  const form = applyTemplate(defaultForm, role, 215);
  assert.equal(form.reach, 'distance');
  assert.deepEqual(form.extras, ['mastery_critical']);
  assert.equal(form.elements.length, 3);
  assert.deepEqual(form.targets, { ap: 13, mp: 5, range: 3, wp: 8, critical: 60, resistance: 0 });
});
