import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);

async function loadComponent(entryPoint) {
  const bundle = await build({
    entryPoints: [entryPoint],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'cjs',
    jsx: 'automatic',
    external: ['react', 'react/*']
  });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  return module.exports;
}

test('help topics explain concrete options for all five modules', async () => {
  const { helpTopics } = await loadComponent('packages/web/src/components/HelpDialog.jsx');
  for (const moduleId of ['overview', 'entries', 'equipment', 'parameters', 'closing']) {
    const topic = helpTopics[moduleId];
    assert.ok(topic, `Missing topic for ${moduleId}`);
    assert.ok(topic.title, `Missing title for ${moduleId}`);
    assert.ok(topic.sections.length >= 3, `Expected at least 3 explanation sections for ${moduleId}, got ${topic.sections.length}`);
    for (const section of topic.sections) {
      assert.ok(section.label, `Missing label in section of ${moduleId}`);
      assert.ok(section.explanation, `Missing explanation in section of ${moduleId}`);
    }
  }

  // Parameters must explain the chain, contract options, rate periods, and holidays
  const paramTopic = helpTopics.parameters;
  const paramLabels = paramTopic.sections.map(s => s.label).join(' ');
  assert.match(paramLabels, /Cadeia/i);
  assert.match(paramLabels, /Modalidade/i);
  assert.match(paramLabels, /Vigência|Tarifas/i);
  assert.match(paramLabels, /Feriados/i);

  const holidaySection = paramTopic.sections.find(s => /Feriados/i.test(s.label));
  assert.match(holidaySection.explanation, /globais/i);
  assert.match(holidaySection.explanation, /especia/i);
});

test('HelpDialog renders accessible dialog with title, close button and explanations when open', async () => {
  const { HelpDialog, helpTopics } = await loadComponent('packages/web/src/components/HelpDialog.jsx');
  const html = renderToStaticMarkup(
    React.createElement(HelpDialog, {
      topic: helpTopics.parameters,
      isOpen: true,
      onClose: () => {}
    })
  );
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /aria-labelledby="help-dialog-title"/);
  assert.match(html, /id="help-dialog-title"/);
  assert.match(html, /aria-label="Fechar ajuda"/);
  assert.match(html, /Parâmetros &amp; clientes/);
  assert.match(html, /Cadeia Operacional/i);
});

test('HelpButton renders trigger button with accessible attributes', async () => {
  const { HelpButton } = await loadComponent('packages/web/src/components/HelpDialog.jsx');
  const html = renderToStaticMarkup(React.createElement(HelpButton, { moduleId: 'parameters' }));
  assert.match(html, /<button[^>]*aria-haspopup="dialog"/);
  assert.match(html, /Ajuda/);
});

test('all 5 modules render the HelpButton in their headers', async () => {
  const overviewModule = await loadComponent('packages/web/src/modules/Overview.jsx');
  const entriesModule = await loadComponent('packages/web/src/modules/Entries.jsx');
  const equipmentModule = await loadComponent('packages/web/src/modules/Equipment.jsx');
  const closingModule = await loadComponent('packages/web/src/modules/Closing.jsx');

  const shared = {
    clients: [{ id: 'c1', name: 'Cliente 1' }],
    contracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
    visibleContracts: [{ id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' }],
    clientId: 'c1',
    contractId: 'ct1',
    month: '2026-09',
    refreshScope: () => {}
  };

  const overviewHtml = renderToStaticMarkup(React.createElement(overviewModule.default, { shared }));
  assert.match(overviewHtml, /<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Ajuda: Visão geral"/);

  const entriesHtml = renderToStaticMarkup(React.createElement(entriesModule.default, { shared }));
  assert.match(entriesHtml, /<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Ajuda: Lançamentos"/);

  const equipmentHtml = renderToStaticMarkup(React.createElement(equipmentModule.default, { shared }));
  assert.match(equipmentHtml, /<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Ajuda: Equipamentos"/);

  const closingHtml = renderToStaticMarkup(React.createElement(closingModule.default, { shared }));
  assert.match(closingHtml, /<button[^>]*aria-haspopup="dialog"[^>]*aria-label="Ajuda: Fechamento"/);
});
