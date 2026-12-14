import test from 'node:test';
import assert from 'node:assert/strict';
import { act, ask, baseProps, mount, open, response, window } from './support-chat-harness.mjs';
import { waitFor } from './support-chat-harness.mjs';

const withFetch = async (handler, body) => {
  const original = globalThis.fetch;
  globalThis.fetch = handler;
  try { return await body(); } finally { globalThis.fetch = original; }
};

test('a classificação do modelo não se apresenta como resposta do DeepSeek', async () => {
  await withFetch(async url => {
    if (String(url) === '/api/support/ask') return response({ source: 'provider', composed: true, answer: 'Para revisar: Fechamento.' });
    if (String(url) === '/api/support/conversation') return response({ source: 'panel', answer: 'Painel' });
    return response([]);
  }, async () => {
    const mounted = await mount(baseProps());
    try {
      await open(mounted.container);
      const transcript = await ask(mounted.container, '/livre Como revisar o fechamento?');
      assert.match(transcript.textContent, /Classificação pelo DeepSeek/, 'declara a classificação');
      assert.match(transcript.textContent, /redigida pelo sistema/, 'declara a redação local');
      assert.doesNotMatch(transcript.textContent, /Resposta gerada pelo DeepSeek com fatos do sistema/);
    } finally { await mounted.unmount(); }
  });
});

test('uma resposta local ou do painel não menciona DeepSeek', async () => {
  await withFetch(async url => {
    if (String(url) === '/api/support/ask') return response({ source: 'local', answer: 'Orientação do módulo.' });
    if (String(url) === '/api/support/conversation') return response({ source: 'panel', answer: 'Painel' });
    return response([]);
  }, async () => {
    const mounted = await mount(baseProps());
    try {
      await open(mounted.container);
      const transcript = await ask(mounted.container, '/livre Como revisar o fechamento?');
      assert.doesNotMatch(transcript.textContent, /DeepSeek/);
    } finally { await mounted.unmount(); }
  });
});

test('o comando de modo livre preserva a pergunta já escrita', async () => {
  await withFetch(async url => {
    if (String(url) === '/api/support/conversation') return response({ source: 'panel', answer: 'Painel' });
    return response([]);
  }, async () => {
    const mounted = await mount(baseProps());
    try {
      await open(mounted.container);
      const input = mounted.container.querySelector('#support-question-input');
      await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(input, 'Tenho uma dúvida pendente'); input.dispatchEvent(new window.Event('input', { bubbles: true })); });
      const opener = mounted.container.querySelector('[data-support-explain="mascot-command"]');
      assert.ok(opener, 'el botón de comandos está disponible');
      await act(async () => opener.click());
      const menu = await waitFor(() => mounted.container.querySelector('[data-support-target="support-command-free"]'), 'menú de comandos');
      await act(async () => menu.click());
      await waitFor(() => mounted.container.querySelector('#support-question-input'), 'composer');
      const value = mounted.container.querySelector('#support-question-input').value;
      assert.match(value, /^\/livre /);
      assert.match(value, /Tenho uma dúvida pendente/, 'a pergunta original é preservada');
    } finally { await mounted.unmount(); }
  });
});
