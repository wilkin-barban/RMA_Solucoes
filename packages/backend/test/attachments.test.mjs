import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, entryPayload, config } from './helpers.mjs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const uploadPayload = (boundary, bytes) => Buffer.concat([
  Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`),
  Buffer.from(bytes),
  Buffer.from(`\r\n--${boundary}--\r\n`)
]);
const pngBytes = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test('attachments accept validated images, reject spoofed types and delete stored files', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const boundary = '----rma-test-boundary';
    const upload = (filename, contentType, bytes) => app.inject({
      method: 'POST', url: `/api/entries/${entry.json().id}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`), Buffer.from(bytes), Buffer.from(`\r\n--${boundary}--\r\n`)])
    });
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const created = await upload('../../escape.png', 'image/png', png);
    assert.equal(created.statusCode, 201);
    assert.equal(created.json().filename.includes('..'), false);
    const fetched = await app.inject({ method: 'GET', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers });
    assert.equal(fetched.statusCode, 200);
    assert.equal((await upload('photo.png', 'image/png', [0xff, 0xd8, 0xff])).statusCode, 415);
    assert.equal((await upload('note.txt', 'text/plain', [0x41])).statusCode, 415);
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers })).statusCode, 204);
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${entry.json().id}/attachments/${created.json().id}`, headers })).statusCode, 404);
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});

test('attachments freeze with their month: a sent closing blocks uploads and deletes but not reads', async () => {
  const { app, headers, contractId } = await setup();
  try {
    const boundary = '----rma-test-boundary';
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const upload = entryId => app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evidence.png"\r\nContent-Type: image/png\r\n\r\n`), Buffer.from(png), Buffer.from(`\r\n--${boundary}--\r\n`)])
    });
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const created = await upload(entryId);
    assert.equal(created.statusCode, 201);
    const attachmentId = created.json().id;

    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month: '2026-09' } });
    assert.equal(closing.statusCode, 201);
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');

    const blockedUpload = await upload(entryId);
    assert.equal(blockedUpload.statusCode, 409);
    assert.equal(blockedUpload.json().error, 'closing_closed');
    const blockedDelete = await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers });
    assert.equal(blockedDelete.statusCode, 409);
    assert.equal(blockedDelete.json().error, 'closing_closed');
    // Reading the evidence of a closed month keeps working: the freeze blocks mutation, not reads.
    assert.equal((await app.inject({ method: 'GET', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers })).statusCode, 200);

    // The guard is scoped to the frozen month: an entry in an open month still takes attachments.
    const openEntry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId, date: '2026-10-05' }) });
    assert.equal((await upload(openEntry.json().id)).statusCode, 201);

    // An audited reopen unfreezes the month and the pending delete goes through.
    const reopened = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/reopen`, headers, payload: { reason: 'Ajuste solicitado pelo cliente' } });
    assert.equal(reopened.json().state, 'DRAFT');
    assert.equal((await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers })).statusCode, 204);
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});

test('upload racing a closing revalidates the month and leaves no file or row', async () => {
  const { app, db, headers, contractId } = await setup();
  const originalWriteFile = fsp.writeFile;
  const entered = deferred(), release = deferred();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const month = entry.json().date.slice(0, 7);
    const boundary = '----rma-race-upload';
    let paused = false;
    fsp.writeFile = async (path, data, options) => {
      if (!paused && String(path).startsWith(config.photosDir)) {
        paused = true;
        entered.resolve();
        await release.promise;
      }
      return originalWriteFile(path, data, options);
    };
    syncBuiltinESMExports();
    const uploading = app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: uploadPayload(boundary, pngBytes)
    });
    await entered.promise;
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month } });
    assert.equal(closing.statusCode, 201, closing.body);
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');
    release.resolve();
    const result = await uploading;
    assert.equal(result.statusCode, 409, result.body);
    assert.equal(result.json().error, 'closing_closed');
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE entry_id = ?').get(entryId).n, 0);
    const directory = join(config.photosDir, entryId);
    assert.deepEqual(existsSync(directory) ? readdirSync(directory) : [], [], 'the rejected upload removed its file');
  } finally {
    release.resolve();
    fsp.writeFile = originalWriteFile;
    syncBuiltinESMExports();
    await app.close();
    rmSync(config.photosDir, { recursive: true, force: true });
  }
});

test('upload racing an entry deletion returns not_found and leaves no file', async () => {
  const { app, db, headers, contractId } = await setup();
  const originalWriteFile = fsp.writeFile;
  const entered = deferred(), release = deferred();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const boundary = '----rma-race-delete-entry';
    let paused = false;
    fsp.writeFile = async (path, data, options) => {
      if (!paused && String(path).startsWith(config.photosDir)) {
        paused = true;
        entered.resolve();
        await release.promise;
      }
      return originalWriteFile(path, data, options);
    };
    syncBuiltinESMExports();
    const uploading = app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: uploadPayload(boundary, pngBytes)
    });
    await entered.promise;
    const removed = await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}`, headers });
    assert.equal(removed.statusCode, 204, removed.body);
    release.resolve();
    const result = await uploading;
    assert.equal(result.statusCode, 404, result.body);
    assert.equal(result.json().error, 'not_found');
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE entry_id = ?').get(entryId).n, 0);
    const directory = join(config.photosDir, entryId);
    assert.deepEqual(existsSync(directory) ? readdirSync(directory) : [], [], 'no orphan file remains after the entry is gone');
  } finally {
    release.resolve();
    fsp.writeFile = originalWriteFile;
    syncBuiltinESMExports();
    await app.close();
    rmSync(config.photosDir, { recursive: true, force: true });
  }
});

test('attachment delete keeps the stored file when the row delete fails', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const boundary = '----rma-rollback-error';
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const created = await app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: uploadPayload(boundary, pngBytes)
    });
    assert.equal(created.statusCode, 201, created.body);
    const row = db.prepare('SELECT id, stored_path FROM entry_attachments WHERE id = ?').get(created.json().id);
    assert.equal(existsSync(row.stored_path), true);
    db.exec("CREATE TRIGGER forced_attachment_delete_failure BEFORE DELETE ON entry_attachments BEGIN SELECT RAISE(ABORT, 'forced_delete_failure'); END");
    const result = await app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${row.id}`, headers });
    assert.equal(result.statusCode, 500, result.body);
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE id = ?').get(row.id).n, 1, 'the row survived the rolled-back transaction');
    assert.equal(existsSync(row.stored_path), true, 'the file is removed only after a committed delete');
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});

test('attachment delete racing a closing never removes evidence from a closed month', async () => {
  const { app, db, headers, contractId } = await setup();
  const originalRm = fsp.rm;
  const entered = deferred(), release = deferred();
  let deleting;
  try {
    const boundary = '----rma-race-delete-attachment';
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const month = entry.json().date.slice(0, 7);
    const created = await app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: uploadPayload(boundary, pngBytes)
    });
    assert.equal(created.statusCode, 201, created.body);
    const row = db.prepare('SELECT id, stored_path FROM entry_attachments WHERE id = ?').get(created.json().id);
    const closing = await app.inject({ method: 'POST', url: '/api/closings', headers, payload: { contractId, month } });
    assert.equal(closing.statusCode, 201, closing.body);
    fsp.rm = async (path, options) => {
      if (String(path) === row.stored_path) {
        entered.resolve();
        await release.promise;
      }
      return originalRm(path, options);
    };
    syncBuiltinESMExports();
    deleting = app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${row.id}`, headers });
    await entered.promise;
    const sent = await app.inject({ method: 'POST', url: `/api/closings/${closing.json().id}/transition`, headers, payload: { to: 'SENT' } });
    assert.equal(sent.json().state, 'SENT');
    const rowAtClose = db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE id = ?').get(row.id).n;
    release.resolve();
    const result = await deleting;
    if (rowAtClose === 1) {
      assert.equal(result.statusCode, 409, `evidence present when the month closed must not be deleted: ${result.body}`);
      assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE id = ?').get(row.id).n, 1);
    } else {
      assert.equal(result.statusCode, 204, result.body);
      assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE id = ?').get(row.id).n, 0);
      assert.equal(existsSync(row.stored_path), false);
    }
  } finally {
    release.resolve();
    if (deleting) await deleting.catch(() => {});
    fsp.rm = originalRm;
    syncBuiltinESMExports();
    await app.close();
    rmSync(config.photosDir, { recursive: true, force: true });
  }
});

test('an attachment whose stored file is missing answers not_found instead of 500', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const boundary = '----rma-missing-file';
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const created = await app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: uploadPayload(boundary, pngBytes)
    });
    assert.equal(created.statusCode, 201, created.body);
    const row = db.prepare('SELECT stored_path FROM entry_attachments WHERE id = ?').get(created.json().id);
    rmSync(row.stored_path, { force: true });
    const fetched = await app.inject({ method: 'GET', url: `/api/entries/${entryId}/attachments/${created.json().id}`, headers });
    assert.equal(fetched.statusCode, 404, fetched.body);
    assert.equal(fetched.json().error, 'not_found');
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});


test('attachment upload normalizes multipart failures to documented error codes', async () => {
  const { app, db, headers, contractId } = await setup();
  try {
    const entry = await app.inject({ method: 'POST', url: '/api/entries', headers, payload: entryPayload({ contractId }) });
    const entryId = entry.json().id;
    const wrongFormat = await app.inject({ method: 'POST', url: `/api/entries/${entryId}/attachments`, headers, payload: { file: 'not-multipart' } });
    assert.equal(wrongFormat.statusCode, 415, wrongFormat.body);
    assert.equal(wrongFormat.json().error, 'unsupported_media_type');
    const boundary = '----rma-too-large';
    const oversized = uploadPayload(boundary, Buffer.alloc(2 * 1024 * 1024 + 1, 0x41));
    const tooLarge = await app.inject({
      method: 'POST', url: `/api/entries/${entryId}/attachments`, headers: { ...headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
      payload: oversized
    });
    assert.equal(tooLarge.statusCode, 413, tooLarge.body);
    assert.equal(tooLarge.json().error, 'file_too_large');
    assert.equal(db.prepare('SELECT count(*) AS n FROM entry_attachments WHERE entry_id = ?').get(entryId).n, 0);
  } finally { await app.close(); rmSync(config.photosDir, { recursive: true, force: true }); }
});
