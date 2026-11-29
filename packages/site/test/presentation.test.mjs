import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const site = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => readFile(path.join(site, file), 'utf8');

test('public design uses a warm canvas, saturated cards and accessible controls', async () => {
  const css = await read('src/styles/global.css');
  for (const color of ['#fffaf0', '#faf5e8', '#ff4d8b', '#1a3a3a', '#b8a4ed', '#ffb084', '#e8b94a']) assert.ok(css.includes(color), color);
  assert.match(css, /\.service:nth-child\(2\)/);
  assert.match(css, /border-radius:\s*24px/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.doesNotMatch(css, /@import|fonts\.googleapis/);
});

test('hero pairs real photo with a deliberate clay-style machined parts still-life', async () => {
  const [hero, css] = await Promise.all([read('src/components/HeroSection.astro'), read('src/styles/global.css')]);
  assert.match(hero, /hero-industrial\.png/);
  assert.match(hero, /<svg[^>]*class="clay-art"[^>]*aria-hidden="true"/);
  const svgBlock = hero.match(/<svg[^>]*class="clay-art"[\s\S]*?<\/svg>/)?.[0] ?? '';
  assert.doesNotMatch(svgBlock, /<text/i);
  for (const part of ['clay-part--gear', 'clay-part--bearing', 'clay-part--nut']) {
    assert.ok(svgBlock.includes(part), `must include ${part}`);
  }
  // Sharp geometric silhouettes: gear path, bearing ellipses/balls, hexagonal polygon
  assert.match(svgBlock, /<polygon[^>]*points="/);
  assert.match(svgBlock, /clay-ball-grad/);
  // CSS placement: lower-left area overlap, no overlap with technician or badge
  assert.match(css, /\.clay-art\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.clay-art\s*\{[^}]*bottom:\s*-\d+px/);
  assert.match(css, /\.clay-art\s*\{[^}]*left:\s*-\d+px/);
  assert.match(css, /@media\s*\(max-width:\s*820px\)[\s\S]*?\.clay-art\s*\{[^}]*width:\s*\d+px/);
  // Real photo colors preserved
  assert.doesNotMatch(css, /\.hero-frame\s+img\s*\{[^}]*filter/);
});

test('service cards use three, two and one columns at desktop, tablet and mobile widths', async () => {
  const css = await read('src/styles/global.css');
  assert.match(css, /\.bento-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*1023px\)\s*\{\s*\.bento-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*767px\)\s*\{\s*\.bento-grid\s*\{[^}]*grid-template-columns:\s*1fr/);
});

test('real imagery and interactive contracts remain in the public site', async () => {
  const [hero, services, equipment, contact, assistant, css] = await Promise.all(['HeroSection', 'ServiceBento', 'EquipmentShowcase', 'ContactTriage', 'AssistantLauncher'].map(name => read(`src/components/${name}.astro`)).concat(read('src/styles/global.css')));
  assert.match(hero, /hero-industrial\.png/);
  for (const photo of ['mec-linha.png', 'camara-fria.png', 'eletrica-pneumatica.png']) assert.ok(equipment.includes(photo), photo);
  assert.match(services, /services\.map/);
  assert.match(equipment, /data-gallery-image/);
  assert.match(contact, /id="contact-triage"/);
  assert.match(assistant, /data-mode="whatsapp-triage"/);
  assert.match(css, /\.gallery-previous\s*\{[^}]*position:\s*absolute/);
});
