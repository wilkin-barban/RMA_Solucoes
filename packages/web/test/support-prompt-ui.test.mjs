import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, localStorage: window.localStorage, sessionStorage: window.sessionStorage, FormData: window.FormData, IS_REACT_ACT_ENVIRONMENT: true });
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: { contents: "export {createRoot} from 'react-dom/client'; export {default as App} from './packages/web/src/App.jsx'; export {clearSession} from './packages/web/src/api.js';", resolveDir: process.cwd(), sourcefile: 'support-prompt-ui-test.jsx', loader: 'jsx' },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*'],
  define: { 'import.meta.env.BASE_URL': '"/"' }
});
const host = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, host, host.exports);
const { createRoot, App, clearSession } = host.exports;
const response = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const tick = () => new Promise(resolve => setTimeout(resolve, 10));
const waitFor = async (find, label, attempts = 150) => {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const found = find(); if (found) return found;
    await act(async () => { await tick(); });
  }
  assert.fail(`${label} never appeared`);
};
const setValue = (input, value) => Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
const routes = {};
const sent = [];
globalThis.fetch = async (url, init = {}) => {
  const target = String(url), key = target.split('?')[0];
  sent.push({ key, method: init.method ?? 'GET', body: init.body });
  return routes[key] ? routes[key](init, target) : response([]);
};
const resetRoutes = () => { for (const key of Object.keys(routes)) delete routes[key]; };
const session = () => ({ user: { id: 42, name: 'Ronaldo Almeida', email: 'ronaldo@example.test' }, accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 8 * 3600_000).toISOString() });
const mountApp = async () => {
  const container = document.createElement('div'); document.body.append(container);
  const root = createRoot(container);
  await act(async () => root.render(React.createElement(App)));
  const unmount = async () => { await act(async () => root.unmount()); clearSession(); window.localStorage.clear(); window.sessionStorage.clear(); container.remove(); };
  return { container, unmount };
};
const login = async container => {
  const form = await waitFor(() => container.querySelector('form'), 'login form');
  const email = form.querySelector('input[type="email"]'), password = form.querySelector('input[type="password"]');
  await act(async () => {
    setValue(email, 'ronaldo@example.test'); email.dispatchEvent(new window.Event('input', { bubbles: true }));
    setValue(password, 'secreta-123'); password.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await act(async () => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
};
const openSupport = async container => {
  const nav = await waitFor(() => container.querySelector('[data-support-target="nav-support"]'), 'support nav entry');
  await act(async () => nav.click());
  return waitFor(() => container.querySelector('main[data-support-screen="support"]'), 'support screen');
};

test('o administrador testa e restaura versões do Prompt Mestre pela tela de Suporte', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear(); sent.length = 0;
  routes['/api/auth/login'] = () => response(session());
  routes['/api/notifications'] = () => response([]);
  routes['/api/support/radar'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: true, enabled: true, canManage: true });
  routes['/api/clients'] = () => response([]);
  routes['/api/contracts'] = () => response([]);
  routes['/api/support/prompt'] = () => response({ content: 'INSTRUÇÕES ATUAIS DO PROJETO CENTRAL NOTURNA', version: 2, updatedAt: '2026-12-10T10:00:00.000Z', customized: true });
  routes['/api/support/prompt/history'] = () => response({ versions: [{ version: 1, content: 'VERSÃO ANTIGA DO PROJETO CENTRAL NOTURNA', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  routes['/api/support/prompt/test'] = () => response({ verdict: 'approved', preview: 'Para revisar: Fechamento.', diagnostic: null, classification: { kind: 'guidance', topic: 'closing', action: 'review' } });
  routes['/api/support/prompt/restore'] = () => response({ content: 'VERSÃO ANTIGA DO PROJETO CENTRAL NOTURNA', version: 3, customized: true });
  routes['/api/support/prompt/test'].method = 'POST';
  const mounted = await mountApp();
  try {
    await login(mounted.container);
    await openSupport(mounted.container);
    const testar = await waitFor(() => mounted.container.querySelector('[data-support-target="support-prompt-test"]'), 'test button');
    assert.match(testar.textContent, /Testar sem salvar/);
    await act(async () => testar.click());
    await waitFor(() => /Para revisar: Fechamento\./.test(mounted.container.textContent), 'trial preview');
    assert.match(mounted.container.textContent, /Teste aprovado pela validação/);
    assert.ok(!sent.some(entry => entry.key === '/api/support/prompt' && entry.method === 'PUT'), 'testar não salva a versão');
    const textarea = mounted.container.querySelector('.support-prompt textarea');
    assert.match(textarea.value, /INSTRUÇÕES ATUAIS/, 'testar não muda o texto ativo');
    const restore = await waitFor(() => mounted.container.querySelector('[data-support-target="support-prompt-restore"][data-support-version="1"]'), 'restore button');
    assert.equal(restore.disabled, true, 'restaurar exige a senha atual');
    const password = mounted.container.querySelector('.support-prompt input[name="password"]');
    await act(async () => { setValue(password, 'secreta-123'); password.dispatchEvent(new window.Event('input', { bubbles: true })); });
    await act(async () => restore.click());
    await waitFor(() => /Versão 1 restaurada como versão 3\./.test(mounted.container.textContent), 'restore confirmation');
    const call = sent.find(entry => entry.key === '/api/support/prompt/restore');
    assert.ok(call, 'restaurar chama a rota');
    assert.deepEqual(JSON.parse(call.body), { version: 1, currentPassword: 'secreta-123' }, 'restaurar manda a versão e a senha');
    assert.match(mounted.container.querySelector('.support-prompt textarea').value, /VERSÃO ANTIGA/);
  } finally { await mounted.unmount(); }
});

test('a prova mostra aprovação, rejeição e erro do provedor sem ambiguidade', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear(); sent.length = 0;
  routes['/api/auth/login'] = () => response(session());
  routes['/api/notifications'] = () => response([]);
  routes['/api/support/radar'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: true, enabled: true, canManage: true });
  routes['/api/clients'] = () => response([]);
  routes['/api/contracts'] = () => response([]);
  routes['/api/support/prompt'] = () => response({ content: 'INSTRUÇÕES ATUAIS DO PROJETO CENTRAL NOTURNA', version: 2, updatedAt: '2026-12-10T10:00:00.000Z', customized: true });
  routes['/api/support/prompt/history'] = () => response({ versions: [{ version: 1, content: 'VERSÃO ANTIGA DO PROJETO CENTRAL NOTURNA', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  let verdict = { verdict: 'approved', preview: 'Para revisar: Fechamento.', diagnostic: null, classification: { kind: 'guidance', topic: 'closing', action: 'review' } };
  routes['/api/support/prompt/test'] = () => response(verdict);
  const mounted = await mountApp();
  try {
    await login(mounted.container);
    await openSupport(mounted.container);
    const testar = await waitFor(() => mounted.container.querySelector('[data-support-target="support-prompt-test"]'), 'test button');
    await act(async () => testar.click());
    await waitFor(() => /Teste aprovado/.test(mounted.container.textContent), 'approved verdict');
    assert.ok(mounted.container.querySelector('.support-prompt-trial.is-approved'), 'the approved verdict carries its state class');
    assert.doesNotMatch(mounted.container.textContent, /Teste rejeitado/);
    verdict = { verdict: 'rejected', preview: null, diagnostic: 'O provedor devolveu conteúdo fora do contrato. Nada dele é mostrado ao operador.', classification: null };
    await act(async () => testar.click());
    await waitFor(() => /Teste rejeitado/.test(mounted.container.textContent), 'rejected verdict');
    assert.ok(mounted.container.querySelector('.support-prompt-trial.is-rejected'), 'the rejected verdict carries its state class');
    assert.doesNotMatch(mounted.container.querySelector('.support-prompt-trial').textContent, /aprovado/);
    assert.match(mounted.container.textContent, /Nenhum texto do provedor é mostrado/);
    assert.doesNotMatch(mounted.container.querySelector('.support-prompt-trial').textContent, /Paris is the capital/, 'texto do provedor não aparece');
    routes['/api/support/prompt/test'] = () => new Response(JSON.stringify({ error: 'support_provider' }), { status: 502, headers: { 'content-type': 'application/json' } });
    await act(async () => testar.click());
    await waitFor(() => /provedor não respondeu/i.test(mounted.container.textContent), 'provider error');
    assert.doesNotMatch(mounted.container.textContent, /Teste aprovado/);
    assert.match(mounted.container.querySelector('.support-prompt textarea').value, /INSTRUÇÕES ATUAIS/);
    assert.ok(!sent.some(entry => entry.key === '/api/support/prompt' && entry.method !== 'GET'), 'a prova não grava nada');
  } finally { await mounted.unmount(); }
});

test('uma versão anterior carrega como rascunho sem restaurar nem alterar a ativa', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear(); sent.length = 0;
  routes['/api/auth/login'] = () => response(session());
  routes['/api/notifications'] = () => response([]);
  routes['/api/support/radar'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: true, enabled: true, canManage: true });
  routes['/api/clients'] = () => response([]);
  routes['/api/contracts'] = () => response([]);
  routes['/api/support/prompt'] = () => response({ content: 'INSTRUÇÕES ATUAIS DO PROJETO CENTRAL NOTURNA', version: 2, updatedAt: '2026-12-10T10:00:00.000Z', customized: true });
  routes['/api/support/prompt/history'] = () => response({ versions: [{ version: 1, content: 'VERSÃO ANTIGA DO PROJETO CENTRAL NOTURNA', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  const mounted = await mountApp();
  try {
    await login(mounted.container);
    await openSupport(mounted.container);
    const draft = await waitFor(() => mounted.container.querySelector('[data-support-target="support-prompt-draft"][data-support-version="1"]'), 'draft button');
    await act(async () => draft.click());
    assert.match(mounted.container.querySelector('.support-prompt textarea').value, /VERSÃO ANTIGA/);
    assert.match(mounted.container.textContent, /Personalizada · versão 2/, 'a versão ativa continua a mesma');
    assert.ok(!sent.some(entry => entry.key === '/api/support/prompt/restore'), 'carregar não restaura');
    assert.ok(!sent.some(entry => entry.key === '/api/support/prompt' && entry.method === 'PUT'), 'carregar não grava');
  } finally { await mounted.unmount(); }
});

test('uma falha no histórico de versões mantém o painel, avisa e permite tentar novamente', async () => {
  resetRoutes(); window.localStorage.clear(); window.sessionStorage.clear(); sent.length = 0;
  let historyCalls = 0;
  routes['/api/auth/login'] = () => response(session());
  routes['/api/notifications'] = () => response([]);
  routes['/api/support/radar'] = () => response([]);
  routes['/api/support/status'] = () => response({ configured: true, enabled: true, canManage: true });
  routes['/api/clients'] = () => response([]);
  routes['/api/contracts'] = () => response([]);
  routes['/api/support/prompt'] = () => response({ content: 'INSTRUÇÕES ATUAIS DO PROJETO CENTRAL NOTURNA', version: 2, updatedAt: '2026-12-10T10:00:00.000Z', customized: true });
  routes['/api/support/prompt/history'] = () => {
    historyCalls += 1;
    return historyCalls === 1
      ? new Response(JSON.stringify({ error: 'internal_error' }), { status: 500, headers: { 'content-type': 'application/json' } })
      : response({ versions: [{ version: 1, content: 'VERSÃO ANTIGA DO PROJETO CENTRAL NOTURNA', updatedAt: '2026-12-01T10:00:00.000Z' }] });
  };
  const mounted = await mountApp();
  try {
    await login(mounted.container);
    await openSupport(mounted.container);
    const alert = await waitFor(() => mounted.container.querySelector('.support-prompt-history [role="alert"]'), 'history failure alert');
    assert.match(mounted.container.textContent, /Instruções da mascote/, 'the prompt form stays visible');
    assert.ok(mounted.container.querySelector('#support-prompt-history'), 'the history heading stays visible');
    assert.match(alert.textContent, /Não foi possível carregar as versões anteriores/);
    const retry = [...alert.querySelectorAll('button')].find(button => button.textContent.trim() === 'Tentar novamente');
    assert.ok(retry, 'the failure offers a retry');
    await act(async () => retry.click());
    await waitFor(() => mounted.container.querySelector('[data-support-target="support-prompt-draft"][data-support-version="1"]'), 'loaded version');
    assert.equal(historyCalls, 2, 'retry reads the history again');
    assert.equal(mounted.container.querySelector('.support-prompt-history [role="alert"]'), null, 'the alert clears after the retry succeeds');
  } finally { await mounted.unmount(); }
});
