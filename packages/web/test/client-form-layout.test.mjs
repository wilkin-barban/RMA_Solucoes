import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';

// H08: the new-client name field measured 106px inside the 18-22rem client master column, so a
// realistic name was unreadable while typing. These guards fail if the sizing rules that fixed it
// are removed or weakened: the forms must stack while their panel is narrow, rebalance only when
// the panel itself is wide enough for a readable name next to the masked CNPJ, and never lose the
// CNPJ floor that keeps the full mask visible (H03).

const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');
const panelSource = fs.readFileSync(new URL('../src/modules/parameters/ClientPanel.jsx', import.meta.url), 'utf8');

const normalize = value => value.replace(/\s+/g, ' ').trim();

/** Flat list of leaf rules, each remembering the at-rules that contain it. */
function parseRules(source) {
  const rules = [];
  const declarations = body => {
    const out = {};
    for (const part of body.split(';')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      out[normalize(part.slice(0, colon))] = normalize(part.slice(colon + 1));
    }
    return out;
  };
  const walk = (text, conditions) => {
    let index = 0;
    while (index < text.length) {
      const open = text.indexOf('{', index);
      if (open === -1) return;
      const prelude = normalize(text.slice(index, open));
      let depth = 1;
      let cursor = open + 1;
      while (cursor < text.length && depth > 0) {
        if (text[cursor] === '{') depth += 1;
        else if (text[cursor] === '}') depth -= 1;
        cursor += 1;
      }
      const body = text.slice(open + 1, cursor - 1);
      if (prelude.startsWith('@')) walk(body, [...conditions, prelude]);
      else rules.push({ selectors: prelude.split(',').map(normalize), declarations: declarations(body), conditions });
      index = cursor;
    }
  };
  walk(source, []);
  return rules;
}

const rules = parseRules(css);
const findRule = (selector, { inContainer = false } = {}) => rules.find(rule => rule.selectors.includes(selector)
  && rule.conditions.some(condition => condition.startsWith('@container')) === inContainer);

/** Split a grid-template-columns value on top-level spaces, keeping minmax()/fit-content() whole. */
function columns(value) {
  const out = [];
  let depth = 0;
  let current = '';
  for (const char of value) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ' ' && depth === 0) {
      if (current) out.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  if (current) out.push(current);
  return out;
}

const remToPx = value => {
  const match = /^([\d.]+)rem$/.exec(value.trim());
  if (!match) throw new Error(`expected a rem length, received "${value}"`);
  return Number(match[1]) * 16;
};

test('the CNPJ floor that keeps the masked placeholder visible is still declared', () => {
  const rule = findRule('.cnpj-field');
  assert.ok(rule, 'styles.css still sizes the masked CNPJ field');
  assert.ok(rule.declarations['min-width'], '.cnpj-field declares a min-width floor');
  assert.ok(remToPx(rule.declarations['min-width']) >= 176, `the CNPJ floor keeps the full mask readable (${rule.declarations['min-width']})`);
});

test('both client forms stack while their panel is narrow', () => {
  const panel = findRule('.client-panel');
  assert.ok(panel, 'the client panel is a named container so the forms can query their own width');
  assert.equal(panel.declarations['container-type'], 'inline-size');

  for (const selector of ['.client-create-form', '.client-edit-form']) {
    const base = findRule(selector);
    assert.ok(base, `${selector} declares its own layout instead of a viewport-only grid`);
    assert.equal(base.declarations.display, 'grid', `${selector} lays its fields out as a grid`);
    assert.deepEqual(columns(base.declarations['grid-template-columns']), ['minmax(0, 1fr)'], `${selector} stacks one field per row by default`);
    assert.ok(Number.parseFloat(base.declarations.gap) > 0, `${selector} keeps a gap between rows`);
  }
});

test('the wide layout cannot squeeze the name below a readable width', () => {
  const cnpjFloor = remToPx(findRule('.cnpj-field').declarations['min-width']);
  const gap = remToPx(findRule('.client-create-form').declarations.gap);
  // The creation action keeps its own width; 96px is the widest measured submit label ("Adicionar").
  const actions = 96;

  for (const selector of ['.client-create-form', '.client-edit-form']) {
    const wide = findRule(selector, { inContainer: true });
    assert.ok(wide, `${selector} rebalances into one row inside a wide container`);
    const condition = wide.conditions.find(name => name.startsWith('@container'));
    const threshold = /min-width:\s*([\d.]+rem)/.exec(condition);
    assert.ok(threshold, `${selector} rebalances on a container width, not on the viewport`);
    const parts = columns(wide.declarations['grid-template-columns']);
    assert.equal(parts[0], 'minmax(0, 1fr)', `${selector} keeps the name in the flexible first column`);
    assert.deepEqual(parts.slice(1), Array(parts.length - 1).fill('auto'), `${selector} sizes the CNPJ and the actions to their own content`);
    assert.ok(parts.length >= 3, `${selector} keeps the CNPJ and the actions beside the name`);

    const available = remToPx(threshold[1]) - cnpjFloor - actions - gap * (parts.length - 1);
    assert.ok(available >= 140, `the ${selector} name column keeps at least 140px when the wide layout starts (${available}px)`);
  }
});

test('the Clients card keeps the edit form inside the width-reporting container and the creation form in its dialog', async () => {
  const load = async path => {
    const output = await build({ entryPoints: [path], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
    const module = { exports: {} };
    new Function('require', 'module', 'exports', output.outputFiles[0].text)(createRequire(import.meta.url), module, module.exports);
    return module.exports.default;
  };
  const ClientPanel = await load('packages/web/src/modules/parameters/ClientPanel.jsx');
  const ClientCreateDialog = await load('packages/web/src/modules/parameters/ClientCreateDialog.jsx');
  const panelMarkup = renderToStaticMarkup(React.createElement(ClientPanel, {
    clients: [{ id: 'c1', name: 'Cliente Existente', cnpj: '11222333000181' }],
    clientId: 'c1',
    editing: { id: 'c1', name: 'Cliente Existente', cnpj: '11222333000181' }
  }));
  const dialogMarkup = renderToStaticMarkup(React.createElement(ClientCreateDialog, {
    name: '', cnpj: '', endereco: '', whatsapp: '',
    onNameChange() {}, onCnpjChange() {}, onEnderecoChange() {}, onWhatsappChange() {}, onCreate() {}, onClose() {}
  }));

  const window = new Window();
  window.document.body.innerHTML = panelMarkup + dialogMarkup;
  const { document } = window;
  const nameInput = document.querySelector('#client-name');
  const cnpjInput = document.querySelector('#client-cnpj');
  assert.ok(nameInput, 'the creation form keeps its name field');
  assert.ok(cnpjInput, 'the creation form keeps its CNPJ field');
  assert.ok(nameInput.closest('form.client-create-form'), 'the creation name field lives in the container-queried form');
  assert.ok(nameInput.closest('.dialog-panel.client-create-dialog'), 'the creation form lives in the modal, outside the narrow master column');
  assert.equal(nameInput.closest('.client-panel'), null, 'the Clients card no longer hosts the creation fields');
  assert.equal(cnpjInput.closest('form'), nameInput.closest('form'), 'name and CNPJ stay in the same creation form');

  assert.match(panelMarkup, /data-support-target="parameters-add-client"[^>]*>Criar cliente/, 'the card offers the create action');
  const editName = document.querySelector('#client-edit-name');
  const editCnpj = document.querySelector('#client-edit-cnpj');
  assert.ok(editName?.closest('form.client-edit-form'), 'the edit name field lives in the container-queried edit form');
  assert.ok(editCnpj?.closest('form.client-edit-form'), 'the edit CNPJ field stays in the same edit form');
  assert.ok(editName.closest('.client-panel'), 'the edit form sits inside the panel that reports its width');

  assert.doesNotMatch(panelSource, /sm:grid-cols-/, 'no viewport-only grid template squeezes the client fields');
  assert.doesNotMatch(panelSource, /grid-cols-\[/, 'no arbitrary grid template overrides the container rule');
});
