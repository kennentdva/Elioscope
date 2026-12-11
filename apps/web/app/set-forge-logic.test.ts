import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  levelBracket,
  applyTemplate, baseCharacter, buildForgeRequest, costLine, genericClass, missingNationRings, defaultForm, describeShortfall, flatForPercent, isPresetPoints, knownPrices, percentForFlat, setSheet, socketPrepSummary,
  type ClassRole, type ForgeForm, type ForgeResult,
} from './set-forge-logic.ts';
import { typicalPoints } from './characteristics-logic.ts';
import { characterSheet } from './character-sheet-logic.ts';
import { enchantmentWarnings, setEnchantmentCharacteristics } from './enchantments-logic.ts';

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
  const request = buildForgeRequest({ ...defaultForm, floor: 30, targets: { ap: 12, mp: 0, range: 0, wp: 0, critical: 40, resistance: 50 } }, index,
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

test('Tymador values both convertible masteries in either stance, including mastery from equipment shards', async () => {
  const index = await loadIndex();
  const gear = [{ characteristics: { mastery_melee: 36 } }, { characteristics: { mastery_melee: 114 } },
    { characteristics: { mastery_distance: 96, mastery_critical: 20 } }];
  const form = { ...defaultForm, extras: ['mastery_critical' as const], classId: 13 };
  for (const reach of ['melee', 'distance'] as const) {
    const scenario = { ...form, reach };
    const request = buildForgeRequest(scenario, index, { level: 170, aptitudes: { ap: 0, mp: 0, critical: 0, resistance: 0 } });
    assert.deepEqual(new Set(request.damage_masteries), new Set(['mastery_melee', 'mastery_distance', 'mastery_critical']));
    assert.equal(setSheet(gear, scenario, {}).mastery, 266);
  }
  assert.equal(setSheet(gear, { ...form, classId: 0, reach: 'distance' }, {}).mastery, 116);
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
  const form = applyTemplate({ ...defaultForm, priorities: ['resistance', 'hp'] }, role, 215);
  assert.deepEqual(form.priorities, ['mastery', 'resistance', 'hp']);
  assert.equal(form.reach, 'distance');
  assert.deepEqual(form.extras, ['mastery_critical']);
  assert.equal(form.elements.length, 3);
  assert.deepEqual(form.targets, { ap: 13, mp: 5, range: 3, wp: 8, critical: 60, resistance: 0 });
});

test('shards and sublimations the player types in are added to the base', async () => {
  const index = await loadIndex();
  const aptitudes = { ap: 0, mp: 0, critical: 0, resistance: 40 };
  const request = buildForgeRequest({ ...defaultForm, bonus: { mastery: 300, resistance: 60, hp: 500, critical: 5 } }, index, { level: 200, aptitudes });
  assert.deepEqual(request.base, { hp: 2550, ap: 6, mp: 3, wp: 6, critical: 8, res_elemental: 100, mastery_elemental: 300 });
});

test('prices come from the reviewed catalog, then the latest own trade per unit', () => {
  const catalog = { version: 'x', equipment: [], candidates: [{ item_id: 7, option: { kamas: 1000 } }, { item_id: 8, option: { kamas: null } }] } as never;
  const prices = knownPrices([
    { kind: 'purchase', id: 'a', occurred_at: 2, item_id: 7, quantity: 2, kamas: 3000 },
    { kind: 'sale', id: 'b', occurred_at: 1, item_id: 7, quantity: 1, kamas: 9999 },
    { kind: 'sale_notice', id: 'c', occurred_at: 3, quantity: 1, kamas: 5 },
  ], catalog);
  assert.deepEqual([...prices], [[7, 1500]]);
});

test('owned pieces, prices and a budget travel to the engine', async () => {
  const index = await loadIndex();
  const [a, b] = index.items.filter((item: { characteristics?: unknown }) => item.characteristics);
  const aptitudes = { ap: 0, mp: 0, critical: 0, resistance: 0 };
  const options = { level: 200, aptitudes, inventory: { [a.item_id]: 1 }, prices: new Map([[b.item_id, 5000]]) };
  const request = buildForgeRequest({ ...defaultForm, budget: 2_000_000 }, index, options);
  assert.deepEqual(request.minimums.at(-1), { target: { kind: 'savings' }, value: -2_000_000 });
  const piece = (id: number) => request.pieces.find(p => p.item_id === id)!;
  assert.equal(piece(a.item_id).owned, true);
  assert.equal(piece(b.item_id).kamas, 5000);
  const only = buildForgeRequest({ ...defaultForm, onlyOwned: true }, index, options);
  assert.deepEqual(only.pieces.map(p => p.item_id), [a.item_id]);
  assert.throws(() => buildForgeRequest({ ...defaultForm, onlyOwned: true }, index, { level: 200, aptitudes }), /piezas anotadas/);
});

test('the cost line says what is owned, what to buy and what has no price', () => {
  const item = { slot: 1, item_id: 1, unverified: false, owned: false, kamas: null };
  assert.equal(costLine({ items: [item, item], owned_pieces: 2, kamas: 0, unpriced_pieces: 0 }), 'Ya tienes todas las piezas.');
  assert.match(costLine({ items: [item, item, item], owned_pieces: 1, kamas: 1250000, unpriced_pieces: 1 }),
    /^Tienes 1 · Comprar 2: 1.250.000 K \+ 1 sin precio conocido$/);
});

test('characteristic points feed SetForge base stats without unknown WASM keys and reach 13 AP on a lv 170 Sacrier tank', async () => {
  const index = await loadIndex();
  const mod = await import('../../../packages/core/pkg/elioscope_core.js');
  await mod.default({ module_or_path: await readFile(new URL('../../../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url)) });
  const tankPoints = typicalPoints(170, { role: 'defensive', reach: 'melee' });
  assert.equal(isPresetPoints({}, 170), true);
  assert.equal(isPresetPoints(tankPoints, 170), true);
  assert.equal(isPresetPoints({ major_ap: 1, int_res: 3 }, 170), false);

  const form = {
    ...defaultForm,
    floor: 30,
    elements: [0, 2],
    reach: 'melee' as const,
    extras: [],
    priorities: ['resistance', 'hp', 'mastery'] as ForgeForm['priorities'],
    targets: { ap: 13, mp: 5, range: 0, wp: 6, critical: 0, resistance: 0 },
  };
  const request = buildForgeRequest(form, index, {
    level: 170,
    aptitudes: { ap: 0, mp: 0, critical: 0, resistance: 0 },
    points: tankPoints,
  });
  assert.equal(request.base.ap, 7, 'Major AP raises base AP from 6 to 7');
  assert.equal(request.base.mp, 4, 'Major MP raises base MP from 3 to 4');
  assert.equal(request.base.res_elemental, 150, '10 Int res + Major res = +150 elemental res');
  assert.equal(request.base.block, 20, '20 points in % de anticipación');
  const result: ForgeResult = JSON.parse(mod.forgeSet(JSON.stringify(request)));
  assert.ok(result.proposals.length > 0);
  assert.equal(result.proposals[0].shortfalls.length, 0);
  assert.ok(result.proposals[0].totals.ap >= 13);
  const byId = new Map(index.items.map((item: { item_id: number }) => [item.item_id, item]));
  const sheet = setSheet(result.proposals[0].items.map(i => byId.get(i.item_id) as never), form, request.base, 28 * 4);
  assert.equal(sheet.totals.hp, Math.floor(result.proposals[0].totals.hp * (1 + 28 * 4 / 100)));

  // End-to-end Sacrier tank lv 170: template + forged pieces + shards + sublimations -> CharacterSheet
  const templates = JSON.parse(await readFile(new URL('./class-templates.json', import.meta.url), 'utf8'));
  const sacrierTank: ClassRole = templates.classes.find((c: { id: number }) => c.id === 11).roles.find((r: ClassRole) => r.role === 'defensive');
  const tankForm = { ...applyTemplate(defaultForm, sacrierTank, 170), floor: 30 };
  const tankReq = buildForgeRequest(tankForm, index, {
    level: 170,
    aptitudes: { ap: 0, mp: 0, critical: 0, resistance: 0 },
    points: tankPoints,
  });
  const tankRes: ForgeResult = JSON.parse(mod.forgeSet(JSON.stringify(tankReq)));
  const top = tankRes.proposals[0];
  assert.ok(top);
  assert.equal(top.shortfalls.length, 0);
  assert.ok(top.totals.ap >= 12 && top.totals.mp >= 6);

  const equipped = Object.fromEntries(top.items.map(i => [i.slot, i.item_id]));
  const itemMap = new Map<number, { level: number; rarity: 'ordinary' | 'relic' | 'epic'; characteristics?: Record<string, unknown> }>(
    index.items.map((item: { item_id: number; level: number; rarity: 'ordinary' | 'relic' | 'epic'; characteristics?: Record<string, unknown> }) => [item.item_id, item]),
  );
  // Add level-8 shards (doubled HP on Helmet 9, doubled Fire Res on Breastplate 10) + Solidez II [1, 2, 1]
  const enchantments = {
    9: {
      sockets: [
        { color: 1 as const, shard: 27097, level: 8 },
        { color: 2 as const, shard: 27105, level: 8 },
        { color: 1 as const, shard: 27107, level: 8 },
        { color: 3 as const, shard: 27109, level: 8 },
      ],
      sublimation: 27120, // Solidez II [1, 2, 1]
    },
    10: {
      sockets: [
        { color: 2 as const, shard: 27105, level: 8 },
        { color: 3 as const, shard: 27106, level: 8 },
      ],
    },
  };
  assert.deepEqual(enchantmentWarnings(equipped, enchantments, index.sublimations ?? [], id => itemMap.get(id)), []);
  const shardChars = setEnchantmentCharacteristics(equipped, enchantments, id => itemMap.get(id));
  const fullSheet = characterSheet(
    [...Object.values(equipped).map(id => itemMap.get(id)?.characteristics as never), ...shardChars],
    170,
    tankPoints,
  );
  assert.equal(fullSheet.values.ap, top.totals.ap);
  assert.equal(fullSheet.values.mp, top.totals.mp);
  assert.equal(fullSheet.values.barrier, 4);
  assert.ok(fullSheet.values.block >= 20);
  assert.ok(fullSheet.values.hp > 10000, 'Sacrier tank lv 170 exceeds 10,000 HP with % PdV and shards');
  assert.ok(Math.min(...fullSheet.resistancePercent) >= 72, 'Sacrier tank lv 170 reaches >=72 % in all 4 elements');
});

test('pieces with uncomputed passives, over the rarity cap, or unpriced top rarities with a budget stay out unless owned or pinned', async () => {
  const index = await loadIndex();
  const aptitudes = { ap: 0, mp: 0, critical: 0, resistance: 0 };
  const passive = index.items.find((item: { item_id: number }) => item.item_id === 33395);
  assert.ok(passive?.passives?.length, 'Dofus Púrpura is searchable and flagged');
  const ids = (req: ReturnType<typeof buildForgeRequest>) => new Set(req.pieces.map(p => p.item_id));
  assert.equal(ids(buildForgeRequest(defaultForm, index, { level: 200, aptitudes })).has(33395), false);
  assert.equal(ids(buildForgeRequest(defaultForm, index, { level: 200, aptitudes, inventory: { 33395: 1 } })).has(33395), true);
  const legendary = index.items.find((item: { quality?: number; passives?: unknown }) => item.quality === 4 && !item.passives);
  assert.ok(legendary);
  const base = { level: 245, aptitudes };
  assert.equal(ids(buildForgeRequest(defaultForm, index, base)).has(legendary.item_id), true);
  assert.equal(ids(buildForgeRequest({ ...defaultForm, maxQuality: 3 }, index, base)).has(legendary.item_id), false);
  assert.equal(ids(buildForgeRequest({ ...defaultForm, budget: 1_000_000 }, index, base)).has(legendary.item_id), false);
  assert.equal(ids(buildForgeRequest({ ...defaultForm, budget: 1_000_000 }, index, { ...base, prices: new Map([[legendary.item_id, 5000]]) })).has(legendary.item_id), true);
});

test('a nation sword in a set needs its nation ring', () => {
  assert.deepEqual(missingNationRings([26494, 1]), [{ sword: 26494, ring: 26575 }]);
  assert.deepEqual(missingNationRings([26494, 26575]), []);
  assert.deepEqual(missingNationRings([26593]), [], 'Espada eterna has no ring');
});

test('the optimizer refuses an unavailable, overlevel or incompatible fixed piece', () => {
  const piece = { item_id: 42, name: 'Fija', level: 100, slot_ids: [1], blocked_slots: [2], characteristics: { ap: 1 } };
  const shield = { ...piece, item_id: 43, name: 'Escudo', slot_ids: [2], blocked_slots: [] };
  const index = { items: [piece, shield] } as unknown as Parameters<typeof buildForgeRequest>[1];
  const options = { level: 170, aptitudes: { ap: 0, mp: 0, critical: 0, resistance: 0 } };
  assert.throws(() => buildForgeRequest(defaultForm, index, { ...options, pinned: { 1: 999 } }), /catálogo/);
  assert.throws(() => buildForgeRequest(defaultForm, index, { ...options, level: 90, pinned: { 1: 42 } }), /nivel/);
  assert.throws(() => buildForgeRequest(defaultForm, index, { ...options, pinned: { 1: 42, 2: 43 } }), /incompatibles/);
  assert.deepEqual(buildForgeRequest(defaultForm, index, { ...options, pinned: { 1: 42 } }).pinned, { 1: 42 });
});

test('a class without public builds gets generic roles from the typical values', async () => {
  const templates = JSON.parse(await readFile(new URL('./class-templates.json', import.meta.url), 'utf8'));
  const generic = genericClass(templates.typical, 20, 'Belíade');
  assert.deepEqual(generic.roles.map(r => r.role), ['damage', 'healing', 'defensive', 'support']);
  const tank = generic.roles.find(r => r.role === 'defensive')!;
  assert.ok(tank.targets.every(t => t.ap >= 7 && t.mp >= 3 && t.critical === 0));
  const form = applyTemplate(defaultForm, tank, 170);
  assert.equal(form.priorities[0], 'resistance');
});

test('pieces start at the gear step of the build level, minus the margin asked', () => {
  assert.equal(levelBracket(170), 170);
  assert.equal(levelBracket(175), 170);
  assert.equal(levelBracket(184), 170);
  assert.equal(levelBracket(185), 185);
  assert.equal(levelBracket(245), 245);
  assert.equal(levelBracket(10), 0);
});

test('prices: the newest scan or own trade wins; then the Catálogo price; the game average only as a last resort', () => {
  // Changed on purpose (2026-12-09): the owner wants the newest market price, and the game's
  // average price is not kept up to date by the game, so it never beats a real one.
  const prices = knownPrices;
  const catalog = { candidates: [{ item_id: 1, option: { kamas: 500 } }, { item_id: 1, option: { kamas: 900 } }, { item_id: 5, option: { kamas: 70 } }] } as unknown as Parameters<typeof prices>[1];
  const records = [
    { kind: 'purchase', id: 'p', occurred_at: 100, item_id: 2, quantity: 2, kamas: 300 },
    { kind: 'purchase', id: 'q', occurred_at: 900, item_id: 4, quantity: 1, kamas: 60 },
  ] as unknown as Parameters<typeof prices>[0];
  const known = prices(records, catalog,
    { 1: { kamas: 10, at: 50 }, 2: { kamas: 20, at: 10 }, 3: { kamas: 30, at: 5 }, 4: { kamas: 40, at: 1 } },
    { 2: { kamas: 99, at: 500 }, 4: { kamas: 44, at: 800 } });
  assert.equal(known.get(1), 500, 'the Catálogo price beats the game average, however recent');
  assert.equal(known.get(2), 99, 'today\'s scan beats an older own purchase');
  assert.equal(known.get(4), 60, 'a newer own purchase beats an older scan');
  assert.equal(known.get(3), 30, 'only the average is known');
  assert.equal(known.get(5), 70, 'only the Catálogo price is known');
});

test('socketPrepKamas adds socket preparation cost only to non-owned socketable pieces', () => {
  const helmet = { item_id: 10, name: 'Casco', level: 150, slot_ids: [9], blocked_slots: [], characteristics: { hp: 100 } };
  const ownedBelt = { item_id: 11, name: 'Cinturón', level: 150, slot_ids: [5], blocked_slots: [], characteristics: { hp: 100 } };
  const pet = { item_id: 12, name: 'Mascota', level: 50, slot_ids: [13], blocked_slots: [], characteristics: { hp: 100 } };
  const index = { items: [helmet, ownedBelt, pet] } as unknown as Parameters<typeof buildForgeRequest>[1];
  const req = buildForgeRequest(defaultForm, index, {
    level: 170,
    aptitudes: { ap: 0, mp: 0, critical: 0, resistance: 0 },
    inventory: { 11: 1 },
    prices: new Map([[10, 20000], [11, 20000], [12, 20000]]),
    socketPrepKamas: 15000,
  });
  const byId = new Map(req.pieces.map(p => [p.item_id, p.kamas]));
  assert.equal(byId.get(10), 35000, 'non-owned socketable helmet includes socket prep');
  assert.equal(byId.get(11), 20000, 'owned belt does not add socket prep');
  assert.equal(byId.get(12), 20000, 'non-socketable pet does not add socket prep');
  assert.deepEqual(
    socketPrepSummary({
      items: [
        { slot: 9, item_id: 10, unverified: false, owned: false, kamas: 35000 },
        { slot: 5, item_id: 11, unverified: false, owned: true, kamas: 20000 },
        { slot: 13, item_id: 12, unverified: false, owned: false, kamas: 20000 },
      ],
    }, 15000),
    { pieces: 1, total: 15000 },
  );
});
