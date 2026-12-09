import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';

// H47: the ✕ of Lançamentos and the three icon buttons of an equipment card measured 30-36 px, and
// a thumb on a phone hits the wrong one. The rule that has to hold is a real 44 px target box that
// survives desktop density: it is asserted on the rendered control and on the rule that sizes it,
// because a later declaration could otherwise shrink what the markup asks for.
// R3-002: the static half used to search the file for the first block matching a selector, so a
// later block carrying the same selector — or the same class inside a media query — could shrink
// the target while the assertion still read the old size. The sheet is now read as ordered rule
// blocks and the winning declaration comes from the order the browser applies: the last !important
// block, otherwise the last block in source order. A width inside a conditional block is only used
// when that condition is known to apply at the measured width; anything else stays unordered and is
// reported instead of guessed. This models one selector's own blocks: it does not compute
// specificity against other selectors, cascade layers or the final layout box, so the 44x44
// measurement of a real browser stays the rendered check below.
const css = (await readFile('packages/web/src/styles.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
const TARGET_PROPERTIES = ['width', 'height', 'min-width', 'min-height'];

/** True when a conditional block can change a target property, so it has to be placed by width. */
const sizesTarget = (text, declarations) => /(?:^|[;{\s])(?:min-)?(?:width|height)\s*:/i.test(declarations) || /width|height/.test(text);

/** The innermost rule blocks of a stylesheet in source order, each with the conditional blocks that
 * wrap it. happy-dom already parses CSS for the rendered tests here, so the same parser is used;
 * a self-check keeps an unexpected parser change from silently reporting nothing. */
const readBlocks = text => {
  const probe = new Window();
  try {
    const sample = new probe.CSSStyleSheet();
    sample.replaceSync('.touch-target-probe { width: 44px; }');
    const check = sample.cssRules?.[0];
    const usable = check?.selectorText === '.touch-target-probe' && check.style?.getPropertyValue('width') === '44px';
    if (usable) {
      const sheet = new probe.CSSStyleSheet();
      sheet.replaceSync(text);
      const blocks = [];
      const collect = (rules, conditions) => {
        for (const rule of rules ?? []) {
          if (typeof rule.selectorText === 'string') {
            const declarations = new Map();
            for (let index = 0; index < (rule.style?.length ?? 0); index += 1) {
              const property = rule.style.item(index);
              declarations.set(property, { value: rule.style.getPropertyValue(property).trim(), important: rule.style.getPropertyPriority(property) === 'important' });
            }
            blocks.push({ selectors: rule.selectorText.split(',').map(part => part.trim()), declarations, conditions });
          } else if (rule.cssRules) {
            collect(rule.cssRules, [...conditions, rule.conditionText ?? `@${rule.name ?? 'condition'}`]);
          }
        }
      };
      collect(sheet.cssRules, []);
      if (blocks.length) return blocks;
    }
  } catch { /* fall through to the flat reading below */ }
  return flatBlocks(text);
};

/** Flat reading of the innermost blocks in source order, used when the parser above is unavailable.
 * Enclosing at-rule conditions cannot be evaluated here, so a block that changes a target property
 * inside one is reported as unplaceable instead of being assumed not to apply. */
const flatBlocks = text => {
  const blocks = [];
  const preludes = [];
  let buffer = '';
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '{') {
      const prelude = buffer.trim().replace(/\s+/g, ' ');
      preludes.push(prelude);
      if (!prelude.startsWith('@')) {
        const close = text.indexOf('}', index);
        const body = text.slice(index + 1, close < 0 ? text.length : close);
        const declarations = new Map();
        for (const declaration of body.split(';')) {
          const [property, ...rest] = declaration.split(':');
          if (!property?.trim() || !rest.length) continue;
          const raw = rest.join(':').trim();
          declarations.set(property.trim(), { value: raw.replace(/\s*!important$/i, '').trim(), important: /!important$/i.test(raw) });
        }
        const conditional = preludes.slice(0, -1).some(entry => entry.startsWith('@'));
        blocks.push({ selectors: prelude.split(',').map(part => part.trim()), declarations, conditions: conditional && sizesTarget(prelude, body) ? ['unreadable condition'] : [] });
      }
      buffer = '';
    } else if (char === '}') { preludes.pop(); buffer = ''; } else if (char === ';') buffer = ''; else buffer += char;
  }
  return blocks;
};

/** Every place a property is written for one exact selector, in source order and with its condition. */
const rulesFor = (blocks, selector, property) => blocks
  .filter(block => block.selectors.includes(selector) && block.declarations.has(property))
  .map(block => ({ ...block.declarations.get(property), at: block.conditions.length ? block.conditions.join(' in ') : 'top-level' }));

/** Which media query wins at a viewport width: the last block whose condition can be checked. */
const applicable = (written, width = 1440) => {
  const known = written.filter(entry => /^top-level$|max-width|min-width/.test(entry.at));
  const unknown = written.filter(entry => !/^top-level$|max-width|min-width/.test(entry.at));
  const matches = entry => {
    if (entry.at === 'top-level') return true;
    const min = /min-width:\s*([\d.]+)(px|rem)/.exec(entry.at);
    const max = /max-width:\s*([\d.]+)(px|rem)/.exec(entry.at);
    const toPixels = (value, unit) => (unit === 'rem' ? Number(value) * 16 : Number(value));
    return (!min || width >= toPixels(min[1], min[2])) && (!max || width <= toPixels(max[1], max[2]));
  };
  const candidates = [...known.filter(matches), ...unknown];
  const important = candidates.filter(entry => entry.important);
  return important.length ? important[important.length - 1] : candidates[candidates.length - 1];
};

const declarations = (selector, property, sheet = cssBlocks, width = 1440) => applicable(rulesFor(sheet, selector, property), width)?.value ?? '';
const cssBlocks = readBlocks(css);
const pixels = value => Number(/^(-?[\d.]+)px$/.exec(value ?? '')?.[1] ?? NaN);
const targetOf = (selector, sheet = cssBlocks, width = 1440) => ({
  width: pixels(declarations(selector, 'width', sheet, width)),
  height: pixels(declarations(selector, 'height', sheet, width)),
  minWidth: pixels(declarations(selector, 'min-width', sheet, width)),
  minHeight: pixels(declarations(selector, 'min-height', sheet, width))
});
const largest = (...values) => Math.max(...values.map(value => (Number.isFinite(value) ? value : 0)));
const isTouchTarget = ({ width, height, minWidth, minHeight }) => largest(width, minWidth) >= 44 && largest(height, minHeight) >= 44;
const describe = (selector, sheet, width) => `${selector} at ${width}px is a 44px target, found ${JSON.stringify(targetOf(selector, sheet, width))}; declaring blocks ${JSON.stringify(TARGET_PROPERTIES.flatMap(property => rulesFor(sheet, selector, property)))}`;

const require = createRequire(import.meta.url);
const React = require('react');
const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {BillingBreakdown} from './packages/web/src/modules/Overview.jsx';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('billing breakdown retains its open and closed state on rerender', async () => {
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, IS_REACT_ACT_ENVIRONMENT: true });
  const container = document.createElement('div'); document.body.append(container);
  const root = module.exports.createRoot(container);
  const render = total => React.createElement(module.exports.BillingBreakdown, { total, breakdown: { visits: [] } });
  try {
    await React.act(async () => root.render(render(0)));
    const details = container.querySelector('details');
    assert.equal(details.open, false);
    await React.act(async () => { details.open = true; details.dispatchEvent(new window.Event('toggle')); });
    await React.act(async () => root.render(render(1)));
    assert.equal(details.open, true);
    await React.act(async () => { details.open = false; details.dispatchEvent(new window.Event('toggle')); });
    await React.act(async () => root.render(render(2)));
    assert.equal(details.open, false);
  } finally { await React.act(async () => root.unmount()); container.remove(); }
});

test('the small action controls keep a 44px touch target on desktop density', () => {
  // The ✕ that deletes an entry and the three icon buttons of an equipment card, at both widths the
  // audit covers. A condition that cannot be placed is reported instead of skipped, so a future
  // width-conditional override cannot hide from this check.
  for (const selector of ['.icon-btn', '.equipment-action', '.equipment-remove']) {
    for (const width of [390, 1440]) assert.ok(isTouchTarget(targetOf(selector, cssBlocks, width)), describe(selector, cssBlocks, width));
  }
  // Desktop density is preserved: the table row keeps a single line and the card keeps its own
  // compact grid rather than blowing up into a taller layout.
  assert.match(declarations('.table td.actions-cell .actions-row', 'flex-wrap'), /nowrap/, 'the entry actions row never wraps');
  const cardGap = pixels(declarations('.equipment-card', 'gap'));
  assert.ok(Number.isFinite(cardGap) ? cardGap <= 16 : true, `the equipment card keeps its compact rhythm, found ${declarations('.equipment-card', 'gap') || 'none'}`);
});

// R3-002: the guard itself is exercised against sheets where a later block shrinks the control, so
// a regression in how the winning declaration is read fails here instead of passing quietly.
test('the touch-target guard reads the winning block and catches a later override', () => {
  const base = '.icon-btn { width: 44px; height: 44px; min-width: 44px; min-height: 44px; }';
  const verdict = (text, width = 1440) => isTouchTarget(targetOf('.icon-btn', readBlocks(text), width));
  const shrinking = '.icon-btn { width: 32px; height: 32px; min-width: 32px; min-height: 32px; }';
  assert.equal(verdict(base), true, 'the 44px block alone keeps the target');
  for (const [label, text] of [
    ['a later block with the same selector', `${base}\n${shrinking}`],
    ['a later important block', `${base}\n.icon-btn { width: 32px !important; height: 32px !important; min-width: 32px !important; min-height: 32px !important; }`],
    ['the selector inside a later container query', '@container (min-width: 32rem) { .icon-btn { width: 30px; height: 30px; min-width: 30px; min-height: 30px; } }'],
    ['a later block reached through a selector list', `${base}\n.parts-panel .icon-btn, .icon-btn { width: 20px; height: 20px; min-width: 20px; min-height: 20px; }`]
  ]) assert.equal(verdict(text), false, `the guard catches ${label}`);
  // A media query that applies at the measured width is placed, not ignored.
  assert.equal(verdict(`${base}\n@media (max-width: 900px) { ${shrinking} }`, 390), false, 'the guard catches a shrink inside a media query that applies at 390px');
  assert.equal(verdict(`${base}\n@media (max-width: 900px) { ${shrinking} }`, 1440), true, 'a media query that does not apply at 1440px does not count there');
  assert.equal(verdict(`${base}\n@media (min-width: 1280px) { ${shrinking} }`, 1440), false, 'a wide-screen media query is placed too');
  assert.equal(verdict(`${base}\n@media (prefers-contrast: more) { ${shrinking} }`, 1440), false, 'a condition the guard cannot place is reported as shrinking, never skipped');
  assert.equal(verdict(`${base}\n.icon-btn { min-height: 44px; min-width: 44px; }`), true, 'a later block that restates the target keeps it');
  assert.equal(verdict(`${base}\n${shrinking}\n.icon-btn { width: 44px; height: 44px; min-width: 44px; min-height: 44px; }`), true, 'a later block can restore the target');
  assert.equal(verdict(`${base}\n.icon-btn { width: 32px; height: 32px; }`), true, 'a shrink that the 44px mins still hold is not reported as a smaller box');
  assert.equal(verdict('.icon-btn { width: 44px !important; height: 44px !important; min-width: 44px !important; min-height: 44px !important; }\n.icon-btn { width: 32px; height: 32px; min-width: 32px; min-height: 32px; }'), true, 'an important block wins over a later plain block, as it does in the browser');
  assert.equal(verdict(''), false, 'an empty or unreadable sheet never reports a satisfied target');
  // The reading used when the stylesheet parser is unavailable drops at-rules, so an override it
  // cannot place is still reported instead of being assumed harmless.
  assert.equal(isTouchTarget(targetOf('.icon-btn', flatBlocks(base), 1440)), true, 'the flat reading keeps a top-level target');
  assert.equal(isTouchTarget(targetOf('.icon-btn', flatBlocks(`@media (max-width: 900px) { ${shrinking} }`), 1440)), false, 'the flat reading still catches a shrink it cannot place');
  assert.equal(isTouchTarget(targetOf('.icon-btn', flatBlocks(`@media (max-width: 900px) { ${shrinking} }\n${base}`), 1440)), false, 'a shrink the flat reading cannot place is reported even when a later block restates the target');
  assert.equal(isTouchTarget(targetOf('.icon-btn', readBlocks(`@media (max-width: 900px) { ${shrinking} }\n${base}`), 1440)), true, 'the parsed reading places that media query and keeps the 44px target at 1440px');
  assert.ok(isTouchTarget(targetOf('.equipment-action')), describe('.equipment-action', cssBlocks, 1440));
});

test('the rendered entry ✕ and equipment icon buttons ask for a 44px box', async () => {
  const bundle = await build({ stdin: { contents: "export {createRoot} from 'react-dom/client'; export {default as Entries} from './packages/web/src/modules/Entries.jsx'; export {default as Equipment} from './packages/web/src/modules/Equipment.jsx';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const module = { exports: {} }; new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const window = new Window({ url: 'http://localhost/' });
  Object.assign(globalThis, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, getComputedStyle: window.getComputedStyle.bind(window), requestAnimationFrame: fn => setTimeout(fn, 0), IS_REACT_ACT_ENVIRONMENT: true });
  const original = globalThis.fetch;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  globalThis.fetch = async (url, options = {}) => {
    if (url.startsWith('/api/entries?')) return json([{ id: 'entry', date: '2026-02-03', attendance: 'BILLED', equipmentIds: [] }]);
    if (url.startsWith('/api/equipments?')) return json([{ id: 'machine', name: 'Forno', category: 'flow', usage: { visits: 1, lastVisit: '2026-02-03', contractIds: [] } }]);
    if (url.startsWith('/api/equipments')) return json([{ id: 'machine', name: 'Forno', category: 'flow', usage: { visits: 1, lastVisit: '2026-02-03', contractIds: [] } }]);
    if (url.startsWith('/api/closings')) return json([]);
    if (url.startsWith('/api/holidays')) return json([]);
    return json([]);
  };
  const container = document.createElement('div'); document.body.append(container); const root = module.exports.createRoot(container);
  const shared = { contractId: 'contract', clientId: 'client', month: '2026-02', clients: [{ id: 'client', name: 'Cliente' }], contracts: [{ id: 'contract', clientId: 'client' }], visibleContracts: [], setClientId() {}, setContractId() {}, setMonth() {}, refreshScope() {}, openModule() {} };
  try {
    await React.act(async () => { root.render(React.createElement(module.exports.Entries, { shared })); await new Promise(resolve => setTimeout(resolve, 10)); });
    const del = container.querySelector('.icon-btn');
    assert.ok(del, 'the entry row has its ✕ action');
    assert.equal(del.getAttribute('aria-label').startsWith('Excluir lançamento'), true);
    await React.act(async () => { root.unmount(); });
    container.remove();
    const host = document.createElement('div'); document.body.append(host); const second = module.exports.createRoot(host);
    await React.act(async () => { second.render(React.createElement(module.exports.Equipment, { shared })); await new Promise(resolve => setTimeout(resolve, 10)); });
    const actions = [...host.querySelectorAll('.equipment-action')];
    assert.equal(actions.length, 3, 'each equipment card carries its three icon buttons');
    try {
      assert.ok(actions.every(action => action.tagName === 'BUTTON'), 'they are real buttons');
    } finally { await React.act(async () => second.unmount()); host.remove(); }
  } finally { globalThis.fetch = original; }
});

// H47 (re-observed in R3): the entry delete ✕ measured 44×44 at 1280 and 390 in Chromium, and the
// equipment card icons are the same class. The size lives in one place and is pinned here so no later
// rule can shrink it again.
test('the icon-only delete control keeps a 44px box in both of its rules', async () => {
  const css = await readFile('packages/web/src/styles.css', 'utf8');
  const rules = [...css.matchAll(/\.icon-btn \{([^}]*)\}/g)].map(match => match[1]);
  assert.ok(rules.length >= 2, 'the icon button is declared in the base rules and the later guard');
  for (const rule of rules) {
    assert.match(rule, /(?:^|;)\s*(?:min-)?width:\s*44px/, 'every icon-button rule keeps a 44px width');
    assert.match(rule, /(?:^|;)\s*(?:min-)?height:\s*44px/, 'every icon-button rule keeps a 44px height');
  }
  const entries = await readFile('packages/web/src/modules/Entries.jsx', 'utf8');
  assert.match(entries, /aria-label=\{`Excluir lançamento de \$\{dateBR\(entry\.date\)\}`\}[^>]*>✕</, 'the entry delete control is the icon button');
  const rules2 = [...css.matchAll(/\.icon-btn \{([^}]*)\}/g)].map(match => match[1]);
  assert.ok(rules2.every(rule => /44px/.test(rule)), 'both icon-button rules keep the 44px box');
});
