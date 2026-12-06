import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

async function renderEvents(actions) {
  const bundle = await build({ stdin: { contents: "export { TrashContents } from './packages/web/src/modules/Trash.jsx';", resolveDir: process.cwd(), loader: 'jsx' }, bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*', 'react-dom', 'react-dom/*'] });
  const module = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);
  const events = actions.map((action, i) => ({ id: String(i), action, entity: 'part', entityId: '12345678-1234', createdAt: '2026-01-01T12:00:00Z' }));
  return renderToStaticMarkup(React.createElement(module.exports.TrashContents, { data: { clients: [], contracts: [] }, events }));
}

test('every part audit action emitted by the backend has a readable label', async () => {
  const source = await readFile(new URL('../../backend/src/routes/parts.js', import.meta.url), 'utf8');
  const actions = [...new Set([...source.matchAll(/\baudit\s*\(\s*db\s*,\s*request\s*,\s*['"](part\.[\w]+)['"]/g)].map(match => match[1]))];
  assert.ok(actions.length >= 5, 'discover the part and photo audit actions');
  const html = await renderEvents(actions);
  for (const action of actions) assert.ok(!html.includes(action), `${action} has no translated label`);
  for (const label of ['Peça criada', 'Peça atualizada', 'Peça excluída', 'Foto adicionada', 'Foto excluída']) assert.ok(html.includes(label), label);
  assert.ok(html.includes('Peça 12345678'), 'entity is translated too');
});

test('unknown audit actions remain readable', async () => {
  const html = await renderEvents(['future.action']);
  assert.ok(html.includes('future.action'));
});
