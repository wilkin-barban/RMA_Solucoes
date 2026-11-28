import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
test('built site exposes the revised service, steps and contact structure', async () => {
  const html = await readFile(path.join(root,'index.html'),'utf8');
  assert.equal((html.match(/class="service-meta"/g) || []).length, 4);
  assert.equal((html.match(/class="step-number"/g) || []).length, 3);
  assert.equal((html.match(/class="copy-row"/g) || []).length, 3);
  const cssFiles = (await readdir(path.join(root,'_astro'))).filter(file => file.endsWith('.css'));
  const css = (await Promise.all(cssFiles.map(file => readFile(path.join(root,'_astro',file),'utf8')))).join('\n');
  assert.match(css, /\.site-header\.scrolled/);
  assert.match(css, /\.chat-head small\s*\{[^}]*color\s*:\s*#cbd5e1/i);
  assert.match(css, /mix-blend-mode\s*:\s*multiply/);
});
