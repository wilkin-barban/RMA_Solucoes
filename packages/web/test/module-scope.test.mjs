import test from 'node:test';
import assert from 'node:assert/strict';
import { scopeFor, withClient, withContract, withScope, prunedOverrides } from '../src/modules/moduleScope.js';

const contracts = [{ id: 'a', clientId: 'c1' }, { id: 'b', clientId: 'c1' }, { id: 'z', clientId: 'c2' }];
const shared = { clientId: 'c1', contractId: 'a' };

test('a module starts from the shared scope and keeps the contract it was left on', () => {
  const overrides = withContract({}, 'parameters', shared, 'b');
  assert.deepEqual(scopeFor('parameters', overrides, shared, contracts), { clientId: 'c1', contractId: 'b' }, 'the module keeps its own contract');
  assert.deepEqual(scopeFor('overview', overrides, shared, contracts), shared, 'another module is untouched by that choice');
});

test('choosing a client in one module does not move another module', () => {
  const overrides = withContract({}, 'overview', shared, 'z');
  const moved = withClient(overrides, 'parameters', 'c2');
  assert.deepEqual(scopeFor('parameters', moved, shared, contracts), { clientId: 'c2', contractId: '' });
  assert.deepEqual(scopeFor('overview', moved, shared, contracts), { clientId: 'c2', contractId: 'z' }, 'the contract it remembered still belongs to its own client');
});

test('a cross-module navigation sets the destination module it lands on', () => {
  const overrides = withScope({}, 'closing', { clientId: 'c2', contractId: 'z' });
  assert.deepEqual(scopeFor('closing', overrides, shared, contracts), { clientId: 'c2', contractId: 'z' });
});

test('a stored id that no longer exists falls back to the shared scope', () => {
  const overrides = withContract({}, 'parameters', shared, 'gone');
  assert.deepEqual(scopeFor('parameters', overrides, shared, contracts), shared, 'a deleted contract never leaves a module pointing at nothing');
});

test('a refresh keeps the overrides whose ids still exist', () => {
  const overrides = { parameters: { clientId: 'c1', contractId: 'b' }, overview: { clientId: 'c1', contractId: 'gone' }, closing: { clientId: 'gone', contractId: '' } };
  assert.deepEqual(prunedOverrides(overrides, [{ id: 'c1' }], contracts), { parameters: { clientId: 'c1', contractId: 'b' } });
});
