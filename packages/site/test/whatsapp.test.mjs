import test from 'node:test';
import assert from 'node:assert/strict';
import { whatsappUrl } from '../src/lib/whatsapp.mjs';

test('builds a WhatsApp link with encoded topic and equipment', () => {
  const url = new URL(whatsappUrl({ topic: 'Parada urgente de máquina', detail: 'Forno / CIC' }));
  assert.equal(url.origin + url.pathname, 'https://wa.me/5541997760585');
  assert.equal(url.searchParams.get('text'), 'Olá, RMA! Preciso de atendimento: Parada urgente de máquina. Equipamento ou cidade: Forno / CIC.');
});

test('omits missing optional equipment without inventing it', () => {
  const url = new URL(whatsappUrl({ topic: 'Peças e ferramentas', detail: '  ' }));
  assert.equal(url.searchParams.get('text'), 'Olá, RMA! Preciso de atendimento: Peças e ferramentas.');
});

test('trims input and requires a topic', () => {
  assert.throws(() => whatsappUrl({ topic: '  ' }), /Escolha/);
  assert.match(decodeURIComponent(whatsappUrl({ topic: '  Contrato  ', detail: ' Curitiba ' })), /Contrato\. Equipamento ou cidade: Curitiba\./);
});
