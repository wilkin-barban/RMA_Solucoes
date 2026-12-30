import test from 'node:test';
import assert from 'node:assert/strict';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openDatabase } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { hashPassword } from '../src/auth.js';

const config = loadConfig({ JWT_SECRET: 'test-only-secret-32-bytes-minimum', PHOTOS_DIR: '/tmp/rma-concurrency-photos' });

if (!isMainThread) {
  const db = openDatabase(workerData.path);
  if (workerData.busyTimeout != null) db.pragma(`busy_timeout = ${workerData.busyTimeout}`);
  if (workerData.transactionError) db.transaction = () => ({ immediate: () => { throw Object.assign(new Error('synthetic database failure'), { code: 'SQLITE_IOERR' }); } });
  if (workerData.pause || workerData.signalStart) {
    const transaction = db.transaction.bind(db);
    db.transaction = fn => {
      const wrapped = transaction(fn);
      const pause = call => (...args) => {
        if (workerData.pause) {
          parentPort.postMessage({ paused: true });
          if (Atomics.wait(new Int32Array(workerData.barrier), 0, 0, 15000) === 'timed-out') throw new Error('barrier timed out');
        }
        if (workerData.signalStart) parentPort.postMessage({ started: true });
        return call(...args);
      };
      const invoke = pause(wrapped);
      invoke.immediate = pause(wrapped.immediate);
      return invoke;
    };
  }
  const app = buildApp({ db, config });
  await app.ready();
  parentPort.postMessage({ ready: true });
  parentPort.on('message', async request => {
    try {
      const response = await app.inject(request);
      parentPort.postMessage({ status: response.statusCode, body: response.json() });
    } catch (error) { parentPort.postMessage({ error: error.message }); }
  });
} else {
  const next = worker => new Promise((resolve, reject) => {
    worker.once('message', resolve);
    worker.once('error', reject);
  });

  async function fixture() {
    const path = join(mkdtempSync('/tmp/rma-closing-race-'), 'fixture.sqlite');
    const db = openDatabase(path), timestamp = new Date().toISOString();
    const user = randomUUID(), client = randomUUID(), contract = randomUUID();
    db.prepare('INSERT INTO users (id,email,name,password_hash,created_at) VALUES (?,?,?,?,?)').run(user, 'qa@example.invalid', 'QA', hashPassword('test-password-only'), timestamp);
    db.prepare('INSERT INTO clients (id,name,created_at) VALUES (?,?,?)').run(client, 'Fixture', timestamp);
    db.prepare("INSERT INTO contracts (id,client_id,billing_mode,included_visits,retainer_fee_cents,created_at) VALUES (?,?,'HOURLY_FROM_FIRST_VISIT',0,0,?)").run(contract, client, timestamp);
    db.prepare("INSERT INTO rate_schedules (id,contract_id,effective_from,normal_start,normal_end,extra_end,normal_rate_cents,extra_rate_cents,special_rate_cents,lunch_minutes,dinner_minutes,created_at) VALUES (?,?,'2026-01-01','08:00','18:00','22:00',20000,28600,33000,60,60,?)").run(randomUUID(), contract, timestamp);
    const app = buildApp({ db, config });
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'qa@example.invalid', password: 'test-password-only' } });
    assert.equal(login.statusCode, 200);
    const headers = { authorization: `Bearer ${login.json().accessToken}` };
    const visit = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: { clientUuid: randomUUID(), contractId: contract, date: '2026-09-02', attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: [] } });
    assert.equal(visit.statusCode, 201);
    const created = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId: contract, month: '2026-09' } });
    assert.equal(created.statusCode, 201);
    const id = created.json().id;
    assert.equal((await app.inject({ method: 'POST', url: `/api/closings/${id}/transition`, headers, payload: { to: 'SENT' } })).statusCode, 200);
    // Billing requires the registered external invoice (rule of 25/12/2026): the fixture
    // registers it while SENT so the BILLED transitions under test stay on the legal path.
    assert.equal((await app.inject({ method: 'PUT', url: `/api/closings/${id}/invoice`, headers, payload: { number: 'INV-1', totalCents: 20000, issuedAt: '2026-09-30' } })).statusCode, 200);
    return { path, db, app, headers, id };
  }

  async function race(otherAction, verify, pausedAction = request => request) {
    const f = await fixture();
    const barrier = new SharedArrayBuffer(4);
    const a = new Worker(new URL(import.meta.url), { workerData: { path: f.path, pause: true, barrier } });
    let b;
    try {
      await next(a);
      b = new Worker(new URL(import.meta.url), { workerData: { path: f.path, pause: false, barrier } });
      await next(b);
      const request = { method: 'POST', url: `/api/closings/${f.id}/reopen`, headers: f.headers, payload: { reason: 'Race check' } };
      let pending = next(a); a.postMessage(pausedAction(request, f));
      assert.deepEqual(await pending, { paused: true });
      const competing = next(b); b.postMessage(otherAction(request, f));
      const first = await competing;
      assert.equal(first.status, 200, JSON.stringify(first));
      pending = next(a);
      Atomics.store(new Int32Array(barrier), 0, 1); Atomics.notify(new Int32Array(barrier), 0);
      const second = await pending;
      const response = await f.app.inject({ method: 'GET', url: `/api/closings/${f.id}`, headers: f.headers });
      const row = f.db.prepare('SELECT state, snapshot_json, locked_at FROM monthly_closings WHERE id = ?').get(f.id);
      const events = f.db.prepare('SELECT action, from_state, to_state FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
      await verify({ second, response: response.json(), row, events });
    } finally {
      Atomics.store(new Int32Array(barrier), 0, 1); Atomics.notify(new Int32Array(barrier), 0);
      await Promise.all([a.terminate(), ...(b ? [b.terminate()] : [])]);
      await f.app.close();
      rmSync(dirname(f.path), { recursive: true, force: true });
    }
  }

  test('concurrent reopen accepts only one request and records one event', async () => {
    await race(request => request, ({ second, response, row, events }) => {
      assert.equal(second.status, 409);
      assert.deepEqual(second.body, { error: 'invalid_transition', from: 'DRAFT', to: 'DRAFT' });
      assert.equal(response.state, 'DRAFT');
      assert.equal(row.snapshot_json, null); assert.equal(row.locked_at, null);
      assert.deepEqual(events.filter(e => e.action === 'REOPEN').map(e => [e.from_state, e.to_state]), [['SENT', 'DRAFT']]);
    });
  });

  test('reopen racing a transition records the actual previous state', async () => {
    await race((request, f) => ({ ...request, url: `/api/closings/${f.id}/transition`, payload: { to: 'BILLED' } }), ({ second, response, row, events }) => {
      assert.equal(second.status, 200);
      assert.equal(response.state, 'DRAFT');
      assert.equal(row.snapshot_json, null); assert.equal(row.locked_at, null);
      assert.deepEqual(events.slice(-2).map(e => [e.action, e.from_state, e.to_state]), [['TRANSITION', 'SENT', 'BILLED'], ['REOPEN', 'BILLED', 'DRAFT']]);
    });
  });

  test('transition racing a reopen cannot restore a stale snapshot', async () => {
    await race(request => request, ({ second, response, row, events }) => {
      assert.equal(second.status, 409);
      assert.deepEqual(second.body, { error: 'invalid_transition', from: 'DRAFT', to: 'BILLED' });
      assert.equal(response.state, 'DRAFT');
      assert.equal(row.snapshot_json, null); assert.equal(row.locked_at, null);
      assert.deepEqual(events.slice(-1).map(e => [e.action, e.from_state, e.to_state]), [['REOPEN', 'SENT', 'DRAFT']]);
    }, (request, f) => ({ ...request, url: `/api/closings/${f.id}/transition`, payload: { to: 'BILLED' } }));
  });

  test('sequential transition freezes a snapshot and missing closings retain 404', async () => {
    const f = await fixture();
    try {
      const row = f.db.prepare('SELECT snapshot_json, locked_at FROM monthly_closings WHERE id = ?').get(f.id);
      assert.equal(JSON.parse(row.snapshot_json).totals.amountCents, 20000);
      assert.ok(row.locked_at);
      for (const action of ['reopen', 'transition']) {
        const response = await f.app.inject({ method: 'POST', url: `/api/closings/${randomUUID()}/${action}`, headers: f.headers, payload: action === 'reopen' ? { reason: 'test' } : { to: 'SENT' } });
        assert.equal(response.statusCode, 404);
        assert.deepEqual(response.json(), { error: 'not_found' });
      }
    } finally { await f.app.close(); rmSync(dirname(f.path), { recursive: true, force: true }); }
  });

  test('write-lock timeout returns retryable response without changing financial state; retry succeeds once', async () => {
    const f = await fixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: f.path, busyTimeout: 100 } });
    let locked = false;
    try {
      const invoice = await f.app.inject({ method: 'PUT', url: `/api/closings/${f.id}/invoice`, headers: f.headers, payload: { number: 'INV-1', totalCents: 20000, issuedAt: '2026-09-30' } });
      assert.equal(invoice.statusCode, 200);
      await next(worker);
      const before = f.db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(f.id);
      const eventsBefore = f.db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
      f.db.exec('BEGIN IMMEDIATE'); locked = true;
      const request = { method: 'POST', url: `/api/closings/${f.id}/reopen`, headers: f.headers, payload: { reason: 'Retry test' } };
      let pending = next(worker); worker.postMessage(request);
      const failed = await pending;
      assert.deepEqual(failed, { status: 503, body: { error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' } });
      assert.deepEqual(f.db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(f.id), before);
      assert.deepEqual(f.db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id), eventsBefore);
      f.db.exec('COMMIT'); locked = false;
      pending = next(worker); worker.postMessage(request);
      assert.deepEqual(await pending, { status: 200, body: { id: f.id, state: 'DRAFT' } });
      const events = f.db.prepare('SELECT action, from_state, to_state FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
      assert.deepEqual(events.slice(-1), [{ action: 'REOPEN', from_state: 'SENT', to_state: 'DRAFT' }]);
      assert.equal(events.length, eventsBefore.length + 1);
      pending = next(worker); worker.postMessage(request);
      assert.equal((await pending).status, 409);
      assert.equal(f.db.prepare('SELECT count(*) AS n FROM closing_events WHERE closing_id = ?').get(f.id).n, events.length);
    } finally {
      if (locked) f.db.exec('ROLLBACK');
      await worker.terminate(); await f.app.close();
      rmSync(dirname(f.path), { recursive: true, force: true });
    }
  });

  test('unrelated database errors are not reported as retryable lock contention', async () => {
    const f = await fixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: f.path, transactionError: true } });
    try {
      await next(worker);
      const pending = next(worker);
      worker.postMessage({ method: 'POST', url: `/api/closings/${f.id}/reopen`, headers: f.headers, payload: { reason: 'Test' } });
      assert.deepEqual(await pending, { status: 500, body: { error: 'internal_error', message: 'Erro interno. Tente novamente ou entre em contato com o suporte.' } });
    } finally {
      await worker.terminate(); await f.app.close();
      rmSync(dirname(f.path), { recursive: true, force: true });
    }
  });

  for (const action of ['transition', 'invoice']) {
    test(`${action} write-lock timeout leaves closing and events unchanged and can be retried`, async () => {
      const f = await fixture();
      const worker = new Worker(new URL(import.meta.url), { workerData: { path: f.path, busyTimeout: 100 } });
      let locked = false;
      try {
        await next(worker);
        const before = f.db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(f.id);
        const events = f.db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
        const request = action === 'transition'
          ? { method: 'POST', url: `/api/closings/${f.id}/transition`, headers: f.headers, payload: { to: 'BILLED' } }
          : { method: 'PUT', url: `/api/closings/${f.id}/invoice`, headers: f.headers, payload: { number: 'INV-2', totalCents: 21000, issuedAt: '2026-09-30' } };
        f.db.exec('BEGIN IMMEDIATE'); locked = true;
        let pending = next(worker); worker.postMessage(request);
        assert.deepEqual(await pending, { status: 503, body: { error: 'closing_busy', message: 'Fechamento ocupado. Tente novamente.' } });
        assert.deepEqual(f.db.prepare('SELECT * FROM monthly_closings WHERE id = ?').get(f.id), before);
        assert.deepEqual(f.db.prepare('SELECT * FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id), events);
        f.db.exec('COMMIT'); locked = false;
        pending = next(worker); worker.postMessage(request);
        const succeeded = await pending;
        assert.equal(succeeded.status, 200);
        if (action === 'transition') {
          assert.deepEqual(succeeded.body, { id: f.id, state: 'BILLED' });
          const after = f.db.prepare('SELECT action, from_state, to_state FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
          assert.deepEqual(after.slice(-1), [{ action: 'TRANSITION', from_state: 'SENT', to_state: 'BILLED' }]);
          assert.equal(after.length, events.length + 1);
          pending = next(worker); worker.postMessage(request);
          assert.equal((await pending).status, 409);
          assert.equal(f.db.prepare('SELECT count(*) AS n FROM closing_events WHERE closing_id = ?').get(f.id).n, after.length);
        } else {
          assert.equal(succeeded.body.invoiceNumber, 'INV-2');
          assert.equal(succeeded.body.invoiceTotalCents, 21000);
          assert.equal(succeeded.body.differenceCents, 1000);
          assert.equal(succeeded.body.matchesTotal, false);
          const row = f.db.prepare('SELECT invoice_number, invoice_total_cents, invoice_issued_at, due_date FROM monthly_closings WHERE id = ?').get(f.id);
          assert.deepEqual(row, { invoice_number: 'INV-2', invoice_total_cents: 21000, invoice_issued_at: '2026-09-30', due_date: '2026-10-30' });
          const after = f.db.prepare('SELECT action, from_state, to_state FROM closing_events WHERE closing_id = ? ORDER BY rowid').all(f.id);
          assert.equal(after.length, events.length + 1);
          // The fixture already registered INV-1, so the retried write lands as a correction.
          assert.deepEqual(after.at(-1), { action: 'INVOICE_CORRECTED', from_state: 'SENT', to_state: 'SENT' });
        }
      } finally {
        if (locked) f.db.exec('ROLLBACK');
        await worker.terminate(); await f.app.close();
        rmSync(dirname(f.path), { recursive: true, force: true });
      }
    });
  }

  test('reopen waits for a held SQLite write lock before updating state', async () => {
    const f = await fixture();
    const worker = new Worker(new URL(import.meta.url), { workerData: { path: f.path, pause: false, signalStart: true } });
    let locked = false;
    try {
      await next(worker);
      f.db.exec('BEGIN IMMEDIATE'); locked = true;
      const request = { method: 'POST', url: `/api/closings/${f.id}/reopen`, headers: f.headers, payload: { reason: 'Lock test' } };
      let pending = next(worker); worker.postMessage(request);
      assert.deepEqual(await pending, { started: true });
      pending = next(worker);
      const early = await Promise.race([pending.then(() => 'finished'), new Promise(resolve => setTimeout(() => resolve('waiting'), 200))]);
      assert.equal(early, 'waiting');
      f.db.exec('COMMIT'); locked = false;
      const response = await pending;
      assert.equal(response.status, 200);
      assert.deepEqual(response.body, { id: f.id, state: 'DRAFT' });
      const current = await f.app.inject({ method: 'GET', url: `/api/closings/${f.id}`, headers: f.headers });
      assert.equal(current.statusCode, 200);
      assert.equal(current.json().state, 'DRAFT');
      const row = f.db.prepare('SELECT snapshot_json, locked_at FROM monthly_closings WHERE id = ?').get(f.id);
      assert.deepEqual(row, { snapshot_json: null, locked_at: null });
      const events = f.db.prepare("SELECT from_state, to_state FROM closing_events WHERE closing_id = ? AND action = 'REOPEN'").all(f.id);
      assert.deepEqual(events, [{ from_state: 'SENT', to_state: 'DRAFT' }]);
    } finally {
      if (locked) f.db.exec('ROLLBACK');
      await worker.terminate(); await f.app.close();
      rmSync(dirname(f.path), { recursive: true, force: true });
    }
  });
}
