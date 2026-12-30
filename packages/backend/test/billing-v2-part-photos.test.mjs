import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, existsSync, rmSync } from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setup, entryPayload, config } from './helpers.mjs';

const require = createRequire(import.meta.url);
const fsp = require('node:fs/promises');
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const req = (ctx, method, url, payload) => ctx.app.inject({ method, url, headers: ctx.headers, ...(payload === undefined ? {} : { payload }) });
const ok = (r, status = 200) => { assert.equal(r.statusCode, status, r.body); return r.body ? (r.headers['content-type']?.includes('json') ? r.json() : r.body) : null; };
const jpeg = (label = 'foto') => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(`jpeg-${label}`), Buffer.from([0xff, 0xd9])]);
// Every fixture carries its own body: identical bytes are the same photo, and the duplicate rule
// below is about content, so a placeholder reused across uploads would be a duplicate by design.
const png = (label = 'png') => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.from(`png-${label}`)]);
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
  const entry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '08:00', end: '09:00', equipmentIds: [ctx.equipmentId] })), 201);
  const part = ok(await req(ctx, 'POST', '/api/parts', { entryId: entry.id, equipmentId: ctx.equipmentId, name: 'Peça', costCents: 1000 }), 201);
  const upload = (options = {}) => {
    const form = multipart(options);
    return ctx.app.inject({ method: 'POST', url: `/api/parts/${part.id}/photos`, headers: { ...ctx.headers, ...form.headers }, payload: form.payload });
  };
  return { ctx, entry, part, upload };
}
const partDir = part => join(config.photosDir, 'parts', part.id);
// A photo stored before `content_hash` existed: the row has no digest, so only its bytes can say
// whether a new upload repeats it. Seeded directly because the public upload always writes a digest.
async function legacyPhoto(ctx, part, { kind = 'BEFORE', body = jpeg('legado'), withFile = true, filename = 'legado.jpg', storedPath: customPath } = {}) {
  const id = randomUUID();
  const directory = partDir(part);
  await mkdir(directory, { recursive: true });
  const storedPath = customPath ?? join(directory, `${id}.jpg`);
  if (withFile) {
    await mkdir(dirname(storedPath), { recursive: true });
    await writeFile(storedPath, body);
  }
  ctx.db.prepare(
    'INSERT INTO part_photos (id, part_id, kind, filename, content_type, stored_path, size_bytes, created_at) VALUES (?,?,?,?,?,?,?,?)'
  ).run(id, part.id, kind, filename, 'image/jpeg', storedPath, body.length, new Date().toISOString());
  assert.equal(ctx.db.prepare('SELECT content_hash FROM part_photos WHERE id = ?').get(id).content_hash, null, 'the seeded row keeps a null digest');
  return { id, storedPath, body };
}

test('photos accept valid images only with MIME and magic bytes, up to 5 per kind', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const first = ok(await upload(), 201);
    assert.equal(first.kind, 'BEFORE');
    const after = ok(await upload({ kind: 'AFTER', contentType: 'image/png', filename: 'depois.png', body: png('depois') }), 201);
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
    for (let i = 0; i < 4; i += 1) ok(await upload({ body: jpeg(`antes-${i}`) }), 201);
    const sixthBefore = await upload({ body: jpeg('antes-6') });
    assert.equal(sixthBefore.statusCode, 409);
    assert.equal(sixthBefore.json().error, 'photo_limit_reached');
    for (let i = 0; i < 4; i += 1) ok(await upload({ kind: 'AFTER', contentType: 'image/png', filename: `depois-${i}.png`, body: png(`depois-${i}`) }), 201);
    const sixthAfter = await upload({ kind: 'AFTER', contentType: 'image/png', filename: 'depois-6.png', body: png('depois-6') });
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
    const otherEntry = ok(await req(ctx, 'POST', '/api/entries', entryPayload({ contractId: ctx.contractId, start: '10:00', end: '11:00', equipmentIds: [ctx.equipmentId] })), 201);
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

// H18: the same image could be uploaded twice into the same column, and the history then showed
// the identical photo twice. The rule is content-based (the filename a phone generates is not the
// evidence), specific about what to do, and it must not block a legitimate re-upload after the
// operator deletes the photo and adds it again.
test('the same image is refused inside the same column, by content, until it is deleted', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const sameImage = jpeg('mesma-foto');
    const original = ok(await upload({ filename: 'antes.jpg', body: sameImage }), 201);
    const again = await upload({ filename: 'antes.jpg', body: sameImage });
    assert.equal(again.statusCode, 409, 'a duplicate inside the same column is refused');
    assert.equal(again.json().error, 'photo_duplicate');
    assert.equal(again.json().kind, 'BEFORE');
    assert.match(String(again.json().message ?? ''), /já está na coluna Antes/i, 'the rejection names the column');
    assert.match(String(again.json().message ?? ''), /Exclua .*outra imagem/i, 'the rejection says how to proceed');
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 1, 'the duplicate is not stored');
    assert.equal(readdirSync(partDir(part)).length, 1, 'the refused duplicate leaves no file');

    // Renaming the file does not change the image: this is what a phone re-export does.
    assert.equal((await upload({ filename: 'IMG_0002.jpg', body: sameImage })).json().error, 'photo_duplicate');
    // The identical bytes in the other column are different evidence, not a duplicate.
    const other = ok(await upload({ kind: 'AFTER', filename: 'depois.jpg', body: sameImage }), 201);
    assert.equal(other.kind, 'AFTER');
    // Allowing the other column must not weaken the rule in the original one.
    const repeatedBefore = await upload({ filename: 'antes-2.jpg', body: sameImage });
    assert.equal(repeatedBefore.statusCode, 409, 'the same image is still refused in its own column');
    assert.equal(repeatedBefore.json().error, 'photo_duplicate');
    assert.equal(repeatedBefore.json().kind, 'BEFORE');
    assert.equal(readdirSync(partDir(part)).length, 2, 'only the two accepted columns were stored');

    // After deleting the photo the operator can add that same image again.
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${original.id}`)).statusCode, 204);
    const reuploaded = ok(await upload({ filename: 'antes.jpg', body: sameImage }), 201);
    assert.equal(reuploaded.kind, 'BEFORE');
    const list = ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`));
    assert.equal(list.filter(photo => photo.kind === 'BEFORE').length, 1);
    assert.equal(list.filter(photo => photo.kind === 'AFTER').length, 1);
  } finally { await ctx.app.close(); }
});

// H18 follow-up R3-003: photos stored before `content_hash` existed keep a null digest, so the
// column check alone cannot see them. Their readable bytes are still the evidence, the comparison
// stays inside the same column, and deleting the legacy photo frees the image again.
test('a photo stored without a digest is still compared by its bytes in its own column', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const shared = jpeg('legado');
    const legacy = await legacyPhoto(ctx, part, { body: shared });
    const repeated = await upload({ filename: 'renomeada.jpg', body: shared });
    assert.equal(repeated.statusCode, 409, 'the legacy file is read and its bytes match');
    assert.equal(repeated.json().error, 'photo_duplicate');
    assert.equal(repeated.json().kind, 'BEFORE');
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 1, 'the duplicate is not stored');
    assert.equal(readdirSync(partDir(part)).length, 1, 'the refused upload leaves no file');

    // The same bytes in the other column remain a different finding, even against a legacy row.
    const other = ok(await upload({ kind: 'AFTER', filename: 'depois.jpg', body: shared }), 201);
    assert.equal(other.kind, 'AFTER');

    // Deleting the legacy photo clears the evidence: the same image can be added again.
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${legacy.id}`)).statusCode, 204);
    const reuploaded = ok(await upload({ filename: 'nova.jpg', body: shared }), 201);
    assert.equal(reuploaded.kind, 'BEFORE');
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).filter(photo => photo.kind === 'BEFORE').length, 1);
  } finally { await ctx.app.close(); }
});

// Path confinement: only this part's storage directory is evidence. A legacy row that points
// elsewhere (here, through `..`) cannot make the server read or compare that file.
test('a legacy row outside the part storage does not reject an upload', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const shared = jpeg('fora');
    const outsideDir = join(config.photosDir, 'parts');
    await mkdir(outsideDir, { recursive: true });
    const outside = join(outsideDir, 'fora-da-peca.jpg');
    await writeFile(outside, shared);
    const traversal = join(partDir(part), '..', 'fora-da-peca.jpg');
    const legacy = await legacyPhoto(ctx, part, { body: shared, withFile: false, storedPath: traversal, filename: 'fora.jpg' });

    const accepted = ok(await upload({ filename: 'fora.jpg', body: shared }), 201);
    assert.equal(accepted.kind, 'BEFORE');
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).map(photo => photo.id).sort(), [legacy.id, accepted.id].sort());
    assert.equal((await readFile(outside)).equals(shared), true, 'the outside file is untouched');
  } finally { await ctx.app.close(); }
});

// Symlinks are not part of the storage layout: a link inside the part directory cannot borrow an
// external file as evidence, even when its bytes match the upload.
test('a legacy row that is a symlink cannot reject an upload', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const shared = jpeg('link');
    const target = join(config.photosDir, 'alvo.jpg');
    await writeFile(target, shared);
    const directory = partDir(part);
    await mkdir(directory, { recursive: true });
    const link = join(directory, `${randomUUID()}.jpg`);
    await symlink(target, link);
    const legacy = await legacyPhoto(ctx, part, { body: shared, withFile: false, storedPath: link, filename: 'link.jpg' });

    const accepted = ok(await upload({ filename: 'link.jpg', body: shared }), 201);
    assert.equal(accepted.kind, 'BEFORE');
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).map(photo => photo.id).sort(), [legacy.id, accepted.id].sort());
    assert.equal((await readFile(target)).equals(shared), true, 'the link target is untouched');
  } finally { await ctx.app.close(); }
});

// Ancestor symlink: the part directory is a link to an external tree, so the stored path looks
// lexically correct while the bytes come from outside. The storage contract is one flat directory
// per part; a symlinked ancestor is not evidence.
test('a legacy row behind a symlinked part directory is not evidence', async () => {
  const { ctx, part, upload } = await fixture();
  const external = await mkdtemp(join(tmpdir(), 'rma-legacy-ancestor-'));
  try {
    const shared = jpeg('ancestral');
    const name = `${randomUUID()}.jpg`;
    await writeFile(join(external, name), shared);
    const directory = partDir(part);
    await mkdir(dirname(directory), { recursive: true });
    await symlink(external, directory);
    const legacy = await legacyPhoto(ctx, part, { body: shared, withFile: false, storedPath: join(directory, name), filename: 'ancestral.jpg' });

    const accepted = ok(await upload({ filename: 'ancestral.jpg', body: shared }), 201);
    assert.equal(accepted.kind, 'BEFORE');
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).map(photo => photo.id).sort(), [legacy.id, accepted.id].sort());
    assert.equal((await readFile(join(external, name))).equals(shared), true, 'the external legacy file is untouched');
  } finally {
    await ctx.app.close();
    await rm(external, { recursive: true, force: true });
  }
});

// The legacy read is a comparison aid, not a new precondition: a row whose file is gone cannot
// reject a valid upload, and a legacy image with the upload's size is compared by content, not size.
test('an unreadable legacy file neither blocks an upload nor hides a same-sized image', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const missing = jpeg('sumiu');
    const different = jpeg('outra');
    assert.equal(missing.length, different.length, 'the fixtures have the same length and different bytes');
    await legacyPhoto(ctx, part, { body: missing, withFile: false });
    await legacyPhoto(ctx, part, { body: different, filename: 'outra.jpg' });

    const accepted = ok(await upload({ filename: 'sumiu.jpg', body: missing }), 201);
    assert.equal(accepted.kind, 'BEFORE');
    // The new row carries a digest, so a second upload is refused by the canonical column check.
    const second = await upload({ filename: 'sumiu-2.jpg', body: missing });
    assert.equal(second.statusCode, 409);
    assert.equal(second.json().error, 'photo_duplicate');
    // The readable legacy image is still compared byte by byte, despite matching the size.
    const legacyRepeat = await upload({ filename: 'outra-2.jpg', body: different });
    assert.equal(legacyRepeat.statusCode, 409);
    assert.equal(legacyRepeat.json().error, 'photo_duplicate');
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 3);
  } finally { await ctx.app.close(); }
});

// A legacy duplicate does not change the quota: a full column keeps reporting the limit, not the
// duplicate, and no extra file survives the refusal.
test('a full column still reports its limit when the upload repeats a legacy photo', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const repeatedBytes = jpeg('cheia');
    await legacyPhoto(ctx, part, { body: repeatedBytes, filename: 'cheia.jpg' });
    for (let i = 0; i < 4; i += 1) await legacyPhoto(ctx, part, { body: jpeg(`cheia-${i}`), filename: `cheia-${i}.jpg` });
    const rejected = await upload({ filename: 'cheia-2.jpg', body: repeatedBytes });
    assert.equal(rejected.statusCode, 409);
    assert.equal(rejected.json().error, 'photo_limit_reached');
    assert.equal(rejected.json().limit, 5);
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 5);
    assert.equal(readdirSync(partDir(part)).length, 5, 'the refused upload leaves no file');
  } finally { await ctx.app.close(); }
});

// The decision stays inside the existing IMMEDIATE transaction: concurrent uploads of one image
// (with and without a legacy row in the column) cannot both be stored.
test('concurrent uploads of the same image keep exactly one photo per column', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const shared = jpeg('corrida');
    const [first, second] = await Promise.all([
      upload({ filename: 'a.jpg', body: shared }),
      upload({ filename: 'b.jpg', body: shared })
    ]);
    assert.deepEqual([first.statusCode, second.statusCode].sort(), [201, 409], `${first.body} / ${second.body}`);
    assert.equal(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).length, 1);
    assert.equal(readdirSync(partDir(part)).length, 1, 'the rejected upload removes its file');

    // The same race against a legacy photo: both are refused and the legacy evidence stays alone.
    const winner = ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`))[0];
    assert.equal((await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${winner.id}`)).statusCode, 204);
    const legacy = await legacyPhoto(ctx, part, { body: shared });
    const [third, fourth] = await Promise.all([
      upload({ filename: 'c.jpg', body: shared }),
      upload({ filename: 'd.jpg', body: shared })
    ]);
    assert.equal(third.statusCode, 409, third.body);
    assert.equal(fourth.statusCode, 409, fourth.body);
    assert.deepEqual(ok(await req(ctx, 'GET', `/api/parts/${part.id}/photos`)).map(photo => photo.id), [legacy.id]);
    assert.equal(readdirSync(partDir(part)).length, 1, 'both rejected uploads remove their files');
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

test('a normal-sized photo is accepted and an oversized one is rejected with a message', async () => {  const { setup } = await import('./helpers.mjs');
  const ctx = await setup();
  try {
    const { randomUUID } = await import('node:crypto');
    const entry = (await ctx.app.inject({ method: 'POST', url: '/api/entries', headers: ctx.headers, payload: { clientUuid: randomUUID(), contractId: ctx.contractId, date: '2026-09-02', attendance: 'BILLED', start: '08:00', end: '09:00', equipmentIds: [ctx.equipmentId], materials: [] } })).json();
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

test('part photo delete keeps the stored file when the row delete fails', async () => {
  const { ctx, part, upload } = await fixture();
  try {
    const photo = ok(await upload(), 201);
    const row = ctx.db.prepare('SELECT stored_path FROM part_photos WHERE id = ?').get(photo.id);
    ctx.db.exec("CREATE TRIGGER forced_part_photo_delete_failure BEFORE DELETE ON part_photos BEGIN SELECT RAISE(ABORT, 'forced_delete_failure'); END");
    const result = await req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${photo.id}`);
    assert.equal(result.statusCode, 500, result.body);
    assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM part_photos WHERE id = ?').get(photo.id).n, 1, 'the row survived the rolled-back transaction');
    assert.equal(existsSync(row.stored_path), true, 'the file is removed only after a committed delete');
  } finally { await ctx.app.close(); rmSync(partDir(part), { recursive: true, force: true }); }
});

test('part photo delete racing a closing never removes evidence from a closed month', async () => {
  const { ctx, entry, part, upload } = await fixture();
  const originalRm = fsp.rm;
  const entered = deferred(), release = deferred();
  let deleting;
  try {
    const photo = ok(await upload(), 201);
    const row = ctx.db.prepare('SELECT stored_path FROM part_photos WHERE id = ?').get(photo.id);
    const closing = ok(await req(ctx, 'POST', '/api/closings', { contractId: ctx.contractId, month: entry.date.slice(0, 7) }), 201);
    fsp.rm = async (path, options) => {
      if (String(path) === row.stored_path) {
        entered.resolve();
        await release.promise;
      }
      return originalRm(path, options);
    };
    syncBuiltinESMExports();
    deleting = req(ctx, 'DELETE', `/api/parts/${part.id}/photos/${photo.id}`);
    await entered.promise;
    const sent = ok(await req(ctx, 'POST', `/api/closings/${closing.id}/transition`, { to: 'SENT' }), 200);
    assert.equal(sent.state, 'SENT');
    const rowAtClose = ctx.db.prepare('SELECT count(*) AS n FROM part_photos WHERE id = ?').get(photo.id).n;
    release.resolve();
    const result = await deleting;
    if (rowAtClose === 1) {
      assert.equal(result.statusCode, 409, `evidence present when the month closed must not be deleted: ${result.body}`);
      assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM part_photos WHERE id = ?').get(photo.id).n, 1);
      assert.equal(existsSync(row.stored_path), true);
    } else {
      assert.equal(result.statusCode, 204, result.body);
      assert.equal(ctx.db.prepare('SELECT count(*) AS n FROM part_photos WHERE id = ?').get(photo.id).n, 0);
      assert.equal(existsSync(row.stored_path), false);
    }
  } finally {
    release.resolve();
    if (deleting) await deleting.catch(() => {});
    fsp.rm = originalRm;
    syncBuiltinESMExports();
    await ctx.app.close();
    rmSync(partDir(part), { recursive: true, force: true });
  }
});
