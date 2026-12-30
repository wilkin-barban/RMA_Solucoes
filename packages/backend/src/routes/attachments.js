import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png' };
const magic = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47] };
const idParam = z.object({ id: z.uuid() });
const attachmentParam = z.object({ id: z.uuid(), attachmentId: z.uuid() });
const safeName = name => String(name).replace(/[^\w.\-]+/g, '_').slice(-80);

// Attachments are evidence of the entry's month, so they freeze with it: once the month
// leaves DRAFT its snapshot is the record, and adding or removing evidence afterwards
// would silently diverge from it. Same rule as entries, parts and part photos; reads
// stay open, because consulting the evidence of a closed month is normal operation.
const monthClosed = (db, contractId, date) => Boolean(db.prepare(
  `SELECT 1 FROM monthly_closings WHERE contract_id = ? AND month = ? AND state != 'DRAFT'`
).get(contractId, String(date).slice(0, 7)));
// Fastify multipart reports its own codes (FST_REQ_FILE_TOO_LARGE, FST_INVALID_MULTIPART_CONTENT_TYPE)
// that client error maps do not know: normalize them to the documented attachment codes.
const rejectMultipart = (reply, error) => {
  if (error?.code === 'FST_REQ_FILE_TOO_LARGE' || error?.code === 'FST_ERR_CTP_BODY_TOO_LARGE') return reply.code(413).send({ error: 'file_too_large' });
  if (error?.code === 'FST_INVALID_MULTIPART_CONTENT_TYPE') return reply.code(415).send({ error: 'unsupported_media_type' });
  if (error?.statusCode && error.statusCode < 500) return reply.code(400).send({ error: 'invalid_request' });
  throw error;
};

export function registerAttachments(app, { db, config }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.post('/entries/:id/attachments', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const entry = db.prepare('SELECT id, contract_id, date FROM service_entries WHERE id = ?').get(params.data.id);
      if (!entry) return reply.code(404).send({ error: 'not_found' });
      if (monthClosed(db, entry.contract_id, entry.date)) return reply.code(409).send({ error: 'closing_closed' });
      let file;
      try { file = await request.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } }); }
      catch (error) { return rejectMultipart(reply, error); }
      if (!file) return reply.code(400).send({ error: 'file_required' });
      const extension = allowed[file.mimetype];
      if (!extension) return reply.code(415).send({ error: 'unsupported_media_type' });
      let buffer;
      try { buffer = await file.toBuffer(); }
      catch (error) { return rejectMultipart(reply, error); }
      if (buffer.length === 0 || !magic[file.mimetype].every((byte, index) => buffer[index] === byte)) return reply.code(415).send({ error: 'unsupported_media_type' });
      const id = randomUUID();
      const directory = join(config.photosDir, params.data.id);
      const storedPath = join(directory, `${id}${extension}`);
      await mkdir(directory, { recursive: true });
      await writeFile(storedPath, buffer);
      let outcome;
      try {
        outcome = db.transaction(() => {
          const current = db.prepare('SELECT id, contract_id, date FROM service_entries WHERE id = ?').get(params.data.id);
          if (!current) return { status: 404, body: { error: 'not_found' } };
          if (monthClosed(db, current.contract_id, current.date)) return { status: 409, body: { error: 'closing_closed' } };
          db.prepare('INSERT INTO entry_attachments (id, entry_id, filename, content_type, stored_path, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            .run(id, params.data.id, `${id}${extension}`, file.mimetype, storedPath, new Date().toISOString());
          return { status: 201, body: { id, filename: safeName(file.filename), contentType: file.mimetype, size: buffer.length } };
        }).immediate();
      } catch (error) {
        await rm(storedPath, { force: true });
        throw error;
      }
      if (outcome.status !== 201) {
        await rm(storedPath, { force: true });
        return reply.code(outcome.status).send(outcome.body);
      }
      return reply.code(201).send(outcome.body);
    });

    api.get('/entries/:id/attachments/:attachmentId', async (request, reply) => {
      const params = attachmentParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const row = db.prepare('SELECT * FROM entry_attachments WHERE id = ? AND entry_id = ?').get(params.data.attachmentId, params.data.id);
      if (!row) return reply.code(404).send({ error: 'not_found' });
      let buffer;
      try { buffer = await readFile(row.stored_path); }
      catch (error) {
        if (error?.code === 'ENOENT') return reply.code(404).send({ error: 'not_found' });
        throw error;
      }
      return reply.header('Content-Type', row.content_type).header('Content-Disposition', `inline; filename="${row.filename}"`).send(buffer);
    });

    api.delete('/entries/:id/attachments/:attachmentId', async (request, reply) => {
      const params = attachmentParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const outcome = db.transaction(() => {
        const row = db.prepare('SELECT * FROM entry_attachments WHERE id = ? AND entry_id = ?').get(params.data.attachmentId, params.data.id);
        if (!row) return { status: 404, body: { error: 'not_found' } };
        const entry = db.prepare('SELECT contract_id, date FROM service_entries WHERE id = ?').get(row.entry_id);
        if (!entry) return { status: 404, body: { error: 'not_found' } };
        if (monthClosed(db, entry.contract_id, entry.date)) return { status: 409, body: { error: 'closing_closed' } };
        db.prepare('DELETE FROM entry_attachments WHERE id = ?').run(row.id);
        return { status: 204, storedPath: row.stored_path, id: row.id };
      }).immediate();
      if (outcome.status !== 204) return reply.code(outcome.status).send(outcome.body);
      try { await rm(outcome.storedPath, { force: true }); }
      catch (error) { request.log.error({ err: error, attachmentId: outcome.id }, 'attachment stored file removal failed after commit'); }
      return reply.code(204).send();
    });
  }, { prefix: '/api' });
}

export const attachmentExtension = extname;
