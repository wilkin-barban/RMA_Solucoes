import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const bundle = await build({ entryPoints: ['packages/web/src/components/PaymentForm.jsx'], bundle: true, write: false, platform: 'node', format: 'cjs', jsx: 'automatic', external: ['react', 'react/*'] });
const module = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, module, module.exports);

test('the PIX reference label never duplicates the prefix (Santa Clara)', () => {
  const { pixReferenceLabel } = module.exports;
  assert.equal(pixReferenceLabel('PIX20260801'), 'PIX20260801', 'a reference typed with its prefix is kept as-is');
  assert.equal(pixReferenceLabel('pix20260801'), 'pix20260801');
  assert.equal(pixReferenceLabel('20260801'), 'PIX 20260801', 'a bare reference gains the prefix');
  assert.equal(pixReferenceLabel('  ABC123  '), 'PIX ABC123');
  assert.equal(pixReferenceLabel(''), null);
  assert.equal(pixReferenceLabel(null), null);
  assert.equal(pixReferenceLabel(undefined), null);
});
