import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeServer, pickMarket, reportsFromPage } from './market-share-logic.ts';

test('the server is filed by a normalised name, and the placeholder is never shared', () => {
  assert.equal(normalizeServer('  Ogrést '), 'ogrest');
  assert.equal(normalizeServer('Tal  Kasha'), 'tal kasha');
  assert.equal(normalizeServer('Servidor'), null, 'the default of a new character');
  assert.equal(normalizeServer(''), null);
  assert.equal(normalizeServer('42'), null);
  assert.equal(normalizeServer('x'.repeat(30)), null, 'longer than the database allows');
});

test('a page sends one report per piece: its cheapest offer, with that offer\'s sockets', () => {
  const reports = reportsFromPage('ogrest', [
    { itemId: 7, kamas: 900, sockets: [10, 21], sublimation: false },
    { itemId: 7, kamas: 500, sockets: [40], sublimation: true },
    { itemId: 8, kamas: 0, sockets: [], sublimation: false },
  ], Date.UTC(2026, 11, 9, 21, 40));
  assert.deepEqual(reports, [{ server: 'ogrest', item_id: 7, kamas: 500, sockets: [40], sublimation: true, seen_at: '2026-12-09T21:40:00.000Z' }]);
});

test('the newer price wins: the community\'s recent scan over my old one, and mine over an older one', () => {
  const own = { kamas: 900, at: 100, offers: [{ kamas: 900, sockets: [10], sublimation: false, at: 100 }] };
  const community = { kamas: 700, sockets: [20], sublimation: false, at: 200, installs: 3 };
  assert.deepEqual(pickMarket(own, community), { kamas: 700, at: 200, source: 'community', installs: 3,
    offers: [{ kamas: 700, sockets: [20], sublimation: false, at: 200 }] });
  assert.equal(pickMarket({ ...own, at: 300 }, community)?.source, 'me');
  assert.equal(pickMarket(undefined, undefined), undefined);
  assert.equal(pickMarket(own, undefined)?.source, 'me');
});
