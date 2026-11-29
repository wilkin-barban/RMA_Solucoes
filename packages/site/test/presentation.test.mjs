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

test('hero pairs the real photo with a single clay gear and the Figma credential facts', async () => {
  const [hero, css] = await Promise.all([read('src/components/HeroSection.astro'), read('src/styles/global.css')]);
  assert.match(hero, /hero-industrial\.png/);
  assert.match(hero, /<svg[^>]*class="clay-art"[^>]*aria-hidden="true"/);
  const svgBlock = hero.match(/<svg[^>]*class="clay-art"[\s\S]*?<\/svg>/)?.[0] ?? '';
  assert.doesNotMatch(svgBlock, /<text/i);
  assert.match(svgBlock, /clay-part--gear/);
  assert.doesNotMatch(svgBlock, /clay-part--(?:bearing|nut)/);
  assert.match(svgBlock, /clay-gear-grad/);
  assert.match(svgBlock, /<path[^>]*d="M94\.2,98\.0/);
  assert.match(css, /\.clay-art\s*\{[^}]*position:\s*absolute/);
  assert.match(css, /\.clay-art\s*\{[^}]*bottom:\s*-\d+px/);
  assert.match(css, /\.clay-art\s*\{[^}]*left:\s*-\d+px/);
  assert.match(css, /@media\s*\(max-width:\s*820px\)[\s\S]*?\.clay-art\s*\{[^}]*display:\s*none/);
  for (const fact of ['Desde 2015', 'Curitiba e RMC', 'Manutenção e peças', 'Atendimento B2B']) assert.ok(hero.includes(fact), fact);
  assert.doesNotMatch(hero, /tilt-card/);
  assert.doesNotMatch(css, /\.hero-frame\s+img\s*\{[^}]*filter/);
});

test('header and credentials follow the Figma information architecture', async () => {
  const [header, hero] = await Promise.all([read('src/components/SiteHeader.astro'), read('src/components/HeroSection.astro')]);
  for (const label of ['Serviços', 'Equipamentos', 'Atendimento', 'Contato']) assert.match(header, new RegExp(`>${label}</a>`));
  assert.match(header, />Falar no WhatsApp</);
  assert.doesNotMatch(header, />Como funciona</);
  assert.match(header, /aria-controls="primary-nav"/);
  for (const fact of ['Desde 2015', 'Curitiba e RMC', 'Manutenção e peças', 'Atendimento B2B']) assert.ok(hero.includes(fact), fact);
});

test('service cards use three, two and one columns at desktop, tablet and mobile widths', async () => {
  const css = await read('src/styles/global.css');
  assert.match(css, /\.bento-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*1023px\)[\s\S]*?\.bento-grid\s*\{[^}]*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*767px\)[\s\S]*?\.bento-grid\s*\{[^}]*grid-template-columns:\s*1fr/);
  assert.match(css, /\.service--wide\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  const services = await read('src/components/ServiceBento.astro');
  assert.match(services, /index === services\.length - 1 && 'service--wide'/);
});

test('real imagery and interactive contracts remain in the public site', async () => {
  const [hero, services, equipment, contact, assistant, css] = await Promise.all(['HeroSection', 'ServiceBento', 'EquipmentShowcase', 'ContactTriage', 'AssistantLauncher'].map(name => read(`src/components/${name}.astro`)).concat(read('src/styles/global.css')));
  assert.match(hero, /hero-industrial\.png/);
  for (const photo of ['mec-linha.png', 'camara-fria.png', 'eletrica-pneumatica.png']) assert.ok(equipment.includes(photo), photo);
  assert.match(services, /services\.map/);
  assert.match(equipment, /data-gallery-image/);
  assert.match(equipment, /class="equipment-tab"/);
  assert.match(equipment, /data-equipment-link/);
  assert.match(equipment, /machine-chips/);
  assert.doesNotMatch(equipment, /gallery-controls|gallery-preview/);
  assert.match(services, /Falar no WhatsApp/);
  assert.match(contact, /id="contact-triage"/);
  assert.match(assistant, /data-mode="whatsapp-triage"/);
});


test('surface texture and motion belong to the clay-industrial world and respect reduced motion', async () => {
  const [css, hero, services, equipment, script] = await Promise.all([
    read('src/styles/global.css'),
    read('src/components/HeroSection.astro'),
    read('src/components/ServiceBento.astro'),
    read('src/components/EquipmentShowcase.astro'),
    read('src/scripts/site.mjs')
  ]);
  assert.match(css, /radial-gradient\(circle at 1px 1px/);
  assert.match(css, /\.hero::before[^}]*linear-gradient/);
  assert.match(css, /\.section-gear/);
  assert.match(hero, /data-hero/);
  assert.match(services, /data-reveal/);
  assert.match(equipment, /data-gallery/);
  for (const animation of ['title-assemble', 'gear-turn', 'card-in']) assert.match(css, new RegExp(`@keyframes ${animation}`));
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.clay-art[\s\S]*?animation: none !important/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?reveal-ready \[data-reveal\]/);
  assert.doesNotMatch(css, /feTurbulence/i);
  assert.match(script, /querySelectorAll\('\[data-reveal\]'\)/);
  assert.match(script, /is-switching/);
  assert.match(script, /IntersectionObserver/);
});
