import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  aptitudeLimitWarnings,
  blockedSlotsMap,
  buildLedgerExport,
  applyMarketTrade,
  buildSolvePayload,
  createDungeonEntry,
  correctMarketTrade,
  deleteMarketRecord,
  findShiftedSaleNotices,
  hasMatchingTrade,
  extractLedgerTotals,
  formatAdjustment,
  formatCount,
  importScopedLedger,
  listBuilds,
  openBuild,
  deleteBuild,
  localMidnightUtcMs,
  mergeLedgerRecords,
  normalizeWorkspace,
  parseCatalog,
  parseLedgerImport,
  suggestMarketKamas,
  promoteIndexItemToCatalog,
  removeCatalogItem,
  saveSetProposal,
  summarizeEquippedSet,
  listSetEquipment,
  equipmentTypeGroups,
  equipmentStatValue,
  sortByStat,
  filterSetEquipment,
  noEquipmentFilters,
  previewEquip,
  equipWith,
  equipmentEnchantmentsAfterChange,
} from './builder-logic.ts';
import { exampleCatalog, initialWorkspace, legacyBuildId } from './builder-data.ts';

test('changing gear keeps enchantments only on the same piece and slot', () => {
  const sockets = { sockets: [{ color: 1 as const }] };
  assert.deepEqual(equipmentEnchantmentsAfterChange({ 1: 42, 2: 43, 9: 44 }, { 1: 55, 9: 44 }, { 1: sockets, 2: sockets, 9: sockets }), { 9: sockets });
});

test('switching sets preserves a fixed piece from the real index even before catalog review', () => {
  const fixed = { ...initialWorkspace, activeBuildId: 'fixed', pins: { 9: 14999 } };
  const other = openBuild(fixed, 'other');
  assert.deepEqual(openBuild(other, 'fixed').pins, fixed.pins);
});

test('a new build starts with every characteristic point free, whatever the open build had', () => {
  const spent = { ...initialWorkspace, activeBuildId: 'old', points: { str_melee: 20, agi_dodge: 10 } };
  const fresh = openBuild(spent, 'new', 'Nueva');
  assert.ok(!fresh.points || Object.keys(fresh.points).length === 0, 'no points applied on a new build');
  assert.deepEqual(openBuild(fresh, 'old').points, spent.points, 'the old build keeps its own');
});

test('equipment can be filtered by exact game type and a positive domain or variable resistance', () => {
  const baseline = { slot: 1, name: 'Arma', level: 150, reviewed: false, stats: { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] } };
  const rows = [
    { ...baseline, id: 1, equipmentTypeId: 117, characteristics: { random_masteries: [{ value: 25, elements: 2 }] } },
    { ...baseline, id: 2, equipmentTypeId: 110, characteristics: { mastery_earth: 50, random_resistances: [{ value: 20, elements: 1 }] } },
  ];
  assert.deepEqual(filterSetEquipment(rows, { ...noEquipmentFilters, typeId: 117, stat: 'mastery_elemental' }).map(row => row.id), [1]);
  assert.deepEqual(filterSetEquipment(rows, { ...noEquipmentFilters, stat: 'resistance' }).map(row => row.id), [2]);
});

test('the weapon families collapse 1H/2H subtypes while keeping off-hand Shield/Dagger and hiding empty types', () => {
  const types = { 101: 'Hacha (Dos manos)', 117: 'Arco (Dos manos)', 110: 'Espada (Una mano)', 112: 'Daga (Segunda mano)', 189: 'Escudo (Segunda mano)', 518: 'Arma a 1 mano', 519: 'Arma a 2 manos', 520: 'Segunda mano', 134: 'Casco' };
  const groups = equipmentTypeGroups(types, new Set([101, 117, 110, 112, 189]));
  const one = groups.find(group => group.label === 'Arma a 1 mano');
  const two = groups.find(group => group.label === 'Arma a 2 manos');
  assert.deepEqual(one?.ids, [110]);
  assert.deepEqual(two?.ids, [101, 117]);
  // Individual main-hand weapon kinds (Hacha, Arco, Espada) are not listed as separate filter options.
  assert.equal(groups.some(group => group.label === 'Hacha' || group.label === 'Arco' || group.label === 'Espada'), false);
  // Off-hand keeps Escudo and Daga.
  assert.deepEqual(groups.filter(group => group.group === 'Segunda mano').map(group => group.label), ['Toda la segunda mano', 'Daga', 'Escudo']);
  assert.deepEqual(groups.find(group => group.label === 'Escudo')?.ids, [189]);
  assert.deepEqual(groups.find(group => group.label === 'Daga')?.ids, [112]);
  assert.equal(groups.some(group => group.label === 'Casco'), false, 'no Casco in these rows');
  const baseline = { slot: 1, name: 'Arma', level: 150, reviewed: false, stats: { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] } };
  const rows = [{ ...baseline, id: 1, equipmentTypeId: 117 }, { ...baseline, id: 2, equipmentTypeId: 110 }, { ...baseline, id: 3, equipmentTypeId: 101 }];
  assert.deepEqual(filterSetEquipment(rows, { ...noEquipmentFilters, typeIds: two!.ids }).map(row => row.id), [1, 3]);
  const stats = { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] };
  const index = { version: 't', equipment_types: types, items: [
    { item_id: 7, name: 'Arco de prueba', level: 150, rarity: 'rare', slot_ids: [1], blocked_slots: [2], stats, equipment_type_id: 117 },
    { item_id: 8, name: 'Espada de prueba', level: 150, rarity: 'rare', slot_ids: [1], blocked_slots: [], stats, equipment_type_id: 110 },
  ] } as unknown as Parameters<typeof listSetEquipment>[1];
  assert.deepEqual(listSetEquipment(null, index, 150, 0, '2 manos').map(row => row.id), [7]);
  assert.deepEqual(listSetEquipment(null, index, 150, 0, 'arco').map(row => row.id), [7]);
  assert.deepEqual(blockedSlotsMap({ 1: 7 }, index, null), { 2: 7 });
  assert.deepEqual(blockedSlotsMap({ 1: 8 }, index, null), {});
});

test('equipment sorts by the amount of a statistic and leaves out unwanted masteries', () => {
  const baseline = { slot: 3, name: 'Pieza', level: 150, reviewed: false, stats: { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] } };
  const rows = [
    { ...baseline, id: 1, characteristics: { mastery_fire: 40, mastery_water: 40, mastery_melee: 30 } },
    { ...baseline, id: 2, characteristics: { random_masteries: [{ value: 90, elements: 2 }] } },
    { ...baseline, id: 3, characteristics: { mastery_distance: 70 } },
  ];
  assert.equal(equipmentStatValue(rows[1], 'mastery_elemental'), 90);
  assert.equal(equipmentStatValue(rows[0], 'mastery_elemental'), 40);
  assert.deepEqual(sortByStat(rows, 'mastery_elemental').map(row => row.id), [2, 1, 3]);
  assert.deepEqual(filterSetEquipment(rows, { ...noEquipmentFilters, exclude: ['mastery_melee'] }).map(row => row.id), [2, 3]);
});

test('resistance sorts by the total over the four elements, so «in 3 elements» beats «in 1 element»', () => {
  const baseline = { slot: 3, name: 'Pieza', level: 150, reviewed: false };
  const rows = [
    { ...baseline, id: 1, stats: { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] }, characteristics: { random_resistances: [{ value: 50, elements: 1 }] } },
    { ...baseline, id: 2, stats: { ap: 0, mp: 0, critical: 0, resistance: [0, 0, 0, 0] }, characteristics: { random_resistances: [{ value: 50, elements: 3 }] } },
    { ...baseline, id: 3, stats: { ap: 0, mp: 0, critical: 0, resistance: [30, 30, 30, 30] }, characteristics: { res_elemental: 30 } },
    { ...baseline, id: 4, stats: { ap: 0, mp: 0, critical: 0, resistance: [80, 0, 0, 0] }, characteristics: { res_fire: 80 } },
  ];
  assert.deepEqual(rows.map(row => equipmentStatValue(row, 'resistance')), [50, 150, 120, 80]);
  assert.deepEqual(sortByStat(rows, 'resistance').map(row => row.id), [2, 3, 4, 1]);
});

test('the Constructor can select real indexed gear above level 20 without adding it to the solver', async () => {
  const index = JSON.parse(await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8'));
  const real = index.items.find((item: { level: number; name: string }) => item.level === 170 && /Achuchona/.test(item.name));
  assert.ok(real);
  const slot = real.slot_ids[0];
  const rows = listSetEquipment(null, index, 20, slot, real.name.toUpperCase());
  const row = rows.find(item => item.id === real.item_id);
  assert.equal(row?.level, 170);
  assert.equal(row?.reviewed, false);
  const current = normalizeWorkspace({ ...initialWorkspace, level: 170, equipped: { [slot]: real.item_id } });
  assert.ok(summarizeEquippedSet(current, { version: index.version, candidates: [], equipment: [] }, index));
  assert.ok(!buildSolvePayload(current, exampleCatalog).request.candidates.some(item => item.item_id === real.item_id));
});

test('equipped gear, fixations and an accepted proposal survive reopening each set', async () => {
  const engine = await loadWasmEngine();
  const start = normalizeWorkspace({
    ...initialWorkspace,
    inventory: { 9257: 1 },
    equipped: { 6: 9257, 7: 9495, 99: 42, 5: -1 },
    pins: { 6: 9257, 7: 9495 },
    points: { major_ap: 1, int_res: 10 },
    enchantments: { 7: { sockets: [{ color: 3, shard: 27094, level: 8 }], sublimation: 27112 } },
  });
  assert.deepEqual(start.equipped, { 6: 9257, 7: 9495 });
  assert.deepEqual(start.points, { major_ap: 1, int_res: 10 });
  assert.deepEqual(start.enchantments, { 7: { sockets: [{ color: 3, shard: 27094, level: 8 }], sublimation: 27112 } });
  const input = buildSolvePayload(start, exampleCatalog);
  assert.deepEqual(input.inventory, [{ item_id: 9257, quantity: 1 }, { item_id: 9495, quantity: 1 }]);
  assert.deepEqual(start.inventory, { 9257: 1 });
  const result = JSON.parse(engine.solveInventoryBuild(JSON.stringify(input)));
  const saved = saveSetProposal(start, exampleCatalog, result.build);
  const second = openBuild(saved, 'second', 'Segundo');
  assert.deepEqual(second.equipped, {});
  assert.deepEqual(second.enchantments, {});
  assert.equal(second.savedProposal, undefined);
  const reopened = openBuild(normalizeWorkspace(structuredClone(second)), 'current-build');
  assert.deepEqual(reopened.equipped, start.equipped);
  assert.deepEqual(reopened.pins, start.pins);
  assert.deepEqual(reopened.points, start.points);
  assert.deepEqual(reopened.enchantments, start.enchantments);
  assert.deepEqual(reopened.savedProposal?.items, result.build.items.map(({ item_id, slot }: { item_id: number; slot: number }) => ({ item_id, slot })));
});

test('current equipment only yields totals when every recorded piece resolves unambiguously', () => {
  const current = normalizeWorkspace({ ...initialWorkspace, equipped: { 6: 9257, 7: 9495 }, aptitudes: { ap: 1, resistance: 4 } });
  assert.deepEqual(summarizeEquippedSet(current, exampleCatalog), { ap: 9, mp: 3, critical: 4, resistance: [9, 9, 9, 9] });
  assert.equal(summarizeEquippedSet({ ...current, equipped: { ...current.equipped, 5: 999999 } }, exampleCatalog), null);
  assert.equal(summarizeEquippedSet({ ...current, equipped: { 6: 9257, 7: 9495 } }, {
    ...exampleCatalog,
    candidates: exampleCatalog.candidates.map(candidate => candidate.item_id === 9257 ? { ...candidate, blocked_slots: [7] } : candidate),
  }), null);
});

test('OCR suggests a complete, unambiguous integer price', () => {
  for (const amount of ['12500', '12.500', '12 500', '12\u00a0500', '12\u202f500']) {
    assert.equal(suggestMarketKamas(`Amuleto · ${amount} kamas`), '12500');
  }
  assert.equal(suggestMarketKamas('1 234 567§'), '1234567');
  for (const line of ['12,50 kamas', '12.50 Kamas', '12 50 kamas', '1.234 567 kamas',
    '-500 Kamas', '200 kamas y 300 kamas', '500 kamas y precio ilegible §', '9007199254740992 kamas', '0 kamas']) {
    assert.equal(suggestMarketKamas(line), '', line);
  }
});

async function loadWasmEngine() {
  const mod = await import('../../../packages/core/pkg/elioscope_core.js');
  const bytes = await readFile(new URL('../../../packages/core/pkg/elioscope_core_bg.wasm', import.meta.url));
  await mod.default({ module_or_path: bytes });
  return mod;
}

test('formatCount handles singular and plural Spanish labels', () => {
  assert.equal(formatCount(1, 'variante de equipo', 'variantes de equipo'), '1 variante de equipo');
  assert.equal(formatCount(6, 'variante de equipo', 'variantes de equipo'), '6 variantes de equipo');
  assert.equal(formatCount(1, 'pieza equipada', 'piezas equipadas'), '1 pieza equipada');
  assert.equal(formatCount(0, 'pieza equipada', 'piezas equipadas'), '0 piezas equipadas');
});

test('formatAdjustment renders units and percentages accurately', () => {
  assert.equal(
    formatAdjustment({ metric: 'ap', requested_target: 8, effective_target: 7, adjusted: true }),
    'Meta ajustada de 8 a 7 PA.',
  );
  assert.equal(
    formatAdjustment({ metric: 'mp', requested_target: 5, effective_target: 3, adjusted: true }),
    'Meta ajustada de 5 a 3 PM.',
  );
  assert.equal(
    formatAdjustment({ metric: 'all_resistances', requested_target: 3, effective_target: 2, adjusted: true }),
    'Meta ajustada de 3% a 2% de resistencia.',
  );
  assert.equal(
    formatAdjustment({ metric: 'critical', requested_target: 20, effective_target: 6, adjusted: true }),
    'Meta ajustada de 20% a 6% de crítico.',
  );
});

test('normalizeWorkspace migrates legacy IndexedDB snapshots safely', () => {
  const legacy = {
    title: 'Mi Set',
    level: 150,
    ap: 11,
    mp: 5,
    resistance: 60,
    budget: 500000,
    inventory: { 9257: 2 },
    pins: { 6: 9257 },
    excluded: [9495],
    records: [],
    catalog: null,
  };
  const migrated = normalizeWorkspace(legacy);
  assert.equal(migrated.title, 'Mi Set');
  assert.equal(migrated.level, 150);
  assert.equal(migrated.critical, 0);
  assert.deepEqual(migrated.aptitudes, { ap: 0, mp: 0, critical: 0, resistance: 0 });
  assert.deepEqual(migrated.inventory, { 9257: 2 });
  assert.deepEqual(migrated.pins, { 6: 9257 });
  assert.deepEqual(migrated.excluded, [9495]);
});

test('parseCatalog accepts reviewed catalogs and rejects malformed payloads', () => {
  const parsed = parseCatalog(JSON.stringify(exampleCatalog));
  assert.equal(parsed.version, '1.94.3.65');
  assert.equal(parsed.candidates.length, 6);

  assert.throws(
    () => parseCatalog(JSON.stringify({ version: '1.94.3.65', equipment: [], candidates: [] })),
    /candidatos revisados/i,
  );
  assert.throws(
    () => parseCatalog(JSON.stringify({ version: 'bad', equipment: [], candidates: exampleCatalog.candidates })),
    /candidatos revisados/i,
  );
});

test('buildSolvePayload wires aptitudes and optional critical goal to real WASM solver', async () => {
  const engine = await loadWasmEngine();
  const workspace = normalizeWorkspace({
    ...initialWorkspace,
    ap: 9,
    mp: 4,
    critical: 12,
    resistance: 10,
    aptitudes: { ap: 1, mp: 1, critical: 10, resistance: 50 },
  });
  const payload = buildSolvePayload(workspace, exampleCatalog);

  assert.deepEqual(payload.request.aptitudes, { ap: 1, mp: 1, critical: 10, resistance: [50, 50, 50, 50] });
  assert.equal(payload.request.goals.some(goal => goal.metric === 'critical' && goal.target === 12), true);

  const result = JSON.parse(engine.solveInventoryBuild(JSON.stringify(payload)));
  assert.ok(result.build, 'expected a solved build with aptitudes');
  assert.equal(result.build.stats.ap, 9);
  assert.equal(result.build.stats.mp, 4);
  assert.ok(result.build.stats.critical >= 12);
});

test('ledger import, deduplication, export and WASM summarize round-trip cleanly', async () => {
  const engine = await loadWasmEngine();
  const fileText = JSON.stringify({
    server: 'pandora',
    profile: 'principal',
    records: [
      { kind: 'purchase', id: 'compra-1', occurred_at: 1796428800000, item_id: 9257, quantity: 1, kamas: 1400 },
      { kind: 'set_purchase', id: 'asig-1', purchase_id: 'compra-1', set_id: 'current-build', slot: 'Amuleto', quantity: 1 },
    ],
  });

  const imported = parseLedgerImport(fileText);
  assert.equal(imported.server, 'pandora');
  assert.equal(imported.profile, 'principal');
  assert.equal(imported.records.length, 2);

  // Deduplicating identical records produces no duplicates
  const merged = mergeLedgerRecords(imported.records, imported.records);
  assert.equal(merged.records.length, 2);
  assert.equal(merged.added, 0);

  // Conflicting record with same id is rejected
  assert.throws(
    () => mergeLedgerRecords(imported.records, [
      { kind: 'purchase', id: 'compra-1', occurred_at: 1796428800000, item_id: 9257, quantity: 1, kamas: 9999 },
    ]),
    /conflicto/i,
  );

  const attached = importScopedLedger(initialWorkspace, imported).workspace;
  const exported = buildLedgerExport(normalizeWorkspace(attached));
  assert.deepEqual(exported, imported);
  assert.equal(importScopedLedger(attached, imported).added, 0);
  assert.throws(() => importScopedLedger(attached, { ...imported, server: 'rubilax' }), /rubilax/);
  assert.throws(() => importScopedLedger(attached, { ...imported, profile: 'otro' }), /otro/);
  const legacy = normalizeWorkspace({ ...initialWorkspace, records: imported.records });
  assert.equal(buildLedgerExport(legacy).server, 'local');
  assert.throws(() => importScopedLedger(legacy, imported), /local/);
  const summary = JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records: exported.records })));
  assert.equal(summary.purchase_kamas, 1400);
  assert.equal(summary.sets[0].paid_kamas, 1400);

  // Non-integer kamas rejected
  assert.throws(
    () => parseLedgerImport(JSON.stringify({
      server: 'pandora',
      profile: 'principal',
      records: [{ kind: 'purchase', id: 'c2', occurred_at: 1, item_id: 9257, quantity: 1, kamas: 12.5 }],
    })),
    /enteros seguros/i,
  );
});

test('market sale updates stock only when requested and rejects overselling', async () => {
  const engine = await loadWasmEngine();
  const purchase = { kind: 'purchase', id: 'p', occurred_at: 1, item_id: 9257, quantity: 2, kamas: 8000 } as const;
  const allocation = { kind: 'set_purchase', id: 'a', purchase_id: 'p', set_id: 'current-build', slot: 'Amuleto', quantity: 1 } as const;
  const sale = { kind: 'sale', id: 's', occurred_at: 2, item_id: 9257, quantity: 2, kamas: 9000 } as const;
  const bought = applyMarketTrade(initialWorkspace, purchase, allocation, false);
  assert.equal(bought.inventory[9257], 2);
  assert.equal(applyMarketTrade(bought, sale, undefined, false).inventory[9257], 2);
  const sold = applyMarketTrade(bought, sale, undefined, true);
  assert.equal(sold.inventory[9257], 0);
  assert.throws(() => applyMarketTrade(sold, sale, undefined, true), /inventario/);
  const summary = JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records: sold.records })));
  assert.equal(summary.sets[0].paid_kamas, 4000);
  assert.equal(summary.ranking[0].units, 2);
});

test('switching sets preserves legacy allocations, independent plans and shared inventory', async () => {
  const engine = await loadWasmEngine();
  const legacyPurchase = { kind: 'purchase', id: 'p1', occurred_at: 1, item_id: 9257, quantity: 1, kamas: 4200 } as const;
  const legacyAllocation = { kind: 'set_purchase', id: 'a1', purchase_id: 'p1', set_id: 'current-build', slot: 'Amuleto', quantity: 1 } as const;
  const original = applyMarketTrade({ ...initialWorkspace, ap: 11 }, legacyPurchase, legacyAllocation, false);
  const second = { ...openBuild(original, 'moon', 'Moon 171'), level: 171, ap: 12 };
  const purchased = applyMarketTrade(second, { ...legacyPurchase, id: 'p2', kamas: 9000 }, { ...legacyAllocation, id: 'a2', purchase_id: 'p2', set_id: 'moon' }, false);
  const restored = openBuild(normalizeWorkspace(purchased), 'current-build');
  assert.equal(restored.ap, 11);
  assert.equal(restored.inventory[9257], 2);
  assert.deepEqual(listBuilds(restored).map(build => build.title).sort(), [initialWorkspace.title, 'Moon 171'].sort());
  assert.equal(openBuild(restored, 'moon').level, 171);
  const summary = JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records: restored.records })));
  assert.equal(extractLedgerTotals(summary, 'current-build').setSpent, 4200);
  assert.equal(extractLedgerTotals(summary, 'moon').setSpent, 9000);
});

test('trade corrections keep links and recalculate the ledger using WASM', async () => {
  const engine = await loadWasmEngine();
  const purchase = { kind: 'purchase', id: 'p', occurred_at: 1, item_id: 9257, quantity: 2, kamas: 8000 } as const;
  const allocation = { kind: 'set_purchase', id: 'a', purchase_id: 'p', set_id: 'set-a', slot: 'Amuleto', quantity: 1 } as const;
  const sale = { kind: 'sale', id: 's', occurred_at: 2, item_id: 9257, quantity: 1, kamas: 9000, notice_id: 'n' } as const;
  const notice = { kind: 'sale_notice', id: 'n', occurred_at: 3, quantity: 1, kamas: 9000 } as const;
  const bought = applyMarketTrade(initialWorkspace, purchase, allocation, false);
  const ledger = { ...bought, records: [...bought.records, sale, notice] };
  const restored = normalizeWorkspace(ledger);
  const corrected = correctMarketTrade(restored, purchase, { quantity: 3, kamas: 15000 });
  const summarize = (records: typeof corrected.records) => JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records })));
  assert.equal(summarize(corrected.records).sets[0].paid_kamas, 5000);
  assert.equal(corrected.inventory[9257], 3);
  assert.equal(ledger.inventory[9257], 2);
  assert.equal(purchase.kamas, 8000);
  assert.throws(() => correctMarketTrade(corrected, purchase, { quantity: 2, kamas: 11000 }), /otra pestaña/);
  assert.throws(() => summarize(correctMarketTrade(restored, sale, { quantity: 2, kamas: 9000 }).records), /exceed notice quantity/);
  assert.throws(() => summarize(correctMarketTrade(restored, sale, { quantity: 1, kamas: 10000 }).records), /exceed notice revenue/);
  const independent = { ...sale, notice_id: null };
  const sold = applyMarketTrade(bought, independent, undefined, true);
  const correctedSale = correctMarketTrade(sold, independent, { quantity: 2, kamas: 7500 });
  assert.equal(correctedSale.inventory[9257], 0);
  assert.equal(summarize(correctedSale.records).ranking[0].revenue_kamas, 7500);
  assert.throws(() => correctMarketTrade(sold, independent, { quantity: 3, kamas: 7500 }), /inventario/);
  const imported = { ...initialWorkspace, inventory: { 9257: 3 }, records: [independent] };
  assert.equal(correctMarketTrade(imported, independent, { quantity: 2, kamas: 7500 }).inventory[9257], 3);
  assert.equal(correctMarketTrade(imported, independent, { quantity: 2, kamas: 7500 }, true).inventory[9257], 2);
});

test('matches manual trades in the same minute while keeping distinct quantities, prices and dates', () => {
  const sale = { kind: 'sale', id: 'one', occurred_at: 61000, item_id: 9257, quantity: 1, kamas: 1200 } as const;
  assert.equal(hasMatchingTrade([sale], { ...sale, id: 'two', occurred_at: 60000 }), true);
  assert.equal(hasMatchingTrade([sale], { ...sale, occurred_at: 120000 }), false);
  assert.equal(hasMatchingTrade([sale], { ...sale, kamas: 1400 }), false);
  assert.equal(hasMatchingTrade([sale], { ...sale, quantity: 2 }), false);
  assert.equal(hasMatchingTrade([sale], { ...sale, kind: 'purchase' }), false);
});

test('promoteIndexItemToCatalog builds solver-ready candidates and updates prices cleanly', async () => {
  const engine = await loadWasmEngine();
  const ring = {
    item_id: 5001,
    name: 'Anillo de prueba',
    level: 20,
    rarity: 'epic' as const,
    slot_ids: [3, 4],
    blocked_slots: [],
    stats: { ap: 1, mp: 0, critical: 3, resistance: [15, 15, 15, 15] },
  };
  const catalog = promoteIndexItemToCatalog(null, '1.94.3.65', ring, 12000);
  assert.equal(catalog.equipment.length, 1);
  assert.equal(catalog.candidates.length, 2);
  assert.deepEqual(catalog.candidates.map(c => c.option.slot), [3, 4]);
  assert.equal(catalog.candidates[0].rarity, 'epic');
  assert.equal(catalog.candidates[0].option.kamas, 12000);

  // Updating price in place keeps single equipment entry and 2 slot candidates
  const repriced = promoteIndexItemToCatalog(catalog, '1.94.3.65', ring, 9500);
  assert.equal(repriced.equipment.length, 1);
  assert.equal(repriced.candidates.length, 2);
  assert.equal(repriced.candidates[0].option.kamas, 9500);

  // Verifies real WASM solver accepts the promoted catalog
  const ws = normalizeWorkspace({ ...initialWorkspace, ap: 7, mp: 3, resistance: 0 });
  const solved = JSON.parse(engine.solveInventoryBuild(JSON.stringify(buildSolvePayload(ws, repriced))));
  assert.equal(solved.status, 'optimal');
  assert.equal(solved.build.known_kamas, 9500);

  // Removing the only item returns null
  assert.equal(removeCatalogItem(repriced, 5001), null);
});

test('localMidnightUtcMs parses Wakfu Spanish sale notices via real WASM', async () => {
  const engine = await loadWasmEngine();
  const anchor = localMidnightUtcMs('2026-12-05', '-05:00');
  assert.equal(anchor, BigInt(Date.parse('2026-12-05T00:00:00-05:00')));
  assert.throws(() => localMidnightUtcMs('2026-99-99', '-05:00'), /fecha/i);

  const sampleLog = [
    '23:55:10,000 - [Información (juego)] Durante tu ausencia, has vendido 2 objetos por un precio total de 12.500 §.',
    '00:10:00,000 - [Información (juego)] Durante tu ausencia, has vendido 1 objeto por un precio total de 3.000 §.',
  ].join('\n');
  const bytes = new TextEncoder().encode(sampleLog);
  const notices = JSON.parse(engine.parseMarketSaleNotices(bytes, anchor));
  assert.equal(notices.length, 2);
  assert.equal(notices[0].kind, 'sale_notice');
  assert.equal(notices[0].kamas, 12500);
  assert.equal(notices[1].kamas, 3000);

  const summary = JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records: notices })));
  assert.equal(summary.unattributed_sales_kamas, 15500);
  assert.equal(summary.unattributed_sale_units, 3);
  const totals = extractLedgerTotals(summary, 'current-build');
  assert.equal(totals.salesKamas, 15500);
  assert.equal(totals.saleUnits, 3);
});

test('createDungeonEntry validates inputs and normalizeWorkspace preserves journal entries', () => {
  const entry = createDungeonEntry({
    dungeon: 'Jalató Real',
    stasis: 4,
    durationMin: 18,
    outcome: 'victory',
    kamasLoot: 4500,
    notes: 'Drop de coraza',
  });
  assert.equal(entry.dungeon, 'Jalató Real');
  assert.equal(entry.stasis, 4);
  assert.equal(entry.duration_min, 18);
  assert.equal(entry.kamas_loot, 4500);

  assert.throws(() => createDungeonEntry({ dungeon: '   ', stasis: 1, durationMin: 10, outcome: 'victory', kamasLoot: 0, notes: '' }), /mazmorra/i);

  const restored = normalizeWorkspace({ ...initialWorkspace, journal: [entry] });
  assert.equal(restored.journal.length, 1);
  assert.equal(restored.journal[0].dungeon, 'Jalató Real');
});

test('aptitudeLimitWarnings flags out-of-budget manual aptitudes by character level', () => {
  const lvl1Impossible = aptitudeLimitWarnings(1, { ap: 10, mp: 10, critical: 50, resistance: 200 });
  assert.equal(lvl1Impossible.length, 4);

  assert.deepEqual(aptitudeLimitWarnings(25, { ap: 1, mp: 0, critical: 6, resistance: 60 }), []);
  assert.equal(aptitudeLimitWarnings(25, { ap: 1, mp: 1, critical: 0, resistance: 0 }).length, 1);
  assert.deepEqual(aptitudeLimitWarnings(75, { ap: 1, mp: 1, critical: 18, resistance: 100 }), []);
  assert.deepEqual(aptitudeLimitWarnings(200, { ap: 1, mp: 1, critical: 20, resistance: 100 }), []);
  assert.equal(aptitudeLimitWarnings(200, { ap: 2, mp: 0, critical: 21, resistance: 110 }).length, 3);
});

test('findShiftedSaleNotices detects the same sale notice imported with consecutive end dates', async () => {
  const engine = await loadWasmEngine();
  const sample = '12:10:00,000 - [Información (juego)] Durante tu ausencia, has vendido 1 objeto por un precio total de 8.000 §.';
  const bytes = new TextEncoder().encode(sample);
  const dayOne = JSON.parse(engine.parseMarketSaleNotices(bytes, localMidnightUtcMs('2026-12-05', '-05:00')));
  const dayTwo = JSON.parse(engine.parseMarketSaleNotices(bytes, localMidnightUtcMs('2026-12-06', '-05:00')));
  const dayFour = JSON.parse(engine.parseMarketSaleNotices(bytes, localMidnightUtcMs('2026-12-09', '-05:00')));

  assert.equal(findShiftedSaleNotices(dayOne, dayOne).length, 0);
  assert.equal(findShiftedSaleNotices(dayOne, dayTwo).length, 1);
  assert.equal(findShiftedSaleNotices(dayOne, dayFour).length, 0);
});

test('deleteMarketRecord removes trades cleanly, reverts tracked stock, cleans allocations and guards reconciled notices', async () => {
  const engine = await loadWasmEngine();
  const summarize = (records: typeof initialWorkspace.records) =>
    JSON.parse(engine.summarizeMarketLedger(JSON.stringify({ records })));

  const purchase = { kind: 'purchase', id: 'p1', occurred_at: 1, item_id: 9257, quantity: 2, kamas: 8000 } as const;
  const allocation = { kind: 'set_purchase', id: 'a1', purchase_id: 'p1', set_id: 'current-build', slot: 'Amuleto', quantity: 1 } as const;
  const notice = { kind: 'sale_notice', id: 'n1', occurred_at: 2, quantity: 1, kamas: 5000 } as const;
  const sale = { kind: 'sale', id: 's1', occurred_at: 3, item_id: 9257, quantity: 1, kamas: 5000, notice_id: 'n1' } as const;

  let ws = applyMarketTrade(initialWorkspace, purchase, allocation, false);
  ws = { ...ws, records: [...ws.records, notice] };
  ws = applyMarketTrade(ws, sale, undefined, true);
  assert.equal(ws.inventory[9257], 1);

  // Cannot delete a sale_notice while a detailed sale is reconciled to it
  assert.throws(() => deleteMarketRecord(ws, notice), /ventas detalladas conciliadas/i);

  // Deleting the tracked sale restores 1 unit to inventory and leaves notice unattributed
  const afterSaleDelete = deleteMarketRecord(ws, sale);
  assert.equal(afterSaleDelete.inventory[9257], 2);
  assert.equal(summarize(afterSaleDelete.records).unattributed_sales_kamas, 5000);

  // Now the notice can be deleted cleanly
  const afterNoticeDelete = deleteMarketRecord(afterSaleDelete, notice);
  assert.equal(summarize(afterNoticeDelete.records).sales_kamas, 0);

  // Deleting the purchase removes its set_purchase allocation and reverts 2 units from inventory
  const afterPurchaseDelete = deleteMarketRecord(afterNoticeDelete, purchase);
  assert.equal(afterPurchaseDelete.inventory[9257], undefined);
  assert.equal(afterPurchaseDelete.records.length, 0);
  assert.equal(summarize(afterPurchaseDelete.records).purchase_kamas, 0);

  // Stale record (modified in another tab) is rejected
  assert.throws(
    () => deleteMarketRecord(afterNoticeDelete, { ...purchase, kamas: 9999 }),
    /otra pestaña/i,
  );
});

test('equipping a piece previews the totals before and after without touching the set', async () => {
  const index = JSON.parse(await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8'));
  const empty = { version: index.version, candidates: [], equipment: [] };
  const staff = index.items.find((item: { item_id: number }) => item.item_id === 21206);
  const dagger = index.items.find((item: { item_id: number }) => item.item_id === 25969);
  assert.ok(staff && dagger, 'the 1.94.3.65 index keeps Bastón Torrón and Daga de karne');
  const workspace = normalizeWorkspace({ ...initialWorkspace, level: 170, equipped: { 2: dagger.item_id } });

  const preview = previewEquip(workspace, empty, index, 1, staff.item_id);
  assert.deepEqual(preview.before, { ap: 6, mp: 3, critical: 0, resistance: [0, 0, 0, 0] });
  assert.deepEqual(preview.conflicts, [{ slot: 2, item_id: dagger.item_id }], 'the second hand leaves with a two-handed staff');
  assert.deepEqual(preview.after, { ap: 8, mp: 3, critical: 7, resistance: [0, 44, 44, 44] }, 'the preview already counts the dagger out');
  assert.equal(preview.reason, undefined);
  assert.deepEqual(workspace.equipped, { 2: dagger.item_id }, 'previewing changes nothing');
  assert.deepEqual(equipWith(workspace.equipped ?? {}, 1, staff.item_id, preview.conflicts), { 1: staff.item_id });

  const alone = previewEquip({ ...workspace, equipped: {} }, empty, index, 1, staff.item_id);
  assert.deepEqual(alone.after, { ap: 8, mp: 3, critical: 7, resistance: [0, 44, 44, 44] });

  // A second epic replaces the first one, wherever it sits.
  const epics = index.items.filter((item: { rarity: string; slot_ids: number[]; level: number }) => item.rarity === 'epic' && item.level <= 170);
  const [first, second] = [epics.find((e: { slot_ids: number[] }) => e.slot_ids.includes(9)), epics.find((e: { slot_ids: number[] }) => e.slot_ids.includes(10))];
  assert.ok(first && second);
  const twoEpics = previewEquip({ ...workspace, equipped: { 9: first.item_id } }, empty, index, 10, second.item_id);
  assert.deepEqual(twoEpics.conflicts, [{ slot: 9, item_id: first.item_id }]);
  assert.equal(previewEquip({ ...workspace, level: 20, equipped: {} }, empty, index, 1, staff.item_id).reason, 'level');
});

test('equipment filters keep level range, Wakfu rarity and the statistic asked for', async () => {
  const index = JSON.parse(await readFile(new URL('../public/engine/catalog-index.json', import.meta.url), 'utf8'));
  const rows = listSetEquipment(null, index, 170, 1, '');
  assert.ok(rows.every(row => row.quality !== undefined));
  const kept = filterSetEquipment(rows, { minLevel: 160, maxLevel: 170, qualities: [7], stat: 'ap' });
  assert.ok(kept.length > 0);
  assert.ok(kept.every(row => row.level >= 160 && row.level <= 170 && row.quality === 7 && row.stats.ap > 0));
  assert.ok(kept.some(row => row.id === 21206));
  assert.equal(filterSetEquipment(rows, noEquipmentFilters).length, rows.length);
});

test('a build can be deleted, the open one hands over to another, and the last one stays', () => {
  const base = normalizeWorkspace({ title: 'Uno', level: 50, records: [
    { kind: 'set_purchase', id: 'a', purchase_id: 'p', set_id: 'dos', slot: 'Amuleto', quantity: 1 },
  ] });
  const two = openBuild(base, 'dos', 'Dos');
  const three = openBuild(two, 'tres', 'Tres');
  // Deleting a closed build: gone from the list, even though the Libro still has its purchase.
  const withoutTwo = deleteBuild(three, 'dos');
  assert.ok(withoutTwo);
  assert.deepEqual(listBuilds(withoutTwo).map(build => build.id).sort(), ['current-build', 'tres']);
  assert.equal(withoutTwo.records.length, 1, 'Libro records are kept');
  // Deleting the open build opens the next one.
  const withoutThree = deleteBuild(withoutTwo, 'tres');
  assert.equal(withoutThree?.activeBuildId, 'current-build');
  assert.equal(withoutThree?.title, 'Uno');
  assert.deepEqual(listBuilds(withoutThree!).map(build => build.id), ['current-build']);
  // The last build cannot go, and survives a reload with the hidden list.
  assert.equal(deleteBuild(withoutThree!, 'current-build'), null);
  assert.deepEqual(normalizeWorkspace(structuredClone(withoutThree)).hiddenBuilds, ['dos', 'tres']);
});

test('dungeon monsters learned from chests survive a reload', () => {
  const loaded = normalizeWorkspace({ journalLearning: { enemies: {}, stasis: {}, rosters: { 'Riktus de Élite': ['Riktus Enmascarado', 7] } } });
  assert.deepEqual(loaded.journalLearning?.rosters, { 'Riktus de Élite': ['Riktus Enmascarado'] });
});

test('Oficios prices survive a reload and a build switch, bad entries are dropped', () => {
  const loaded = normalizeWorkspace({ title: 'Uno', craftPrices: { 1: 150, 2: -3, x: 9, 3: 'mucho' } });
  assert.deepEqual(loaded.craftPrices, { 1: 150 });
  assert.deepEqual(openBuild(loaded, 'otra', 'Otra').craftPrices, { 1: 150 });
});

test('characters, banks and the owner of each build survive saving and switching builds', () => {
  const saved = normalizeWorkspace({
    title: 'Mi build', characterId: 'a', inventory: { 1: 2 },
    characters: [{ id: 'a', name: 'Alfa', account: 'A', server: 'Ogrest' }, { id: 'b', name: 'Beta', account: 'A', server: 'Ogrest', progress: { inventory: { 3: 1 }, jobLevels: { 64: 50 } } }],
    activeCharacterId: 'a', banks: { 'a|ogrest': { 9: 4 } }, inventoryScope: 'bank',
    savedBuilds: { otra: { title: 'Otra', characterId: 'b' } },
  });
  assert.equal(saved.characterId, 'a');
  assert.equal(saved.activeCharacterId, 'a');
  assert.deepEqual(saved.characters?.[1].progress?.jobLevels, { 64: 50 });
  assert.deepEqual(saved.banks, { 'a|ogrest': { 9: 4 } });
  assert.equal(saved.inventoryScope, 'bank');
  assert.equal(saved.savedBuilds?.otra.characterId, 'b');
  const switched = openBuild(saved, 'otra');
  assert.equal(switched.characterId, 'b');
  assert.ok(Object.values(switched.savedBuilds ?? {}).some(plan => plan.title === 'Mi build' && plan.characterId === 'a'), 'the build left behind keeps its owner');
  // Old saves without characters keep working: nothing is invented.
  const old = normalizeWorkspace({ title: 'Vieja', inventory: { 1: 1 } });
  assert.equal(old.characters, undefined);
  assert.equal(old.activeCharacterId, undefined);
  assert.equal(old.characterId, undefined);
  assert.equal(normalizeWorkspace({ activeCharacterId: 'fantasma' }).activeCharacterId, undefined, 'active must exist');
});

test('opening a build does not carry the previous build\'s character, sex or history', () => {
  const history = [{ at: 1, label: 'inicio', equipped: {} }] as unknown as NonNullable<ReturnType<typeof normalizeWorkspace>['history']>;
  const workspace = { ...normalizeWorkspace({ title: 'Mía', characterId: 'pj1', sex: 1, activeBuildId: 'a',
    savedBuilds: { b: { title: 'Otra sin personaje', level: 50 } } }), history };
  const other = openBuild(workspace, 'b');
  assert.equal(other.characterId, undefined, 'an «Otras builds» build stays without a character');
  assert.equal(other.sex, undefined);
  assert.equal(other.history, undefined);
  assert.equal(other.savedBuilds?.a.characterId, 'pj1', 'the build left behind keeps its character');
  assert.equal(openBuild(workspace, 'nueva', 'Nueva').characterId, 'pj1', 'a new build is for the character being played');
  const back = deleteBuild(openBuild(workspace, 'b'), 'b');
  assert.equal(back?.characterId, 'pj1', 'deleting the open build opens the next with its own character');
});

test('each build keeps its own notes, and a build without notes does not show the previous one\'s', () => {
  const first = { ...normalizeWorkspace(initialWorkspace), notes: 'Rotación: Fulgor y luego Golpe' };
  const second = openBuild(first, 'second');
  assert.equal(second.notes, undefined, 'a new build starts without notes');
  const back = openBuild(second, legacyBuildId);
  assert.equal(back.notes, 'Rotación: Fulgor y luego Golpe');
  assert.equal(normalizeWorkspace({ ...initialWorkspace, notes: 'x'.repeat(5000) }).notes?.length, 2000, 'notes are capped');
});
