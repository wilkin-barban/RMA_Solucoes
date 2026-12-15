import test from 'node:test';
import assert from 'node:assert/strict';
import { act, ask, baseProps, document, mount, open, response, submit, tick, window } from './support-chat-harness.mjs';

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

test('R8-H03: troca de contexto ou configuração preserva turnos e rascunho', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  const props = baseProps();
  const mounted = await mount(props);
  try {
    await open(mounted.container);
    await ask(mounted.container, 'Uma pergunta genérica?');
    const input = mounted.container.querySelector('#support-question-input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, 'rascunho por enviar');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    props.context = 'segundo'; props.module = 'entries'; await mounted.render();
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /Resposta de teste/, 'context change keeps history');
    assert.equal(mounted.container.querySelector('#support-question-input').value, 'rascunho por enviar', 'context change keeps draft');
    props.configEpoch++; await mounted.render();
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /Resposta de teste/, 'config change keeps history');
    assert.equal(mounted.container.querySelector('#support-question-input').value, 'rascunho por enviar');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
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

test('R8-H03: fechar e reabrir preserva histórico e rascunho, sem descartar o fio', async () => {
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
    const input = mounted.container.querySelector('#support-question-input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, 'ainda não enviei');
      input.dispatchEvent(new window.Event('input', { bubbles: true }));
    });
    await act(async () => mounted.container.querySelector('.support-chat-head [data-support-explain="mascot-chat-close"]').click());
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'closed chat has no composer');
    assert.equal(calls.filter(call => call.method === 'DELETE').length, 0, 'closing does not discard the server thread');
    await open(mounted.container);
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /Resposta de teste/, 'history survives close/reopen');
    assert.equal(mounted.container.querySelector('#support-question-input').value, 'ainda não enviei', 'draft survives close/reopen');
    assert.equal(document.activeElement, mounted.container.querySelector('#support-question-input'), 'R8-OBS-09: focus lands on the question field');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});

test('R8-H03: aviso/modal (blocked) oculta sem destruir; ao liberar, o chat volta', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => url === '/api/support/conversation' ? response({ source: 'panel', answer: 'Resposta de teste' }) : response([]);
  const props = baseProps();
  const mounted = await mount(props);
  try {
    await open(mounted.container);
    await ask(mounted.container, 'Uma pergunta genérica?');
    props.blocked = true; await mounted.render();
    assert.equal(mounted.container.querySelector('#support-question-input'), null, 'chat hidden behind the modal');
    assert.equal(mounted.container.querySelector('.rma-mascot').getAttribute('aria-hidden'), 'true');
    props.blocked = false; await mounted.render();
    assert.match(mounted.container.querySelector('.support-transcript').textContent, /Resposta de teste/, 'history intact after the notice/modal');
  } finally { await mounted.unmount(); globalThis.fetch = original; }
});
