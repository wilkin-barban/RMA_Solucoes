import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

test('app header shows the brand icon instead of the monogram', () => {
  assert.match(app, /favicon-192\.png/);
  assert.match(app, /aria-hidden="true"/);
  assert.doesNotMatch(app, /BrandMark/);
});
