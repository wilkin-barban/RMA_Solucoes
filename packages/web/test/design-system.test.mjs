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
  assert.match(styles, /--control-h: 40px/);
  assert.match(styles, /--control-h-compact: 36px/);
  assert.match(styles, /--control-h-icon: 44px/);
  assert.match(styles, /--text-xs: \.8125rem/);
  assert.doesNotMatch(styles, /font-size:\s*\.6\d*rem/, 'no micro type in styles.css');
});
