import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const allowed = { 'image/jpeg': '.jpg', 'image/png': '.png' };
const magic = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47] };
const idParam = z.object({ id: z.uuid() });
const attachmentParam = z.object({ id: z.uuid(), attachmentId: z.uuid() });
const safeName = name => String(name).replace(/[^\w.\-]+/g, '_').slice(-80);

export function registerAttachments(app, { db, config }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.post('/entries/:id/attachments', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const entry = db.prepare('SELECT id FROM service_entries WHERE id = ?').get(params.data.id);
      if (!entry) return reply.code(404).send({ error: 'not_found' });
      const file = await request.file({ limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
      if (!file) return reply.code(400).send({ error: 'file_required' });
      const extension = allowed[file.mimetype];
      if (!extension) return reply.code(415).send({ error: 'unsupported_media_type' });
      const buffer = await file.toBuffer();
      if (buffer.length === 0 || !magic[file.mimetype].every((byte, index) => buffer[index] === byte)) return reply.code(415).send({ error: 'unsupported_media_type' });
      const id = randomUUID();
      const directory = join(config.photosDir, params.data.id);
      const storedPath = join(directory, `${id}${extension}`);
      await mkdir(directory, { recursive: true });
      await writeFile(storedPath, buffer);
      db.prepare('INSERT INTO entry_attachments (id, entry_id, filename, content_type, stored_path, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, params.data.id, `${id}${extension}`, file.mimetype, storedPath, new Date().toISOString());
      return reply.code(201).send({ id, filename: safeName(file.filename), contentType: file.mimetype, size: buffer.length });
    });

    api.get('/entries/:id/attachments/:attachmentId', async (request, reply) => {
      const params = attachmentParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const row = db.prepare('SELECT * FROM entry_attachments WHERE id = ? AND entry_id = ?').get(params.data.attachmentId, params.data.id);
      if (!row) return reply.code(404).send({ error: 'not_found' });
      return reply.header('Content-Type', row.content_type).header('Content-Disposition', `inline; filename="${row.filename}"`).send(await readFile(row.stored_path));
    });

    api.delete('/entries/:id/attachments/:attachmentId', async (request, reply) => {
      const params = attachmentParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const row = db.prepare('SELECT * FROM entry_attachments WHERE id = ? AND entry_id = ?').get(params.data.attachmentId, params.data.id);
      if (!row) return reply.code(404).send({ error: 'not_found' });
      await rm(row.stored_path, { force: true });
      db.prepare('DELETE FROM entry_attachments WHERE id = ?').run(row.id);
      return reply.code(204).send();
    });
  }, { prefix: '/api' });
}

export const attachmentExtension = extname;
