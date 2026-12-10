import assert from 'node:assert/strict';
import test from 'node:test';
import { collectQuotes, makeListing, marketView, priceHistory } from './market-history-logic.ts';
import type { ParsedMarketRow } from './market-ocr-logic.ts';

test('a lot does not replace the cheapest price for buying a single item', () => {
  const row: ParsedMarketRow = { rowIndex: 1, rawDate: '', dateIso: null, rawName: 'Pieza de prueba', matchedItem: { id: 7, name: 'Pieza de prueba', level: 170 },
    matchConfidence: 'exact', rawLevel: '', rawEnchant: '', rawQuantity: '', rawPrice: '', quantity: 1, price: 42_000, warnings: [] };
  const { quotes, invalid } = collectQuotes({}, [row, { ...row, quantity: 10, price: 250_000 }, { ...row, quantity: null }], 100);
  assert.equal(invalid, 1);
  assert.deepEqual(quotes[7], { single: { quantity: 1, total: 42_000, at: 100 }, lot: { quantity: 10, total: 250_000, at: 100 } });
  const scan = { started: 90, updated: 100, server: 'ogrest', pages: 1, totalPages: 3, missing: '2–3', rows: 3, unknown: 0, ambiguous: 0, invalid, quotes };
  const listing = makeListing(7, 1, 45_000, 110, 'ogrest', 'listing-1');
  const records = [
    { kind: 'purchase', id: 'p', item_id: 7, quantity: 1, kamas: 43_000, occurred_at: 105 },
    { kind: 'sale_notice', id: 'n', quantity: 2, kamas: 80_000, occurred_at: 120 },
  ] as const;
  assert.deepEqual(priceHistory(7, 'ogrest', [scan], [listing], [...records]).map(entry => entry.source),
    ['Anuncio propio', 'Compra', 'Oferta individual', 'Lote observado']);
  assert.deepEqual(priceHistory(7, 'rubilax', [scan], [listing], []).map(entry => entry.source), []);
  assert.throws(() => makeListing(7, 1, -1, 110, 'ogrest', 'invalid'));
});

test('personal listings and purchase orders do not get confused with public sale prices', () => {
  assert.equal(marketView([{ text: 'Poner en venta un objeto (6/400)' }, { text: 'Tiempo restante' }]), 'own-sales');
  assert.equal(marketView([{ text: 'Crear una oferta de compra (0/400)' }]), 'own-buys');
  assert.equal(marketView([{ text: 'Las que puedo ...' }]), 'public-buys');
  assert.equal(marketView([{ text: 'Puedo comprarlo' }, { text: 'Nombre Cantidad Precio' }]), 'other');
});
