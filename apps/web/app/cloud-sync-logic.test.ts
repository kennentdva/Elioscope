import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeWorkspace } from './builder-logic.ts';
import {
  decideSyncAction,
  formatCloudError,
  validateCredentials,
  workspaceHasData,
  workspaceStats,
  workspaceFingerprint,
} from './cloud-sync-logic.ts';

test('validateCredentials rejects malformed emails and short signup passwords', () => {
  assert.ok(validateCredentials('', 'secret123', 'login'));
  assert.ok(validateCredentials('not-an-email', 'secret123', 'login'));
  assert.ok(validateCredentials('player@example.com', '12345', 'signup'));
  assert.equal(validateCredentials('player@example.com', '123456', 'signup'), null);
  assert.equal(validateCredentials('player@example.com', 'x', 'login'), null);
});

test('decideSyncAction uploads when cloud is empty, downloads when local is empty, and flags conflict when both differ', () => {
  const empty = normalizeWorkspace({});
  const withGear = normalizeWorkspace({
    title: 'Tyma 170',
    level: 170,
    equipped: { 9: 27772 },
  });
  const otherGear = normalizeWorkspace({
    title: 'Ocra 155',
    level: 155,
    equipped: { 9: 12345 },
  });

  assert.equal(workspaceHasData(empty), false);
  assert.equal(workspaceHasData(withGear), true);
  assert.equal(decideSyncAction(empty, null), 'in_sync');
  assert.equal(decideSyncAction(withGear, null), 'upload');
  assert.equal(decideSyncAction(empty, withGear), 'download');
  assert.equal(decideSyncAction(withGear, withGear), 'in_sync');
  assert.equal(decideSyncAction(withGear, otherGear), 'conflict');

  const stats = workspaceStats(withGear);
  assert.equal(stats.equippedPieces, 1);
});

test('formatCloudError translates common Supabase Auth and hibernation errors to Spanish', () => {
  assert.match(formatCloudError(400, 'Invalid login credentials'), /incorrectos/i);
  assert.match(formatCloudError(422, 'User already registered'), /ya tiene una cuenta/i);
  assert.match(formatCloudError(521), /pausado|inaccesible/i);
  assert.match(formatCloudError(0), /Sin conexión/i);
});

test('the fingerprint changes with any edit, so every change reaches the cloud', () => {
  const base = normalizeWorkspace({ title: 'X', level: 200, points: { major_ap: 1 },
    records: [{ kind: 'purchase', item_id: 1, kamas: 100 }] });
  const fp = workspaceFingerprint(base);
  assert.notEqual(workspaceFingerprint({ ...base, points: { major_mp: 1 } }), fp, 'characteristic points');
  assert.notEqual(workspaceFingerprint({ ...base, ap: 13 }), fp, 'AP');
  assert.notEqual(workspaceFingerprint({ ...base, records: [{ ...base.records[0], kamas: 999 } as typeof base.records[number]] }), fp, 'a Libro price');
  const reordered = Object.fromEntries(Object.entries(base).reverse()) as typeof base;
  assert.equal(workspaceFingerprint(reordered), fp, 'key order does not matter');
});
