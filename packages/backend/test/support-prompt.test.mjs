import test from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/db.js';
import { PROMPT_HISTORY_MAX, restorePrompt, savePrompt, scanPromptContent } from '../src/services/support-prompt.js';

function prepare() {
  const db = openDatabase(':memory:');
  db.exec('CREATE TABLE support_prompt (id INTEGER PRIMARY KEY CHECK(id=1), content TEXT NOT NULL, version INTEGER NOT NULL, updated_at TEXT NOT NULL)');
  db.exec('CREATE TABLE support_prompt_history (version INTEGER PRIMARY KEY, content TEXT NOT NULL, updated_at TEXT NOT NULL)');
  return db;
}

test('saving archives the active version and activating it is one transaction', () => {
  const db = prepare();
  try {
    assert.equal(savePrompt(db, 'PRIMEIRA VERSÃO DO PROJETO', '2026-12-01T00:00:00.000Z').version, 1);
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history').all(), []);
    assert.equal(savePrompt(db, 'SEGUNDA VERSÃO DO PROJETO', '2026-12-02T00:00:00.000Z').version, 2);
    assert.deepEqual(db.prepare('SELECT version,content FROM support_prompt_history').all(), [{ version: 1, content: 'PRIMEIRA VERSÃO DO PROJETO' }]);
  } finally { db.close(); }
});

test('a failed write leaves neither the history nor the active version half saved', () => {
  const db = prepare();
  try {
    savePrompt(db, 'PRIMEIRA VERSÃO DO PROJETO', '2026-12-01T00:00:00.000Z');
    db.exec("CREATE TRIGGER block_history BEFORE INSERT ON support_prompt_history BEGIN SELECT RAISE(ABORT,'bloqueio sintético'); END");
    assert.throws(() => savePrompt(db, 'SEGUNDA VERSÃO DO PROJETO', '2026-12-02T00:00:00.000Z'), /bloqueio sintético/);
    assert.equal(db.prepare('SELECT content FROM support_prompt WHERE id=1').get().content, 'PRIMEIRA VERSÃO DO PROJETO', 'a ativa não mudou');
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history').all(), [], 'o historial não ficou a meio');
    db.exec('DROP TRIGGER block_history');
    assert.equal(restorePrompt(db, 1, '2026-12-03T00:00:00.000Z'), null, 'versão inexistente não altera nada');
    savePrompt(db, 'SEGUNDA VERSÃO DO PROJETO', '2026-12-04T00:00:00.000Z');
    const restored = restorePrompt(db, 1, '2026-12-05T00:00:00.000Z');
    assert.equal(restored.content, 'PRIMEIRA VERSÃO DO PROJETO');
    assert.equal(restored.version, 3, 'restaurar cria versão nova');
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history ORDER BY version').all(), [{ version: 1 }, { version: 2 }], 'o historial conserva tudo');
  } finally { db.close(); }
});

// The archive INSERT runs before the activation. Aborting the activation proves the
// already written archive is rolled back, which the first-INSERT test cannot show.
test('a failure while activating rolls back an archive that was already written', () => {
  const db = prepare();
  try {
    savePrompt(db, 'PRIMEIRA VERSÃO DO PROJETO', '2026-12-01T00:00:00.000Z');
    db.exec("CREATE TRIGGER block_activation BEFORE UPDATE ON support_prompt BEGIN SELECT RAISE(ABORT,'ativação bloqueada'); END");
    assert.throws(() => savePrompt(db, 'SEGUNDA VERSÃO DO PROJETO', '2026-12-02T00:00:00.000Z'), /ativação bloqueada/);
    assert.deepEqual(db.prepare('SELECT version,content FROM support_prompt WHERE id=1').get(), { version: 1, content: 'PRIMEIRA VERSÃO DO PROJETO' }, 'a ativa voltou ao estado anterior');
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history').all(), [], 'o arquivo já escrito foi revertido');
  } finally { db.close(); }
});

test('restoring also rolls back the archive when the activation fails', () => {
  const db = prepare();
  try {
    savePrompt(db, 'PRIMEIRA VERSÃO DO PROJETO', '2026-12-01T00:00:00.000Z');
    savePrompt(db, 'SEGUNDA VERSÃO DO PROJETO', '2026-12-02T00:00:00.000Z');
    const before = db.prepare('SELECT version,content FROM support_prompt WHERE id=1').get();
    db.exec("CREATE TRIGGER block_activation BEFORE UPDATE ON support_prompt BEGIN SELECT RAISE(ABORT,'ativação bloqueada'); END");
    assert.throws(() => restorePrompt(db, 1, '2026-12-03T00:00:00.000Z'), /ativação bloqueada/);
    assert.deepEqual(db.prepare('SELECT version,content FROM support_prompt WHERE id=1').get(), before, 'restaurar falhado não muda a ativa');
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history ORDER BY version').all(), [{ version: 1 }], 'o historial fica como estava');
  } finally { db.close(); }
});

// Negative control on an isolated copy: the same two statements without a transaction
// leave the archive written while the active version is still the old one, so the tests
// above really fail when the transaction disappears.
test('the same write without a transaction leaves a half state', () => {
  const db = prepare();
  const untransacted = (content, now) => {
    const previous = db.prepare('SELECT content,version FROM support_prompt WHERE id=1').get();
    const version = (previous?.version ?? 0) + 1;
    if (previous) db.prepare('INSERT INTO support_prompt_history VALUES (?,?,?) ON CONFLICT(version) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at').run(previous.version, previous.content, now);
    db.prepare('INSERT INTO support_prompt VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,version=excluded.version,updated_at=excluded.updated_at').run(content, version, now);
  };
  try {
    untransacted('PRIMEIRA VERSÃO DO PROJETO', '2026-12-01T00:00:00.000Z');
    db.exec("CREATE TRIGGER block_activation BEFORE UPDATE ON support_prompt BEGIN SELECT RAISE(ABORT,'ativação bloqueada'); END");
    assert.throws(() => untransacted('SEGUNDA VERSÃO DO PROJETO', '2026-12-02T00:00:00.000Z'), /ativação bloqueada/);
    assert.deepEqual(db.prepare('SELECT version FROM support_prompt_history').all(), [{ version: 1 }], 'sem transação o arquivo fica a meio');
    assert.equal(db.prepare('SELECT content FROM support_prompt WHERE id=1').get().content, 'PRIMEIRA VERSÃO DO PROJETO');
  } finally { db.close(); }
});

test('R8-OBS-01: the scan refuses secrets and personal data but allows naming them', () => {
  assert.equal(scanPromptContent('Nunca peça a senha, o token ou a chave de API ao operador.'), null);
  assert.equal(scanPromptContent('Responda em até três frases sobre o fechamento.'), null);
  assert.equal(scanPromptContent('Use sk-synthetic-not-a-real-key'), 'credential');
  assert.equal(scanPromptContent('senha: valor-sintetico'), 'credential');
  assert.equal(scanPromptContent('Authorization Bearer abcdefgh12345678'), 'credential');
  assert.equal(scanPromptContent('escreva para alguem@example.test'), 'email');
  assert.equal(scanPromptContent('CNPJ 12.345.678/0001-95'), 'cnpj');
  assert.equal(scanPromptContent('documento 123.456.789-09'), 'document');
  assert.equal(scanPromptContent('ligue (11) 98765-4321'), 'phone');
  assert.equal(scanPromptContent('numero 12345678901234'), 'long_digits');
  assert.equal(scanPromptContent('identificador abcdefghijklmnopqrstuvwxyz0123456789'), 'long_token');
});

test('R8-OBS-01: history is pruned to the newest versions on save and restore', () => {
  const db = prepare();
  try {
    for (let version = 1; version <= PROMPT_HISTORY_MAX + 5; version++)
      savePrompt(db, 'VERSÃO SINTÉTICA ' + version, '2026-12-01T00:00:00.000Z');
    const versions = db.prepare('SELECT version FROM support_prompt_history ORDER BY version').all().map(row => row.version);
    assert.equal(versions.length, PROMPT_HISTORY_MAX);
    assert.equal(versions[0], 5, 'the oldest archived versions are pruned');
    assert.equal(versions.at(-1), PROMPT_HISTORY_MAX + 4);
    const restored = restorePrompt(db, versions[0], '2026-12-02T00:00:00.000Z');
    assert.equal(restored.content, 'VERSÃO SINTÉTICA 5');
    assert.equal(db.prepare('SELECT count(*) AS n FROM support_prompt_history').get().n, PROMPT_HISTORY_MAX);
  } finally { db.close(); }
});
