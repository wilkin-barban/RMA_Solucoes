import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api } from '../src/api.js';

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
    contents: "import {createRoot} from 'react-dom/client'; import {DialogProvider} from './packages/web/src/components/DialogProvider.jsx'; import Parameters from './packages/web/src/modules/Parameters.jsx'; import {helpTopics} from './packages/web/src/components/HelpDialog.jsx'; export {createRoot,DialogProvider,Parameters,helpTopics};",
    resolveDir: process.cwd(),
    sourcefile: 'client-cnpj-edit-entry.jsx',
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
const type = (input, value) => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });
const submit = form => form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

async function mountParameters(clients, handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method ?? 'GET', body: options.body });
    return handler(url, options);
  };
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const shared = { clients, contracts: [], clientId: '', contractId: '', refreshScope: async () => {} };
  await act(async () => {
    root.render(React.createElement(DialogProvider, null, React.createElement(Parameters, { shared })));
    await tick();
  });
  return {
    host,
    calls,
    async cleanup() {
      await act(async () => root.unmount());
      host.remove();
      globalThis.fetch = original;
    }
  };
}

const resourceHandler = async (url, options = {}) => {
  if ((options.method ?? 'GET') === 'PUT') {
    const body = JSON.parse(options.body);
    return json({ id: url.split('/').pop(), ...body });
  }
  return json([]);
};

const putBodies = calls => calls.filter(call => call.method === 'PUT').map(call => JSON.parse(call.body));
async function openCreate(host) {
  await act(async () => {
    host.querySelector('[data-support-target="parameters-add-client"]').click();
    await tick();
  });
}

async function openEdit(host, clientName) {
  await act(async () => {
    host.querySelector(`button[aria-label="Editar ${clientName}"]`).click();
    await tick();
  });
}

test('api.updateClient sends a provided CNPJ and keeps name-only updates unchanged', async () => {
  const calls = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url, method: options.method, body: JSON.parse(options.body) });
    return json({});
  };
  try {
    await api.updateClient('client-with-cnpj', 'Cliente', '11.222.333/0001-81');
    await api.updateClient('legacy-client', 'Cliente legado');
    assert.deepEqual(calls[0], { url: '/api/clients/client-with-cnpj', method: 'PUT', body: { name: 'Cliente', cnpj: '11.222.333/0001-81' } });
    assert.deepEqual(calls[1], { url: '/api/clients/legacy-client', method: 'PUT', body: { name: 'Cliente legado' } });
  } finally {
    globalThis.fetch = original;
  }
});

test('editing a client prefills the stored CNPJ and saves a valid replacement', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Existente', cnpj: '11222333000181' }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Existente');
    const input = mounted.host.querySelector('#client-edit-cnpj');
    assert.ok(input, 'edit form exposes the CNPJ field');
    assert.equal(input.value, '11222333000181');
    await act(async () => {
      type(input, '12.345.678/0001-95');
      await tick();
    });
    await act(async () => {
      submit(input.closest('form'));
      await tick();
    });
    // Santa Clara D2: the edit form always sends its contact fields' current text
    // ('' here — the fixture client has none — which the server reads as cleared).
    assert.deepEqual(putBodies(mounted.calls), [{ name: 'Cliente Existente', cnpj: '12.345.678/0001-95', endereco: '', whatsapp: '' }]);
  } finally {
    await mounted.cleanup();
  }
});

test('a legacy client without CNPJ can still save a name-only edit', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Legado', cnpj: null }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Legado');
    const cnpjInput = mounted.host.querySelector('#client-edit-cnpj');
    assert.ok(cnpjInput, 'legacy client edit form exposes an empty CNPJ field');
    assert.equal(cnpjInput.value, '');
    const nameInput = mounted.host.querySelector('#client-edit-name');
    await act(async () => {
      type(nameInput, 'Cliente Legado Renomeado');
      await tick();
    });
    await act(async () => {
      submit(nameInput.closest('form'));
      await tick();
    });
    assert.deepEqual(putBodies(mounted.calls), [{ name: 'Cliente Legado Renomeado', endereco: '', whatsapp: '' }]);
  } finally {
    await mounted.cleanup();
  }
});

test('a legacy client without CNPJ can add a valid CNPJ', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Legado', cnpj: null }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Legado');
    const input = mounted.host.querySelector('#client-edit-cnpj');
    await act(async () => {
      type(input, '12.345.678/0001-95');
      await tick();
    });
    await act(async () => {
      submit(input.closest('form'));
      await tick();
    });
    assert.deepEqual(putBodies(mounted.calls), [{ name: 'Cliente Legado', cnpj: '12.345.678/0001-95', endereco: '', whatsapp: '' }]);
  } finally {
    await mounted.cleanup();
  }
});

test('clearing an existing CNPJ is rejected with guidance and no PUT', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Existente', cnpj: '11222333000181' }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Existente');
    const input = mounted.host.querySelector('#client-edit-cnpj');
    assert.equal(input.value, '11222333000181');
    await act(async () => {
      type(input, '');
      await tick();
    });
    await act(async () => {
      submit(input.closest('form'));
      await tick();
    });
    assert.deepEqual(putBodies(mounted.calls), []);
    assert.ok(mounted.host.querySelector('#client-edit-cnpj'), 'the edit form stays open');
    assert.match(mounted.host.textContent, /já possui CNPJ/i);
    assert.match(mounted.host.textContent, /informe o CNPJ|não é possível apagar/i);
  } finally {
    await mounted.cleanup();
  }
});

test('an invalid CNPJ format is rejected with guidance and no PUT', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Legado', cnpj: null }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Legado');
    const input = mounted.host.querySelector('#client-edit-cnpj');
    await act(async () => {
      type(input, '123');
      await tick();
    });
    await act(async () => {
      submit(input.closest('form'));
      await tick();
    });
    assert.deepEqual(putBodies(mounted.calls), []);
    assert.match(mounted.host.textContent, /CNPJ válido/i);
    assert.match(mounted.host.textContent, /dígitos verificadores/i);
  } finally {
    await mounted.cleanup();
  }
});

test('an invalid CNPJ checksum is rejected with guidance and no PUT', async () => {
  const mounted = await mountParameters(
    [{ id: 'c1', name: 'Cliente Legado', cnpj: null }],
    resourceHandler
  );
  try {
    await openEdit(mounted.host, 'Cliente Legado');
    const input = mounted.host.querySelector('#client-edit-cnpj');
    await act(async () => {
      type(input, '12.345.678/0001-96');
      await tick();
    });
    await act(async () => {
      submit(input.closest('form'));
      await tick();
    });
    assert.deepEqual(putBodies(mounted.calls), []);
    assert.match(mounted.host.textContent, /CNPJ válido/i);
    assert.match(mounted.host.textContent, /dígitos verificadores/i);
  } finally {
    await mounted.cleanup();
  }
});

test('client creation still sends the entered CNPJ', async () => {
  const mounted = await mountParameters([], async (url, options = {}) => {
    if (url === '/api/clients' && options.method === 'POST') return json({ id: 'new-client' }, 201);
    return json([]);
  });
  try {
    await openCreate(mounted.host);
    await act(async () => {
      type(mounted.host.querySelector('#client-name'), 'Cliente Novo');
      type(mounted.host.querySelector('#client-cnpj'), '11.222.333/0001-81');
      await tick();
    });
    await act(async () => {
      submit(mounted.host.querySelector('#client-name').closest('form'));
      await tick();
    });
    const creation = mounted.calls.find(call => call.method === 'POST');
    assert.deepEqual(JSON.parse(creation.body), { name: 'Cliente Novo', cnpj: '11.222.333/0001-81' });
  } finally {
    await mounted.cleanup();
  }
});

test('parameters help explains CNPJ completion, validation and the no-clearing rule', () => {
  const section = helpTopics.parameters.sections.find(item => /CNPJ/i.test(item.label));
  assert.ok(section, 'parameters help includes a client CNPJ section');
  assert.match(section.explanation, /pagamento/i);
  assert.match(section.explanation, /dígitos verificadores/i);
  assert.match(section.explanation, /apagar|remover|excluir/i);
});
