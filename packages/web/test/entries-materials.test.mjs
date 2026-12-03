import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('entries do not promise material billing and keep parts as observation text', async () => {
  const [entries, help] = await Promise.all([read('src/modules/Entries.jsx'), read('src/components/HelpDialog.jsx')]);
  assert.doesNotMatch(entries, /Registrar material/);
  assert.doesNotMatch(entries, /materials:\s*form\.materials/);
  assert.match(entries, /editing\?\.materials/);
  // Phase 4 made parts a first-class feature with their own cost and photos; the help now
  // explains that the part cost is included in the monthly calculation.
  assert.match(help, /Peças e Materiais/);
  assert.match(help, /custo da peça integra a apuração mensal/i);
});
