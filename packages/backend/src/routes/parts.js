import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import { auditContext } from '../services/request-context.js';
import { removeStoredFiles } from '../services/stored-files.js';

const now = () => new Date().toISOString();
const idParam = z.object({ id: z.uuid() });
const partInput = z.strictObject({
  entryId: z.uuid(),
  equipmentId: z.uuid(),
  name: z.string().min(1).max(200).regex(/\S/),
  costCents: z.number().int().nonnegative().max(100_000_000),
  notes: z.string().max(2000).optional()
});
const partUpdate = z.strictObject({
  equipmentId: z.uuid(),
  name: z.string().min(1).max(200).regex(/\S/),
  costCents: z.number().int().nonnegative().max(100_000_000),
  notes: z.string().max(2000).optional(),
  // Optional for compatibility: when present it pins the update to the version the operator read.
  version: z.number().int().nonnegative().optional()
});
const listQuery = z.strictObject({ entryId: z.uuid() });

const bad = (reply, issues) => reply.code(400).send({ error: 'invalid_request', issues });

// A part is only valid while its month is still a draft: a closed month keeps its frozen
// snapshot, so changing its parts after the fact would silently diverge from the invoice.
const entryContext = (db, entryId) => db.prepare(
  `SELECT e.id, e.contract_id, e.date, c.client_id AS client_id, c.billing_mode
   FROM service_entries e JOIN contracts c ON c.id = e.contract_id WHERE e.id = ?`
).get(entryId);
const monthClosed = (db, contractId, date) => Boolean(db.prepare(
  `SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ? AND state != 'DRAFT'`
).get(contractId, String(date).slice(0, 7)));
const sameClient = (db, entry, equipmentId) => db.prepare(
  'SELECT id FROM equipments WHERE id = ? AND client_id = ?'
).get(equipmentId, entry.client_id);
// A part is installed on a machine that took part in that visit: the link in
// entry_equipments is the evidence that the machine was really there. Without it
// the part would add to the month total while leaving the equipment history and
// deletion/move guards blind to it.
const linkedToEntry = (db, entryId, equipmentId) => Boolean(db.prepare(
  'SELECT 1 FROM entry_equipments WHERE entry_id = ? AND equipment_id = ?'
).get(entryId, equipmentId));
// The part history is part of the operation, not a best-effort side effect: the audit insert runs
// inside the same transaction, so a failure rolls the mutation back instead of committing a part
// with no trace of who created, changed or deleted it.
const audit = (db, request, action, partId) => {
  const { clientOrigin, correlationId } = auditContext(request);
  db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), 'part', partId, action, request.user.sub, now(), clientOrigin, correlationId);
};
const mapPart = row => ({
  id: row.id, entryId: row.entry_id, clientId: row.client_id, equipmentId: row.equipment_id,
  name: row.name, costCents: row.cost_cents, notes: row.notes ?? null,
  createdAt: row.created_at, updatedAt: row.updated_at, version: row.version ?? 0,
  photos: Number(row.photo_count ?? 0)
});

const photoKinds = z.enum(['BEFORE', 'AFTER']);
const photoParam = z.object({ id: z.uuid(), photoId: z.uuid() });
const imageTypes = { 'image/jpeg': { extension: '.jpg', magic: [0xff, 0xd8, 0xff] }, 'image/png': { extension: '.png', magic: [0x89, 0x50, 0x4e, 0x47] } };
const MAX_PHOTOS_PER_KIND = 5;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const PHOTO_TOO_LARGE = { error: 'file_too_large', message: 'A foto excede 10 MB. Escolha um arquivo menor e tente novamente.' };
// H18: two uploads of the same image in one column are one evidence, not two. The comparison is
// the bytes (a phone renames every export), and the digest is stored with the photo so later uploads
// are compared without reading the file back.
const photoDigest = buffer => createHash('sha256').update(buffer).digest('hex');
const duplicatePhoto = kind => ({
  error: 'photo_duplicate',
  kind,
  message: `Esta foto já está na coluna ${kind === 'BEFORE' ? 'Antes' : 'Depois'}. Exclua a foto repetida ou escolha outra imagem.`
});
// R3-003: photos stored before `content_hash` existed keep a null digest, so the column-only check
// cannot see them. Their bytes are evidence only under the storage contract this API writes: one
// flat directory per part, photosDir/parts/<partId>/<uuid>.<ext>, with a real (not symlinked)
// `parts` root and part directory. Both are canonicalized before a legacy file is opened; the file
// must be a direct child of that directory and is opened without following symlinks. Reads are
// bounded to the upload size plus an EOF probe, and the handle is always closed. The transaction
// below rechecks that the matched rows are unchanged and reapplies the canonical digest check, so a
// concurrent upload cannot slip between the file read and the insert. Canonicalization, the
// direct-child check and the open are separate steps: this is a check at read time, not a claim of
// resistance to a concurrent filesystem rewrite by another process. Photos are app-owned and
// immutable by contract.
const NO_FOLLOW = constants.O_NOFOLLOW ?? 0;
const NON_BLOCKING = constants.O_NONBLOCK ?? 0;
const canonicalPartDirectory = async (photosDir, partId, request) => {
  try {
    const directory = join(photosDir, 'parts', partId);
    const canonicalPhotos = await realpath(photosDir);
    const canonicalRoot = await realpath(join(photosDir, 'parts'));
    if (canonicalRoot !== join(canonicalPhotos, 'parts')) return null;
    const canonicalPart = await realpath(directory);
    if (canonicalPart !== join(canonicalRoot, partId)) return null;
    const info = await stat(canonicalPart);
    return info.isDirectory() ? resolve(directory) : null;
  } catch (error) {
    // A directory that does not exist yet cannot hold legacy evidence; any other failure is logged.
    if (error?.code !== 'ENOENT') request.log.warn({ err: error, partId }, 'part photo legacy digest check skipped an unresolvable storage directory');
    return null;
  }
};
const readExactly = async (handle, size) => {
  const bytes = Buffer.allocUnsafe(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await handle.read(bytes, offset, size - offset, offset);
    if (bytesRead === 0) return null;
    offset += bytesRead;
  }
  // One byte past the expected size proves EOF: a file that grew after stat is not digested.
  const { bytesRead: extra } = await handle.read(Buffer.allocUnsafe(1), 0, 1, size);
  return extra === 0 ? bytes : null;
};
const legacyDigestMatches = async (db, request, photosDir, partId, kind, buffer, digest) => {
  const rows = db.prepare(
    `SELECT id, stored_path FROM part_photos
     WHERE part_id = ? AND kind = ? AND content_hash IS NULL
     ORDER BY rowid LIMIT ?`
  ).all(partId, kind, MAX_PHOTOS_PER_KIND);
  if (!rows.length) return [];
  const directory = await canonicalPartDirectory(photosDir, partId, request);
  if (!directory) return [];
  const matches = [];
  for (const row of rows) {
    // Direct files only: an immediate child of the validated part directory is the sole evidence.
    if (dirname(resolve(row.stored_path)) !== directory) continue;
    let handle;
    try {
      handle = await open(row.stored_path, constants.O_RDONLY | NO_FOLLOW | NON_BLOCKING);
      const info = await handle.stat();
      if (!info.isFile() || info.size !== buffer.length) continue;
      const bytes = await readExactly(handle, buffer.length);
      if (bytes && photoDigest(bytes) === digest) matches.push({ id: row.id, storedPath: row.stored_path });
    } catch (error) {
      // A legacy file that is gone must not block an otherwise valid upload. Any other storage
      // failure is a real problem, so it is logged instead of being hidden behind the same skip.
      if (error?.code !== 'ENOENT') request.log.warn({ err: error, photoId: row.id }, 'part photo legacy digest check skipped an unreadable file');
    } finally {
      if (handle) {
        try { await handle.close(); } catch { /* the comparison already happened; close cannot change it */ }
      }
    }
  }
  return matches;
};
const isImage = (mimetype, buffer) => {
  const type = imageTypes[mimetype];
  return Boolean(type) && buffer.length > 0 && type.magic.every((byte, index) => buffer[index] === byte);
};

export function registerParts(app, { db, config }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/parts', async (request, reply) => {
      const query = listQuery.safeParse(request.query);
      if (!query.success) return bad(reply, query.error.issues);
      return db.prepare(
        `SELECT p.*, (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count
         FROM parts p WHERE p.entry_id = ? ORDER BY p.created_at, p.rowid`
      ).all(query.data.entryId).map(mapPart);
    });

    api.get('/equipments/:id/parts', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const equipment = db.prepare('SELECT id FROM equipments WHERE id = ?').get(params.data.id);
      if (!equipment) return reply.code(404).send({ error: 'not_found' });
      const photos = db.prepare('SELECT id, part_id, kind FROM part_photos');
      const byPart = new Map();
      for (const photo of photos.all()) {
        if (!byPart.has(photo.part_id)) byPart.set(photo.part_id, []);
        byPart.get(photo.part_id).push({ id: photo.id, kind: photo.kind });
      }
      return db.prepare(
        `SELECT p.*, e.date AS entry_date, e.contract_id,
                (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count
         FROM parts p JOIN service_entries e ON e.id = p.entry_id
         WHERE p.equipment_id = ? ORDER BY e.date DESC, p.created_at DESC, p.rowid DESC`
      ).all(params.data.id).map(row => ({ ...mapPart(row), entryDate: row.entry_date, contractId: row.contract_id, photos: byPart.get(row.id) ?? [] }));
    });

    api.post('/parts', async (request, reply) => {
      const parsed = partInput.safeParse(request.body);
      if (!parsed.success) return bad(reply, parsed.error.issues);
      const outcome = db.transaction(() => {
        const entry = entryContext(db, parsed.data.entryId);
        if (!entry) return { status: 400, body: { error: 'entry_required' } };
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        if (!sameClient(db, entry, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_client_mismatch' } };
        if (!linkedToEntry(db, entry.id, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_not_linked' } };
        const id = randomUUID(), timestamp = now();
        db.prepare('INSERT INTO parts (id, client_id, entry_id, equipment_id, name, cost_cents, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(id, entry.client_id, entry.id, parsed.data.equipmentId, parsed.data.name, parsed.data.costCents, parsed.data.notes ?? null, timestamp, timestamp);
        audit(db, request, 'part.created', id);
        return { status: 201, body: mapPart(db.prepare('SELECT * FROM parts WHERE id = ?').get(id)) };
      }).immediate();
      return reply.code(outcome.status).send(outcome.body);
    });

    api.put('/parts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      const parsed = partUpdate.safeParse(request.body);
      if (!params.success || !parsed.success) return bad(reply, params.success ? parsed.error.issues : params.error.issues);
      const outcome = db.transaction(() => {
        const current = db.prepare('SELECT * FROM parts WHERE id = ?').get(params.data.id);
        if (!current) return { status: 404, body: { error: 'not_found' } };
        const entry = entryContext(db, current.entry_id);
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        if (!sameClient(db, entry, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_client_mismatch' } };
        if (!linkedToEntry(db, current.entry_id, parsed.data.equipmentId)) return { status: 400, body: { error: 'equipment_not_linked' } };
        const version = Number(current.version ?? 0);
        if (parsed.data.version !== undefined && parsed.data.version !== version) return { status: 409, body: { error: 'part_version_conflict', version } };
        const changed = db.prepare('UPDATE parts SET equipment_id = ?, name = ?, cost_cents = ?, notes = ?, version = version + 1, updated_at = ? WHERE id = ? AND version = ?')
          .run(parsed.data.equipmentId, parsed.data.name, parsed.data.costCents, parsed.data.notes ?? null, now(), params.data.id, version);
        if (changed.changes !== 1) return { status: 409, body: { error: 'part_version_conflict', version } };
        audit(db, request, 'part.updated', params.data.id);
        return { status: 200, body: mapPart(db.prepare(`SELECT p.*, (SELECT count(*) FROM part_photos ph WHERE ph.part_id = p.id) AS photo_count FROM parts p WHERE p.id = ?`).get(params.data.id)) };
      }).immediate();
      return reply.code(outcome.status).send(outcome.body);
    });

    api.delete('/parts/:id', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const outcome = db.transaction(() => {
        const current = db.prepare('SELECT * FROM parts WHERE id = ?').get(params.data.id);
        if (!current) return { status: 404, body: { error: 'not_found' } };
        const entry = entryContext(db, current.entry_id);
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        // The photo rows cascade with the part; their files are collected now
        // and removed after the commit (services/stored-files.js).
        const files = db.prepare('SELECT stored_path FROM part_photos WHERE part_id = ?').all(params.data.id).map(row => row.stored_path);
        db.prepare('DELETE FROM parts WHERE id = ?').run(params.data.id);
        audit(db, request, 'part.deleted', params.data.id);
        return { status: 204, files };
      }).immediate();
      if (outcome.status === 204) { await removeStoredFiles(request.log, outcome.files); return reply.code(204).send(); }
      return reply.code(outcome.status).send(outcome.body);
    });

    api.get('/parts/:id/photos', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const part = db.prepare('SELECT id FROM parts WHERE id = ?').get(params.data.id);
      if (!part) return reply.code(404).send({ error: 'not_found' });
      return db.prepare(
        `SELECT id, kind, content_type, size_bytes, created_at FROM part_photos WHERE part_id = ?
         ORDER BY CASE kind WHEN 'BEFORE' THEN 0 ELSE 1 END, rowid`
      ).all(params.data.id).map(row => ({ id: row.id, kind: row.kind, contentType: row.content_type, sizeBytes: row.size_bytes, createdAt: row.created_at }));
    });

    api.post('/parts/:id/photos', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      // Every multipart field must be read before deciding: a client may send `kind` after the
      // file part, and reading only the pre-file fields would reject a perfectly valid upload.
      const fields = {};
      let file = null, buffer = null, failure = null;
      try {
        for await (const part of request.parts({ limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } })) {
          if (part.type === 'file') {
            if (file) { failure = { status: 400, error: 'single_file_required' }; break; }
            file = { mimetype: part.mimetype };
            buffer = await part.toBuffer();
          } else fields[part.fieldname] = part.value;
        }
      } catch (error) {
        if (error?.code === 'FST_REQ_FILE_TOO_LARGE' || error?.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send(PHOTO_TOO_LARGE);
        return reply.code(400).send({ error: 'invalid_request' });
      }
      if (failure) return reply.code(failure.status).send({ error: failure.error });
      if (!file || !buffer) return reply.code(400).send({ error: 'file_required' });
      const kind = photoKinds.safeParse(fields.kind);
      if (!kind.success) return reply.code(400).send({ error: 'invalid_kind' });
      if (buffer.length === 0) return reply.code(400).send({ error: 'file_required' });
      if (buffer.length > MAX_PHOTO_BYTES) return reply.code(413).send(PHOTO_TOO_LARGE);
      if (!isImage(file.mimetype, buffer)) return reply.code(415).send({ error: 'unsupported_media_type' });
      const digest = photoDigest(buffer);
      const directory = join(config.photosDir, 'parts', params.data.id);
      const legacyRepeats = await legacyDigestMatches(db, request, config.photosDir, params.data.id, kind.data, buffer, digest);
      const photoId = randomUUID();
      const storedPath = join(directory, `${photoId}${imageTypes[file.mimetype].extension}`);
      // The file is stored before the row commits: an interruption can leave a file without a
      // reference (recoverable by storage cleanup) but never a photo the API lists and cannot serve.
      try {
        await mkdir(directory, { recursive: true });
        await writeFile(storedPath, buffer, { flag: 'wx' });
      } catch {
        return reply.code(500).send({ error: 'photo_store_failed' });
      }
      const outcome = db.transaction(() => {
        const part = db.prepare('SELECT p.id, p.entry_id, e.contract_id, e.date FROM parts p JOIN service_entries e ON e.id = p.entry_id WHERE p.id = ?').get(params.data.id);
        if (!part) return { status: 404, body: { error: 'not_found' } };
        if (monthClosed(db, part.contract_id, part.date)) return { status: 409, body: { error: 'closing_closed' } };
        const count = db.prepare('SELECT count(*) n FROM part_photos WHERE part_id = ? AND kind = ?').get(params.data.id, kind.data).n;
        if (count >= MAX_PHOTOS_PER_KIND) return { status: 409, body: { error: 'photo_limit_reached', kind: kind.data, limit: MAX_PHOTOS_PER_KIND } };
        // Content-based, and only inside this column: the same image evidences both sides, but the
        // same image twice on one side is the duplication the operator has to resolve.
        const repeated = db.prepare('SELECT 1 FROM part_photos WHERE part_id = ? AND kind = ? AND content_hash = ?').get(params.data.id, kind.data, digest);
        if (repeated) return { status: 409, body: duplicatePhoto(kind.data) };
        // The legacy files were read before this transaction: only a row that is still the same
        // legacy photo can reject the upload. A row whose digest was backfilled meanwhile is already
        // covered by the canonical check above.
        if (legacyRepeats.length) {
          const unchanged = db.prepare('SELECT 1 FROM part_photos WHERE id = ? AND part_id = ? AND kind = ? AND content_hash IS NULL AND stored_path = ?');
          if (legacyRepeats.some(row => unchanged.get(row.id, params.data.id, kind.data, row.storedPath))) {
            return { status: 409, body: duplicatePhoto(kind.data) };
          }
        }
        const timestamp = now();
        db.prepare('INSERT INTO part_photos (id, part_id, kind, filename, content_type, stored_path, size_bytes, content_hash, created_at) VALUES (?,?,?,?,?,?,?,?,?)')
          .run(photoId, params.data.id, kind.data, `${photoId}${imageTypes[file.mimetype].extension}`, file.mimetype, storedPath, buffer.length, digest, timestamp);
        audit(db, request, 'part.photo_added', params.data.id);
        return { status: 201, body: { id: photoId, kind: kind.data, contentType: file.mimetype, sizeBytes: buffer.length, createdAt: timestamp } };
      }).immediate();
      if (outcome.status !== 201) {
        // Rejected after the file was written: remove it so no private image outlives a failed upload.
        try { await rm(storedPath, { force: true }); } catch { /* best effort */ }
        return reply.code(outcome.status).send(outcome.body);
      }
      return reply.code(201).send(outcome.body);
    });

    api.get('/parts/:id/photos/:photoId', async (request, reply) => {
      const params = photoParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const row = db.prepare('SELECT * FROM part_photos WHERE id = ? AND part_id = ?').get(params.data.photoId, params.data.id);
      if (!row) return reply.code(404).send({ error: 'not_found' });
      try {
        const buffer = await readFile(row.stored_path);
        return reply.header('content-type', row.content_type).header('cache-control', 'private, no-store').send(buffer);
      } catch {
        return reply.code(404).send({ error: 'not_found' });
      }
    });

    api.delete('/parts/:id/photos/:photoId', async (request, reply) => {
      const params = photoParam.safeParse(request.params);
      if (!params.success) return bad(reply, params.error.issues);
      const outcome = db.transaction(() => {
        const row = db.prepare('SELECT ph.*, e.contract_id, e.date FROM part_photos ph JOIN parts p ON p.id = ph.part_id JOIN service_entries e ON e.id = p.entry_id WHERE ph.id = ? AND ph.part_id = ?').get(params.data.photoId, params.data.id);
        if (!row) return { status: 404, body: { error: 'not_found' } };
        if (monthClosed(db, row.contract_id, row.date)) return { status: 409, body: { error: 'closing_closed' } };
        const removed = db.prepare('DELETE FROM part_photos WHERE id = ? AND part_id = ?').run(params.data.photoId, params.data.id);
        if (!removed.changes) return { status: 404, body: { error: 'not_found' } };
        audit(db, request, 'part.photo_deleted', params.data.id);
        return { status: 204, storedPath: row.stored_path, id: row.id };
      }).immediate();
      if (outcome.status !== 204) return reply.code(outcome.status).send(outcome.body);
      // The row is gone only after the commit; removing the file afterwards keeps a failed
      // transaction from leaving a listed photo with no bytes (an unlink failure is logged).
      try { await rm(outcome.storedPath); }
      catch (error) {
        if (error?.code !== 'ENOENT') request.log.error({ err: error, photoId: outcome.id }, 'part photo stored file removal failed after commit');
      }
      return reply.code(204).send();
    });
  }, { prefix: '/api' });
}
