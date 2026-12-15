import test from 'node:test';
import assert from 'node:assert/strict';
import { act, ask, baseProps, document, mount, mountSupport, open, response, submit, tutorialScripts, waitFor, window } from './support-chat-harness.mjs';

test('/tuto não vira pergunta e avisa quando o módulo ainda não tem guion', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push(String(url)); return response([]); };
  const saved = tutorialScripts.support;
  delete tutorialScripts.support;
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    await open(mounted.container);
    await ask(mounted.container, '/tuto');
    assert.equal(calls.filter(url => url === '/api/support/conversation').length, 0, 'a command never travels as a question');
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /ainda não tem tutorial/);
    assert.equal(mounted.container.querySelector('.support-tutorial'), null);
  } finally { if (saved) tutorialScripts.support = saved; await mounted.unmount(); globalThis.fetch = original; }
});

test('um guion abre o painel do tutorial e Escape o cancela', async () => {
  tutorialScripts.support = [{ target: 'support-guide-pdf', title: 'Baixar o guia', body: 'O botão fica no painel autenticado.' }];
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    await open(mounted.container);
    // The tutorial takes over: the chat closes, so the panel is what appears next.
    await submit(mounted.container, '/tuto');
    const panel = await waitFor(() => mounted.container.querySelector('.support-tutorial'), 'tutorial panel');
    assert.match(panel.textContent, /Baixar o guia/);
    assert.match(panel.textContent, /Procurando este controle na tela/, 'a step without a reachable target says so');
    await act(async () => document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    assert.equal(mounted.container.querySelector('.support-tutorial'), null, 'Escape cancels the tutorial');
  } finally { delete tutorialScripts.support; await mounted.unmount(); globalThis.fetch = original; }
});

test('a mascote lembra o tutorial no módulo com guion e o botão o inicia', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const saved = tutorialScripts.support;
  tutorialScripts.support = [{ target: 'support-guide-pdf', title: 'Baixar o guia', body: 'O botão fica no painel autenticado.' }];
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    const nudge = await waitFor(() => mounted.container.querySelector('[aria-label="Tutorial da mascote"]'), 'tutorial nudge', 320);
    assert.match(nudge.textContent, /\/tuto/);
    await act(async () => nudge.querySelector('[data-support-explain="mascot-tutorial-open"]').click());
    await waitFor(() => mounted.container.querySelector('.support-tutorial'), 'tutorial panel');
  } finally { if (saved) tutorialScripts.support = saved; else delete tutorialScripts.support; await mounted.unmount(); globalThis.fetch = original; }
});

test('o lembrete do tutorial pode ser dispensado e não insiste na sessão', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps({ module: 'entries' }));
  try {
    const nudge = await waitFor(() => mounted.container.querySelector('[aria-label="Tutorial da mascote"]'), 'tutorial nudge', 320);
    await act(async () => nudge.querySelector('[data-support-explain="mascot-tutorial-dismiss"]').click());
    assert.equal(mounted.container.querySelector('[aria-label="Tutorial da mascote"]'), null, 'dismissing closes it');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 2000)); });
    assert.equal(mounted.container.querySelector('[aria-label="Tutorial da mascote"]'), null, 'the gate does not insist in the same session');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-OBS-12: visitar Suporte não consome o convite de nome; dispensar, sim', async () => {
  const first = await mountSupport({ canManage: false, configured: true, enabled: true });
  try {
    assert.match(first.container.textContent, /Quando quiser, você pode me dar um nome\./);
  } finally { await first.unmount({ clear: false }); }
  const second = await mountSupport({ canManage: false, configured: true, enabled: true }, { clear: false });
  try {
    assert.match(second.container.textContent, /você pode me dar um nome/, 'mere visit does not spend the invitation');
    const dismiss = [...second.container.querySelectorAll('button')].find(b => b.textContent === 'Agora não');
    await act(async () => dismiss.click());
    assert.doesNotMatch(second.container.textContent, /você pode me dar um nome/);
  } finally { await second.unmount({ clear: false }); }
  const third = await mountSupport({ canManage: false, configured: true, enabled: true }, { clear: false });
  try {
    assert.doesNotMatch(third.container.textContent, /você pode me dar um nome/, 'dismissed invitation stays dismissed');
  } finally { await third.unmount(); }
});

test('a janela do tutorial pode ser arrastada pelo cabeçalho', async () => {
  tutorialScripts.support = [{ target: 'support-guide-pdf', title: 'Baixar o guia', body: 'O botão fica no painel autenticado.' }];
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    await open(mounted.container);
    await submit(mounted.container, '/tuto');
    const panel = await waitFor(() => mounted.container.querySelector('.support-tutorial'), 'tutorial panel');
    const head = panel.querySelector('.support-tutorial-head');
    const pointer = (type, x, y) => {
      const Ctor = window.PointerEvent ?? window.MouseEvent;
      const event = new Ctor(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
      if (!('pointerId' in event)) Object.defineProperty(event, 'pointerId', { value: 9 });
      return event;
    };
    await act(async () => {
      head.dispatchEvent(pointer('pointerdown', 10, 10));
      document.dispatchEvent(pointer('pointermove', 410, 310));
      document.dispatchEvent(pointer('pointerup', 410, 310));
    });
    assert.equal(panel.style.left, '400px');
    assert.equal(panel.style.top, '300px');
  } finally { delete tutorialScripts.support; await mounted.unmount(); globalThis.fetch = original; }
});

test('o botão de comandos abre o menu e o tutorial', async () => {
  tutorialScripts.support = [{ target: 'support-guide-pdf', title: 'Baixar o guia', body: 'O botão fica no painel autenticado.' }];
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    await open(mounted.container);
    await act(async () => mounted.container.querySelector('.support-command').click());
    const menu = mounted.container.querySelector('.support-command-menu');
    assert.ok(menu, 'the command menu opens');
    await act(async () => [...menu.querySelectorAll('button')].find(button => button.textContent.includes('Tutorial')).click());
    await waitFor(() => mounted.container.querySelector('.support-tutorial'), 'tutorial panel');
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'the chat closes and the tutorial takes over');
  } finally { delete tutorialScripts.support; await mounted.unmount(); globalThis.fetch = original; }
});

test('o menu insere /livre e fecha sem enviar', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => response([]);
  const mounted = await mount(baseProps({ module: 'support' }));
  try {
    await open(mounted.container);
    await act(async () => mounted.container.querySelector('.support-command').click());
    const menu = mounted.container.querySelector('.support-command-menu');
    await act(async () => [...menu.querySelectorAll('button')].find(button => button.textContent.includes('Modo livre')).click());
    assert.equal(mounted.container.querySelector('#support-question-input').value, '/livre ');
    assert.ok(mounted.container.querySelector('.support-privacy-note'), 'the privacy warning appears before sending');
    assert.equal(mounted.container.querySelector('.support-command-menu'), null, 'the menu closes after choosing');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});
