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
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = render({ clients: [{ id: 'c1', name: 'Padaria Central' }], contracts, clientId: 'c1', contractId: 'ct1' });
  assert.match(html, /class="panel min-w-0 p-4"/);
  assert.match(html, /<div class="overflow-x-auto" role="region" aria-label="Histórico de tarifas por vigência" tabindex="0"><table class="table">/);
  for (const heading of ['Desde', 'Até', 'Normal', 'Extra', 'Especial', 'Faixas']) assert.match(html, new RegExp(`<th[^>]*>${heading}</th>`));
});

test('empty scope explains the missing step instead of showing a dead rates form', () => {
  const html = render({ clientId: '', contractId: '' });
  assert.match(html, /Selecione um cliente/);
  assert.doesNotMatch(html, /Cadastrar nova vigência/);
  assert.doesNotMatch(html, /Histórico de tarifas por vigência/);
  assert.match(html, /Criar contrato/);
});

test('a client without contracts is told to create one before rates exist', () => {
  const html = render({ clients: [{ id: 'c1', name: 'Padaria Central' }], clientId: 'c1', contractId: '' });
  assert.match(html, /Padaria Central/);
  assert.match(html, /ainda não tem contrato/);
  assert.match(html, /Crie um abaixo para cadastrar vigências/);
  assert.doesNotMatch(html, /Cadastrar nova vigência/);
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
  const clients = [{ id: 'a', name: 'Cliente A' }, { id: 'b', name: 'Cliente B' }];
  const html = render({ clients, clientId: 'a', contractId: 'x', contracts });
  const create = html.match(/<button\b[^>]*data-support-target="parameters-new-rate"[^>]*>Nova vigência<\/button>/)?.[0];
  assert.match(create ?? '', /type="submit"/);
  assert.doesNotMatch(create, /\bdisabled\b/);
  // The contract belongs to another client, so the detail cannot offer a rate for it at all.
  const foreign = render({ clients, clientId: 'b', contractId: 'x', contracts });
  assert.doesNotMatch(foreign, /nova vigência/i);
  assert.match(foreign, /não tem contrato selecionado/);
});

test('the rates block names the client and contract it belongs to', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 4, retainerFeeCents: 150000, paymentTermDays: 30 }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  assert.match(html, /Tarifas por vigência/);
  assert.match(html, /Padaria Central/);
  assert.match(html, /Abono 4 visitas/);
  assert.match(html, /Estas tarifas valem só para este contrato/);
  assert.match(html, /class="parameters-detail"/);
});

test('the client list and the contract detail are separate landmarks', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  assert.match(html, /class="parameters-master"/);
  assert.match(html, /aria-label="Clientes"/);
  assert.match(html, /aria-label="Detalhe do contrato"/);
});

test('two hourly contracts of the same client are told apart by their start date', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [
    { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT', createdAt: '2026-03-04T00:00:00.000Z' },
    { id: 'ct2', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT', createdAt: '2026-07-09T00:00:00.000Z' }
  ];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct2' });
  assert.match(html, /Por hora criado em 03\/2026/);
  assert.match(html, /Por hora criado em 07\/2026/);
  assert.doesNotMatch(html, /sem vigência/);
});

test('Parameters renders contract summary and edit affordance for active contract', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 4, retainerFeeCents: 150000 }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  assert.match(html, /Editar contrato/i);
  assert.match(html, /Visitas incluídas/i);
  assert.match(html, /Abono mensal/i);
});

test('Parameters explains that holidays are global and mark hours as special', () => {
  const html = render({ clientId: '', contractId: '' });
  assert.match(html, /feriados são globais/i);
  assert.match(html, /especia/i);
});

test('rate date fields read day/month/year themselves and time keeps a labelled pt-BR reading', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  // H05: a date field never delegates its reading to the browser locale.
  assert.match(html, /Vigente desde<input class="field mt-1 tabular" type="text" inputMode="numeric" autoComplete="off" placeholder="DD\/MM\/AAAA" required="" value="\d{2}\/\d{2}\/\d{4}"\/>/);
  const rateForm = html.slice(html.indexOf('class="rate-create-fields"'), html.indexOf('Nova vigência</button>'));
  const rates = rateForm.match(/<div class="rate-price-fields">([^]*?)<\/div>/)?.[1];
  assert.ok(rates, 'the three billing rates share a responsive group');
  assert.match(rates, /Normal \(R\$\/h\)[^]*Extra \(R\$\/h\)[^]*Especial \(R\$\/h\)/);
  assert.doesNotMatch(rates, /Vigente desde|Início normal/);
  assert.doesNotMatch(rateForm, /type="date"/, 'the vigência form never hands its date reading to the browser locale');
  // A time field keeps the labelled reading beside the native control.
  assert.match(html, /<span class="field-reading-value tabular">08:00<\/span>/);
  assert.match(html, /<span class="field-reading-value tabular">18:00<\/span>/);
  assert.match(html, /<span class="field-reading-value tabular">22:00<\/span>/);
});

test('the pt-BR reading is the stored ISO value, never the browser locale', async () => {
  const { dateReading, timeReading } = await import('../src/format.js');
  assert.equal(dateReading('2026-01-31'), '31/01/2026');
  assert.equal(dateReading('2026-13-01'), '', 'an impossible month has no reading');
  assert.equal(dateReading('2026-02-30'), '', 'an impossible day has no reading');
  assert.equal(dateReading('2026-02-29'), '', '2026 is not a leap year');
  assert.equal(dateReading('2028-02-29'), '29/02/2028');
  assert.equal(dateReading(''), '');
  assert.equal(dateReading(undefined), '');
  assert.equal(timeReading('08:00'), '08:00');
  assert.equal(timeReading('08:00:30'), '08:00');
  assert.equal(timeReading('24:00'), '');
  assert.equal(timeReading('08:75'), '');
  assert.equal(timeReading(''), '');
});

test('a blank optional date shows no reading instead of a placeholder date', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  assert.doesNotMatch(html, /<span class="field-reading-value tabular">Invalid/);
});

test('holidays are marked global and kept outside the contract detail', () => {
  const clients = [{ id: 'c1', name: 'Padaria Central' }];
  const contracts = [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }];
  const html = render({ clients, contracts, clientId: 'c1', contractId: 'ct1' });
  assert.match(html, /class="parameters-global"/);
  assert.match(html, /Feriados \(globais\)/);
  assert.match(html, /valem para todos os contratos/);
});

test('Parameters renders the HelpButton in module header', () => {
  const html = render({ clientId: '', contractId: '' });
  assert.match(html, /<button[^>]*aria-haspopup="dialog"[^>]*>.*Ajuda.*<\/button>/);
});
