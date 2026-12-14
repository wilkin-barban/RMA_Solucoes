import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAskCommand } from '../src/modules/support-commands.mjs';

test('detecta /livre e /libre com a pergunta', () => {
  assert.deepEqual(parseAskCommand('/livre Tenho algo pendente?'), { command: 'livre', question: 'Tenho algo pendente?' });
  assert.deepEqual(parseAskCommand('/libre ¿Tengo algo pendiente?'), { command: 'libre', question: '¿Tengo algo pendiente?' });
});

test('sem pergunta devolve vazio e texto normal não é comando', () => {
  assert.deepEqual(parseAskCommand('/livre'), { command: 'livre', question: '' });
  assert.deepEqual(parseAskCommand('  /LIVRE  Olá  '), { command: 'livre', question: 'Olá' });
  assert.equal(parseAskCommand('olá, tudo bem?'), null);
  assert.equal(parseAskCommand('/tuto'), null);
});
