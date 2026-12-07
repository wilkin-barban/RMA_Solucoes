import test from 'node:test';
import assert from 'node:assert/strict';
import { brl, currentMonth, dateBR, hours, monthLabel, share, whatsappSummary } from '../src/format.js';

test('currency and duration formatting use pt-BR conventions', () => {
  assert.equal(brl(116683).replace(/\u00a0/g, ' '), 'R$ 1.166,83');
  assert.equal(brl(0).replace(/\u00a0/g, ' '), 'R$ 0,00');
  assert.equal(hours(1618), '26h58');
  assert.equal(hours(35), '00h35');
  assert.equal(dateBR('2026-09-02'), '02/09/2026');
  assert.equal(monthLabel('2026-09'), '09/2026');
  assert.match(currentMonth(), /^\d{4}-(0[1-9]|1[0-2])$/);
});

test('participation shares are percentages that tolerate an empty month', () => {
  assert.equal(share(300, 1618), 18.5);
  assert.equal(share(0, 0), 0);
});

test('WhatsApp summary mirrors the documented September closing', () => {
  const message = whatsappSummary({ clientName: 'Casa Croissant', month: '2026-09', totals: { normalMinutes: 1523, extraMinutes: 95, specialMinutes: 0, totalMinutes: 1618, amountCents: 552950 } });
  assert.match(message, /Casa Croissant/);
  assert.match(message, /Normal 25h23/);
  assert.match(message, /Extra 01h35/);
  assert.match(message, /26h58/);
  assert.match(message, /5\.529,50/);
});

test('WhatsApp summary states the situation, the invoice and the parts it was given', () => {
  const totals = { normalMinutes: 1523, extraMinutes: 95, specialMinutes: 0, totalMinutes: 1618, amountCents: 552617 };
  const message = whatsappSummary({ clientName: 'Casa Croissant', month: '2026-09', totals, stateLabel: 'Pago', invoiceNumber: 'NF-1', partsTotalCents: 23550 }).replace(/\u00a0/g, ' ');
  assert.match(message, /Situa[çc][ãa]o Pago/);
  assert.match(message, /Fatura NF-1/);
  assert.match(message, /Pe[çc]as \(inclu[íi]das no total\) R\$ 235,50/);
  assert.match(message, /Normal 25h23/);
  assert.match(message, /Total 26h58 · R\$ 5\.526,17/);
});

test('WhatsApp summary never invents an invoice or a parts total it was not given', () => {
  const totals = { normalMinutes: 1523, extraMinutes: 95, specialMinutes: 0, totalMinutes: 1618, amountCents: 552617 };
  const withoutInvoice = whatsappSummary({ clientName: 'Casa Croissant', month: '2026-09', totals, stateLabel: 'Enviado', partsTotalCents: 0 }).replace(/\u00a0/g, ' ');
  assert.match(withoutInvoice, /Situa[çc][ãa]o Enviado/);
  assert.doesNotMatch(withoutInvoice, /Fatura/);
  assert.match(withoutInvoice, /Pe[çc]as \(inclu[íi]das no total\) R\$ 0,00/);
  const withoutParts = whatsappSummary({ clientName: 'Casa Croissant', month: '2026-09', totals, stateLabel: 'Rascunho', invoiceNumber: 'NF-2' }).replace(/\u00a0/g, ' ');
  assert.doesNotMatch(withoutParts, /Pe[çc]as/);
  assert.match(withoutParts, /Fatura NF-2/);
  const bare = whatsappSummary({ clientName: 'Casa Croissant', month: '2026-09', totals }).replace(/\u00a0/g, ' ');
  assert.doesNotMatch(bare, /Situa[çc][ãa]o|Fatura|Pe[çc]as/);
  assert.match(bare, /Total 26h58 · R\$ 5\.526,17/);
});
