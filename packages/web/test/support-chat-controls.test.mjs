import test from 'node:test';
import assert from 'node:assert/strict';
import { act, baseProps, document, mount, mountSupport, open, response, tick, waitFor, window } from './support-chat-harness.mjs';
import { restoreLauncherPosition } from '../src/modules/support-placement.mjs';

test('o launcher responde a clique direito, arraste e Escape sem abrir o chat', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const opened = [];
  const mounted = await mount(baseProps({ onOpenSupport: () => opened.push(true) }));
  try {
    const launcher = mounted.container.querySelector('.support-launcher');
    const pointer = (type, x, y) => {
      const Ctor = window.PointerEvent ?? window.MouseEvent;
      const event = new Ctor(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
      if (!('pointerId' in event)) Object.defineProperty(event, 'pointerId', { value: 7 });
      return event;
    };
    await act(async () => launcher.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    assert.equal(opened.length, 1, 'the context menu opens the support module');
    await act(async () => {
      launcher.dispatchEvent(pointer('pointerdown', 100, 100));
      launcher.dispatchEvent(pointer('pointermove', 130, 120));
      launcher.dispatchEvent(pointer('pointerup', 130, 120));
    });
    const saved=JSON.parse(window.localStorage.getItem('rma.support.position.chat-user'));
    assert.deepEqual(restoreLauncherPosition(saved,{width:window.innerWidth,height:window.innerHeight}).pos,[30,20],'the drag position is remembered for this operator');
    await act(async () => launcher.click());
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'releasing a drag does not open the chat');
    await act(async () => launcher.click());
    await waitFor(() => mounted.container.querySelector('#support-question-input'), 'composer');
    await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'Escape closes the chat');
    assert.equal(document.activeElement, launcher, 'focus returns to the launcher');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('o assistente do DeepSeek só avança com texto e visão aprovados', async () => {
  const original = globalThis.fetch;
  const calls = [];
  let releaseText;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    calls.push({ url: target, init });
    if (target === '/api/support/candidate') return response({ models: ['deepseek-flash'] });
    if (target === '/api/support/candidate/test') {
      const body = JSON.parse(init.body);
      if (body.kind === 'text') return new Promise(resolve => { releaseText = () => resolve(response({ kind: 'text', verified: true, answer: 'OK' })); });
      return response({ kind: 'vision', verified: true, answer: 'AZUL' });
    }
    return response([]);
  };
  const mounted = await mountSupport({ canManage: true, configured: false, enabled: false });
  try {
    await act(async () => (await waitFor(() => mounted.container.querySelector('[data-support-target="support-config"]'), 'config start')).click());
    const form = await waitFor(() => mounted.container.querySelector('.support-config form'), 'secret form');
    const fill = (input, value) => Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
    fill(form.querySelector('input[name="key"]'), 'sk-test-123456');
    fill(form.querySelector('input[name="password"]'), 'secreta-123');
    await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
    const next = await waitFor(() => mounted.container.querySelector('[data-support-target="support-next-model"]'), 'model step');
    assert.equal(mounted.container.querySelector('select').value, 'deepseek-flash');
    await act(async () => next.click());
    const textProbe = await waitFor(() => mounted.container.querySelector('[data-support-target="support-probe-text"]'), 'text probe');
    const forward = mounted.container.querySelector('[data-support-target="support-next-tests"]');
    assert.equal(forward.disabled, true, 'without a proof the wizard does not advance');
    await act(async () => textProbe.click());
    assert.equal(mounted.container.querySelector('[data-result="pending"]')?.textContent, 'Testando texto no DeepSeek…', 'the pending state is visible while the provider answers');
    await act(async () => { releaseText(); await tick(); });
    assert.match(mounted.container.querySelector('.support-probe [data-result="success"]')?.textContent ?? '', /Texto: teste aprovado/);
    assert.equal(forward.disabled, true, 'text alone does not advance');
    await act(async () => mounted.container.querySelector('[data-support-target="support-probe-vision"]').click());
    await waitFor(() => mounted.container.querySelectorAll('[data-result="success"]')[1], 'vision success');
    assert.match(mounted.container.textContent, /Visão: teste aprovado/);
    assert.equal(forward.disabled, false, 'both proofs advance');
    const tested = calls.filter(call => call.url === '/api/support/candidate/test').map(call => JSON.parse(call.init.body));
    assert.deepEqual(tested.map(body => body.kind), ['text', 'vision']);
    assert.deepEqual(tested.map(body => body.model), ['deepseek-flash', 'deepseek-flash']);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});
