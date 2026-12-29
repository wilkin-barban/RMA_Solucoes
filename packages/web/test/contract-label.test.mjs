import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
let states = [], index = 0;
const hooks = { ...React, useState: initial => [index in states ? states[index++] : (index++, typeof initial === 'function' ? initial() : initial), () => {}], useEffect: () => {}, useCallback: fn => fn, useMemo: fn => fn(), useRef: value => ({ current: value }), useContext: () => null };
async function load(path) {
  const bundle = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': '"/"' }, external: ['react', 'react/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(name => name === 'react' ? hooks : require(name), module, module.exports);
  return module.exports;
}
const [scope, app, history, equipment, overview, labels] = await Promise.all(['components/Scope.jsx', 'App.jsx', 'modules/History.jsx', 'modules/Equipment.jsx', 'modules/Overview.jsx', 'modules/parameters/contractLabel.js'].map(path => load(`packages/web/src/${path}`)));
function tree(Component, props, overrides = []) { states = overrides; index = 0; return Component(props); }
function find(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  for (const child of React.Children.toArray(node.props?.children)) { const found = find(child, predicate); if (found) return found; }
  return null;
}
const render = node => renderToStaticMarkup(node);
const examples = [
  { contractType: 'FIXED_MONTHLY', billingMode: 'HOURLY_FROM_FIRST_VISIT', modality: 'FIXED_MONTHLY', label: 'Mensal fixo', labelFull: 'Mensal fixo · sem vigência' },
  { contractType: 'VARIABLE', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', modality: 'RETAINER_WITH_INCLUDED_VISITS', label: 'Abono', labelFull: 'Abono 2 visitas · sem vigência' },
  { contractType: 'VARIABLE', billingMode: 'HOURLY_FROM_FIRST_VISIT', modality: 'HOURLY_FROM_FIRST_VISIT', label: 'Por hora', labelFull: 'Por hora · sem vigência' }
];
for (const example of examples) {
  test(`contract type ${example.label} appears correctly in every view`, () => {
    const contract = { ...example, id: 'contract1', clientId: 'client1', includedVisits: 2 };
    const shared = { clients: [{ id: 'client1', name: 'Cliente' }], contracts: [contract], visibleContracts: [contract], clientId: 'client1', contractId: contract.id, month: '2026-01', setClientId() {}, setContractId() {}, setMonth() {} };
    const scopeHtml = render(tree(scope.default, { shared }));
    assert.ok(scopeHtml.includes(example.label) && !scopeHtml.includes('contract1 ·'), scopeHtml); // R9-H09: no hash in the label
    // Hook indexes follow App's declaration order: 0 user, 1 active module, 2 clientId, 3 contractId,
    // 4 month, 5 dataRevision, then the payment flags, clients (8) and contracts (9). There is one
    // client context for the panel; the old per-module scopes state no longer exists.
    const appStates = []; Object.assign(appStates, { 0: { name: 'User' }, 1: 'overview', 2: 'client1', 3: contract.id, 8: shared.clients, 9: [contract], 14: false });
    const appTree = tree(app.default, {}, appStates);
    const rail = find(appTree, node => node.type === 'section' && node.props['aria-label'] === 'Resumo do contrato selecionado');
    assert.ok(rail, 'active contract rail');
    assert.match(render(rail), /VISÃO GERAL/);
    assert.ok(render(rail).includes(example.label), render(rail));
    // OBS-01: the rail reads "Abono + visitas", with the space Parâmetros also uses.
    assert.ok(render(rail).includes(example.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono + visitas' : example.label), render(rail));
    const row = { contractId: contract.id, clientId: 'client1', clientName: 'Cliente', contractType: contract.contractType, billingMode: contract.billingMode, closingId: 'closing', month: '2026-01', paymentStatus: 'pending' };
    const historyTree = tree(history.default, { shared }, [, [row]]);
    const article = find(historyTree, node => node.type === 'article');
    assert.ok(article, 'history row');
    const historyHtml = render(article);
    assert.ok(historyHtml.includes(` · ${example.label}</p>`), historyHtml);
    // Santa Clara H3: the card also names its contract with the one label.
    assert.ok(historyHtml.includes(`Contrato: ${example.labelFull}`), historyHtml);
    const equipmentTree = tree(equipment.default, { shared }, [[]]);
    const filter = find(equipmentTree, node => node.type === 'select' && node.props.value === 'all' && React.Children.toArray(node.props.children).some(child => child?.props?.children === 'Todos os contratos'));
    assert.ok(filter, 'equipment contract filter');
    assert.ok(render(filter).includes(example.labelFull), render(filter));
    const breakdown = render(React.createElement(overview.BillingBreakdown, { breakdown: { modality: example.modality, visits: [] }, total: 0 }));
    assert.ok(breakdown.includes(`Modalidade</span><strong>${example.label}`), breakdown);
  });
}
test('history labels rows using their own mode even when contracts are absent or stale', () => {
  for (const example of examples) {
    const row = { contractId: 'old', clientName: 'Cliente', contractType: example.contractType, billingMode: example.billingMode, closingId: 'closing', month: '2026-01' };
    for (const contracts of [[], [{ id: 'old', contractType: 'VARIABLE', billingMode: example.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'HOURLY_FROM_FIRST_VISIT' : 'RETAINER_WITH_INCLUDED_VISITS' }]]) {
      const article = find(tree(history.default, { shared: { clients: [], contracts } }, [, [row]]), node => node.type === 'article');
      assert.ok(render(article).includes(` · ${example.label}</p>`));
    }
  }
});

test('unknown history modality remains variable rather than claiming an hourly or retainer mode', () => {
  const row = { contractId: 'removed', clientName: 'Cliente', contractType: 'VARIABLE', closingId: 'closing', month: '2026-01' };
  const article = find(tree(history.default, { shared: { clients: [], contracts: [] } }, [, [row]]), node => node.type === 'article');
  assert.match(render(article), / · Variável<\/p>/);
  assert.equal(labels.contractTypeLabel({ contractType: 'FIXED_MONTHLY', billingMode: 'RETAINER_WITH_INCLUDED_VISITS' }), 'Mensal fixo');
});

test('the one contract label composes modality, vigência span and monthly fee', () => {
  // The three shapes of the Santa Clara evaluation: a closed fixed span, an open retainer and a
  // single hourly month. Two contracts of the same modality are told apart by the span alone.
  assert.match(labels.contractLabel(
    { contractType: 'FIXED_MONTHLY', monthlyFeeCents: 150000 },
    [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }]
  ), /^Mensal fixo · 08\/2026–10\/2026 · R\$\s1\.500,00\/mês$/);
  assert.match(labels.contractLabel(
    { billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 90000 },
    [{ effectiveFrom: '2024-02-01', effectiveTo: null }]
  ), /^Abono 2 visitas · desde 02\/2024 · R\$\s900,00\/mês$/);
  assert.equal(labels.contractLabel(
    { billingMode: 'HOURLY_FROM_FIRST_VISIT' },
    [{ effectiveFrom: '2026-11-01', effectiveTo: '2026-11-30' }]
  ), 'Por hora · 11/2026');
  // Rates attached to the contract (as the app shell loads them) compose the same label.
  assert.equal(labels.contractLabel(
    { billingMode: 'HOURLY_FROM_FIRST_VISIT', rates: [{ effectiveFrom: '2026-11-01', effectiveTo: '2026-11-30' }] }
  ), 'Por hora · 11/2026');
  // Without any vigência the label falls back to the creation month, as before.
  assert.equal(labels.contractLabel({ contractType: 'FIXED_MONTHLY', createdAt: '2024-01-01' }), 'Mensal fixo · criado em 01/2024');
  assert.equal(labels.contractLabel({ billingMode: 'HOURLY_FROM_FIRST_VISIT' }), 'Por hora · sem vigência');
});

test('contract status is derived from the vigência span (D3)', () => {
  const today = new Date(2026, 11, 29);
  assert.equal(labels.contractStatus({ id: 'a' }, [{ effectiveFrom: '2026-12-01', effectiveTo: null }], today), 'Vigente');
  assert.equal(labels.contractStatus({ id: 'a' }, [{ effectiveFrom: '2026-08-01', effectiveTo: '2026-10-31' }], today), 'Encerrado');
  assert.equal(labels.contractStatus({ id: 'a' }, [{ effectiveFrom: '2026-12-01', effectiveTo: '2026-12-31' }], today), 'Vigente');
  assert.equal(labels.contractStatus({ id: 'a' }, [{ effectiveFrom: '2026-12-01', effectiveTo: '2026-12-29' }], today), 'Vigente');
  assert.equal(labels.contractStatus({ id: 'a' }, [], today), null);
  assert.equal(labels.contractStatus(null, [{ effectiveFrom: '2026-12-01' }], today), null);
});

test('the new-entry wizard lists each contract with the same label as every other view', async () => {
  const [wizard] = await Promise.all([load('packages/web/src/modules/wizards/EntryWizard.jsx')]);
  for (const example of examples) {
    const contract = { ...example, id: 'contract1', clientId: 'client1', includedVisits: 2 };
    const shared = { clients: [{ id: 'client1', name: 'Cliente' }], contracts: [contract], clientId: 'client1', contractId: '', month: '2026-01' };
    const html = render(tree(wizard.default, { shared }));
    assert.ok(html.includes(example.labelFull), `${example.label} label in the wizard: ${html}`);
    assert.ok(!/>([^<]*contract1[^<]*)<\/option>/.test(html), `no contract id in the wizard option text: ${html}`);
  }
});
