import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api, holidayError } from '../src/api.js';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  HTMLSelectElement: window.HTMLSelectElement,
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
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; import { helpTopics } from './packages/web/src/components/HelpDialog.jsx'; export { createRoot, DialogProvider, Parameters, helpTopics };",
    resolveDir: process.cwd(),
    sourcefile: 'holidays-interactions-entry.jsx',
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
const { createRoot, DialogProvider, Parameters, helpTopics } = module.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 6) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
const reply = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const type = (input, value) => {
  assert.ok(input, 'input must exist');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const choose = (select, value) => {
  assert.ok(select, 'select must exist');
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, 'value').set.call(select, value);
  select.dispatchEvent(new window.Event('change', { bubbles: true }));
};
const submit = async form => {
  assert.ok(form, 'form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'element must exist');
  await act(async () => { element.click(); await tick(); });
};
const byLabel = (container, label) => container.querySelector(`[aria-label="${label}"]`);
const dialogMessage = container => container.querySelector('#app-dialog-message')?.textContent ?? '';
const dismissDialog = async container => {
  const primary = container.querySelector('.dialog-actions .btn-primary');
  if (primary) await click(primary);
  await settle(2);
};
const holidayToggle = (container, date) => container.querySelector(`#holiday-enabled-${date}`);
const statusOf = (container, date) => holidayToggle(container, date)?.closest('label')?.textContent.trim() ?? '';

const natal = { date: '2026-12-25', name: 'Natal', scope: 'national', enabled: true, version: 0 };
const corpus = { date: '2027-05-27', name: 'Corpus Christi', scope: 'municipal', enabled: false, version: 0 };
// The server rule under test: a supplied revision that is no longer current is a conflict and
// never a write. A payload without a revision stays unconditional for legacy callers.
const versionConflict = () => reply({ error: 'holiday_version_conflict', message: 'O feriado foi alterado por outro operador. Atualize a lista e revise os valores atuais antes de salvar novamente.' }, 409);

const holidayServer = ({ initial = [natal, corpus], patch, put, listGate } = {}) => {
  const calls = [];
  let rows = initial.map(item => ({ ...item }));
  const server = {
    calls,
    rows: () => rows.map(item => ({ ...item })),
    remove: date => { rows = rows.filter(item => item.date !== date); },
    fetch: async (url, options = {}) => {
      const method = options.method ?? 'GET';
      const body = options.body ? JSON.parse(options.body) : null;
      calls.push({ url, method, body });
      if (url === '/api/holidays' && method === 'GET') {
        if (listGate) await listGate.promise;
        return reply(rows);
      }
      if (url === '/api/holidays' && method === 'POST') {
        const existing = rows.find(item => item.date === body.date);
        if (existing) {
          existing.name = body.name;
          existing.scope = body.scope;
          existing.version = (existing.version ?? 0) + 1;
          return reply({ ...existing }, 201);
        }
        const created = { date: body.date, name: body.name, scope: body.scope, enabled: true, version: 0 };
        rows = [...rows, created].sort((left, right) => left.date.localeCompare(right.date));
        return reply({ ...created }, 201);
      }
      const match = /^\/api\/holidays\/(\d{4}-\d{2}-\d{2})$/.exec(url);
      if (match && method === 'PATCH') {
        const row = rows.find(item => item.date === match[1]);
        if (patch) {
          const overridden = await patch({ row, body, url });
          if (overridden) return overridden;
        }
        if (!row) return reply({ error: 'not_found' }, 404);
        if (body.version !== undefined && body.version !== row.version) return versionConflict();
        row.enabled = body.enabled;
        row.version = (row.version ?? 0) + 1;
        return reply({ ...row });
      }
      if (match && method === 'PUT') {
        if (put) {
          const overridden = await put({ rows, body, url });
          if (overridden) return overridden;
        }
        const row = rows.find(item => item.date === match[1]);
        if (!row) return reply({ error: 'not_found' }, 404);
        if (body.version !== undefined && body.version !== row.version) return versionConflict();
        row.name = body.name;
        row.scope = body.scope;
        row.version = (row.version ?? 0) + 1;
        return reply({ ...row });
      }
      if (match && method === 'DELETE') {
        const before = rows.length;
        rows = rows.filter(item => item.date !== match[1]);
        return new Response(null, { status: rows.length === before ? 404 : 204 });
      }
      if (/^\/api\/contracts\/[^/]+\/rates$/.test(url)) return reply([]);
      return reply({ error: 'not_found' }, 404);
    }
  };
  return server;
};

const sharedScope = (overrides = {}) => ({
  clients: [{ id: 'c1', name: 'Padaria Central' }],
  contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
  clientId: 'c1',
  contractId: 'ct1',
  setClientId() {},
  setContractId() {},
  refreshScope: async () => {},
  clearDeletedClient() {},
  clearDeletedContract() {},
  ...overrides
});

async function renderParameters(shared = sharedScope()) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Parameters, { shared }))); });
  await settle();
  return { container, root };
}

async function unmount(container, root) {
  await act(async () => { root.unmount(); });
  container.remove();
}

test('holiday panel shows the stored enabled state and toggles it through the API', async () => {
  const original = globalThis.fetch;
  const server = holidayServer();
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    assert.equal(holidayToggle(container, natal.date).checked, true);
    assert.equal(holidayToggle(container, corpus.date).checked, false);
    assert.equal(statusOf(container, natal.date), 'Ativo');
    assert.equal(statusOf(container, corpus.date), 'Inativo');
    assert.match(holidayToggle(container, corpus.date).getAttribute('aria-label'), /Ativar o feriado Corpus Christi/);
    assert.ok(byLabel(container, 'Editar feriado Corpus Christi'), 'a disabled holiday must remain editable');

    await click(holidayToggle(container, natal.date));
    await settle();
    const patches = server.calls.filter(call => call.method === 'PATCH');
    assert.equal(patches.length, 1);
    assert.equal(patches[0].url, '/api/holidays/2026-12-25');
    assert.deepEqual(patches[0].body, { enabled: false, version: 0 }, 'the toggle sends the revision read with the row');
    assert.equal(statusOf(container, natal.date), 'Inativo');
    assert.equal(holidayToggle(container, natal.date).checked, false);
    assert.deepEqual(server.rows().map(row => [row.date, row.enabled]), [[natal.date, false], [corpus.date, false]]);

    await click(holidayToggle(container, corpus.date));
    await settle();
    const second = server.calls.filter(call => call.method === 'PATCH');
    assert.equal(second.length, 2);
    assert.equal(second[1].url, '/api/holidays/2027-05-27');
    assert.deepEqual(second[1].body, { enabled: true, version: 0 }, 'the second toggle uses the refreshed revision');
    assert.equal(statusOf(container, corpus.date), 'Ativo');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('editing a holiday keeps its date fixed and updates name and scope by that date', async () => {
  const original = globalThis.fetch;
  const server = holidayServer();
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Editar feriado Natal'));
    const name = container.querySelector(`#holiday-edit-name-${natal.date}`);
    const scope = container.querySelector(`#holiday-edit-scope-${natal.date}`);
    const form = name?.closest('form');
    assert.ok(form, 'the edit form must open inside the holiday row');
    assert.equal(form.querySelector('input[type="date"]'), null, 'the holiday date must not be editable');
    assert.match(form.textContent, /25\/12\/2026/);
    assert.match(form.textContent, /data não pode ser alterada|data fixa/i);
    assert.equal(container.querySelectorAll(`#holiday-edit-name-${natal.date}`).length, 1);

    type(name, 'Natal de 2026');
    choose(scope, 'municipal');
    await submit(form);
    await settle();

    const puts = server.calls.filter(call => call.method === 'PUT');
    assert.equal(puts.length, 1);
    assert.equal(puts[0].url, `/api/holidays/${natal.date}`);
    assert.deepEqual(puts[0].body, { name: 'Natal de 2026', scope: 'municipal', version: 0 }, 'the edit sends the revision read with the row');
    assert.equal(server.calls.some(call => call.method === 'POST'), false, 'editing must not upsert by date');
    assert.equal(container.querySelector(`#holiday-edit-name-${natal.date}`), null, 'saving must close the edit form');
    assert.match(container.textContent, /Natal de 2026/);
    assert.match(container.textContent, /Curitiba/);
    assert.equal(holidayToggle(container, natal.date).checked, true, 'editing details must not reset the enabled state');
    assert.deepEqual(server.calls.filter(call => call.method === 'PATCH'), []);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('creating a holiday still posts date, name and scope and clears the form', async () => {
  const original = globalThis.fetch;
  const server = holidayServer();
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    const date = container.querySelector('#holiday-date');
    const name = container.querySelector('#holiday-name');
    const scope = container.querySelector('#holiday-scope');
    const form = date?.closest('form');
    assert.ok(form, 'the creation form must stay available');
    type(date, '01/01/2027');
    type(name, 'Confraternização Universal');
    choose(scope, 'national');
    await submit(form);
    await settle();

    const posts = server.calls.filter(call => call.method === 'POST');
    assert.equal(posts.length, 1);
    assert.deepEqual(posts[0].body, { date: '2027-01-01', name: 'Confraternização Universal', scope: 'national' });
    assert.equal(container.querySelector('#holiday-date').value, '');
    assert.equal(container.querySelector('#holiday-name').value, '');
    assert.match(container.textContent, /01\/01\/2027/);
    assert.match(container.textContent, /Confraternização Universal/);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('deleting a holiday keeps the confirmation dialog and removes only that date', async () => {
  const original = globalThis.fetch;
  const server = holidayServer();
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Excluir feriado Corpus Christi'));
    await settle(2);
    assert.match(dialogMessage(container), /Excluir o feriado Corpus Christi \(27\/05\/2027\)\?/);
    assert.equal(server.calls.filter(call => call.method === 'DELETE').length, 0, 'deleting must wait for confirmation');
    await dismissDialog(container);
    await settle();

    const deletes = server.calls.filter(call => call.method === 'DELETE');
    assert.deepEqual(deletes.map(call => call.url), ['/api/holidays/2027-05-27']);
    assert.doesNotMatch(container.textContent, /Corpus Christi/);
    assert.match(container.textContent, /Natal/);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('repeated holiday submissions are ignored while the same request is in flight', async () => {
  const original = globalThis.fetch;
  const gate = deferred();
  const server = holidayServer({
    patch: async () => { await gate.promise; return null; }
  });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    const toggle = holidayToggle(container, natal.date);
    await act(async () => { toggle.click(); toggle.click(); await tick(); });
    await settle(2);
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1, 'a repeated click must not send a second update');

    const date = container.querySelector('#holiday-date');
    type(date, '01/01/2027');
    type(container.querySelector('#holiday-name'), 'Confraternização Universal');
    const form = date.closest('form');
    await act(async () => {
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
      await tick();
    });
    await settle(2);
    assert.equal(server.calls.filter(call => call.method === 'POST').length, 1, 'a double submit must not duplicate the creation');

    gate.resolve();
    await settle(8);
    assert.equal(statusOf(container, natal.date), 'Inativo');
    assert.match(container.textContent, /Confraternização Universal/);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a concurrent holiday edit is rejected and the refreshed list is the operator review', async () => {
  const original = globalThis.fetch;
  let externalWrite = true;
  const server = holidayServer({
    initial: [natal, corpus],
    put: async ({ rows }) => {
      if (!externalWrite) return null;
      externalWrite = false;
      const row = rows.find(item => item.date === natal.date);
      row.name = 'Natal (outro operador)';
      row.version += 1;
      return null;
    }
  });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Editar feriado Natal'));
    const name = container.querySelector(`#holiday-edit-name-${natal.date}`);
    type(name, 'Natal revisado');
    await submit(name.closest('form'));
    await settle(8);

    const puts = server.calls.filter(call => call.method === 'PUT');
    assert.equal(puts.length, 1, 'the stale edit is never retried automatically');
    assert.equal(puts[0].body.version, 0, 'the edit sends the revision it read');
    assert.match(dialogMessage(container), /alterado por outro operador/i, 'the conflict is reported');
    assert.match(dialogMessage(container), /revise os valores atuais/i, 'the operator is told to review the current values');
    await dismissDialog(container);
    await settle(2);

    assert.equal(container.querySelector(`#holiday-edit-name-${natal.date}`), null, 'the stale draft closes instead of being retried blindly');
    assert.match(container.textContent, /Natal \(outro operador\)/, 'the refreshed list shows the current server values');
    assert.doesNotMatch(container.textContent, /Natal revisado/);
    assert.equal(statusOf(container, natal.date), 'Ativo', 'the conflict never changes the stored enabled state');
    assert.ok(server.calls.filter(call => call.method === 'GET').length >= 2, 'an authoritative list read follows the conflict');

    // Editing again starts from the revision just read, so the explicit review leads to a write.
    await click(byLabel(container, 'Editar feriado Natal (outro operador)'));
    const reviewed = container.querySelector(`#holiday-edit-name-${natal.date}`);
    type(reviewed, 'Natal conferido');
    await submit(reviewed.closest('form'));
    await settle(8);
    const reviewedPuts = server.calls.filter(call => call.method === 'PUT');
    assert.equal(reviewedPuts.length, 2);
    assert.equal(reviewedPuts[1].body.version, 1, 'the reviewed edit uses the refreshed revision');
    assert.match(container.textContent, /Natal conferido/);
    assert.equal(dialogMessage(container), '', 'the reviewed edit no longer reports a conflict');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a concurrent holiday toggle is rejected and the refreshed list keeps the other writer state', async () => {
  const original = globalThis.fetch;
  let externalWrite = true;
  const server = holidayServer({
    initial: [natal],
    patch: async ({ row }) => {
      if (!externalWrite) return null;
      externalWrite = false;
      row.version += 1;
      return null;
    }
  });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await settle(8);
    const patches = server.calls.filter(call => call.method === 'PATCH');
    assert.equal(patches.length, 1, 'a rejected toggle is never retried automatically');
    assert.equal(patches[0].body.version, 0);
    assert.match(dialogMessage(container), /alterado por outro operador/i);
    await dismissDialog(container);
    await settle(2);

    assert.equal(statusOf(container, natal.date), 'Ativo', 'the refreshed list keeps the value written by the other operator');
    assert.equal(holidayToggle(container, natal.date).disabled, false, 'the verified date unlocks for a deliberate new attempt');

    await click(holidayToggle(container, natal.date));
    await settle(8);
    const retried = server.calls.filter(call => call.method === 'PATCH');
    assert.equal(retried.length, 2, 'only a deliberate new toggle follows the review');
    assert.equal(retried[1].body.version, 1, 'the new toggle uses the refreshed revision');
    assert.equal(statusOf(container, natal.date), 'Inativo');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a stale holiday update explains that the list must be reloaded', async () => {
  const original = globalThis.fetch;
  const gate = deferred();
  const server = holidayServer({
    patch: async () => { await gate.promise; return reply({ error: 'not_found' }, 404); }
  });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    gate.resolve();
    await settle(6);
    assert.match(dialogMessage(container), /não existe mais/);
    assert.match(dialogMessage(container), /Atualize a lista/);
    await dismissDialog(container);
    await settle(2);
    assert.equal(statusOf(container, natal.date), 'Ativo', 'a failed update must not change the shown state');
    assert.equal(holidayToggle(container, natal.date).disabled, false, 'an authoritative refresh unlocks the date');
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a rejected holiday edit and an empty name explain what to review', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method });
    if (url === '/api/holidays' && method === 'GET') return reply([natal]);
    if (url === `/api/holidays/${natal.date}` && method === 'PUT') return reply({ error: 'invalid_request', issues: [{ path: ['scope'] }] }, 400);
    if (/^\/api\/contracts\/[^/]+\/rates$/.test(url)) return reply([]);
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Editar feriado Natal'));
    const name = container.querySelector(`#holiday-edit-name-${natal.date}`);
    const form = name.closest('form');
    type(name, '   ');
    await submit(form);
    await settle(2);
    assert.equal(calls.filter(call => call.method === 'PUT').length, 0, 'an empty name must never be sent');
    assert.match(dialogMessage(container), /Informe o nome do feriado/);
    await dismissDialog(container);

    type(name, 'Natal');
    await submit(form);
    await settle(4);
    assert.equal(calls.filter(call => call.method === 'PUT').length, 1);
    assert.match(dialogMessage(container), /Confira o nome e a abrangência/);
    assert.ok(container.querySelector(`#holiday-edit-name-${natal.date}`), 'a failed edit must keep the form open for correction');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('cancelling a holiday edit and a missing legacy flag behave safely', async () => {
  const original = globalThis.fetch;
  const legacy = { date: '2026-11-02', name: 'Finados', scope: 'national' };
  const server = holidayServer({ initial: [legacy] });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    assert.equal(holidayToggle(container, legacy.date).checked, true, 'a legacy row without the flag stays active');
    assert.equal(statusOf(container, legacy.date), 'Ativo');

    await click(byLabel(container, 'Editar feriado Finados'));
    const name = container.querySelector(`#holiday-edit-name-${legacy.date}`);
    type(name, 'Finados (feriado nacional)');
    await click([...container.querySelectorAll('button')].find(button => /^Cancelar$/.test(button.textContent)));
    await settle(2);
    assert.equal(server.calls.filter(call => ['POST', 'PUT', 'PATCH'].includes(call.method)).length, 0, 'cancelling must not send anything');
    assert.equal(container.querySelector(`#holiday-edit-name-${legacy.date}`), null);
    assert.match(container.textContent, /Finados/);
    assert.doesNotMatch(container.textContent, /Finados \(feriado nacional\)/);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('holiday toggles on different dates do not block each other', async () => {
  const original = globalThis.fetch;
  const gates = new Map();
  const server = holidayServer({
    patch: async ({ row, body }) => {
      const gate = deferred();
      gates.set(row.date, gate);
      await gate.promise;
      row.enabled = body.enabled;
      return reply({ ...row });
    }
  });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await click(holidayToggle(container, corpus.date));
    await settle(2);
    assert.equal(gates.size, 2, 'both dates must be able to start their own update');
    gates.get(natal.date).resolve();
    gates.get(corpus.date).resolve();
    await settle(8);
    assert.equal(statusOf(container, natal.date), 'Inativo');
    assert.equal(statusOf(container, corpus.date), 'Ativo');
    assert.deepEqual(server.calls.filter(call => call.method === 'PATCH').map(call => call.body.enabled), [false, true]);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a holiday stays locked until the authoritative list refresh is applied', async () => {
  const original = globalThis.fetch;
  const gate = deferred();
  const server = holidayServer({ initial: [natal] });
  const baseFetch = server.fetch;
  let lists = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/holidays' && (options.method ?? 'GET') === 'GET') {
      lists += 1;
      if (lists === 2) await gate.promise;
    }
    return baseFetch(url, options);
  };
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await settle(4);
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1);
    assert.equal(lists, 2, 'the panel must request an authoritative list after the update');
    assert.equal(holidayToggle(container, natal.date).disabled, true, 'the date stays locked until the refresh is applied');
    assert.equal(byLabel(container, 'Editar feriado Natal').disabled, true);
    assert.equal(byLabel(container, 'Excluir feriado Natal').disabled, true);

    await click(holidayToggle(container, natal.date));
    await settle(2);
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1, 'a locked date must not send another update');
    assert.equal(statusOf(container, natal.date), 'Ativo', 'a locked date keeps showing the last verified state');

    gate.resolve();
    await settle(8);
    assert.equal(holidayToggle(container, natal.date).disabled, false);
    assert.equal(statusOf(container, natal.date), 'Inativo');
    assert.equal(byLabel(container, 'Editar feriado Natal').disabled, false);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a failed verification keeps the holiday locked and offers an explicit retry', async () => {
  const original = globalThis.fetch;
  const server = holidayServer({ initial: [natal] });
  const baseFetch = server.fetch;
  let lists = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/holidays' && (options.method ?? 'GET') === 'GET') {
      lists += 1;
      if (lists === 2) return reply({ error: 'server_error' }, 500);
    }
    return baseFetch(url, options);
  };
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await settle(6);
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1);
    assert.equal(holidayToggle(container, natal.date).disabled, true, 'a failed verification fails closed');
    assert.match(container.textContent, /Não foi possível confirmar o estado atual dos feriados/);
    const retry = [...container.querySelectorAll('button')].find(button => /Verificar novamente/.test(button.textContent));
    assert.ok(retry, 'the panel must offer an explicit retry');

    await click(holidayToggle(container, natal.date));
    await settle(2);
    assert.equal(server.calls.filter(call => call.method === 'PATCH').length, 1, 'an unverified date must not accept another update');

    await click([...container.querySelectorAll('button')].find(button => /Verificar novamente/.test(button.textContent)));
    await settle(8);
    assert.doesNotMatch(container.textContent, /Não foi possível confirmar o estado atual dos feriados/);
    assert.equal(holidayToggle(container, natal.date).disabled, false);
    assert.equal(statusOf(container, natal.date), 'Inativo', 'retry applies the authoritative state');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('an uncertain holiday update is verified instead of assumed unsaved', async () => {
  const original = globalThis.fetch;
  const server = holidayServer({
    initial: [natal],
    patch: async ({ row, body }) => {
      row.enabled = body.enabled;
      throw new TypeError('Failed to fetch');
    }
  });
  const baseFetch = server.fetch;
  let lists = 0;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/holidays' && (options.method ?? 'GET') === 'GET') {
      lists += 1;
      if (lists === 2) return reply({ error: 'server_error' }, 500);
    }
    return baseFetch(url, options);
  };
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await settle(6);
    assert.match(dialogMessage(container), /Não foi possível concluir a operação/);
    assert.equal(holidayToggle(container, natal.date).disabled, true, 'an ambiguous update must never be assumed unsaved');
    await dismissDialog(container);

    await click([...container.querySelectorAll('button')].find(button => /Verificar novamente/.test(button.textContent)));
    await settle(8);
    assert.equal(statusOf(container, natal.date), 'Inativo', 'the verified state reflects the committed update');
    assert.equal(holidayToggle(container, natal.date).disabled, false);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('an edit save keeps its draft and blocks switching to another holiday', async () => {
  const original = globalThis.fetch;
  const gate = deferred();
  const server = holidayServer({ initial: [natal, corpus], put: async () => { await gate.promise; return null; } });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Editar feriado Natal'));
    const name = container.querySelector(`#holiday-edit-name-${natal.date}`);
    type(name, 'Natal revisado');
    await submit(name.closest('form'));
    await settle(1);
    assert.equal(server.calls.filter(call => call.method === 'PUT').length, 1);

    const otherEdit = byLabel(container, 'Editar feriado Corpus Christi');
    assert.equal(otherEdit.disabled, true, 'editing another holiday is blocked while a save is in flight');
    await click(otherEdit);
    assert.equal(container.querySelector(`#holiday-edit-name-${corpus.date}`), null, 'another draft must not replace the running edit');
    assert.equal(container.querySelector(`#holiday-edit-name-${natal.date}`).value, 'Natal revisado', 'the running draft must keep its input');

    gate.resolve();
    await settle(8);
    assert.equal(container.querySelector(`#holiday-edit-name-${natal.date}`), null);
    assert.match(container.textContent, /Natal revisado/);
    assert.equal(container.querySelector(`#holiday-edit-name-${corpus.date}`), null, 'no foreign draft may stay open');
    assert.equal(statusOf(container, natal.date), 'Ativo', 'editing keeps the enabled state');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('editing a holiday removed meanwhile reports it and never recreates the date', async () => {
  const original = globalThis.fetch;
  const server = holidayServer({ initial: [natal, corpus] });
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    await click(byLabel(container, 'Editar feriado Natal'));
    server.remove(natal.date);
    const name = container.querySelector(`#holiday-edit-name-${natal.date}`);
    type(name, 'Natal revisado');
    await submit(name.closest('form'));
    await settle(8);
    assert.equal(server.calls.filter(call => call.method === 'POST').length, 0, 'a rejected edit must never upsert the date back');
    assert.match(dialogMessage(container), /não existe mais/);
    await dismissDialog(container);
    await settle(2);
    assert.equal(container.querySelector(`#holiday-edit-name-${natal.date}`), null, 'the draft of a removed holiday must close');
    assert.doesNotMatch(container.textContent, /Natal/);
    assert.match(container.textContent, /Corpus Christi/);
    assert.equal(server.rows().length, 1);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('a stale parameters reload cannot overwrite a verified holiday list', async () => {
  const original = globalThis.fetch;
  const reloadGate = deferred();
  let lists = 0;
  let rows = [{ ...natal }];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (/^\/api\/contracts\/[^/]+\/rates$/.test(url)) return reply([]);
    if (url === '/api/holidays' && method === 'GET') {
      lists += 1;
      if (lists === 2) {
        const stale = rows.map(row => ({ ...row }));
        await reloadGate.promise;
        return reply(stale);
      }
      return reply(rows.map(row => ({ ...row })));
    }
    if (url === `/api/holidays/${natal.date}` && method === 'PATCH') {
      rows = rows.map(row => ({ ...row, enabled: JSON.parse(options.body).enabled }));
      return reply({ ...rows[0] });
    }
    return reply({ error: 'not_found' }, 404);
  };
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const show = async scope => {
    await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(Parameters, { shared: scope }))); });
    await settle();
  };
  try {
    await show(sharedScope({ contractId: 'ct1' }));
    await show(sharedScope({ contractId: 'ct2' }));
    await settle(2);
    assert.equal(lists, 2, 'the reload read must be in flight before the holiday mutation');

    await click(holidayToggle(container, natal.date));
    await settle(6);
    assert.equal(statusOf(container, natal.date), 'Inativo');
    assert.equal(holidayToggle(container, natal.date).disabled, false);

    reloadGate.resolve();
    await settle(8);
    assert.equal(statusOf(container, natal.date), 'Inativo', 'a read issued before the mutation must not overwrite the verified list');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('an overlapping verification batch cannot unlock a newer holiday operation', async () => {
  const original = globalThis.fetch;
  const firstBatch = deferred();
  const secondBatch = deferred();
  const thirdBatch = deferred();
  let lists = 0;
  let rows = [{ ...natal }, { ...corpus }];
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (/^\/api\/contracts\/[^/]+\/rates$/.test(url)) return reply([]);
    if (url === '/api/holidays' && method === 'GET') {
      lists += 1;
      if (lists === 2) await firstBatch.promise;
      if (lists === 3) await secondBatch.promise;
      if (lists === 4) await thirdBatch.promise;
      return reply(rows.map(row => ({ ...row })));
    }
    const match = /^\/api\/holidays\/(\d{4}-\d{2}-\d{2})$/.exec(url);
    if (match && method === 'PATCH') {
      rows = rows.map(row => (row.date === match[1] ? { ...row, enabled: JSON.parse(options.body).enabled } : row));
      return reply(rows.find(row => row.date === match[1]));
    }
    return reply({ error: 'not_found' }, 404);
  };
  const { container, root } = await renderParameters();
  try {
    await click(holidayToggle(container, natal.date));
    await settle(4);
    assert.equal(holidayToggle(container, natal.date).disabled, true);
    await click(holidayToggle(container, corpus.date));
    await settle(4);

    firstBatch.resolve();
    await settle(6);
    assert.equal(holidayToggle(container, natal.date).disabled, false, 'the first verified date unlocks');
    assert.equal(statusOf(container, natal.date), 'Inativo');

    await click(holidayToggle(container, natal.date));
    await settle(4);
    assert.equal(holidayToggle(container, natal.date).disabled, true, 'the new operation locks its date again');

    secondBatch.resolve();
    await settle(6);
    assert.equal(holidayToggle(container, natal.date).disabled, true, 'an older verification batch must not unlock a newer operation');
    assert.equal(statusOf(container, natal.date), 'Ativo', 'the new operation is still awaiting its own verification');

    thirdBatch.resolve();
    await settle(8);
    assert.equal(holidayToggle(container, natal.date).disabled, false);
    assert.equal(statusOf(container, natal.date), 'Ativo');
    assert.equal(holidayToggle(container, corpus.date).disabled, false);
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});

test('the API client updates an existing holiday by date and explains its failures', async () => {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body ? JSON.parse(options.body) : null });
    return reply({ date: '2026-12-25', name: 'Natal', scope: 'national', enabled: true, version: 4 });
  };
  try {
    await api.updateHoliday('2026-12-25', { name: 'Natal', scope: 'national', version: 3 });
    assert.equal(calls[0].url, '/api/holidays/2026-12-25');
    assert.equal(calls[0].method, 'PUT');
    assert.deepEqual(calls[0].body, { name: 'Natal', scope: 'national', version: 3 }, 'the edit sends the expected revision');
    await api.setHolidayEnabled('2026-12-25', false, 4);
    assert.equal(calls[1].url, '/api/holidays/2026-12-25');
    assert.equal(calls[1].method, 'PATCH');
    assert.deepEqual(calls[1].body, { enabled: false, version: 4 }, 'the toggle sends the expected revision');
    assert.match(holidayError({ payload: { error: 'not_found' } }), /não existe mais/);
    assert.match(holidayError(new Error('invalid_request')), /Confira o nome e a abrangência/);
    assert.match(holidayError({ payload: { error: 'holiday_version_conflict' } }), /alterado por outro operador/i);
    assert.match(holidayError({ payload: { error: 'holiday_version_conflict' } }), /revise os valores atuais/i);
  } finally { globalThis.fetch = original; }
});

test('parameters help explains activating, editing and the fixed holiday date', () => {
  const section = helpTopics.parameters.sections.find(item => /Feriados/i.test(item.label));
  assert.match(section.explanation, /ativ/i);
  assert.match(section.explanation, /editar/i);
  assert.match(section.explanation, /data não pode ser alterada|data fixa/i);
  assert.match(section.explanation, /histórico/i);
  assert.match(section.explanation, /especia/i);
  assert.match(section.explanation, /sem recriar/i);
  assert.match(section.explanation, /sem mudar a ativação/i);
  assert.match(section.explanation, /outro operador|outra pessoa|concorr/i);
  assert.match(section.explanation, /revise|revisar/i);
});

// The holiday date prices every contract that works on that day, so it must read the Brazilian
// order the operator types instead of delegating the reading to the browser locale (same defect the
// vigência field had).
test('the holiday date reads a typed day/month/year and posts the ISO date', async () => {
  const original = globalThis.fetch;
  const server = holidayServer();
  globalThis.fetch = server.fetch;
  const { container, root } = await renderParameters();
  try {
    const date = container.querySelector('#holiday-date');
    assert.equal(date.type, 'text', 'the field must not hand its reading to the browser locale');
    type(date, '01122026');
    assert.equal(date.value, '01/12/2026', 'digits land in the day/month/year mask');
    type(container.querySelector('#holiday-name'), 'Nossa Senhora da Conceição');
    await submit(date.closest('form'));
    await settle();
    const posts = server.calls.filter(call => call.method === 'POST');
    assert.equal(posts.length, 1);
    assert.equal(posts[0].body.date, '2026-12-01', '01/12/2026 is 1 December');
  } finally {
    globalThis.fetch = original;
    await unmount(container, root);
  }
});
