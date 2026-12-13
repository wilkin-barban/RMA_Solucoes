import test from 'node:test';
import assert from 'node:assert/strict';
import { ask, baseProps, mount, open, response } from './support-chat-harness.mjs';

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
