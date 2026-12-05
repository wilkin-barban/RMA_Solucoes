import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setup, entryPayload, config } from './helpers.mjs';

const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.body ? (r.headers['content-type']?.includes('json') ? r.json() : r.body) : null; };
const jpeg = (label = 'foto') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(`jpeg-${label}`), Buffer.from([0xff, 0xd9])]);
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from('png-body')]);
const pdf = () => Buffer.from('%PDF-1.4 fake');

function multipart({ kind = 'BEFORE', filename = 'foto.jpg', contentType = 'image/jpeg', body = jpeg(), kindAfterFile = false } = {}) {
  const boundary = `----rma${Math.random().toString(16).slice(2)}`;
  const field = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="kind"\r\n\r\n${kind}\r\n`);
  const filePart = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${contentType}\r\n\r\n`),
    body,
    Buffer.from('\r\n')
  ]);
  const chunks = [];
  if (kind !== null && !kindAfterFile) chunks.push(field);
  chunks.push(filePart);
  if (kind !== null && kindAfterFile) chunks.push(field);
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), headers: { ...{}, 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

async function fixture() {
  const ctx = await setup();
  const entry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00' })), 201);
  const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça', costCents: 1000 }), 201);
  const upload = (options = {}) => {
    const form = multipart(options);
    return ctx.app.inject({ method: 'POST', url: `/api/parts/${part.id}/photos`, headers: { ...ctx.headers, ...form.headers }, payload: form.payload });
  };
  return { ctx, entry, part, upload };
}
const partDir = part => join(config.photosDir, 'parts', part.id);

test('photos accept valid images only with MIME and magic bytes, up to 5 per kind', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const first = ok(await upload(), 201);
    assert.equal(first.kind, 'BEFORE');
    const after = ok(await upload({ kind: 'AFTER', contentType: 'image/png', filename: 'depois.png', body: png() }), 201);
    assert.equal(after.kind, 'AFTER');
    const list = ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`));
    assert.deepEqual(list.map(p => p.kind), ['BEFORE', 'AFTER']);
    assert.deepEqual(Object.keys(list[0]).sort(), ['contentType', 'createdAt', 'id', 'kind', 'sizeBytes']);

    // streaming requires a session and the photo must belong to the part
    assert.equal((await ctx.app.inject({ method: 'GET', url: `/api/parts/${part.id}/photos/${first.id}` })).statusCode, 401);
    const streamed = await req(ctx, 'GET', `/api/parts/${part.id}/photos/${first.id}`);
    assert.equal(streamed.statusCode, 200);
    assert.equal(streamed.headers['content-type'], 'image/jpeg');
    assert.ok(streamed.rawPayload.length > 0);

    const disguised = await upload({ filename: 'nota.pdf', contentType: 'application/pdf', body: pdf() });
    assert.equal(disguised.statusCode, 415);
    assert.equal(disguised.json().error, 'unsupported_media_type');
    const mislabeled = await upload({ filename: 'falsa.jpg', contentType: 'image/jpeg', body: pdf() });
    assert.equal(mislabeled.statusCode, 415, 'magic bytes must match the declared MIME');
    assert.equal((await upload({ kind: null })).json().error, 'invalid_kind');
    assert.equal((await upload({ kind: 'SIDEWAYS' })).statusCode, 400);

    // fill BEFORE to 5 and reject the 6th, then fill AFTER to 5 and reject the 6th
    for (let i = 0; i < 4; i += 1) ok(await upload({ label: i }), 201);
    const sixthBefore = await upload();
    assert.equal(sixthBefore.statusCode, 409);
    assert.equal(sixthBefore.json().error, 'photo_limit_reached');
    for (let i = 0; i < 4; i += 1) ok(await upload({ kind: 'AFTER', contentType: 'image/png', body: png() }), 201);
    const sixthAfter = await upload({ kind: 'AFTER', contentType: 'image/png', body: png() });
    assert.equal(sixthAfter.statusCode, 409);
    assert.equal(sixthAfter.json().error, 'photo_limit_reached');
    const files = readdirSync(partDir(part));
    assert.equal(files.length, 10, 'only the ten accepted files are stored');
  } finally { await ctx.app.close(); }
});

test('a closed month blocks upload and delete, and failed uploads leave no file', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const photo = ok(await upload(), 201);
    const stored = join(partDir(part), readdirSync(partDir(part))[0]);
    assert.equal(existsSync(stored), true);
    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: '2026-09' }), 201);
    ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }));
    const blocked = await upload();
    assert.equal(blocked.statusCode, 409);
    assert.equal(blocked.json().error, 'closing_closed');
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${photo.id}`)).json().error, 'closing_closed');
    assert.equal(readdirSync(partDir(part)).length, 1, 'the blocked upload wrote nothing');
  } finally { await ctx.app.close(); }
});

test('a photo cannot be read or deleted through another part', async () => {
  const { ctx, entry, part, upload } = await fixture();
  try {
    const photo = ok(await upload(), 201);
    const otherEntry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '10:00', end: '11:00' })), 201);
    const otherPart = ok(await req(ctx, 'POST', '/api/parts', { entryId: otherEntry.id, equipmentId: ctx.equipmentId, name: 'Outra', costCents: 500 }), 201);
    assert.equal((await req(ctx, 'GET', `/api/parts/${otherPart.id}/photos/${photo.id}`)).statusCode, 404);
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${otherPart.id}/photos/${photo.id}`)).statusCode, 404);
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 1);
  } finally { await ctx.app.close(); }
});

test('the kind field is read even when the client sends it after the file', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const created = ok(await upload({ kindAfterFile: true }), 201);
    assert.equal(created.kind, 'BEFORE');
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 1);
  } finally { await ctx.app.close(); }
});

test('deleting a photo removes both the row and the stored file', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const photo = ok(await upload(), 201);
    const stored = join(partDir(part), readdirSync(partDir(part))[0]);
    assert.equal(existsSync(stored), true);
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${photo.id}`)).statusCode, 204);
    assert.equal(existsSync(stored), false, 'the file is gone');
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)), []);
  } finally { await ctx.app.close(); }
});

test('a normal-sized photo is accepted and an oversized one is rejected with a message', async () => {
  const { setup } = await import('./helpers.mjs');
  const ctx = await setup();
  try {
    const { randomUUID } = await import('node:crypto');
    const entry = (await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: { clientUuid: randomUUID(), contractId: ctx.contractId, date: '2026-09-02', attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [], materials: [] } })).json();
    const part = (await ctx.app.inject({ method: 'POST', url: '/api/parts', headers: ctx.headers, payload: { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça', costCents: 1000 } })).json();
    // A real PNG header followed by padding to ~3 MB: bigger than the old 2 MB global limit, well
    // inside the documented 10 MB per-photo limit.
    const header = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const medium = Buffer.concat([header, Buffer.alloc(3 * 1024 * 1024, 0)]);
    const form = new FormData();
    form.append('kind', 'BEFORE');
    form.append('file', new Blob([medium], { type: 'image/png' }), 'media.png');
    const accepted = await ctx.app.inject({ method: 'POST', url: `/api/parts/${part.id}/photos`, headers: ctx.headers, payload: form });
    assert.equal(accepted.statusCode, 201, `a 3 MB photo must be accepted: ${accepted.body}`);

    const huge = Buffer.concat([header, Buffer.alloc(11 * 1024 * 1024, 0)]);
    const bigForm = new FormData();
    bigForm.append('kind', 'AFTER');
    bigForm.append('file', new Blob([huge], { type: 'image/png' }), 'grande.png');
    const rejected = await ctx.app.inject({ method: 'POST', url: `/api/parts/${part.id}/photos`, headers: ctx.headers, payload: bigForm });
    assert.equal(rejected.statusCode, 413, `an 11 MB photo must be rejected: ${rejected.body}`);
    assert.equal(rejected.json().error, 'file_too_large', 'the rejection names the reason');
    assert.ok(String(rejected.json().message ?? '').length > 10, 'the rejection carries a readable message');
  } finally { await ctx.app.close(); }
});
