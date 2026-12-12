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
