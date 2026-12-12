import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, localStorage: window.localStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {SupportMascot, default as Support} from './packages/web/src/modules/Support.jsx'; export {tutorialScripts} from './packages/web/src/modules/support-tutorial.mjs';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const host = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, SupportMascot, Support, tutorialScripts } = host.exports;
const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const waitFor = async (find, label, attempts = 60) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const found = find(); if (found) return found;
    await act(async () => { await tick(); });
  }
  assert.fail(`${label} never appeared`);
};
const mount = async props => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  const render = async () => act(async () => root.render(React.createElement(SupportMascot, props)));
  await render();
  const unmount = async () => { await act(async () => root.unmount()); container.remove(); window.localStorage.clear(); };
  return { container, render, unmount };
};
const open = async container => {
  await act(async () => container.querySelector('.support-launcher').click());
  return waitFor(() => container.querySelector('#support-question-input'), 'chat composer');
};
const submit = async (container, question) => {
  const input = container.querySelector('#support-question-input');
  await act(async () => {
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, question);
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => input.closest('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
};
const ask = async (container, question, attempts = 60) => {
  await submit(container, question);
  return waitFor(() => container.querySelector('.support-transcript'), 'transcript', attempts);
};
const baseProps = (overrides = {}) => ({ userId: 'chat-user', profileName: 'Ronaldo Almeida', module: 'support', blocked: false, onOpenSupport: () => {}, context: 'primeiro', configEpoch: 0, ...overrides });
const mountSupport = async (settings, { clear = true } = {}) => {
  if (clear) window.localStorage.clear();
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(Support, { userId: 'test-user', preference: true, onToggle: () => {}, settings, onConfigChanged: () => {} })));
  const unmount = async ({ clear: purge = true } = {}) => { await act(async () => root.unmount()); container.remove(); if (purge) window.localStorage.clear(); };
  return { container, unmount };
};

test('o chat abre sob demanda e envia apenas a pergunta, com a procedência declarada', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return String(url) === '/api/support/conversation'
      ? response({ source: 'panel', answer: 'Resposta de teste' })
      : response([]);
  };
  // Anchored near the bottom the panel has to open upwards; higher on the screen it opens downwards.
  window.localStorage.setItem('rma.support.position.chat-user', JSON.stringify([520, 60]));
  const mounted = await mount(baseProps());
  let low = null;
  try {
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'a closed chat has no composer');
    assert.equal(mounted.container.querySelector('.support-launcher').getAttribute('aria-expanded'), 'false');
    await open(mounted.container);
    assert.equal(mounted.container.querySelector('.support-launcher').getAttribute('aria-expanded'), 'true');
    const flyout = mounted.container.querySelector('.support-flyout');
    assert.equal(flyout.dataset.direction, 'below', 'with room below, the panel opens downwards');
    assert.equal(mounted.container.querySelector('label[for="support-question-input"]').textContent, 'Sua pergunta');
    assert.match(flyout.textContent, /Oi, Ronaldo!/, 'the authenticated display name greets the operator');
    assert.doesNotMatch(flyout.textContent, /Radar de pendências|Opções da mascote|Diagnóstico|Ocultar nesta sessão|Desativar para mim/);
    const transcript = await ask(mounted.container, 'Uma pergunta genérica?');
    const sent = calls.filter(call => call.url === '/api/support/conversation');
    assert.equal(sent.length, 1, 'one question, one request');
    const body = JSON.parse(sent[0].init.body);
    assert.deepEqual(Object.keys(body).sort(), ['module', 'text', 'thread'], 'the profile never travels with the question');
    assert.equal(body.module, 'support');
    assert.equal(body.text, 'Uma pergunta genérica?');
    assert.match(body.thread, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.doesNotMatch(sent[0].init.body, /Ronaldo/);
    assert.equal(transcript.getAttribute('role'), 'log');
    assert.equal(transcript.getAttribute('aria-label'), 'Respostas da mascote');
    assert.match(transcript.textContent, /Fonte: Consulta do painel/);
    // Near the bottom edge there is no room below: the panel has to open upwards.
    window.localStorage.setItem('rma.support.position.chat-low', JSON.stringify([520, 700]));
    low = await mount(baseProps({ userId: 'chat-low' }));
    await open(low.container);
    assert.equal(low.container.querySelector('.support-flyout').dataset.direction, 'above', 'near the bottom edge the panel opens upwards');
  } finally { await mounted.unmount(); if (low) await low.unmount(); globalThis.fetch = original; }
});

test('chat abre sob demanda e troca de contexto ou configuração limpa os turnos', async () => {
  const original = globalThis.fetch;
  let source = 'panel';
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source, answer: 'Resposta de teste' }) : response([]);
  const props = baseProps();
  const mounted = await mount(props);
  try {
    await open(mounted.container);
    let transcript = await ask(mounted.container, 'Uma pergunta genérica?');
    assert.match(transcript.textContent, /Consulta do painel/);
    props.context = 'segundo'; await mounted.render();
    assert.ok(mounted.container.querySelector('#support-question-input'));
    assert.equal(mounted.container.querySelector('.support-transcript'), null, 'another context starts a fresh conversation');
    source = 'local'; transcript = await ask(mounted.container, 'Uma pergunta genérica?');
    assert.match(transcript.textContent, /Guia local/);
    props.configEpoch++; await mounted.render();
    assert.ok(mounted.container.querySelector('#support-question-input'));
    assert.equal(mounted.container.querySelector('.support-transcript'), null, 'a new provider configuration starts a fresh conversation');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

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
    assert.deepEqual(JSON.parse(window.localStorage.getItem('rma.support.position.chat-user')), [30, 20], 'the drag position is remembered for this operator');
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

test('a nomeação da mascote é oferecida uma vez por perfil', async () => {
  const first = await mountSupport({ canManage: false, configured: true, enabled: true });
  try {
    assert.match(first.container.textContent, /Quando quiser, você pode me dar um nome\./);
  } finally { await first.unmount({ clear: false }); }
  const second = await mountSupport({ canManage: false, configured: true, enabled: true }, { clear: false });
  try {
    assert.doesNotMatch(second.container.textContent, /você pode me dar um nome/);
  } finally { await second.unmount(); }
});

test('cada turno são bolhas: a pergunta própria e a resposta da mascote com hora e avatar', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  const mounted = await mount(baseProps());
  try {
    await open(mounted.container);
    await ask(mounted.container, 'Uma pergunta genérica?');
    const group = mounted.container.querySelector('.support-message-group');
    assert.ok(group, 'the turn is one group');
    const mine = group.querySelector('.support-message--user');
    const hers = group.querySelector('.support-message--mascot');
    assert.match(mine.textContent, /Uma pergunta genérica\?/);
    assert.match(hers.textContent, /Resposta de teste/);
    assert.ok(hers.querySelector('.support-message-avatar'), 'the mascot answers with an avatar');
    for (const bubble of [mine, hers]) assert.match(bubble.querySelector('time')?.textContent ?? '', /^\d{2}:\d{2}$/, 'each bubble carries its time');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('a mascote mostra que está escrevendo antes de uma resposta longa, salvo com movimento reduzido', async () => {
  const original = globalThis.fetch;
  const long = 'Resposta longa para o operador. '.repeat(5);
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: long }) : response([]);
  const mounted = await mount(baseProps());
  try {
    await open(mounted.container);
    const started = Date.now();
    await ask(mounted.container, 'Uma pergunta genérica?', 140);
    const elapsed = Date.now() - started;
    assert.ok(elapsed >= 250, `the typing indicator was shown before the answer (${elapsed} ms)`);
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /Resposta longa/);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
  const media = window.matchMedia;
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: long }) : response([]);
  const reduced = await mount(baseProps());
  try {
    await open(reduced.container);
    const started = Date.now();
    await ask(reduced.container, 'Uma pergunta genérica?');
    assert.ok(Date.now() - started < 200, 'reduced motion skips the simulated delay');
  } finally { await reduced.unmount(); window.matchMedia = media; globalThis.fetch = original; }
});

test('fechar o chat descarta o fio no servidor', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), method: init.method ?? 'GET' });
    return String(url) === '/api/support/conversation' && init.method !== 'DELETE' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  };
  const mounted = await mount(baseProps());
  try {
    await open(mounted.container);
    await ask(mounted.container, 'Uma pergunta genérica?');
    await act(async () => mounted.container.querySelector('.support-chat-head [data-support-explain="mascot-chat-close"]').click());
    assert.ok(calls.some(call => call.url === '/api/support/conversation' && call.method === 'DELETE'), 'closing asks the server to forget the thread');
    assert.equal(mounted.container.querySelector('#support-question-input'), null);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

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
    assert.match(panel.textContent, /não está disponível nesta vista/, 'a step without a reachable target says so');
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

test('fechar o chat espera a requisição em voo antes de descartar o fio', async () => {
  const original = globalThis.fetch;
  const calls = [];
  let release;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url), method = init.method ?? 'GET';
    calls.push(method + ' ' + target);
    if (target === '/api/support/conversation' && method === 'POST') return new Promise(resolve => { release = () => resolve(response({ source: 'panel', answer: 'Resposta de teste' })); });
    return response([]);
  };
  const mounted = await mount(baseProps());
  try {
    await open(mounted.container);
    await submit(mounted.container, 'Uma pergunta genérica?');
    assert.equal(typeof release, 'function', 'the POST is in flight');
    await mounted.unmount();
    assert.equal(calls.filter(call => call.startsWith('DELETE')).length, 0, 'the DELETE waits for the in-flight POST');
    await act(async () => { release(); await tick(); });
    assert.ok(calls.some(call => call.startsWith('DELETE')), 'the DELETE runs after the POST');
  } finally {
    // A failing assertion must not leave the mascot mounted: its radar interval would keep the
    // worker alive and stall the whole suite.
    await mounted.unmount();
    globalThis.fetch = original;
  }
});

test('um DELETE que falha é tentado novamente', async () => {
  const original = globalThis.fetch;
  let deletes = 0;
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url), method = init.method ?? 'GET';
    if (target === '/api/support/conversation' && method === 'DELETE') {
      deletes += 1;
      return deletes === 1 ? new Response(JSON.stringify({ error: 'unavailable' }), { status: 500, headers: { 'content-type': 'application/json' } }) : response({});
    }
    return target === '/api/support/conversation' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  };
  const mounted = await mount(baseProps());
  try {
    await open(mounted.container);
    await ask(mounted.container, 'Uma pergunta genérica?');
    await act(async () => mounted.container.querySelector('.support-chat-head [data-support-explain="mascot-chat-close"]').click());
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 1700)); });
    assert.ok(deletes >= 2, `the failed close is retried (${deletes})`);
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});
