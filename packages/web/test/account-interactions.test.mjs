import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Event: window.Event,
  Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0),
  IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Account from './packages/web/src/modules/Account.jsx'; export { createRoot, DialogProvider, Account };",
    resolveDir: process.cwd(),
    sourcefile: 'account-interactions-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const { createRoot, DialogProvider, Account } = module.exports;

const user = { name: 'Ronaldo Mendes', email: 'rmasolucoes@outlook.com.br' };
const CREATED_AT = new Date(2020, 0, 15, 8, 0).toISOString();
let calls = [];
const originalFetch = globalThis.fetch;
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const answer = async (value, call) => {
  let result = typeof value === 'function' ? value(call) : value;
  if (result && typeof result.then === 'function') result = await result;
  return result instanceof Response ? result : reply(result);
};

/** The API is stubbed by shape: no module patch, so the component always talks to `fetch`. */
function stubApi(routes = {}) {
  calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    const call = { url, method, body: options.body ? JSON.parse(options.body) : null };
    calls.push(call);
    if (url === '/api/auth/me/password') return reply({ success: true });
    if (method === 'PUT' && url === '/api/auth/me') return answer(routes.profile ?? { name: 'Ronaldo Mendes', email: 'novo@example.com' }, call);
    if (method === 'GET' && url === '/api/auth/me') return answer(routes.me ?? { ...user, createdAt: CREATED_AT }, call);
    if (method === 'GET' && url === '/api/auth/sessions') return answer(routes.sessions ?? { sessions: [] }, call);
    if (method === 'DELETE' && url.startsWith('/api/auth/sessions/')) {
      const id = decodeURIComponent(url.slice('/api/auth/sessions/'.length));
      return answer(routes.revoke ? routes.revoke(id, call) : { success: true, current: false }, call);
    }
    if (url === '/api/auth/mfa/recovery-codes') return answer(routes.recovery ?? { recoveryCodes: ['AAAA-BBBB', 'CCCC-DDDD'], confirmationToken: 'conf-1' }, call);
    if (url === '/api/auth/mfa/recovery-codes/confirm') return answer({ success: true }, call);
    return reply({ success: true });
  };
  return calls;
}
const mutations = () => calls.filter(call => call.method !== 'GET');

// Every test mounts against empty stores and an empty body, and hands the network back:
// nothing a test leaves behind may answer inside the next one (R8-H06).
test.afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.body.replaceChildren();
  globalThis.fetch = originalFetch;
});

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
function type(input, value) {
  assert.ok(input, 'the input must exist before typing');
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
  setter.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
}
function field(form, label) {
  return [...form.querySelectorAll('label')].find(item => item.textContent.includes(label))?.querySelector('input');
}
function buttonByLabel(container, label) {
  return [...container.querySelectorAll('button')].find(button => button.getAttribute('aria-label') === label);
}
function buttonByText(container, text) {
  return [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
}
async function render(shared = {}, { strict = false } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const props = { user, onUserChange: () => {}, onLogout: () => {}, ...shared };
  const view = React.createElement(DialogProvider, null, React.createElement(Account, { shared: props }));
  await act(async () => { root.render(strict ? React.createElement(React.StrictMode, null, view) : view); await tick(); });
  return { container, root, forms: container.querySelectorAll('form') };
}
async function submit(form) {
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
}
async function clickDialog(container, primary) {
  const buttons = [...container.querySelectorAll('.dialog-actions .btn')];
  const button = primary ? buttons.find(item => item.classList.contains('btn-primary')) : buttons.find(item => !item.classList.contains('btn-primary'));
  assert.ok(button, primary ? 'dialog primary action must exist' : 'dialog cancel action must exist');
  await act(async () => { button.click(); await tick(); });
}
const confirmDialog = container => clickDialog(container, true);
const cancelDialog = container => clickDialog(container, false);
const closeDialog = container => clickDialog(container, true);
const dialogText = container => container.querySelector('.dialog-message')?.textContent ?? '';
const revokeLabels = container => [...container.querySelectorAll('[aria-label^="Encerrar"]')].map(node => node.getAttribute('aria-label'));

const session = (id, date, hour, minute, current, second = 0) => ({
  id,
  startedAt: new Date(2096, 2, date, hour, minute, second).toISOString(),
  lastRefreshedAt: new Date(2096, 2, date, hour, minute + 5, second).toISOString(),
  expiresAt: new Date(2096, 2, date, hour + 7, minute, second).toISOString(),
  current
});

test('account form validates email confirmation and sends only the expected changes', async () => {
  const changes = [];
  stubApi();
  const { container, root, forms } = await render({ onUserChange: value => changes.push(value) });
  try {
    const profile = forms[0];
    type(field(profile, 'Nome completo'), 'Ronaldo QA');
    type(field(profile, 'E-mail de acesso'), 'novo@example.com');
    await submit(profile);
    assert.match(dialogText(container), /senha atual/i);
    assert.equal(mutations().length, 0);
    await closeDialog(container);
    type(field(profile, 'Senha atual'), 'qapassword123');
    await submit(profile);
    assert.equal(mutations().length, 1);
    assert.equal(mutations()[0].url, '/api/auth/me');
    assert.deepEqual(mutations()[0].body, { name: 'Ronaldo QA', email: 'novo@example.com', currentPassword: 'qapassword123' });
    assert.equal(changes[0].email, 'novo@example.com');
    assert.match(dialogText(container), /dados foram atualizados/i);
    await closeDialog(container);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('password form rejects mismatches and signs out after a successful change', async () => {
  let loggedOut = false;
  stubApi();
  const { container, root, forms } = await render({ onLogout: () => { loggedOut = true; } });
  try {
    const password = forms[1];
    type(field(password, 'Senha atual'), 'qapassword123');
    type(field(password, 'Nova senha'), 'newpassword123');
    type(field(password, 'Confirmar nova senha'), 'different123');
    await submit(password);
    assert.match(dialogText(container), /confirmação não confere/i);
    assert.equal(mutations().length, 0);
    await closeDialog(container);
    type(field(password, 'Confirmar nova senha'), 'newpassword123');
    await submit(password);
    assert.equal(mutations().length, 1);
    assert.equal(mutations()[0].url, '/api/auth/me/password');
    assert.deepEqual(mutations()[0].body, { currentPassword: 'qapassword123', newPassword: 'newpassword123' });
    assert.match(dialogText(container), /senha alterada/i);
    await closeDialog(container);
    assert.equal(loggedOut, true);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('account form surfaces API credential errors in the dialog', async () => {
  stubApi({ profile: () => reply({ error: 'email_in_use' }, 409) });
  const { container, root, forms } = await render();
  try {
    const profile = forms[0];
    type(field(profile, 'Nome completo'), 'Ronaldo');
    type(field(profile, 'E-mail de acesso'), 'usado@example.com');
    type(field(profile, 'Senha atual'), 'qapassword123');
    await submit(profile);
    assert.match(dialogText(container), /já está em uso/i);
    assert.equal(mutations().length, 1);
    await closeDialog(container);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('the account creation date is read from /me when the login answer does not carry it', async () => {
  stubApi({ me: { ...user, createdAt: new Date(2026, 0, 5, 9, 15).toISOString() } });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /Conta criada em 05\/01\/2026 às 09:15/);
    assert.ok(calls.some(call => call.method === 'GET' && call.url === '/api/auth/me'), 'the session is read from /me');
    assert.doesNotMatch(container.textContent, /Conta criada: (carregando|não)/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a creation date the session already carries is not requested again', async () => {
  stubApi();
  const createdAt = new Date(2026, 0, 5, 9, 15).toISOString();
  const { container, root } = await render({ user: { ...user, mfaEnabled: true, createdAt } });
  try {
    assert.match(container.textContent, /Conta criada em 05\/01\/2026 às 09:15/);
    assert.ok(!calls.some(call => call.method === 'GET' && call.url === '/api/auth/me'), 'no redundant /me read');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a failed creation-date read is reported instead of an invented date', async () => {
  stubApi({ me: () => reply({ error: 'unavailable' }, 503) });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /Conta criada: não foi possível carregar a data do servidor/);
    assert.doesNotMatch(container.textContent, /Conta criada em \d/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('the session list reports loading and failure without claiming an empty account', async () => {
  const gate = deferred();
  stubApi({ sessions: () => gate.promise });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /Carregando sessões/);
    assert.doesNotMatch(container.textContent, /Nenhuma outra sessão|não informou nenhuma sessão/i, 'an unanswered list is not an empty one');
    await act(async () => { gate.resolve(reply({ error: 'unavailable' }, 503)); await tick(); await tick(); });
    assert.match(container.textContent, /Não foi possível carregar suas sessões/);
    assert.doesNotMatch(container.textContent, /Nenhuma outra sessão|não informou nenhuma sessão/i, 'a failed read is not reported as empty');
    stubApi({ sessions: { sessions: [session('sess-retry-1', 12, 9, 5, true)] } });
    const retry = buttonByText(container, 'Tentar novamente');
    assert.ok(retry, 'a failed read offers a retry');
    await act(async () => { retry.click(); await tick(); await tick(); });
    assert.match(container.textContent, /Esta sessão/);
    assert.doesNotMatch(container.textContent, /Não foi possível carregar suas sessões/);
    assert.match(container.textContent, /Nenhuma outra sessão está aberta/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('the session list still loads when the app mounts it under StrictMode', async () => {
  stubApi({ sessions: { sessions: [session('sess-strict-1', 12, 9, 5, true)] } });
  const { container, root } = await render({}, { strict: true });
  try {
    await act(async () => { await tick(); });
    assert.doesNotMatch(container.textContent, /Carregando sessões/, 'the remount must not discard the answer');
    assert.match(container.textContent, /Esta sessão/);
    assert.deepEqual(revokeLabels(container), ['Encerrar esta sessão']);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('sessions are listed by their dates and never by their opaque id', async () => {
  const ids = ['sess-open-1111', 'sess-old-2222'];
  stubApi({
    sessions: {
      sessions: [
        { ...session(ids[0], 11, 9, 5, true), lastRefreshedAt: new Date(2096, 2, 12, 8, 0).toISOString(), expiresAt: new Date(2096, 2, 12, 16, 0).toISOString() },
        session(ids[1], 10, 18, 40, false)
      ]
    }
  });
  const { container, root } = await render();
  try {
    const text = container.textContent;
    assert.match(text, /Sessões abertas/);
    assert.match(text, /Esta sessão/);
    assert.match(text, /Outra sessão/);
    assert.match(text, /Iniciada em 11\/03\/2096 às 09:05/);
    assert.match(text, /Renovada por último em 12\/03\/2096 às 08:00/);
    assert.match(text, /Expira em 12\/03\/2096 às 16:00/);
    assert.match(text, /Iniciada em 10\/03\/2096 às 18:40/);
    for (const id of ids) {
      assert.ok(!text.includes(id), 'the opaque id is never shown');
      assert.ok(!container.innerHTML.includes(id), 'the opaque id is never announced');
    }
    assert.doesNotMatch(container.innerHTML, /accessToken|refreshToken|confirmationToken/);
    assert.deepEqual(revokeLabels(container), ['Encerrar esta sessão', 'Encerrar a sessão iniciada em 10/03/2096 às 18:40']);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('two sessions started in the same minute keep distinct, stable names in their buttons and confirmation', async () => {
  const first = session('sess-same-a', 10, 18, 40, false, 5);
  const second = session('sess-same-b', 10, 18, 40, false, 40);
  const current = session('sess-same-current', 12, 9, 5, true);
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [current, first, second] : [current, second, first] };
    },
    revoke: () => reply({ error: 'session_not_found' }, 404)
  });
  const { container, root } = await render();
  try {
    const labels = revokeLabels(container);
    assert.equal(new Set(labels).size, labels.length, 'each button needs its own accessible name');
    const minuteLabel = labels.find(label => label.endsWith('às 18:40'));
    const preciseLabel = labels.find(label => label.includes('18:40:40'));
    assert.ok(minuteLabel, 'the first session of the minute keeps its minute name');
    assert.ok(preciseLabel, 'the second session of the minute gets a precise start');
    assert.notEqual(minuteLabel, preciseLabel);
    assert.match(container.textContent, /Iniciada em 10\/03\/2096 às 18:40(?!:)/);
    assert.match(container.textContent, /Iniciada em 10\/03\/2096 às 18:40:40/);
    await act(async () => { buttonByLabel(container, preciseLabel).click(); await tick(); });
    assert.match(dialogText(container), /10\/03\/2096 às 18:40:40/);
    assert.doesNotMatch(dialogText(container), /sess-same-b/, 'the id stays out of the confirmation');
    await confirmDialog(container);
    assert.match(dialogText(container), /já não existe/);
    await closeDialog(container);
    await act(async () => { await tick(); });
    const reloaded = revokeLabels(container);
    assert.ok(reloaded.includes(minuteLabel), 'a reordered refresh does not rename the first session');
    assert.ok(reloaded.includes(preciseLabel), 'a reordered refresh does not rename the second session');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('ending a same-minute session does not rename the surviving row', async () => {
  const first = session('sess-stable-a', 10, 18, 40, false, 5);
  const second = session('sess-stable-b', 10, 18, 40, false, 40);
  stubApi({ sessions: { sessions: [first, second] }, revoke: () => ({ success: true, current: false }) });
  const { container, root } = await render();
  try {
    const before = revokeLabels(container);
    const preciseLabel = before.find(label => label.includes('18:40:40'));
    assert.ok(preciseLabel, 'the second session is the one with a precise name');
    await act(async () => { buttonByLabel(container, before[0]).click(); await tick(); });
    await confirmDialog(container);
    await closeDialog(container);
    await act(async () => { await tick(); });
    assert.deepEqual(revokeLabels(container), [preciseLabel], 'the survivor keeps the name it already had');
    assert.match(container.textContent, /Iniciada em 10\/03\/2096 às 18:40:40/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('undated session names stay attached to their row when the list reorders', async () => {
  const first = { id: 'sess-undated-a', startedAt: 'instante-invalido', lastRefreshedAt: 'instante-invalido', expiresAt: 'instante-invalido', current: false };
  const second = { id: 'sess-undated-b', startedAt: 'instante-invalido', lastRefreshedAt: 'instante-invalido', expiresAt: 'instante-invalido', current: false };
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [first, second] : [second, first] };
    },
    revoke: () => reply({ error: 'session_not_found' }, 404)
  });
  const { container, root } = await render();
  try {
    assert.deepEqual(revokeLabels(container), ['Encerrar a sessão 1', 'Encerrar a sessão 2']);
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão 1').click(); await tick(); });
    await confirmDialog(container);
    await closeDialog(container);
    await act(async () => { await tick(); });
    assert.deepEqual(revokeLabels(container), ['Encerrar a sessão 2', 'Encerrar a sessão 1'], 'the same row keeps its number after the reorder');
    assert.ok(!container.innerHTML.includes('sess-undated-a'), 'the opaque id is never rendered');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a stale list answer from the StrictMode remount never overwrites the newer one', async () => {
  const gate = deferred();
  let reads = 0;
  const stale = session('sess-stale-1', 9, 8, 0, false);
  const fresh = session('sess-fresh-1', 12, 9, 5, true);
  stubApi({ sessions: () => { reads += 1; return reads === 1 ? gate.promise : { sessions: [fresh] }; } });
  const { container, root } = await render({}, { strict: true });
  try {
    await act(async () => { await tick(); await tick(); });
    assert.match(container.textContent, /Iniciada em 12\/03\/2096 às 09:05/);
    await act(async () => { gate.resolve(reply({ sessions: [stale] })); await tick(); await tick(); });
    assert.match(container.textContent, /Iniciada em 12\/03\/2096 às 09:05/, 'the older answer cannot replace the newer list');
    assert.doesNotMatch(container.textContent, /Iniciada em 09\/03\/2096 às 08:00/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a malformed session list is refused instead of read as an empty account', async () => {
  stubApi({ sessions: { sessions: [null] } });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /Não foi possível carregar suas sessões/);
    assert.doesNotMatch(container.textContent, /nenhuma sessão ativa|Nenhuma outra sessão/i, 'an invalid list is not an empty one');
    assert.ok(buttonByText(container, 'Tentar novamente'));
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a session the server could not date is described as unknown, not as empty', async () => {
  stubApi({ sessions: { sessions: [{ id: 'sess-undated-1', startedAt: 'instante-invalido', lastRefreshedAt: 'instante-invalido', expiresAt: 'instante-invalido', current: false }] } });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /Iniciada em não informado pelo servidor/);
    assert.equal(revokeLabels(container)[0], 'Encerrar a sessão 1');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('revoking another session asks the app dialog first and only then calls the API', async () => {
  const revoked = [];
  const other = session('sess-other-2', 10, 18, 40, false);
  stubApi({
    sessions: { sessions: [session('sess-current-1', 12, 9, 5, true), other] },
    revoke: id => { revoked.push(id); return { success: true, current: false }; }
  });
  let signedOut = false;
  let loggedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; }, onLogout: () => { loggedOut = true; } });
  const label = 'Encerrar a sessão iniciada em 10/03/2096 às 18:40';
  try {
    await act(async () => { buttonByLabel(container, label).click(); await tick(); });
    assert.match(dialogText(container), /Encerrar a sessão iniciada em 10\/03\/2096 às 18:40/);
    assert.doesNotMatch(dialogText(container), /sess-other-2/, 'the id is not part of the confirmation');
    await cancelDialog(container);
    assert.deepEqual(revoked, [], 'a cancelled confirmation sends nothing');
    assert.equal(revokeLabels(container).length, 2);
    await act(async () => { buttonByLabel(container, label).click(); await tick(); });
    await confirmDialog(container);
    assert.deepEqual(revoked, ['sess-other-2']);
    assert.equal(revokeLabels(container).length, 1, 'only the ended session leaves the list');
    assert.equal(signedOut, false);
    assert.equal(loggedOut, false);
    assert.match(dialogText(container), /Sessão encerrada/);
    await closeDialog(container);
    assert.ok(!container.innerHTML.includes('sess-other-2'));
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('revoking the session in use signs out locally as soon as the server confirms', async () => {
  const revoked = [];
  stubApi({
    sessions: { sessions: [session('sess-current-9', 12, 9, 5, true)] },
    revoke: id => { revoked.push(id); return { success: true, current: true }; }
  });
  let signedOut = 0;
  let loggedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; }, onLogout: () => { loggedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    assert.match(dialogText(container), /Esta é a sessão que você está usando/);
    await confirmDialog(container);
    assert.deepEqual(revoked, ['sess-current-9']);
    assert.equal(signedOut, 1, 'the local session ends immediately');
    assert.equal(loggedOut, 0, 'the dead session is not announced to the server again');
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'), 'no second sign-out request is sent');
    assert.equal(revokeLabels(container).length, 1, 'the row is not silently removed as another session');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a session that no longer exists refreshes the list instead of failing silently', async () => {
  stubApi({
    sessions: { sessions: [session('sess-current-3', 12, 9, 5, true), session('sess-gone-4', 9, 8, 0, false)] },
    revoke: () => reply({ error: 'not_found' }, 404)
  });
  const { container, root } = await render({ onSessionRevoked: () => { throw new Error('a 404 must not sign out'); } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.match(dialogText(container), /já não existe/);
    await closeDialog(container);
    assert.equal(calls.filter(call => call.method === 'GET' && call.url === '/api/auth/sessions').length >= 2, true, 'the list is re-read');
    assert.match(container.textContent, /Sessões abertas/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a 404 whose list refresh fails does not claim the list was updated', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return reads === 1
        ? { sessions: [session('sess-404-current-8', 12, 9, 5, true), session('sess-404-gone-8', 9, 8, 0, false)] }
        : reply({ error: 'unavailable' }, 503);
    },
    revoke: () => reply({ error: 'session_not_found' }, 404)
  });
  const { container, root } = await render();
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2, 'the list is re-read');
    assert.match(dialogText(container), /já não existe/);
    assert.doesNotMatch(dialogText(container), /lista de sessões foi atualizada/i, 'a failed re-read is not an update');
    assert.match(dialogText(container), /não foi possível atualizar a lista de sessões/i);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2, 'without an authoritative read the row is not removed');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a 404 for the session in use ends the local access instead of leaving a dead row', async () => {
  let reads = 0;
  stubApi({
    sessions: () => { reads += 1; return { sessions: [session('sess-gone-current-7', 12, 9, 5, true)] }; },
    revoke: () => reply({ error: 'session_not_found' }, 404)
  });
  let signedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(signedOut, 1, 'a session the server no longer has cannot keep this access signed in');
    assert.equal(reads, 1, 'the 404 is already definitive and needs no re-read');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('an unanswered revocation is checked against the authoritative list instead of being called open', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: [session('sess-amb-current-1', 12, 9, 5, true), session('sess-amb-other-1', 9, 8, 0, false)] };
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(signedOut, false);
    assert.doesNotMatch(dialogText(container), /continua aberta|continua ativa/i, 'a lost answer proves nothing about the session');
    assert.match(dialogText(container), /não foi possível confirmar o encerramento/i);
    assert.match(dialogText(container), /lista de sessões foi relida/i);
    assert.equal(reads, 2, 'the authoritative list is read again');
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2, 'the unanswered session stays until the list proves otherwise');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('an unanswered revocation that the list shows as gone is reported as ended', async () => {
  let reads = 0;
  const other = session('sess-amb-gone-1', 9, 8, 0, false);
  const current = session('sess-amb-current-2', 12, 9, 5, true);
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [current, other] : [current] };
    },
    revoke: () => reply({ error: 'unavailable' }, 503)
  });
  const { container, root } = await render();
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.match(dialogText(container), /Sessão encerrada/);
    assert.match(dialogText(container), /não aparece mais/);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 1);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('an unanswered self revocation signs out only when the authoritative list no longer has this access', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [session('sess-amb-self-1', 12, 9, 5, true)] : [] };
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  let signedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2, 'the list decides, not the missing answer');
    assert.equal(signedOut, 1);
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'), 'no second sign-out request is sent');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('an unanswered revocation whose list cannot be read admits the uncertainty', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return reads === 1
        ? { sessions: [session('sess-amb-listfail-1', 12, 9, 5, true), session('sess-amb-listfail-2', 9, 8, 0, false)] }
        : reply({ error: 'unavailable' }, 503);
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  const { container, root } = await render();
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.doesNotMatch(dialogText(container), /continua aberta|continua ativa/i);
    assert.match(dialogText(container), /não pôde ser relida/i);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a malformed list after a lost revocation is not read as the other session gone', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return reads === 1
        ? { sessions: [session('sess-mal-current-1', 12, 9, 5, true), session('sess-mal-other-1', 9, 8, 0, false)] }
        : { sessions: [null] };
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.equal(signedOut, false);
    assert.doesNotMatch(dialogText(container), /Sessão encerrada/);
    assert.match(dialogText(container), /não foi possível confirmar/i);
    assert.match(container.textContent, /Não foi possível carregar suas sessões/);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2, 'an untrustworthy list cannot remove the row');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a malformed list after an unanswered self revocation cannot sign this access out', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return reads === 1 ? { sessions: [session('sess-mal-self-1', 12, 9, 5, true)] } : { sessions: [null] };
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  let signedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.equal(signedOut, 0, 'an untrustworthy list cannot prove the access is gone');
    assert.doesNotMatch(dialogText(container), /Sessão encerrada/);
    assert.match(dialogText(container), /não foi possível confirmar/i);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a session list with one malformed row is refused as a whole', async () => {
  const valid = session('sess-shape-valid-1', 12, 9, 5, true);
  const other = session('sess-shape-other-1', 9, 8, 0, false);
  const variants = [
    ['a null row', [null]],
    ['a missing current', [{ ...valid, current: undefined }]],
    ['an empty id', [{ ...valid, id: '' }]],
    ['a blank id', [{ ...valid, id: '   ' }]],
    ['a null start', [{ ...valid, startedAt: null }]],
    ['a string current', [{ ...valid, current: 'true' }]],
    ['duplicate ids', [{ ...valid }, { ...valid }]],
    ['a non-object row', [{ ...valid }, 'not-a-row']]
  ];
  for (const [name, sessions] of variants) {
    let reads = 0;
    stubApi({
      sessions: () => { reads += 1; return reads === 1 ? { sessions: [valid, other] } : { sessions }; },
      revoke: () => { throw new TypeError('fetch failed'); }
    });
    const { container, root } = await render();
    try {
      await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
      await confirmDialog(container);
      assert.equal(reads, 2, name);
      assert.doesNotMatch(dialogText(container), /Sessão encerrada/, name);
      assert.match(dialogText(container), /não foi possível confirmar/i, name);
      await closeDialog(container);
      assert.equal(revokeLabels(container).length, 2, `${name} cannot remove the row`);
    } finally { await act(async () => root.unmount()); container.remove(); }
  }
});

test('a malformed row invalidates the list even when the target is still listed', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return reads === 1
        ? { sessions: [session('sess-whole-current-1', 12, 9, 5, true), session('sess-whole-other-1', 9, 8, 0, false)] }
        : { sessions: [session('sess-whole-other-1', 9, 8, 0, false), null] };
    },
    revoke: () => { throw new TypeError('fetch failed'); }
  });
  const { container, root } = await render();
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.match(dialogText(container), /não pôde ser relida/i);
    assert.doesNotMatch(dialogText(container), /ainda mostra este acesso/i, 'a malformed list cannot even confirm presence');
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a valid empty session list is still an answer, not a malformed one', async () => {
  stubApi({ sessions: { sessions: [] } });
  const { container, root } = await render();
  try {
    assert.match(container.textContent, /O servidor não informou nenhuma sessão ativa/);
    assert.doesNotMatch(container.textContent, /Não foi possível carregar suas sessões/);
    assert.equal(revokeLabels(container).length, 0);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a conflict without the documented partial marker is never reported as ended', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: [session('sess-conflict-1', 12, 9, 5, true), session('sess-conflict-2', 9, 8, 0, false)] };
    },
    // Only session_revocation_partial names an applied revocation. A bare conflict names nothing,
    // so it can be neither an ending nor a deferral; the panel must stay neutral about both.
    revoke: () => reply({}, 409)
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.match(dialogText(container), /recusou encerrar esta sessão agora/);
    assert.doesNotMatch(dialogText(container), /Sessão encerrada|sem identificação de sessão|ainda não pode ser encerrada/);
    assert.equal(reads, 1, 'an explicit refusal needs no authoritative re-read');
    assert.equal(signedOut, false);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a denied self revocation states the refusal without claiming the session is open', async () => {
  stubApi({
    sessions: { sessions: [session('sess-denied-1', 12, 9, 5, true), session('sess-denied-2', 9, 8, 0, false)] },
    revoke: () => reply({ error: 'unauthorized' }, 403)
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.match(dialogText(container), /não permitiu encerrar/);
    assert.doesNotMatch(dialogText(container), /continua aberta/);
    assert.equal(signedOut, false);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a success without a boolean current is reconciled against the authoritative list', async () => {
  let reads = 0;
  stubApi({
    sessions: () => { reads += 1; return { sessions: [session('sess-no-current-9', 12, 9, 5, true), session('sess-no-current-target', 9, 8, 0, false)] }; },
    revoke: () => ({ success: true })
  });
  const { container, root } = await render();
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2, 'the row mark is not trusted when the answer lacks current');
    assert.doesNotMatch(dialogText(container), /Sessão encerrada/);
    assert.match(dialogText(container), /não foi possível confirmar o encerramento/i);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2, 'the row remains because the list still shows it');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('malformed success answers are reconciled instead of removing the row', async () => {
  for (const body of [null, {}]) {
    let reads = 0;
    stubApi({
      sessions: () => { reads += 1; return { sessions: [session('sess-malformed-current-10', 12, 9, 5, true), session('sess-malformed-target-10', 9, 8, 0, false)] }; },
      revoke: () => body
    });
    const { container, root } = await render();
    try {
      await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
      await confirmDialog(container);
      assert.equal(reads, 2, `a malformed answer (${JSON.stringify(body)}) is reconciled`);
      assert.doesNotMatch(dialogText(container), /Sessão encerrada/);
      assert.match(dialogText(container), /não foi possível confirmar o encerramento/i);
      await closeDialog(container);
      assert.equal(revokeLabels(container).length, 2);
    } finally { await act(async () => root.unmount()); container.remove(); }
  }
});

test('a failed revocation keeps the session listed and never signs out', async () => {
  stubApi({
    sessions: { sessions: [session('sess-keep-1', 12, 9, 5, true), session('sess-keep-2', 9, 8, 0, false)] },
    revoke: () => reply({ error: 'unavailable' }, 503)
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.match(dialogText(container), /Não foi possível confirmar o encerramento/);
    assert.doesNotMatch(dialogText(container), /continua aberta/i, 'the failed answer is not evidence that the session is open');
    await closeDialog(container);
    assert.equal(signedOut, false);
    assert.equal(revokeLabels(container).length, 2, 'the session that was not confirmed ended stays listed');
    assert.match(container.textContent, /Outra sessão/);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

// R1-001/R3-001/REG-001: the server now applies the revocation and then states, honestly, that a
// sessionless access token minted before session ids existed may still work until it expires on
// its own. The panel must show that completed revocation and its residual bound, never call it a
// failure and never promise a cutoff the server did not claim.
const partial = (id, body = {}) => ({
  sessions: { sessions: [session('sess-current-1', 12, 9, 5, true), session(id, 9, 8, 0, false)] },
  revoke: () => reply({
    error: 'session_revocation_partial',
    message: 'Sessão encerrada: um acesso antigo sem identificação de sessão só deixa de funcionar ao expirar.',
    revocationApplied: true,
    partial: true,
    current: false,
    noSidAccessPossibleUntil: new Date(2096, 2, 12, 11, 0).toISOString(),
    ...body
  }, 409)
});

test('a partial revocation of another session is reported as ended, with its residual and a reload', async () => {
  const revoked = [];
  const routes = partial('sess-legacy-2');
  routes.sessions = { sessions: [session('sess-current-1', 12, 9, 5, true)] };
  const loaded = [];
  stubApi({
    ...routes,
    sessions: () => {
      loaded.push(1);
      return loaded.length === 1
        ? { sessions: [session('sess-current-1', 12, 9, 5, true), session('sess-legacy-2', 9, 8, 0, false)] }
        : { sessions: [session('sess-current-1', 12, 9, 5, true)] };
    },
    revoke: id => { revoked.push(id); return partial(id).revoke(); }
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.deepEqual(revoked, ['sess-legacy-2']);
    assert.equal(signedOut, false, 'another session never signs this access out');
    const text = dialogText(container);
    assert.match(text, /encerrada/i, 'the revocation did happen and the message says so');
    assert.doesNotMatch(text, /não foi possível|continua aberta/i, 'a completed revocation is not reported as a failure');
    assert.match(text, /sem identificação de sessão/i, 'the residual is named instead of claiming a full cutoff');
    assert.match(text, /12\/03\/2096 às 11:00/, 'the residual ends at the instant the server named');
    await closeDialog(container);
    assert.equal(loaded.length >= 2, true, 'the list is re-read so the ended row disappears from the server view');
    assert.equal(revokeLabels(container).length, 1);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a partial revocation of the session in use signs out locally using the server flag', async () => {
  stubApi({
    sessions: { sessions: [session('sess-current-9', 12, 9, 5, true)] },
    revoke: () => reply({
      error: 'session_revocation_partial',
      message: 'Sessão encerrada: um acesso antigo sem identificação de sessão só deixa de funcionar ao expirar.',
      revocationApplied: true,
      partial: true,
      current: true,
      noSidAccessPossibleUntil: new Date(2096, 2, 12, 11, 0).toISOString()
    }, 409)
  });
  let signedOut = 0;
  let loggedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; }, onLogout: () => { loggedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(signedOut, 1, 'the server said the caller session ended, so the local session ends');
    assert.equal(loggedOut, 0, 'no second sign-out is sent for a session the server already ended');
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'));
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a partial answer that kept the caller session never signs out on a guess', async () => {
  stubApi({
    sessions: { sessions: [session('sess-current-1', 12, 9, 5, true), session('sess-legacy-3', 9, 8, 0, false)] },
    // The listed row claims to be current, but the server's authoritative flag says otherwise.
    revoke: () => reply({
      error: 'session_revocation_partial',
      revocationApplied: true,
      partial: true,
      current: false,
      noSidAccessPossibleUntil: new Date(2096, 2, 12, 11, 0).toISOString()
    }, 409)
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(signedOut, false, 'the server decides; the local row never overrides it');
    assert.match(dialogText(container), /encerrada/i);
    assert.match(dialogText(container), /sem identificação de sessão/i);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 2);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a revocation the server does not confirm as the current session refreshes the authoritative list', async () => {
  const revoked = [];
  let reads = 0;
  const marked = session('sess-marked-current-5', 12, 9, 5, true);
  const real = session('sess-real-current-5', 12, 9, 30, true);
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [marked] : [real] };
    },
    revoke: id => { revoked.push(id); return { success: true, current: false }; }
  });
  let signedOut = false;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut = true; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.deepEqual(revoked, ['sess-marked-current-5']);
    assert.equal(reads, 2, 'the local current mark is not trusted over the server');
    assert.equal(signedOut, false, 'the server says this access was not the one revoked');
    assert.equal(revokeLabels(container).length, 1, 'the authoritative list replaces the stale row');
    assert.match(container.textContent, /Esta sessão/);
    assert.match(dialogText(container), /Sessão encerrada/);
    assert.match(dialogText(container), /relida/);
    await closeDialog(container);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

// `SessionRevocationPartial` requires `current` as a boolean (and both applied markers as true).
// A body that carries the error code but not that identity claim proves neither that this access
// ended nor that it survived: truthiness or the local row mark would be a guess, so only the
// validated list may settle it.
const partialBody = (body = {}) => ({
  error: 'session_revocation_partial',
  message: 'Sessão encerrada: um acesso antigo sem identificação de sessão só deixa de funcionar ao expirar.',
  revocationApplied: true,
  partial: true,
  noSidAccessPossibleUntil: new Date(2096, 2, 12, 11, 0).toISOString(),
  ...body
});
const partialReply = (body = {}) => reply(partialBody(body), 409);

test('a partial revocation whose current flag is not a boolean never ends the session on a truthy value', async () => {
  for (const current of ['true', 'false', 1, {}, null]) {
    let reads = 0;
    stubApi({
      sessions: () => {
        reads += 1;
        return { sessions: [session('sess-offcontract-current', 12, 9, 5, true), session('sess-offcontract-target', 9, 8, 0, false)] };
      },
      revoke: () => partialReply({ current })
    });
    let signedOut = 0;
    const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
    try {
      await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
      await confirmDialog(container);
      const name = `current=${JSON.stringify(current)}`;
      assert.equal(reads, 2, `${name}: only the validated list is evidence`);
      assert.equal(signedOut, 0, `${name} is not the boolean the server contract requires`);
      assert.ok(!calls.some(call => call.url === '/api/auth/logout'), `${name}: no local sign-out is requested`);
      const text = dialogText(container);
      assert.doesNotMatch(text, /encerrada|sem identificação de sessão/i, `${name}: an off-contract body claims no closure`);
      assert.match(text, /não foi possível confirmar/i, `${name}: the answer is reported as unconfirmed`);
      await closeDialog(container);
      assert.equal(revokeLabels(container).length, 2, `${name}: the unconfirmed session stays listed`);
    } finally { await act(async () => root.unmount()); container.remove(); }
  }
});

test('a partial answer without current never ends the session on the local row mark', async () => {
  let reads = 0;
  stubApi({
    // The only row is marked as this access, which is exactly the mark that must not decide.
    sessions: () => { reads += 1; return { sessions: [session('sess-offcontract-self-1', 12, 9, 5, true)] }; },
    revoke: () => {
      const body = partialBody();
      delete body.current;
      return reply(body, 409);
    }
  });
  let signedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2, 'the validated list decides, not the local row');
    assert.equal(signedOut, 0, 'a missing current is not this access ending');
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'), 'no local sign-out is requested');
    assert.doesNotMatch(dialogText(container), /encerrada|sem identificação de sessão/i);
    assert.match(dialogText(container), /não foi possível confirmar/i);
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 1, 'the unconfirmed session stays listed');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a malformed partial answer is settled by the validated list instead of the payload', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1
        ? [session('sess-offcontract-gone-current', 12, 9, 5, true), session('sess-offcontract-gone', 9, 8, 0, false)]
        : [session('sess-offcontract-gone-current', 12, 9, 5, true)] };
    },
    revoke: () => partialReply({ current: 'sim' })
  });
  let signedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2);
    assert.equal(signedOut, 0, 'the payload cannot end this access');
    assert.doesNotMatch(dialogText(container), /sem identificação de sessão/i, 'no residual is claimed from an off-contract body');
    assert.match(dialogText(container), /não aparece mais/i, 'the validated list is what states the row is gone');
    await closeDialog(container);
    assert.equal(revokeLabels(container).length, 1, 'the validated list replaces the row');
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a partial body that does not state the applied revocation is unconfirmed', async () => {
  for (const [name, body] of [
    ['revocationApplied false', { revocationApplied: false }],
    ['a missing partial marker', { partial: undefined }]
  ]) {
    let reads = 0;
    stubApi({
      sessions: () => {
        reads += 1;
        return { sessions: [session('sess-marker-current', 12, 9, 5, true), session('sess-marker-target', 9, 8, 0, false)] };
      },
      revoke: () => partialReply({ current: true, ...body })
    });
    let signedOut = 0;
    const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; } });
    try {
      await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
      await confirmDialog(container);
      assert.equal(reads, 2, name);
      assert.equal(signedOut, 0, `${name}: the code alone never ends this access`);
      assert.doesNotMatch(dialogText(container), /encerrada|sem identificação de sessão/i, name);
      assert.match(dialogText(container), /não foi possível confirmar/i, name);
      await closeDialog(container);
      assert.equal(revokeLabels(container).length, 2, `${name}: the unconfirmed session stays listed`);
    } finally { await act(async () => root.unmount()); container.remove(); }
  }
});

test('an off-contract partial for this access ends it only when the validated list proves it gone', async () => {
  let reads = 0;
  stubApi({
    sessions: () => {
      reads += 1;
      return { sessions: reads === 1 ? [session('sess-offcontract-self-2', 12, 9, 5, true)] : [] };
    },
    revoke: () => partialReply({ current: 'sim' })
  });
  let signedOut = 0;
  let loggedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; }, onLogout: () => { loggedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar esta sessão').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(reads, 2, 'the validated list is the evidence, not the payload');
    assert.equal(signedOut, 1, 'the list no longer holds this access, so it cannot stay signed in');
    assert.equal(loggedOut, 0, 'no second sign-out is sent for a session the server already ended');
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'));
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('a contract-shaped partial flag still lets the server decide which access ended', async () => {
  stubApi({
    sessions: { sessions: [session('sess-conforming-current', 12, 9, 5, true), session('sess-conforming-other', 9, 8, 0, false)] },
    // The row was marked as another access, but the server's boolean current is the identity.
    revoke: () => partialReply({ current: true })
  });
  let signedOut = 0;
  let loggedOut = 0;
  const { container, root } = await render({ onSessionRevoked: () => { signedOut += 1; }, onLogout: () => { loggedOut += 1; } });
  try {
    await act(async () => { buttonByLabel(container, 'Encerrar a sessão iniciada em 09/03/2096 às 08:00').click(); await tick(); });
    await confirmDialog(container);
    assert.equal(signedOut, 1, 'the server said this access ended, so the local session ends');
    assert.equal(loggedOut, 0, 'no second sign-out is sent for a session the server already ended');
    assert.ok(!calls.some(call => call.url === '/api/auth/logout'));
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test('recovery codes are shown once on generation and old ones are never listed', async () => {
  stubApi();
  const { container, root } = await render({ user: { ...user, mfaEnabled: true } });
  try {
    assert.match(container.textContent, /exibidos uma única vez/i);
    assert.match(container.textContent, /nunca mostra códigos antigos/i);
    assert.doesNotMatch(container.textContent, /AAAA-BBBB/);
    assert.equal(container.querySelectorAll('code').length, 0);
    await act(async () => { buttonByText(container, 'Gerar novos códigos de recuperação').click(); await tick(); });
    const form = [...container.querySelectorAll('form')].find(item => item.textContent.includes('Senha atual para gerar códigos'));
    assert.ok(form, 'the existing regeneration workflow is kept');
    type(field(form, 'Senha atual para gerar códigos'), 'qapassword123');
    type(field(form, 'Código atual para gerar códigos'), 'ABCDEF');
    await submit(form);
    assert.equal(mutations().find(call => call.url === '/api/auth/mfa/recovery-codes').body.password, 'qapassword123');
    assert.deepEqual(mutations().find(call => call.url === '/api/auth/mfa/recovery-codes').body, { password: 'qapassword123', code: 'ABCDEF' });
    assert.match(container.textContent, /AAAA-BBBB/);
    assert.match(container.textContent, /não serão mostrados novamente/i);
    await act(async () => { buttonByText(container, 'Confirmar códigos').click(); await tick(); await tick(); });
    assert.doesNotMatch(container.textContent, /AAAA-BBBB/);
    assert.equal(container.querySelectorAll('code').length, 0, 'the generated codes are never listed again');
    assert.match(container.textContent, /exibidos uma única vez/i);
  } finally { await act(async () => root.unmount()); container.remove(); }
});

test.after(() => { globalThis.fetch = originalFetch; });

// R3-001: the local half of a sign-out is a protection, so the network never owns it. The public shell
// is rendered here and the logout answer is deliberately left unsettled — the exact window that used to
// keep the operator signed in. The closing session is announced once with its own credential, and nothing
// about a lost answer renews it or reaches into the login that follows.
const shellBundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { clearSession } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, clearSession };",
    resolveDir: process.cwd(), sourcefile: 'account-interactions-shell.jsx', loader: 'jsx'
  },
  bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': '"/app/"' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const shellModule = { exports: {} };
new Function('require', 'module', 'exports', shellBundle.outputFiles[0].text)(require, shellModule, shellModule.exports);
const { createRoot: createShellRoot, DialogProvider: ShellDialogProvider, App: Shell, clearSession: clearShellSession } = shellModule.exports;
// One bundled client serves every shell mount in this file, so its in-memory session and
// both stores are reset between mounts: a shell left signed in must never turn the next
// mount into a session restore instead of the login screen (R8-H06).
const resetShellSession = () => { clearShellSession(); window.localStorage.clear(); window.sessionStorage.clear(); };
const account = { name: 'Ronaldo Mendes', email: 'rmasolucoes@outlook.com.br', createdAt: CREATED_AT };
const shellIsOpen = container => Boolean(container.querySelector('nav[aria-label="Módulos"]'));
const loginIsOpen = container => Boolean(container.querySelector('input[type="email"]'));
const settleShell = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const sentTo = (sent, url) => sent.filter(call => call.url === url);
/** The shell after one public login, with one scripted sign-out answer; `sent` belongs to this run. */
async function signInShell(answerLogout) {
  resetShellSession();
  stubApi({});
  const sent = [];
  globalThis.fetch = async (url, options = {}) => {
    sent.push({ url, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/auth/logout') return answerLogout();
    if (url === '/api/auth/login') { const count = sentTo(sent, url).length + 1; return reply({ accessToken: `access-${count}`, refreshToken: `refresh-${count}`, user: account }); }
    if (url === '/api/auth/me') return reply({ ...account, sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    if (url === '/api/clients' || url === '/api/contracts') return reply([]);
    if (url.startsWith('/api/notifications')) return reply([]);
    return reply({ error: 'not_found' }, 404);
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createShellRoot(container);
  await act(async () => { root.render(React.createElement(ShellDialogProvider, null, React.createElement(Shell))); });
  await settleShell(4);
  const signIn = async () => {
    type(container.querySelector('input[type="email"]'), account.email);
    type(container.querySelector('input[type="password"]'), 'qapassword123');
    await act(async () => { container.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
    await settleShell();
  };
  await signIn();
  assert.equal(shellIsOpen(container), true, 'the shell is signed in before the sign-out');
  return {
    container, root, sent, signIn,
    signOut: async () => { await act(async () => { buttonByText(container, 'Sair').click(); await tick(); }); await settleShell(8); },
    close: async () => { await act(async () => root.unmount()); container.remove(); resetShellSession(); }
  };
}

test('the shell signs out locally without waiting for the pending logout answer', async () => {
  const halt = deferred();
  const shell = await signInShell(() => halt.promise);
  try {
    await shell.signOut();
    assert.deepEqual(sentTo(shell.sent, '/api/auth/logout').map(call => call.body), [{ refreshToken: 'refresh-2' }], 'the closing session is announced once, with its own credential');
    assert.equal(loginIsOpen(shell.container), true, 'the login screen is shown while the answer is still pending');
    assert.equal(shellIsOpen(shell.container), false, 'the shell does not survive the pending answer');
    assert.equal(window.sessionStorage.getItem('rma.session.refresh'), null, 'the closed credential is cleared locally');

    await shell.signIn();
    assert.equal(window.sessionStorage.getItem('rma.session.refresh'), 'refresh-3', 'a new login can finish while logout is pending');
    halt.resolve(reply({ success: true }));
    await settleShell(4);
    assert.equal(shellIsOpen(shell.container), true, 'the late answer does not close the new session');
    assert.equal(sentTo(shell.sent, '/api/auth/logout').length, 1, 'the late answer sends no second sign-out');
    assert.equal(window.sessionStorage.getItem('rma.session.refresh'), 'refresh-3', 'the late answer leaves the new credential intact');
  } finally { await shell.close(); }
});

// An unanswered, refused or failed announcement is the same protection: the operator asked to leave,
// and the request being closed is never renewed to keep it alive.
test('a lost or refused logout still ends the local session and never renews the credential', async () => {
  for (const [name, answer] of [
    ['a refusal', () => reply({ error: 'unauthorized' }, 401)],
    ['a server failure', () => reply({ error: 'internal_error' }, 500)],
    ['a network failure', () => { throw new TypeError('fetch failed'); }],
    ['an answer that never comes', () => new Promise(() => {})]
  ]) {
    const shell = await signInShell(answer);
    try {
      await shell.signOut();
      assert.equal(loginIsOpen(shell.container), true, `${name}: the operator who asked to leave is signed out`);
      assert.equal(shellIsOpen(shell.container), false, `${name}: the shell does not come back`);
      assert.equal(window.sessionStorage.getItem('rma.session.refresh'), null, `${name}: the closed credential is cleared`);
      assert.equal(sentTo(shell.sent, '/api/auth/logout').length, 1, `${name}: one announcement, never retried`);
      assert.equal(sentTo(shell.sent, '/api/auth/refresh').length, 0, `${name}: a discarded credential is never renewed`);
    } finally { await shell.close(); }
  }
});

test('Minha conta marks stale sessions expired and removes their actions as time passes', async () => {
  const now = Date.now();
  const previous = { ...session('expired-synthetic', 10, 18, 40, false), expiresAt: new Date(now - 1).toISOString() };
  const soon = { ...session('soon-synthetic', 10, 18, 41, false), expiresAt: new Date(now + 1000).toISOString() };
  const active = { ...session('current-synthetic', 12, 9, 5, true), expiresAt: new Date(now + 60_000).toISOString() };
  let mutations = 0;
  stubApi({ sessions: { sessions: [previous, soon, active] }, revoke: () => { mutations++; } });
  const { container, root } = await render();
  try {
    const rows = [...container.querySelectorAll('section[aria-labelledby="account-sessions-title"] li')];
    assert.equal(rows.length, 3);
    assert.match(rows[0].textContent, /Expirada.*Expirou em/);
    assert.equal(rows[0].querySelector('button'), null);
    assert.ok(rows[1].querySelector('button'));
    assert.equal(rows[2].querySelector('button')?.textContent, 'Encerrar e sair');
    assert.match(rows[2].textContent, /Iniciada em.*Renovada por último em.*Expira em/);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, Math.max(0, now + 1020 - Date.now()))); });
    assert.match(rows[1].textContent, /Expirada.*Expirou em/);
    assert.equal(rows[1].querySelector('button'), null);
    assert.equal(rows[2].querySelector('button')?.textContent, 'Encerrar e sair');
    assert.match(rows[2].textContent, /Iniciada em.*Renovada por último em.*Expira em/);
    assert.match(container.textContent, /Nenhuma outra sessão está aberta/);
    assert.equal(mutations, 0);
  } finally { await act(async () => root.unmount()); container.remove(); }
});
