import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');

test('hero display scale is not overridden at shorter desktop heights', async () => {
  const css = await readFile(path.resolve(root, '../src/styles/global.css'), 'utf8');
  const rules = [...css.matchAll(/\.hero h1\s*\{([^}]*)\}/g)];
  assert.equal(rules.length, 1);
  assert.match(rules[0][1], /font-size:\s*clamp\(3rem,\s*7vw,\s*6\.2rem\)/);
  assert.match(css, /@media\s*\(min-width:\s*821px\)[\s\S]*?\.hero\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1\.65fr\)\s+minmax\(0,\s*1fr\)[^}]*padding-block:\s*2rem/);
});

test('gallery crossfade stays out of layout and tilt honors motion preferences', async () => {
  const css = await readFile(path.resolve(root, '../src/styles/global.css'), 'utf8');
  assert.match(css, /\.equipment-viewer\s*\{[^}]*position:\s*relative/);
  assert.match(css, /\.gallery-previous\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.tilt-card\s*\{[^}]*rotateX\(var\(--rx,\s*0deg\)\)[^}]*rotateY\(var\(--ry,\s*0deg\)\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*?\.tilt-card\s*\{[^}]*transform:\s*none/);
});

test('public site retains real content and the redesigned presentation', async () => {
  const html = await readFile(path.join(root, 'index.html'), 'utf8');
  const notFound = await readFile(path.join(root, '404.html'), 'utf8');
  assert.equal((html.match(/class="service-meta"/g) || []).length, 4);
  assert.equal((html.match(/class="step-number"/g) || []).length, 3);
  assert.equal((html.match(/class="copy-row"/g) || []).length, 3);
  for (const photo of ['hero-industrial.png', 'mec-linha.png', 'camara-fria.png', 'eletrica-pneumatica.png']) assert.ok(html.includes(photo), photo);
  assert.match(html, /class="prism"/);
  assert.match(html, /data-mode="whatsapp-triage"/);
  assert.match(html, /22\.248\.823\/0001-73/);
  assert.match(notFound, /Página não encontrada/);
  const cssFiles = (await readdir(path.join(root, '_astro'))).filter(file => file.endsWith('.css'));
  const css = (await Promise.all(cssFiles.map(file => readFile(path.join(root, '_astro', file), 'utf8')))).join('\n');
  for (const color of ['#101010', '#495764', '#fffdf9', '#403f3f']) assert.ok(css.includes(color), color);
  assert.match(css, /\.site-header\.scrolled/);
  assert.match(css, /kVfqLU/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /box-shadow\s*:/);
  assert.doesNotMatch(css, /mix-blend-mode\s*:\s*multiply/);
});
