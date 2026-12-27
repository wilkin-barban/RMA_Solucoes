import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';

// R9-H01/H02/H03/H06: the design system is governed by tokens in @theme, one
// control height per context, button variants with an unmistakable disabled
// state, and a 13px type floor. These assertions keep it that way.
const styles = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const supportCss = await readFile(new URL('../src/modules/support.css', import.meta.url), 'utf8');
const design = await readFile(new URL('../../../DESIGN.md', import.meta.url), 'utf8');

test('DESIGN.md describes Central Noturna, not another product', () => {
  assert.match(design, /Central Noturna/);
  assert.doesNotMatch(design, /Clay\.com|claymation/i);
});

test('raw hex lives only in the @theme token block', async () => {
  const [, afterTheme] = styles.split('@font-face');
  assert.doesNotMatch(afterTheme, /#[0-9a-fA-F]{6}\b/, 'styles.css uses tokens outside @theme');
  assert.doesNotMatch(supportCss, /#[0-9a-fA-F]{6}\b/, 'support.css uses tokens');
  const srcDir = new URL('../src/', import.meta.url);
  const walk = async dir => {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
      if (entry.isDirectory()) out.push(...await walk(url));
      else if (entry.name.endsWith('.jsx')) out.push(url);
    }
    return out;
  };
  for (const file of await walk(srcDir)) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /\[#[0-9a-fA-F]{3,8}\]/, `${file.pathname} has no arbitrary Tailwind colour`);
  }
});

test('button variants exist and disabled is grey for every variant', () => {
  for (const variant of ['.btn-primary', '.btn-secondary', '.btn-danger', '.btn-ghost', '.btn-whatsapp']) {
    assert.ok(styles.includes(variant), `${variant} exists`);
  }
  assert.match(styles, /\.btn:disabled, \.btn-primary:disabled, \.btn-danger:disabled[^{]*\{[^}]*background: var\(--color-disabled-bg\)/);
  assert.doesNotMatch(styles, /\.btn:disabled \{ opacity/);
});

test('one control height per context and a 13px type floor', () => {
  assert.match(styles, /--control-h: 44px/);
  assert.match(styles, /--control-h-compact: 40px/);
  assert.match(styles, /--control-h-icon: 44px/);
  assert.match(styles, /--text-xs: \.8125rem/);
  assert.doesNotMatch(styles, /font-size:\s*\.6\d*rem/, 'no micro type in styles.css');
});

test('module area has a permanent visible scrollbar in every module', async () => {
  const app = await readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
  assert.match(app, /app-shell flex flex-col/);
  assert.match(app, /app-nav flex shrink-0/);
  assert.match(app, /<main className="app-main /);
  assert.match(styles, /\.app-shell \{[^}]*height: 100dvh;[^}]*overflow: hidden;/);
  assert.match(styles, /\.app-main \{[^}]*overflow-y: scroll;[^}]*scrollbar-gutter: stable;/);
  assert.match(styles, /scrollbar-width: auto;/);
  assert.match(styles, /scrollbar-color: var\(--color-muted\) var\(--color-field-deep\);/);
  assert.match(styles, /\.app-main::-webkit-scrollbar,[\s\S]*?width: 14px;\s*height: 14px;/);
  assert.match(styles, /@supports not selector\(::-webkit-scrollbar\)/);
  assert.match(styles, /\.app-main::-webkit-scrollbar-thumb,[\s\S]*?background: var\(--color-muted\);/);
  assert.doesNotMatch(styles + supportCss, /scrollbar-width:\s*none|::-webkit-scrollbar\s*\{[^}]*display:\s*none/);
  assert.match(supportCss, /\.support-transcript::-webkit-scrollbar/);
  assert.match(design, /barra de desplazamiento es parte visible/);
});

test('inline messages are readable panels, never bare coloured text', async () => {
  for (const variant of ['.inline-message--danger', '.inline-message--warn', '.inline-message--success', '.inline-message--info']) {
    assert.ok(styles.includes(variant), `${variant} exists`);
  }
  assert.match(styles, /\.inline-message \{[^}]*font-size: \.875rem;[^}]*line-height: 1\.5;/);
  assert.match(styles, /\.inline-message--danger \{[^}]*background: var\(--color-danger-bg\)/);
  assert.match(design, /Mensajes dentro de la aplicación/);
  const srcDir = new URL('../src/', import.meta.url);
  const walk = async dir => {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const url = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
      if (entry.isDirectory()) out.push(...await walk(url));
      else if (entry.name.endsWith('.jsx')) out.push(url);
    }
    return out;
  };
  let panels = 0;
  for (const file of await walk(srcDir)) {
    const text = await readFile(file, 'utf8');
    assert.doesNotMatch(text, /text-(red|amber|rose|orange)-\d+/, `${file.pathname} has no off-token message colour`);
    for (const line of text.split('\n')) {
      if (line.includes('inline-message')) panels += 1;
      if (/<p role="(alert|status)">/.test(line)) assert.fail(`${file.pathname}: bare message without panel class: ${line.trim()}`);
    }
  }
  assert.ok(panels >= 50, `inline-message used across modules (${panels})`);
});

test('the 13px floor also binds <small>, which the UA stylesheet shrinks', () => {
  // R1 (verificación 27/12/2026): without a global rule the browser renders
  // <small> at smaller than its parent — 10.4px measured live under a 13px
  // parent. The computed sizes are measured in a real browser by
  // e2e/responsive-small-floor.spec.mjs; this keeps the rule from vanishing.
  assert.match(styles, /\nsmall \{ font-size: var\(--text-xs\); \}/);
});
