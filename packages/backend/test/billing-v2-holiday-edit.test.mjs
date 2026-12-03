import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { setup, config } from './helpers.mjs';

const list = async (app, headers) => (await app.inject({ method: 'GET', url: '/api/holidays', headers })).json();
const find = async (app, headers, date) => (await list(app, headers)).find(item => item.date === date) ?? null;

// Opens a second session over the same on-disk database, mirroring a server restart: the app is
// rebuilt from scratch and the API is used again, so nothing survives in process memory.
const openSession = async path => {
  const db = openDatabase(path);
  const email = `holiday-${randomUUID()}@example.com`;
  const password = 'holiday-session-password';
  db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), email, 'Operador', hashPassword(password), new Date().toISOString());
  const app = buildApp({ db, config });
  const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password } });
  assert.equal(login.statusCode, 200);
  return { app, db, headers: { authorization: `Bearer ${login.json().accessToken}` } };
};
const closeSession = async ({ app, db }) => { await app.close(); db.close(); };

test('seeded holidays and API creates share one strictly increasing revision sequence', async () => {
  const { app, headers, db } = await setup();
  try {
    const seeded = db.prepare('SELECT version FROM holidays ORDER BY version').all().map(row => row.version);
    assert.ok(seeded.length > 0);
    assert.equal(new Set(seeded).size, seeded.length, 'seeded revisions are unique');
    assert.ok(seeded.every((version, index) => index === 0 || version > seeded[index - 1]));
    const created = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2028-02-02', name: 'Teste', scope: 'municipal' } });
    assert.equal(created.statusCode, 201);
    assert.ok(created.json().version > seeded.at(-1), 'API revision follows every seeded revision');
    assert.equal(new Set([...seeded, created.json().version]).size, seeded.length + 1);
  } finally { await app.close(); }
});

test('editing an existing holiday changes only name and scope and preserves the enabled state', async () => {
  const { app, headers, db } = await setup();
  // Revisions are issued by one database-wide counter, so the revision a successful write
  // receives is the counter value after that write, not the previous row revision plus one.
  const counter = () => db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
  try {
    // Seeding is a write too, so the row already carries the revision issued when the official
    // calendar was seeded.
    const before = await find(app, headers, '2027-04-21');
    const disabled = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: false } });
    assert.equal(disabled.statusCode, 200);
    assert.equal(disabled.json().version, counter(), 'a legacy write without a version still advances the revision');

    const edited = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes (feriado nacional)', scope: 'state' } });
    assert.equal(edited.statusCode, 200);
    assert.deepEqual(edited.json(), { date: '2027-04-21', name: 'Tiradentes (feriado nacional)', scope: 'state', enabled: false, version: counter() });

    const stored = await find(app, headers, '2027-04-21');
    assert.deepEqual(stored, { date: '2027-04-21', name: 'Tiradentes (feriado nacional)', scope: 'state', enabled: false, version: counter() });
    assert.ok(stored.version > before.version);

    const enabledAgain = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: true } });
    assert.equal(enabledAgain.statusCode, 200);
    assert.equal(enabledAgain.json().version, counter());
    const afterReenable = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes', scope: 'national' } });
    assert.equal(afterReenable.statusCode, 200);
    assert.equal(afterReenable.json().enabled, true);
    assert.equal(afterReenable.json().name, 'Tiradentes');
    assert.equal(afterReenable.json().version, counter());
  } finally { await app.close(); }
});

test('editing a holiday that does not exist returns 404 and never recreates it', async () => {
  const { app, headers } = await setup();
  try {
    const before = (await list(app, headers)).length;
    const missing = await app.inject({ method: 'PUT', url: '/api/holidays/2028-03-15', headers, payload: { name: 'Feriado inventado', scope: 'national', version: 0 } });
    assert.equal(missing.statusCode, 404);
    assert.deepEqual(missing.json(), { error: 'not_found' });
    assert.equal(await find(app, headers, '2028-03-15'), null);
    assert.equal((await list(app, headers)).length, before);

    const removed = await app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers });
    assert.equal(removed.statusCode, 204);
    const afterDelete = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes', scope: 'national', version: 0 } });
    assert.equal(afterDelete.statusCode, 404);
    assert.equal(await find(app, headers, '2027-04-21'), null);
    assert.equal((await list(app, headers)).length, before - 1, 'only the deleted holiday is missing; the rejected edit must not recreate it');
  } finally { await app.close(); }
});

test('editing a holiday rejects malformed input without writing anything', async () => {
  const { app, headers } = await setup();
  try {
    const before = await find(app, headers, '2027-04-21');
    for (const [label, payload] of [
      ['missing scope', { name: 'Tiradentes' }],
      ['unknown field', { name: 'Tiradentes', scope: 'national', enabled: false }],
      ['blank name', { name: '   ', scope: 'national' }],
      ['invalid scope', { name: 'Tiradentes', scope: 'country' }],
      ['negative version', { name: 'Tiradentes', scope: 'national', version: -1 }],
      ['fractional version', { name: 'Tiradentes', scope: 'national', version: 0.5 }]
    ]) {
      const rejected = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload });
      assert.equal(rejected.statusCode, 400, label);
      assert.equal(rejected.json().error, 'invalid_request', label);
      assert.deepEqual(await find(app, headers, '2027-04-21'), before, label);
    }
    const invalidDate = await app.inject({ method: 'PUT', url: '/api/holidays/2027-02-30', headers, payload: { name: 'Tiradentes', scope: 'national' } });
    assert.equal(invalidDate.statusCode, 400);
  } finally { await app.close(); }
});

test('creating a holiday keeps the upsert behavior and never changes the enabled state', async () => {
  const { app, headers, db } = await setup();
  const counter = () => db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
  try {
    const created = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2028-03-15', name: 'Feriado novo', scope: 'municipal' } });
    assert.equal(created.statusCode, 201);
    // A create is a write and consumes the next revision of the database sequence instead of
    // restarting at 0, so a recreated date cannot land on a revision a client still holds.
    assert.deepEqual(created.json(), { date: '2028-03-15', name: 'Feriado novo', scope: 'municipal', enabled: true, version: counter() });

    await app.inject({ method: 'PATCH', url: '/api/holidays/2028-03-15', headers, payload: { enabled: false } });
    const upserted = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2028-03-15', name: 'Feriado novo revisado', scope: 'state' } });
    assert.equal(upserted.statusCode, 201);
    assert.deepEqual(upserted.json(), { date: '2028-03-15', name: 'Feriado novo revisado', scope: 'state', enabled: false, version: counter() });
  } finally { await app.close(); }
});

// S9: two operators edit the same holiday from the same revision. The second writer must be
// rejected deterministically instead of silently overwriting the first value.
test('concurrent holiday name edits reject the stale writer and preserve the first value', async () => {
  const { app, headers, db } = await setup();
  const counter = () => db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
  try {
    const before = await find(app, headers, '2027-04-21');
    assert.ok(before.version > 0, 'the seeded row carries the revision issued when the calendar was seeded');

    const first = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes revisado', scope: 'state', version: before.version } });
    assert.equal(first.statusCode, 200);
    assert.equal(first.json().version, counter());

    const stale = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Nome do segundo operador', scope: 'municipal', version: before.version } });
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.json().error, 'holiday_version_conflict');
    assert.match(stale.json().message, /alterado por outro operador/i);

    const stored = await find(app, headers, '2027-04-21');
    assert.deepEqual(stored, { date: '2027-04-21', name: 'Tiradentes revisado', scope: 'state', enabled: true, version: first.json().version }, 'the stale writer performed no write and the first value is preserved');
    assert.equal(counter(), first.json().version, 'a rejected write never consumes a revision');

    const retried = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes revisado', scope: 'state', version: stored.version } });
    assert.equal(retried.statusCode, 200);
    assert.equal(retried.json().version, counter());
  } finally { await app.close(); }
});

test('concurrent holiday enabled toggles reject the stale writer and preserve the first state', async () => {
  const { app, headers, db } = await setup();
  const counter = () => db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
  try {
    const before = await find(app, headers, '2027-04-21');
    const first = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: false, version: before.version } });
    assert.equal(first.statusCode, 200);
    assert.equal(first.json().version, counter());
    assert.equal(first.json().enabled, false);

    const stale = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: true, version: before.version } });
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.json().error, 'holiday_version_conflict');
    assert.deepEqual(await find(app, headers, '2027-04-21'), { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: false, version: first.json().version }, 'the first toggle remains stored');

    const staleName = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Nome antigo', scope: 'national', version: before.version } });
    assert.equal(staleName.statusCode, 409);
    assert.equal(staleName.json().error, 'holiday_version_conflict');
    assert.deepEqual(await find(app, headers, '2027-04-21'), { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: false, version: first.json().version });

    const current = await find(app, headers, '2027-04-21');
    const toggled = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: true, version: current.version } });
    assert.equal(toggled.statusCode, 200);
    assert.equal(toggled.json().enabled, true);
    assert.equal(toggled.json().version, counter());
  } finally { await app.close(); }
});

// Compatibility decision: the API keeps accepting legacy payloads without a version and treats
// them as unconditional writes, so already-deployed callers, scripts and imports keep working.
// The web client always sends the revision it read; a supplied stale revision is never a write.
test('legacy callers without a version stay unconditional while a supplied stale version is rejected', async () => {
  const { app, headers, db } = await setup();
  const counter = () => db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
  try {
    const before = await find(app, headers, '2027-04-21');
    const legacyEdit = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes (legado)', scope: 'state' } });
    assert.equal(legacyEdit.statusCode, 200);
    assert.equal(legacyEdit.json().version, counter());

    const legacyToggle = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: false } });
    assert.equal(legacyToggle.statusCode, 200);
    assert.equal(legacyToggle.json().version, counter());
    assert.ok(legacyToggle.json().version > legacyEdit.json().version);

    const stale = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Outro nome', scope: 'national', version: legacyEdit.json().version } });
    assert.equal(stale.statusCode, 409);
    assert.equal(stale.json().error, 'holiday_version_conflict');
    assert.equal(counter(), legacyToggle.json().version, 'the rejected write consumed no revision');

    const fresh = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Outro nome', scope: 'national', version: legacyToggle.json().version } });
    assert.equal(fresh.statusCode, 200);
    assert.equal(fresh.json().version, counter());
    assert.ok(fresh.json().version > legacyToggle.json().version, 'a supplied current revision is accepted');
    assert.ok(before.version < legacyEdit.json().version);

    const missing = await app.inject({ method: 'PATCH', url: '/api/holidays/2028-03-15', headers, payload: { enabled: true, version: 0 } });
    assert.equal(missing.statusCode, 404, 'a stale revision against a missing holiday is still not found');
  } finally { await app.close(); }
});

test('a legacy holiday calendar receives the additive revision without losing its rows', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-version-'));
  try {
    const path = join(dir, 'legacy.db');
    const legacy = new Database(path);
    legacy.exec(`CREATE TABLE holidays (date TEXT PRIMARY KEY, name TEXT NOT NULL, scope TEXT NOT NULL);
      CREATE TABLE contracts (id TEXT PRIMARY KEY, client_id TEXT, billing_mode TEXT, included_visits INTEGER, retainer_fee_cents INTEGER, created_at TEXT);
      INSERT INTO holidays VALUES ('2027-04-21', 'Tiradentes', 'national');
      PRAGMA user_version = 1`);
    legacy.close();
    const db = openDatabase(path);
    try {
      assert.deepEqual(db.prepare("SELECT date, name, scope, enabled, version FROM holidays WHERE date = '2027-04-21'").get(),
        { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: 1, version: 0 }, 'the existing row is never rewritten');
      const columns = db.pragma('table_info(holidays)').map(column => column.name);
      assert.ok(columns.includes('version'), 'the revision is additive');
      assert.ok(db.prepare("SELECT min(version) AS value FROM holidays WHERE date <> '2027-04-21'").get().value > 0,
        'dates inserted by this open consume fresh revisions; an existing row does not');
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// S9 (ABA): a date can be deleted and created again. Storing the revision on the row alone lets
// the recreated row restart at the same revision a writer already read, so that stale writer
// matches again and silently overwrites the new row. Revisions are therefore issued by a
// database-wide monotonic counter and a recreated date never reuses an old revision.
test('a stale writer cannot overwrite a holiday recreated under the same date (ABA)', async () => {
  const { app, headers } = await setup();
  try {
    const original = await find(app, headers, '2027-04-21');
    assert.ok(original.version > 0, 'the seeded row already consumed a revision when the calendar was seeded');
    const removed = await app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers });
    assert.equal(removed.statusCode, 204);

    const recreated = await app.inject({ method: 'POST', url: '/api/holidays', headers, payload: { date: '2027-04-21', name: 'Tiradentes (recriado)', scope: 'state' } });
    assert.equal(recreated.statusCode, 201);
    assert.ok(recreated.json().version > original.version, 'the recreated row receives a revision that was never issued before');

    const stalePut = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Nome do operador antigo', scope: 'national', version: original.version } });
    assert.equal(stalePut.statusCode, 409);
    assert.equal(stalePut.json().error, 'holiday_version_conflict');

    const stalePatch = await app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers, payload: { enabled: false, version: original.version } });
    assert.equal(stalePatch.statusCode, 409);
    assert.equal(stalePatch.json().error, 'holiday_version_conflict');

    assert.deepEqual(await find(app, headers, '2027-04-21'),
      { date: '2027-04-21', name: 'Tiradentes (recriado)', scope: 'state', enabled: true, version: recreated.json().version },
      'the recreated row keeps its values after both stale writers are rejected');

    const fresh = await app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers, payload: { name: 'Tiradentes', scope: 'national', version: recreated.json().version } });
    assert.equal(fresh.statusCode, 200);
    assert.ok(fresh.json().version > recreated.json().version, 'an accepted write always advances the counter');
  } finally { await app.close(); }
});

test('the holiday revision counter survives a restart so a recreated date keeps a higher revision', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-revision-'));
  try {
    const path = join(dir, 'holidays.db');
    const first = await openSession(path);
    let issued;
    try {
      const edited = await first.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: first.headers, payload: { name: 'Tiradentes', scope: 'national' } });
      assert.equal(edited.statusCode, 200);
      issued = edited.json().version;
      assert.equal(first.db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value, issued, 'the issued revision is durable, not process state');
      assert.equal((await first.app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers: first.headers })).statusCode, 204);
    } finally { await closeSession(first); }

    const second = await openSession(path);
    try {
      // Opening reseeds the official date deleted above, which is exactly the case that must not
      // restart the sequence: the reseeded revision continues the durable counter.
      const reseeded = await find(second.app, second.headers, '2027-04-21');
      assert.equal(reseeded.version, issued + 1, 'the reseeded row continues the durable sequence instead of restarting');
      assert.deepEqual({ date: reseeded.date, name: reseeded.name, scope: reseeded.scope }, { date: '2027-04-21', name: 'Tiradentes', scope: 'national' });

      const stale = await second.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { name: 'Nome do operador antigo', scope: 'national', version: issued } });
      assert.equal(stale.statusCode, 409);
      assert.equal(stale.json().error, 'holiday_version_conflict');
      const staleToggle = await second.app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { enabled: false, version: issued } });
      assert.equal(staleToggle.statusCode, 409);
      assert.equal(staleToggle.json().error, 'holiday_version_conflict');
      assert.deepEqual(await find(second.app, second.headers, '2027-04-21'), reseeded, 'the reseeded row keeps its values after both stale writers are rejected');

      const fresh = await second.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { name: 'Tiradentes revisado', scope: 'state', version: reseeded.version } });
      assert.equal(fresh.statusCode, 200);
      assert.ok(fresh.json().version > reseeded.version);
    } finally { await closeSession(second); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('an existing database migrates additively and seeds the monotonic counter from stored revisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-counter-'));
  try {
    const path = join(dir, 'existing.db');
    const previous = openDatabase(path);
    previous.prepare('UPDATE holidays SET version = 0').run();
    previous.prepare("UPDATE holidays SET name = 'Tiradentes (revisado)', scope = 'state', enabled = 0, version = 7 WHERE date = '2027-04-21'").run();
    // Simulates a database written before the counter existed: rows carry revisions, no counter.
    previous.exec('DROP TABLE IF EXISTS revision_counter');
    previous.close();

    const db = openDatabase(path);
    try {
      assert.deepEqual(db.prepare("SELECT date, name, scope, enabled, version FROM holidays WHERE date = '2027-04-21'").get(),
        { date: '2027-04-21', name: 'Tiradentes (revisado)', scope: 'state', enabled: 0, version: 7 }, 'stored rows are preserved without rewriting values');
      assert.equal(db.prepare('SELECT count(*) AS total FROM holidays').get().total, 16, 'no holiday row is added or removed');
      assert.equal(db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value, 7, 'the counter is seeded from the highest stored revision');
    } finally { db.close(); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// TRIANGULATE: the deployed shape is two connections to the same file. The counter and the
// conditional write share one IMMEDIATE transaction, so the revision check still serializes
// across connections; a delete and recreate on one connection invalidates the other's revision.
test('concurrent connections never reuse a revision after a delete and recreate', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-cross-'));
  const first = await openSession(join(dir, 'shared.db'));
  let second;
  try {
    second = await openSession(join(dir, 'shared.db'));
    const readByFirst = await find(first.app, first.headers, '2027-04-21');
    const readBySecond = await find(second.app, second.headers, '2027-04-21');
    const counter = session => session.db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value;
    assert.ok(readByFirst.version > 0);
    assert.equal(readBySecond.version, readByFirst.version, 'both connections read the same stored revision');

    const firstEdit = await first.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: first.headers, payload: { name: 'Tiradentes revisado', scope: 'state', version: readByFirst.version } });
    assert.equal(firstEdit.statusCode, 200);
    assert.equal(firstEdit.json().version, counter(first));
    assert.ok(firstEdit.json().version > readByFirst.version);

    const staleSecond = await second.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { name: 'Nome do segundo operador', scope: 'municipal', version: readBySecond.version } });
    assert.equal(staleSecond.statusCode, 409, 'the other connection is rejected instead of overwriting');
    assert.equal(staleSecond.json().error, 'holiday_version_conflict');

    assert.equal((await first.app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers: first.headers })).statusCode, 204);
    const recreated = await first.app.inject({ method: 'POST', url: '/api/holidays', headers: first.headers, payload: { date: '2027-04-21', name: 'Tiradentes', scope: 'national' } });
    assert.equal(recreated.statusCode, 201);
    assert.equal(recreated.json().version, counter(first), 'the recreated row continues the durable sequence');
    assert.ok(recreated.json().version > firstEdit.json().version);

    const staleAfterRecreate = await second.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { name: 'Nome do segundo operador', scope: 'municipal', version: readBySecond.version } });
    assert.equal(staleAfterRecreate.statusCode, 409);
    assert.deepEqual(await find(first.app, first.headers, '2027-04-21'), { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: true, version: recreated.json().version });
  } finally {
    if (second) await closeSession(second);
    await closeSession(first);
    rmSync(dir, { recursive: true, force: true });
  }
});

// S9 (ABA through seeding): the official calendar is inserted on every open, so deleting an
// official date and restarting brings the date back. Seeding is therefore a write like any other
// and must issue a revision from the same monotonic counter: a row recreated by seeding can never
// restart at the revision a writer already read, and a stale conditional write must be rejected.
test('a deleted official holiday recreated by seeding gets a fresh revision that rejects stale writers', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-seed-aba-'));
  try {
    const path = join(dir, 'holidays.db');
    const first = await openSession(path);
    let original;
    try {
      original = await find(first.app, first.headers, '2027-04-21');
      assert.deepEqual({ date: original.date, name: original.name, scope: original.scope, enabled: original.enabled },
        { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: true });
      assert.ok(original.version > 0, 'seeding consumes revisions from the monotonic counter, not the column default');
      assert.equal((await first.app.inject({ method: 'DELETE', url: '/api/holidays/2027-04-21', headers: first.headers })).statusCode, 204);
      assert.equal(await find(first.app, first.headers, '2027-04-21'), null);
    } finally { await closeSession(first); }

    // A plain reopen reruns the migration, which reseeds the missing official date: the row is
    // brand new, so its revision must continue the durable sequence instead of restarting.
    const second = await openSession(path);
    try {
      const recreated = await find(second.app, second.headers, '2027-04-21');
      assert.deepEqual({ date: recreated.date, name: recreated.name, scope: recreated.scope, enabled: recreated.enabled },
        { date: '2027-04-21', name: 'Tiradentes', scope: 'national', enabled: true }, 'seeding preserves the official name, scope and enabled state');
      assert.ok(recreated.version > original.version,
        `the reseeded row must not reuse the deleted revision (was ${original.version}, seeded ${recreated.version})`);

      const stalePut = await second.app.inject({ method: 'PUT', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { name: 'Nome do operador antigo', scope: 'state', version: original.version } });
      assert.equal(stalePut.statusCode, 409);
      assert.equal(stalePut.json().error, 'holiday_version_conflict');

      const stalePatch = await second.app.inject({ method: 'PATCH', url: '/api/holidays/2027-04-21', headers: second.headers, payload: { enabled: false, version: original.version } });
      assert.equal(stalePatch.statusCode, 409);
      assert.equal(stalePatch.json().error, 'holiday_version_conflict');

      assert.deepEqual(await find(second.app, second.headers, '2027-04-21'), recreated, 'both stale writers performed no write and the seeded values survive');
    } finally { await closeSession(second); }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Idempotence of seeding: a reopen that finds every official date already stored must not be a
// write. Allocating revisions for rows that already exist would churn revisions on every start
// and invalidate rows no operator touched.
test('reopening a database with the complete official calendar allocates no revision', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-seed-idempotent-'));
  try {
    const path = join(dir, 'holidays.db');
    const snapshot = db => ({
      rows: db.prepare('SELECT date, name, scope, enabled, version FROM holidays ORDER BY date').all(),
      counter: db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value
    });
    const first = openDatabase(path);
    let before;
    try { before = snapshot(first); } finally { first.close(); }
    assert.equal(before.rows.length, 16);
    assert.ok(before.rows.every(row => row.version > 0), 'the first seeding allocated one revision per inserted date');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const db = openDatabase(path);
      try {
        assert.deepEqual(snapshot(db), before, `open ${attempt + 2} rewrites no row and issues no revision`);
      } finally { db.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Migration of an existing database: rows seeded by a build without the shared counter carry
// revision 0 and the counter table is absent. Migrating must add the counter and the column
// without inventing revisions for stored rows, and must not insert any date again.
test('migrating an existing database with a seeded calendar does not churn revisions', () => {
  const dir = mkdtempSync(join(tmpdir(), 'rma-holiday-seed-migrate-'));
  try {
    const path = join(dir, 'existing.db');
    const previous = openDatabase(path);
    previous.prepare('UPDATE holidays SET version = 0').run();
    previous.exec('DROP TABLE revision_counter');
    previous.close();

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const db = openDatabase(path);
      try {
        assert.equal(db.prepare('SELECT count(*) AS total FROM holidays').get().total, 16, 'every stored date is preserved and none is inserted again');
        assert.equal(db.prepare('SELECT count(*) AS total FROM holidays WHERE version <> 0').get().total, 0, 'stored rows keep their revision; migration never rewrites a row');
        assert.equal(db.prepare("SELECT value FROM revision_counter WHERE name = 'holiday'").get().value, 0, 'the counter is seeded from stored revisions without allocating any');
      } finally { db.close(); }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
