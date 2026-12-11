import assert from 'node:assert/strict';
import test from 'node:test';
import type { ParsedMarketRow } from './market-ocr-logic.ts';
import { mergeScanPrices, pageKey, pageOf, priceAgeDays } from './market-scan-logic.ts';

// Made-up offers: item ids and prices are fictitious.
const row = (id: number, quantity: number, price: number, warnings: ParsedMarketRow['warnings'] = []): ParsedMarketRow => ({
  rowIndex: 1, rawDate: '', dateIso: null, rawName: `Objeto ${id}`, matchedItem: { id, name: `Objeto ${id}`, level: 100 },
  matchConfidence: 'exact', rawLevel: '100', rawEnchant: '', rawQuantity: String(quantity), quantity, rawPrice: String(price), price, warnings,
});

test('the page number is read from the footer, OCR slips included', () => {
  assert.deepEqual(pageOf(['Kamas 12.000', 'Página 3/1.645']), { page: 3, pages: 1645 });
  assert.deepEqual(pageOf(['Pagina 12 / 1645']), { page: 12, pages: 1645 });
  assert.deepEqual(pageOf(['Pág1na 1/2']), { page: 1, pages: 2 });
  assert.deepEqual(pageOf(['Página I/ 54']), { page: 1, pages: 54 }, 'as the OCR read the Mercadillo on 2026-12-09');
  assert.equal(pageOf(['Precio medio: 25.327 k']), null);
  assert.equal(pageOf(['Página 9/3']), null, 'a page past the last one is a misread');
});

test('the same page read twice has the same key; another page does not', () => {
  const page = [row(1, 1, 500), row(2, 1, 900)];
  assert.equal(pageKey(page), pageKey([row(1, 1, 500), row(2, 1, 900)]));
  assert.notEqual(pageKey(page), pageKey([row(1, 1, 500), row(3, 1, 900)]));
});

test('within a scan the cheapest offer per unit wins; an older scan is replaced', () => {
  const since = 1000;
  const old = { 1: { kamas: 100, at: 10 }, 2: { kamas: 50, at: 1500 } };
  const { prices, added } = mergeScanPrices(old, [row(1, 2, 600), row(2, 1, 80), row(3, 1, 70), row(3, 1, 60), row(4, 1, 5, ['price_needs_review'])], 2000, since);
  assert.deepEqual(prices[1], { kamas: 300, at: 2000 }, 'an older scan is replaced even if it was cheaper');
  assert.deepEqual(prices[2], { kamas: 50, at: 1500 }, 'this scan already saw it cheaper');
  assert.deepEqual(prices[3], { kamas: 60, at: 2000 });
  assert.equal(prices[4], undefined, 'a price that needs review is left out');
  assert.equal(added, 2, 'new this scan: items 1 and 3');
});

test('price age in whole days', () => {
  assert.equal(priceAgeDays(0, 86_400_000 * 9 + 5), 9);
  assert.equal(priceAgeDays(10, 5), 0);
});

import { pickVariant, rarityFilterOf } from './market-scan-logic.ts';

test('a name shared by several rarities is settled by the rarity filter, or left out', () => {
  // The filter chips as the OCR read the Mercadillo on 2026-12-09, above the header.
  const capture = { lines: [
    { text: 'Niv. 170 Legendario', words: [{ y: 341 }] }, { text: 'Épico', words: [{ y: 336 }] },
    { text: 'Reliquia Los menos caros', words: [{ y: 341 }] }, { text: 'Precio', words: [{ y: 384 }] },
    { text: 'Capa legendaria raro', words: [{ y: 430 }] },
  ] };
  const filter = rarityFilterOf(capture);
  assert.deepEqual(filter, [4, 5, 7], 'only the chips above the header');
  const bordigon = [{ id: 1, quality: 2 }, { id: 2, quality: 3 }, { id: 3, quality: 4 }];
  assert.equal(pickVariant(bordigon, filter), 3, 'the Legendario one');
  assert.equal(pickVariant(bordigon, []), null, 'no filter: ambiguous, no price');
  assert.equal(pickVariant(bordigon, [3, 4]), null);
  assert.equal(pickVariant([{ id: 9, quality: 5 }], []), 9);
});

import { mergeScanOffers, rankOffers, rowEnchant } from './market-scan-logic.ts';

test('a row\'s marks are its sockets, left to right, and then the sublimation scroll', () => {
  // «Capa sangrienta» on the 2026-12-09 capture: gold, gold, red, gold, all empty, and a scroll.
  const mark = (x: number, color: number, full = false, y = 425) => ({ x, y, w: 21, h: 21, color, full });
  const marks = [mark(1010, 4), mark(1038, 4), mark(1066, 1), mark(1094, 4), { ...mark(1136, 4, true), w: 18, h: 18 },
    mark(1010, 2, true, 725), mark(1038, 4, true, 725), mark(1066, 3, false, 725)];
  assert.deepEqual(rowEnchant(436, marks), { sockets: [40, 40, 10, 40], sublimation: true });
  assert.deepEqual(rowEnchant(736, marks), { sockets: [21, 41, 30], sublimation: false });
  assert.deepEqual(rowEnchant(600, marks), { sockets: [], sublimation: false }, 'a piece with no sockets yet');
});

test('offers are ranked by price plus the sockets still to open, and a newer scan replaces the old one', () => {
  const offer = (kamas: number, sockets: number[]) => ({ kamas, sockets, sublimation: false, at: 1 });
  const ranked = rankOffers([offer(200_000, []), offer(1_300_000, [10, 21, 30, 40]), offer(500_000, [20, 20, 40])], [1, 2, 3, 3], 150_000);
  assert.deepEqual(ranked.map(r => [r.kamas, r.missing, r.total]), [[500_000, 2, 800_000], [200_000, 4, 800_000], [1_300_000, 0, 1_300_000]], 'the gold socket takes the second blue');
  assert.equal(ranked[2].shards, 1);
  assert.equal(rankOffers([offer(1, [40, 40])], [4, 4, 4, 4], 0)[0].missing, 2, 'any colour: only the count matters');
  const row = { rowIndex: 1, rawDate: '', dateIso: null, rawName: 'x', matchedItem: { id: 7, name: 'x', level: 1 }, matchConfidence: 'exact' as const,
    rawLevel: '', rawEnchant: '', rawQuantity: '1', quantity: 1, rawPrice: '', price: 900, warnings: [], sockets: [10] };
  const old = mergeScanOffers({}, [row], 1, 0);
  const fresh = mergeScanOffers(old, [{ ...row, price: 800 }], 50, 40);
  assert.deepEqual(fresh[7].map(o => o.kamas), [800], 'the offer of the older scan may be sold');
  assert.deepEqual(mergeScanOffers(fresh, [{ ...row, price: 800 }], 51, 40)[7].length, 1, 'the same offer twice is kept once');
  assert.deepEqual(mergeScanOffers(fresh, [{ ...row, price: 800, sublimation: true }], 51, 40)[7].map(o => o.sublimation), [false, true]);
});

import { scanCoverage } from './market-scan-logic.ts';

test('the scan says how many pages are read, which are missing, and when it is complete', () => {
  assert.deepEqual(scanCoverage([1, 3, 4, 8], 10), { done: 4, total: 10, complete: false, missing: '2, 5–7, 9–10' });
  assert.deepEqual(scanCoverage([2, 1, 3, 3], 3), { done: 3, total: 3, complete: true, missing: '' });
  assert.equal(scanCoverage([], 0).complete, false, 'no footer read yet: not complete');
  assert.equal(scanCoverage([1, 3, 5, 7, 9, 11, 13, 15], 16, 2).missing, '2, 4…');
  assert.equal(scanCoverage([99], 5).done, 0, 'a misread page past the end does not count');
});

import { savedPriceRows } from './market-scan-logic.ts';

test('the saved prices can be listed and searched by name, accents ignored', () => {
  const prices = { 1: { kamas: 500, at: 10 }, 2: { kamas: 90, at: 20 }, 3: { kamas: 7, at: 30 } };
  const offers = { 2: [{ kamas: 90, sockets: [10, 41], sublimation: true, at: 20 }, { kamas: 120, sockets: [], sublimation: false, at: 20 }] };
  const names: Record<number, string> = { 1: 'Capa de prueba', 2: 'Bordigón de prueba' };
  const rows = savedPriceRows(prices, offers, id => names[id]);
  assert.deepEqual(rows.map(row => row.name), ['Bordigón de prueba', 'Capa de prueba', 'Objeto 3']);
  assert.deepEqual(rows[0], { id: 2, name: 'Bordigón de prueba', kamas: 90, at: 20, offers: 2, sockets: [10, 41], sublimation: true });
  assert.equal(savedPriceRows({ 2: { kamas: 80, at: 20 } }, offers, id => names[id])[0].sublimation, false);
  assert.deepEqual(savedPriceRows(prices, offers, id => names[id], 'bordigon').map(row => row.id), [2]);
});

import { compareOfferOptions, marketInfoOf, seenWhen, toggleMarketUnavailable } from './market-scan-logic.ts';

test('toggleMarketUnavailable marks pieces as unavailable on the market and restores them cleanly', () => {
  assert.deepEqual(toggleMarketUnavailable([], 42), [42]);
  assert.deepEqual(toggleMarketUnavailable([42, 99], 42), [99]);
});

test('unidentified offers are flagged as sin descubrir instead of missing revealed sockets', () => {
  const offers = [
    { kamas: 8899, sockets: [], sublimation: false, at: 1 },
    { kamas: 20_000, sockets: [10, 20, 40, 10], sublimation: false, at: 1 },
  ];
  const cmp = compareOfferOptions(offers, [1, 1, 1, 2], null);
  assert.equal(cmp.ranked[0].kamas, 20_000);
  assert.equal(cmp.ranked[0].unidentified, false);
  assert.equal(cmp.cheapest?.kamas, 8899);
  assert.equal(cmp.cheapest?.unidentified, true);
  assert.equal(cmp.premium, 11_101);
  assert.equal(cmp.perSocket, null, 'unidentified items have unknown socket count, so no per-socket average');

  const revealed = compareOfferOptions([
    { kamas: 10_000, sockets: [10, 20], sublimation: false, at: 1 },
    { kamas: 20_000, sockets: [10, 20, 40, 10], sublimation: false, at: 1 },
  ], [1, 1, 1, 2], null);
  assert.equal(revealed.cheapest?.unidentified, false);
  assert.equal(revealed.perSocket, 5000);
});

test('a piece\'s market info and when its price was seen, with the time', () => {
  const now = new Date(2026, 11, 9, 22, 5).getTime();
  assert.equal(seenWhen(new Date(2026, 11, 9, 21, 40).getTime(), now), 'hoy 21:40');
  assert.equal(seenWhen(new Date(2026, 11, 8, 7, 3).getTime(), now), 'ayer 07:03');
  assert.equal(seenWhen(new Date(2026, 11, 6, 18, 2).getTime(), now), 'hace 3 d · 06/12 18:02');
  const offers = [{ kamas: 90, sockets: [10], sublimation: false, at: 5 }];
  assert.deepEqual(marketInfoOf(2, { 2: { kamas: 90, at: 5 } }, { 2: offers }), { kamas: 90, at: 5, offers });
  assert.equal(marketInfoOf(3, { 2: { kamas: 90, at: 5 } }, {}), undefined);
});

import { sublimationOffer } from './market-scan-logic.ts';

test('an offer with a sublimation is pointed out only when the build plans one on that piece', () => {
  const offers = [
    { kamas: 500, sockets: [], sublimation: false, at: 1 },
    { kamas: 900, sockets: [], sublimation: true, at: 1 },
    { kamas: 700, sockets: [10], sublimation: true, at: 1 },
  ];
  assert.equal(sublimationOffer(offers, true)?.kamas, 700, 'the cheapest one that brings it');
  assert.equal(sublimationOffer(offers, false), null, 'the build wants no sublimation there');
  assert.equal(sublimationOffer([offers[0]], true), null);
});
