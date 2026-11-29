import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('entries do not promise material billing and keep parts as observation text', async () => {
  const [entries, help] = await Promise.all([read('src/modules/Entries.jsx'), read('src/components/HelpDialog.jsx')]);
  assert.doesNotMatch(entries, /Registrar material/);
  assert.doesNotMatch(entries, /materials:\s*form\.materials/);
  assert.match(entries, /editing\?\.materials/);
  assert.match(help, /campo Observação/);
  assert.match(help, /funcionalidade futura/);
  assert.match(help, /valor da visita considera apenas horas e contrato/i);
});
