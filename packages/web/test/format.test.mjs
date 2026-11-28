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
