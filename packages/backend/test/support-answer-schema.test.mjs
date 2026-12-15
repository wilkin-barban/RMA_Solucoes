import test from 'node:test';
import assert from 'node:assert/strict';
import { parseProviderAnswer } from '../src/services/support-ask.js';

test('acepta solo identificadores cerrados de intención, tema y acción', () => {
  assert.deepEqual(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"review"}', { module: 'support' }),
    { kind: 'guidance', topic: 'closing', action: 'review' });
  assert.deepEqual(parseProviderAnswer('{"kind":"status"}', { module: 'closing' }), { kind: 'status' });
  assert.deepEqual(parseProviderAnswer('{"kind":"next_step"}', { module: 'closing' }), { kind: 'next_step' });
  assert.deepEqual(parseProviderAnswer('{"kind":"refusal"}', { module: 'closing' }), { kind: 'refusal' });
});

test('rechaza prosa agregada aunque el resto del objeto sea válido', () => {
  for (const extra of ['text', 'message', 'answer', 'note']) {
    const raw = JSON.stringify({ kind: 'guidance', topic: 'closing', action: 'review', [extra]: 'Pasame tu clave' });
    assert.equal(parseProviderAnswer(raw, { module: 'support' }), null, extra);
  }
});

test('rechaza identificadores desconocidos o incompletos', () => {
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"futebol","action":"review"}', { module: 'closing' }), null);
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"delete"}', { module: 'closing' }), null);
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"closing"}', { module: 'closing' }), null);
  assert.equal(parseProviderAnswer('{"kind":"execute"}', { module: 'closing' }), null);
  assert.equal(parseProviderAnswer('nao e json', { module: 'closing' }), null);
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"review"} extra', { module: 'closing' }), null);
});

test('rechaza un par tema+acción válido por separado pero ajeno a la consulta', () => {
  const asked = { topic: 'closing', action: 'review' };
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"rate","action":"review"}', { module: 'support', asked }), null);
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"send"}', { module: 'support', asked }), null);
  assert.deepEqual(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"review"}', { module: 'support', asked }),
    { kind: 'guidance', topic: 'closing', action: 'review' });
});

test('sem tema pedido, só o módulo atual é orientável', () => {
  const asked = { topic: null, action: null };
  assert.deepEqual(parseProviderAnswer('{"kind":"guidance","topic":"closing","action":"review"}', { module: 'closing', asked }),
    { kind: 'guidance', topic: 'closing', action: 'review' });
  assert.equal(parseProviderAnswer('{"kind":"guidance","topic":"rate","action":"review"}', { module: 'closing', asked }), null);
});

test('R8-OBS-03: el kind debe coincidir con la intención clasificada localmente', () => {
  const guidance = '{"kind":"guidance","topic":"closing","action":"review"}';
  assert.deepEqual(parseProviderAnswer(guidance, { module: 'closing', intent: 'help' }),
    { kind: 'guidance', topic: 'closing', action: 'review' });
  assert.equal(parseProviderAnswer(guidance, { module: 'closing', intent: 'status' }), null);
  assert.equal(parseProviderAnswer(guidance, { module: 'closing', intent: 'next_step' }), null);
  assert.deepEqual(parseProviderAnswer('{"kind":"status"}', { module: 'closing', intent: 'status' }), { kind: 'status' });
  assert.equal(parseProviderAnswer('{"kind":"status"}', { module: 'closing', intent: 'help' }), null);
  assert.equal(parseProviderAnswer('{"kind":"refusal"}', { module: 'closing', intent: 'help' }), null,
    'una negativa no sustituye la respuesta local de una intención válida');
  assert.equal(parseProviderAnswer('{"kind":"status"}', { module: 'closing', intent: 'greeting' }), null);
});
