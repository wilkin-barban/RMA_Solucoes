import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
const read = file => readFile(path.join(root, file), 'utf8');

test('static output contains required pages and assets', async () => {
  for (const file of ['index.html','404.html','favicon.png','apple-touch-icon.png','og-image.png','images/hero-industrial.png','robots.txt','sitemap.xml','fonts/ibm-plex-sans-latin.woff2','fonts/InterVariable.woff2']) await access(path.join(root,file));
  assert.ok((await readdir(path.join(root,'fonts'))).some(file => file.endsWith('.woff2')));
});

test('home has verified metadata, content and working local references', async () => {
  const html = await read('index.html');
  assert.match(html, /<html lang="pt-BR"/);
  assert.match(html, /"@type":"LocalBusiness"/);
  assert.match(html, /22\.248\.823\/0001-73/);
  assert.match(html, /9096270876/);
  assert.match(html, /data-mode="whatsapp-triage"/);
  assert.doesNotMatch(html, /protótipo/i);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'IDs must be unique');
  for (const match of html.matchAll(/\b(?:href|src)="([^"]+)"/g)) {
    const ref = match[1].replaceAll('&amp;','&');
    if (ref.startsWith('/#')) assert.ok(ids.includes(ref.slice(2)), `missing anchor ${ref}`);
    else if (ref.startsWith('#')) assert.ok(ids.includes(ref.slice(1)), `missing anchor ${ref}`);
    else if (ref.startsWith('/') && ref !== '/') await access(path.join(root, decodeURIComponent(ref.slice(1).split('?')[0])));
  }
  const css = await Promise.all((await readdir(path.join(root,'_astro'))).filter(file => file.endsWith('.css')).map(file => read(`_astro/${file}`)));
  assert.ok(css.some(text => /\.site-header\s*\{[^}]*position\s*:\s*sticky/.test(text)), 'header must be sticky');
});

test('404 provides home and WhatsApp navigation', async () => {
  const html = await read('404.html');
  assert.match(html, /Página não encontrada/);
  assert.match(html, /href="\/"/);
  assert.match(html, /https:\/\/wa\.me\/5541997760585/);
  assert.doesNotMatch(html, /protótipo/i);
});
