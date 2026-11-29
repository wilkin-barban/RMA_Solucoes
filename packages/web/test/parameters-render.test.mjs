import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { completeScopeMutation, createLifetimeGuard, createScopeRefresh } from '../src/api.js';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/modules/Parameters.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
const Parameters = module.exports.default;
const render = shared => renderToStaticMarkup(React.createElement(Parameters, { shared: { clients: [], contracts: [], refreshScope() {}, ...shared } }));

test('rate history contains a keyboard-accessible horizontal scroll region in a shrinkable panel', () => {
  const html = render({ clientId: '', contractId: '' });
  assert.match(html, /class="panel min-w-0 p-4 xl:col-span-2"/);
  assert.match(html, /<div class="overflow-x-auto" role="region" aria-label="Histórico de tarifas por vigência" tabindex="0"><table class="table">/);
  for (const heading of ['Desde', 'Até', 'Normal', 'Extra', 'Especial', 'Faixas']) assert.match(html, new RegExp(`<th[^>]*>${heading}</th>`));
});

test('empty scope explains rates and disables both creation actions', () => {
  const html = render({ clientId: '', contractId: '' });
  assert.match(html, /Cada vigência vale a partir da data/);
  assert.match(html, /Carregando vigências/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Criar contrato<\/button>/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>Nova vigência<\/button>/);
});

test('remounted client list follows a delayed mutation refresh in the same session', async () => {
  for (const updated of [[{ id: 'a', name: 'Nome novo' }], [], [{ id: 'a', name: 'Nome antigo' }, { id: 'b', name: 'Cliente novo' }]]) {
    let clients = [{ id: 'a', name: 'Nome antigo' }];
    const guard = createLifetimeGuard();
    const refresh = createScopeRefresh(async () => updated, () => {}, value => { clients = value; });
    let finish;
    const mutation = new Promise(resolve => { finish = resolve; }).then(() => completeScopeMutation(guard, () => assert.fail('unmounted local reload'), refresh));
    guard.deactivate();
    assert.match(render({ clients, clientId: 'a', contractId: '' }), /Nome antigo/);
    finish(); await mutation;
    const html = render({ clients, clientId: clients[0]?.id || '', contractId: '' });
    assert.match(html, new RegExp(`${updated.length} clientes`));
    for (const client of updated) assert.match(html, new RegExp(client.name));
    if (!updated.some(client => client.name === 'Nome antigo')) assert.doesNotMatch(html, /Nome antigo/);
  }
});

test('rate creation is enabled only for a contract belonging to the selected client', () => {
  const contracts = [{ id: 'x', clientId: 'a', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  assert.match(render({ clientId: 'a', contractId: 'x', contracts }), /<button class="btn btn-primary" type="submit">Nova vigência<\/button>/);
  assert.match(render({ clientId: 'b', contractId: 'x', contracts }), /<button[^>]*disabled=""[^>]*>Nova vigência<\/button>/);
});
