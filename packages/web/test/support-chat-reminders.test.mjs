import test from 'node:test';
import assert from 'node:assert/strict';
import { act, baseProps, document, mount, mountSupport, open, response, tick, waitFor, window } from './support-chat-harness.mjs';

test('um lembrete aparece no módulo visível, fecha, e não aparece oculto', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => String(url).startsWith('/api/support/operational') ? response({ reminder: 'review_draft' }) : response([]);
  const offers = [];
  const gate = { offer: (scope, code) => { offers.push({ scope, code }); return true; } };
  const props = baseProps({ module: 'entries', scope: { clientId: 'c1', contractId: 't1', month: '2026-12' }, revision: 0, reminderGate: gate });
  const visible = await mount(props);
  try {
    const notice = await waitFor(() => visible.container.querySelector('[data-support-explain="mascot-notice-close"]')?.closest('.support-nudge'), 'reminder', 250);
    assert.match(notice.textContent, /fechamento está em rascunho/i, 'the reminder tells the operator what is pending');
    assert.match(notice.textContent, /Abrir Fechamento/, 'and offers the module it belongs to');
    assert.deepEqual(offers.map(offer => offer.code), ['review_draft'], 'the reminder is offered once for its scope and state');
    await act(async () => notice.querySelector('[data-support-explain="mascot-notice-close"]').click());
    assert.equal(visible.container.querySelector('.support-nudge'), null, 'dismissing stops the reminder');
  } finally { await visible.unmount(); }
  // Hidden before the reminder settles: the visibility listener pauses it, so nothing is offered.
  const hiddenOffers = [];
  const hidden = await mount({ ...props, reminderGate: { offer: (scope, code) => { hiddenOffers.push(code); return true; } } });
  try {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1500)); });
    assert.deepEqual(hiddenOffers, [], 'a hidden page never offers the reminder');
    assert.equal(hidden.container.querySelector('.support-nudge'), null);
  } finally {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await hidden.unmount();
  }
  globalThis.fetch = original;
});
