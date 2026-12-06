import test from 'node:test';
import assert from 'node:assert/strict';
import { parameterError } from '../src/api.js';

test('CNPJ conflict tells the operator which client holds it', () => {
  assert.equal(parameterError({ payload: { error: 'cnpj_already_used', message: 'Este CNPJ já está cadastrado para o cliente Aurora' } }), 'Este CNPJ já está cadastrado para o cliente Aurora');
});
