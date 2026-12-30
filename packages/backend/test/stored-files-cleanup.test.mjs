import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setup, entryPayload, config } from './helpers.mjs';

// Audit 2026-12 · M1 (T3): deleting a part, deleting an entry or emptying the trash
// removed the database rows but left the stored files on disk, contradicting the
// guide ("apagadas de vez") and leaking client evidence into the volume forever.
// Only the single-photo and single-attachment deletes removed their file.
// Since the server guard of 27/12/2026 an entry that still has attachments
// cannot be deleted at all (409 entry_has_attachments), so entry deletion no
// longer cascades attachment files: that cleanup now happens on the single
// attachment delete (and, wholesale, on the trash purge below).

const jpeg = (label = 'foto') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(`jpeg-${label}`), Buffer.from([0xff, 0xd9])]);
const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function photoForm(label) {
  const boundary = `----rma${Math.random().toString(16).slice(2)}`;
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\nBEFORE\r\n`),
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="foto.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`),
    jpeg(label),
    Buffer.from(`\r\n--${boundary}--\r\n`)
  ]);
  return { payload, headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function partWithPhoto(ctx, label) {
  const entry = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', equipmentIds: [ctx.equipmentId] }) });
  assert.equal(entry.statusCode, 201, entry.body);
  const part = await ctx.app.inject({ method: 'POST', url: '/api/parts', headers: ctx.headers, payload: { entryId: entry.json().id, equipmentId: ctx.equipmentId, name: 'Peça', costCents: 1000 } });
  assert.equal(part.statusCode, 201, part.body);
  const form = photoForm(label);
  const photo = await ctx.app.inject({ method: 'POST', url: `/api/parts/${part.json().id}/photos`, headers: { ...ctx.headers, ...form.headers }, payload: form.payload });
  assert.equal(photo.statusCode, 201, photo.body);
  const row = ctx.db.prepare('SELECT stored_path FROM part_photos WHERE part_id = ?').get(part.json().id);
  assert.ok(existsSync(row.stored_path), 'the uploaded photo is on disk before the delete');
  return { entryId: entry.json().id, partId: part.json().id, storedPath: row.stored_path };
}

async function entryWithAttachment(ctx) {
  const entry = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: ctx.contractId }) });
  assert.equal(entry.statusCode, 201, entry.body);
  const boundary = '----rma-test-boundary';
  const created = await ctx.app.inject({
    method: 'POST', url: `/api/entries/${entry.json().id}/attachments`, headers: { ...ctx.headers, 'content-type': `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="nota.png"\r\nContent-Type: image/png\r\n\r\n`), Buffer.from(png), Buffer.from(`\r\n--${boundary}--\r\n`)])
  });
  assert.equal(created.statusCode, 201, created.body);
  const row = ctx.db.prepare('SELECT stored_path FROM entry_attachments WHERE entry_id = ?').get(entry.json().id);
  assert.ok(existsSync(row.stored_path), 'the uploaded attachment is on disk before the delete');
  return { entryId: entry.json().id, storedPath: row.stored_path };
}

test('deleting a part removes its photo files and its directory', async () => {
  const ctx = await setup();
  try {
    const { partId, storedPath } = await partWithPhoto(ctx, 'peca-apagada');
    assert.equal((await ctx.app.inject({ method: 'DELETE', url: `/api/parts/${partId}`, headers: ctx.headers })).statusCode, 204);
    assert.equal(existsSync(storedPath), false, 'the photo file dies with its part');
    assert.equal(existsSync(dirname(storedPath)), false, 'the empty part directory goes too');
  } finally { await ctx.app.close(); }
});

test('an entry with attachments refuses deletion; deleting the attachment removes its file', async () => {
  const ctx = await setup();
  try {
    const { entryId, storedPath } = await entryWithAttachment(ctx);
    const blocked = await ctx.app.inject({ method: 'DELETE', url: `/api/entries/${entryId}`, headers: ctx.headers });
    assert.equal(blocked.statusCode, 409, blocked.body);
    assert.equal(blocked.json().error, 'entry_has_attachments');
    assert.ok(existsSync(storedPath), 'the refused delete leaves the file in place');
    const attachmentId = ctx.db.prepare('SELECT id FROM entry_attachments WHERE entry_id = ?').get(entryId).id;
    assert.equal((await ctx.app.inject({ method: 'DELETE', url: `/api/entries/${entryId}/attachments/${attachmentId}`, headers: ctx.headers })).statusCode, 204);
    assert.equal(existsSync(storedPath), false, 'the attachment file dies with its attachment');
  } finally { await ctx.app.close(); }
});

test('emptying the trash removes the stored files of purged contracts', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'rma-purge-files-'));
  const ctx = await setup();
  const previous = ctx.app.config.backupDir;
  ctx.app.config.backupDir = directory;
  try {
    const doomed = await partWithPhoto(ctx, 'peca-purgada');
    const attached = await entryWithAttachment(ctx);
    // A second, live contract of the same client with its own part photo:
    // the purge must not touch its files.
    const liveContract = (await ctx.app.inject({ method: 'POST', url: '/api/contracts', headers: ctx.headers, payload: { clientId: ctx.clientId, billingMode: 'HOURLY_FROM_FIRST_VISIT', contractType: 'VARIABLE' } })).json();
    const rates = await ctx.app.inject({ method: 'POST', url: `/api/contracts/${liveContract.id}/rates`, headers: ctx.headers, payload: { effectiveFrom: '2026-01-01', normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normalRateCents: 20000, extraRateCents: 28600, specialRateCents: 33000, lunchMinutes: 60, dinnerMinutes: 60 } });
    assert.equal(rates.statusCode, 201, rates.body);
    const liveEntry = await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: entryPayload({ contractId: liveContract.id, start: '08:00', end: '09:00', equipmentIds: [ctx.equipmentId] }) });
    assert.equal(liveEntry.statusCode, 201, liveEntry.body);
    const livePart = await ctx.app.inject({ method: 'POST', url: '/api/parts', headers: ctx.headers, payload: { entryId: liveEntry.json().id, equipmentId: ctx.equipmentId, name: 'Peça viva', costCents: 1000 } });
    assert.equal(livePart.statusCode, 201, livePart.body);
    const liveForm = photoForm('peca-viva');
    const livePhoto = await ctx.app.inject({ method: 'POST', url: `/api/parts/${livePart.json().id}/photos`, headers: { ...ctx.headers, ...liveForm.headers }, payload: liveForm.payload });
    assert.equal(livePhoto.statusCode, 201, livePhoto.body);
    const livePath = ctx.db.prepare('SELECT stored_path FROM part_photos WHERE part_id = ?').get(livePart.json().id).stored_path;

    ctx.db.prepare('UPDATE contracts SET deleted_at = ? WHERE id = ?').run(new Date().toISOString(), ctx.contractId);
    const response = await ctx.app.inject({ method: 'POST', url: '/api/trash/purge', headers: ctx.headers, payload: { kind: 'contracts' } });
    assert.equal(response.statusCode, 200, response.body);
    assert.equal(existsSync(doomed.storedPath), false, 'the purged part photo leaves the disk');
    assert.equal(existsSync(dirname(doomed.storedPath)), false, 'the purged part directory goes too');
    assert.equal(existsSync(attached.storedPath), false, 'the purged entry attachment leaves the disk');
    assert.equal(existsSync(dirname(attached.storedPath)), false, 'the purged entry directory goes too');
    assert.ok(existsSync(livePath), 'a live part photo is untouched by the purge');
  } finally { ctx.app.config.backupDir = previous; await ctx.app.close(); rmSync(directory, { recursive: true, force: true }); }
});
