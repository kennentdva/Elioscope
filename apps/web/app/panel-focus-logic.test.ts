import assert from 'node:assert/strict';
import test from 'node:test';
import { blurCollapses, isSwitchKey } from './panel-focus-logic.ts';

test('the panel folds only when left with Alt+Tab, not with a click outside', () => {
  assert.equal(blurCollapses({ switchKeyHeld: true, stillFocused: false, filePicker: false }), true);
  assert.equal(blurCollapses({ switchKeyHeld: false, stillFocused: false, filePicker: false }), false, 'a click on Wakfu keeps it open');
  assert.equal(blurCollapses({ switchKeyHeld: true, stillFocused: true, filePicker: false }), false, 'focus came straight back');
  assert.equal(blurCollapses({ switchKeyHeld: true, stillFocused: false, filePicker: true }), false);
  assert.ok(isSwitchKey('Alt') && isSwitchKey('Meta') && !isSwitchKey('Tab'));
});
