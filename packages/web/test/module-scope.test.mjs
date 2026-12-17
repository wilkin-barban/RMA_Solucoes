import test from 'node:test';
import assert from 'node:assert/strict';
import { clientScope, readStoredScope, storeScope, SCOPED_MODULES } from '../src/modules/moduleScope.js';

const contracts = [{ id: 'a', clientId: 'c1' }, { id: 'b', clientId: 'c1' }, { id: 'z', clientId: 'c2' }];
const storage = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), data };
};

test('one client context: choosing a client carries its first contract, or none', () => {
  assert.deepEqual(clientScope('c2', contracts), { clientId: 'c2', contractId: 'z' });
  assert.deepEqual(clientScope('sem-contrato', contracts), { clientId: 'sem-contrato', contractId: '' });
  assert.deepEqual(SCOPED_MODULES, ['overview', 'entries', 'equipment', 'parameters', 'closing']);
});

test('the context survives a reload, per user, ids and month only', () => {
  const box = storage();
  storeScope(box, 'u1', { clientId: 'c2', contractId: 'z', month: '2026-12', name: 'Nunca' });
  assert.deepEqual(readStoredScope(box, 'u1'), { clientId: 'c2', contractId: 'z', month: '2026-12' });
  assert.equal(readStoredScope(box, 'outro'), null, 'another account never inherits it');
  assert.doesNotMatch([...box.data.values()].join(' '), /Nunca/, 'no name is persisted');
  storeScope(box, 'u1', { clientId: '', contractId: '', month: '2026-11' });
  assert.equal(readStoredScope(box, 'u1').clientId, 'c2', 'an empty first read never erases it');
});

test('a damaged stored context is ignored instead of imposed', () => {
  const box = storage();
  box.setItem('rma.scope.u1', 'lixo');
  assert.equal(readStoredScope(box, 'u1'), null);
  box.setItem('rma.scope.u1', JSON.stringify({ clientId: 'c1', contractId: 9, month: '2026-13' }));
  assert.deepEqual(readStoredScope(box, 'u1'), { clientId: 'c1', contractId: '', month: '' });
  assert.equal(readStoredScope(null, 'u1'), null);
});
