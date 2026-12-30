import test from 'node:test';
import assert from 'node:assert/strict';
import { act, baseProps, document, mount, mountSupport, open, response, submit, waitFor, window } from './support-chat-harness.mjs';
import { nudgePlacement } from '../src/modules/support-placement.mjs';
import { clearMascotName, mascotDisplayName, namingInviteDue, readMascotName, saveMascotName } from '../src/modules/support-identity.mjs';

test('R8-H05: the invitation bubble follows the mascot and never covers the launcher', () => {
  const viewport = { left: 0, top: 0, width: 1280, height: 800 };
  const corner = nudgePlacement([1190, 710], viewport);
  const dragged = nudgePlacement([300, 400], viewport);
  assert.notEqual(corner.left, dragged.left, 'bubble moves with the mascot');
  assert.notEqual(corner.top, dragged.top);
  for (const [anchor, bubble] of [[[1190, 710], corner], [[300, 400], dragged]]) {
    const overlapX = bubble.left < anchor[0] + 88 && bubble.left + bubble.width > anchor[0];
    const overlapY = bubble.top < anchor[1] + 150 && bubble.top + 150 > anchor[1];
    assert.ok(!(overlapX && bubble.top + 150 > anchor[1] && bubble.top < anchor[1] + 88), 'bubble does not sit on the launcher');
    assert.ok(bubble.left >= 8 && bubble.left + bubble.width <= 1272 && bubble.top >= 8);
    void overlapY;
  }
  const top = nudgePlacement([100, 20], viewport);
  assert.equal(top.direction, 'below', 'near the top it opens below the mascot');
});

test('R8-OBS-12: name can be erased back to a mascote; invitation peek does not consume', () => {
  const entries = new Map();
  const storage = { getItem: k => entries.get(k) ?? null, setItem: (k, v) => entries.set(k, v), removeItem: k => entries.delete(k) };
  assert.equal(mascotDisplayName(''), 'a mascote');
  assert.equal(namingInviteDue(storage, 'op', 1000), true);
  assert.equal(namingInviteDue(storage, 'op', 1000), true, 'peeking twice still due (not consumed by visiting)');
  saveMascotName(storage, 'op', 'Engrenô');
  assert.equal(mascotDisplayName(readMascotName(storage, 'op')), 'Engrenô');
  assert.equal(clearMascotName(storage, 'op'), true);
  assert.equal(readMascotName(storage, 'op'), '');
  assert.equal(mascotDisplayName(readMascotName(storage, 'op')), 'a mascote');
});

test('R8-H02/OBS-13: Suporte has Ajuda, switch/name enabled without AI, name erasable in UI', async () => {
  window.localStorage.setItem('rma.support.nickname.test-user', 'Engrenô');
  const { container, unmount } = await mountSupport({ canManage: false, configured: false, enabled: false }, { clear: false });
  try {
    const help = container.querySelector('[data-support-target="global-help"]');
    assert.ok(help, 'Ajuda button exists in Suporte');
    await act(async () => help.click());
    assert.match(container.textContent, /Como usar esta tela/);
    assert.equal(container.querySelector('[role="switch"]').disabled, false);
    assert.match(container.textContent, /Nome atual: Engrenô/);
    assert.match(container.textContent, /guia local estão disponíveis/);
    const erase = [...container.querySelectorAll('button')].find(b => b.textContent === 'Apagar nome');
    assert.ok(erase);
    await act(async () => erase.click());
    assert.match(container.textContent, /Nome atual: a mascote/);
    assert.equal(window.localStorage.getItem('rma.support.nickname.test-user'), null);
  } finally { await unmount(); }
});

test('R8-H02: without AI the chat answers locally and free mode explains itself', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => { calls.push(String(url)); return response([]); };
  const mounted = await mount(baseProps({ aiAvailable: false }));
  try {
    await open(mounted.container);
    assert.match(mounted.container.textContent, /IA não configurada ou desativada/);
    await submit(mounted.container, 'Uma pergunta genérica qualquer?');
    const transcript = await waitFor(() => mounted.container.querySelector('.support-transcript'), 'local transcript');
    assert.match(transcript.textContent, /guia local/);
    assert.equal(calls.filter(url => url.includes('/conversation') || url.includes('/ask')).length, 0, 'no server AI call without AI');
    await submit(mounted.container, '/livre Tenho algo pendente?');
    await waitFor(() => mounted.container.querySelector('.support-problem'), 'free-mode problem');
    assert.match(mounted.container.querySelector('.support-problem').textContent, /modo livre precisa do DeepSeek/);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-09: Enter sends, command menu has keyboard pattern and Escape closes only the menu', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  const mounted = await mount(baseProps());
  try {
    const input = await open(mounted.container);
    assert.equal(document.activeElement, input, 'focus on question field');
    await act(async () => mounted.container.querySelector('.support-command').click());
    const menu = await waitFor(() => mounted.container.querySelector('.support-command-menu'), 'command menu');
    const items = [...menu.querySelectorAll('[role="menuitem"]')];
    assert.equal(document.activeElement, items[0], 'menu focuses first item');
    await act(async () => items[0].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })));
    assert.equal(document.activeElement, items[1], 'ArrowDown moves in menu');
    await act(async () => items[1].dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(mounted.container.querySelector('.support-command-menu'), null, 'Escape closes menu');
    assert.ok(mounted.container.querySelector('#support-question-input'), 'chat stays open after menu Escape');
    assert.equal(document.activeElement, mounted.container.querySelector('.support-command'), 'focus returns to command button');
    // Enter sends (Shift+Enter would newline).
    const field = mounted.container.querySelector('#support-question-input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field, 'Uma pergunta genérica?');
      field.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => field.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })));
    const transcript = await waitFor(() => mounted.container.querySelector('.support-transcript'), 'transcript after Enter');
    assert.match(transcript.textContent, /Resposta de teste/);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-08/10: tutorial Anterior disabled at step 1, live region, Escape yields to a modal', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps());
  const modal = document.createElement('div');
  try {
    await open(mounted.container);
    await submit(mounted.container, '/tuto');
    const panel = await waitFor(() => mounted.container.querySelector('.support-tutorial'), 'tutorial panel');
    assert.equal(panel.querySelector('[data-support-explain="tutorial-prev"]').disabled, true, 'Anterior disabled on step 1');
    assert.ok(panel.querySelector('[aria-live="polite"]'), 'step announced in a live region');
    assert.match(panel.textContent, /Passo 1 de \d+/);
    // A wizard/viewer modal owns Escape: tutorial must survive it.
    modal.setAttribute('aria-modal', 'true');
    modal.textContent = 'wizard';
    document.body.append(modal);
    await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.ok(mounted.container.querySelector('.support-tutorial'), 'tutorial does not swallow modal Escape');
    modal.remove();
    await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(mounted.container.querySelector('.support-tutorial'), null, 'Escape closes tutorial when no modal');
    assert.match(mounted.container.textContent, /Tutorial encerrado/);
  } finally { modal.remove(); await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-11: free-mode error is shown once, draft kept; waiting can be cancelled', async () => {
  const original = globalThis.fetch;
  let release;
  globalThis.fetch = async url => {
    if (String(url) === '/api/support/ask') return new Promise(resolve => { release = () => resolve(new Response(JSON.stringify({ error: 'provider_unavailable' }), { status: 502, headers: { 'content-type': 'application/json' } })); });
    return response([]);
  };
  const mounted = await mount(baseProps({ aiAvailable: true }));
  try {
    await open(mounted.container);
    await submit(mounted.container, '/livre Tenho algo pendente?');
    const cancel = await waitFor(() => [...mounted.container.querySelectorAll('button')].find(b => b.textContent === 'Cancelar espera'), 'cancel wait');
    await act(async () => cancel.click());
    assert.match(mounted.container.querySelector('.support-problem').textContent, /Espera cancelada/);
    assert.equal(mounted.container.querySelector('#support-question-input').value, '/livre Tenho algo pendente?', 'draft kept after cancel');
    await act(async () => { release(); });
    assert.equal(mounted.container.querySelector('.support-transcript'), null, 'late answer after cancel is ignored, no duplicate turn');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-11: radar failure is signalled with retry in Visão geral', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => {
    if (String(url) === '/api/support/radar') throw new TypeError('network down');
    return response([]);
  };
  const mounted = await mount(baseProps({ module: 'overview', reminderGate: { offer: () => false }, radarGate: { offer: () => false } }));
  try {
    const notice = await waitFor(() => [...mounted.container.querySelectorAll('.support-nudge')].find(n => /radar de pendências/.test(n.textContent)), 'radar failure notice', 120);
    assert.match(notice.textContent, /Não foi possível atualizar o radar/);
    assert.ok([...notice.querySelectorAll('button')].some(b => b.textContent === 'Tentar novamente'));
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-11: cancelling clears the wait timer so the timeout cannot overwrite the cancelled notice', async t => {
  const original = globalThis.fetch;
  let release;
  globalThis.fetch = async url => {
    if (String(url) === '/api/support/ask') return new Promise(resolve => { release = () => resolve(new Response(JSON.stringify({ error: 'provider_unavailable' }), { status: 502, headers: { 'content-type': 'application/json' } })); });
    return response([]);
  };
  const mounted = await mount(baseProps({ aiAvailable: true }));
  try {
    await open(mounted.container);
    t.mock.timers.enable({ apis: ['setTimeout'], now: 0 });
    await submit(mounted.container, '/livre Tenho algo pendente?');
    await act(async () => {});
    const cancel = [...mounted.container.querySelectorAll('button')].find(button => button.textContent === 'Cancelar espera');
    assert.ok(cancel, 'waiting state appears');
    await act(async () => cancel.click());
    const problem = () => mounted.container.querySelector('.support-problem');
    assert.match(problem().textContent, /Espera cancelada/);
    await act(async () => { t.mock.timers.tick(20000); await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });
    assert.match(problem().textContent, /Espera cancelada/);
    assert.doesNotMatch(problem().textContent, /demorou demais/);
    await act(async () => { release(); await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });
    assert.match(problem().textContent, /Espera cancelada/);
    assert.equal(mounted.container.querySelector('.support-transcript'), null, 'late rejected answer is ignored');
  } finally {
    t.mock.timers.reset();
    await mounted.unmount();
    globalThis.fetch = original;
  }
});
