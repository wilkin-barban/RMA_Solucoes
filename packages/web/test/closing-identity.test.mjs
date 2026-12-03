import test from 'node:test';
import assert from 'node:assert/strict';
import { ownsClosing } from '../src/modules/closingIdentity.js';

const closing = { id: 'closing-1', contractId: 'ct1', month: '2026-09', state: 'BILLED' };
const scope = { contractId: 'ct1', month: '2026-09' };

test('a replaced row for the same closing is still the same closing', () => {
  assert.equal(ownsClosing(closing, { ...closing }, scope), true);
  assert.equal(ownsClosing(closing, { id: 'closing-1', contractId: 'ct1', month: '2026-09' }, scope), true, 'a payload without state belongs to the current closing');
});

test('another closing or another scope is never the same closing', () => {
  assert.equal(ownsClosing(closing, { ...closing, id: 'closing-2' }, scope), false);
  assert.equal(ownsClosing(closing, { ...closing, contractId: 'ct2' }, scope), false);
  assert.equal(ownsClosing(closing, { ...closing, month: '2026-10' }, scope), false);
  assert.equal(ownsClosing(closing, null, scope), false);
  assert.equal(ownsClosing(null, { ...closing }, scope), false);
});

test('a settled state change between the save and its response drops the late response', () => {
  for (const state of ['DRAFT', 'SENT', 'PAID']) {
    assert.equal(ownsClosing({ ...closing, state }, { ...closing, state: 'BILLED' }, scope), false, `a ${state} closing does not accept a BILLED save response`);
  }
  assert.equal(ownsClosing({ ...closing, state: 'BILLED' }, { ...closing, state: 'BILLED' }, scope), true);
});
