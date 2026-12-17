import test from 'node:test';
import assert from 'node:assert/strict';
import { act, baseProps, mount, response, waitReal } from './support-chat-harness.mjs';

test('um lembrete aparece no módulo visível e fecha', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => String(url).startsWith('/api/support/operational') ? response({ reminder: 'review_draft' }) : response([]);
  const offers = [];
  const gate = { offer: (scope, code) => { offers.push({ scope, code }); return true; } };
  const props = baseProps({ module: 'entries', scope: { clientId: 'c1', contractId: 't1', month: '2026-12' }, revision: 0, reminderGate: gate });
  const visible = await mount(props);
  try {
    const notice = await waitReal(() => visible.container.querySelector('[data-support-explain="mascot-notice-close"]')?.closest('.support-nudge'), 'reminder', 250);
    assert.match(notice.textContent, /fechamento está em rascunho/i, 'the reminder tells the operator what is pending');
    assert.match(notice.textContent, /Abrir Fechamento/, 'and offers the module it belongs to');
    assert.deepEqual(offers.map(offer => offer.code), ['review_draft'], 'the reminder is offered once for its scope and state');
    await act(async () => notice.querySelector('[data-support-explain="mascot-notice-close"]').click());
    assert.equal(visible.container.querySelector('[data-support-explain="mascot-notice-close"]'), null, 'dismissing stops the reminder');
  } finally { await visible.unmount(); globalThis.fetch = original; }
});

test('N1: a fatura abaixo do total é lembrada como bloqueio, não como avanço', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => String(url).startsWith('/api/support/operational') ? response({ reminder: 'invoice_below_total' }) : response([]);
  const gate = { offer: () => true };
  const props = baseProps({ module: 'closing', scope: { clientId: 'c1', contractId: 't1', month: '2026-12' }, revision: 0, reminderGate: gate });
  const visible = await mount(props);
  try {
    const notice = await waitReal(() => visible.container.querySelector('[data-support-explain="mascot-notice-close"]')?.closest('.support-nudge'), 'below-total reminder', 250);
    assert.match(notice.textContent, /abaixo do total apurado/i);
    assert.match(notice.textContent, /não pode ser marcado como faturado nem pago/i);
    assert.doesNotMatch(notice.textContent, /já está registrada\. Confira os dados antes de marcar/);
  } finally { await visible.unmount(); globalThis.fetch = original; }
});
