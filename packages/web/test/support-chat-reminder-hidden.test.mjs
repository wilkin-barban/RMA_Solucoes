import test from 'node:test';
import assert from 'node:assert/strict';
import { act, baseProps, document, mount, response, window } from './support-chat-harness.mjs';

test('um lembrete não aparece com a página oculta', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => String(url).startsWith('/api/support/operational') ? response({ reminder: 'review_draft' }) : response([]);
  const hiddenOffers = [];
  const props = baseProps({ module: 'entries', scope: { clientId: 'c1', contractId: 't1', month: '2026-12' }, revision: 0, reminderGate: { offer: (scope, code) => { hiddenOffers.push(code); return true; } } });
  const hidden = await mount(props);
  try {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    await act(async () => document.dispatchEvent(new window.Event('visibilitychange')));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1500)); });
    assert.deepEqual(hiddenOffers, [], 'a hidden page never offers the reminder');
    assert.equal(hidden.container.querySelector('[data-support-explain="mascot-notice-close"]'), null);
  } finally {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    await hidden.unmount();
    globalThis.fetch = original;
  }
});
