import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import multipart from '@fastify/multipart';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { registerAuth } from './auth.js';
import { registerResources } from './routes/resources.js';
import { registerEntries } from './routes/entries.js';
import { registerClosings } from './routes/closings.js';
import { registerAttachments } from './routes/attachments.js';

export function buildApp({ config = loadConfig(), db, audit } = {}) {
  const database = db ?? openDatabase(config.databasePath);
  const app = Fastify({ logger: config.production ? { redact: ['req.headers.authorization', 'req.headers.cookie'] } : false, bodyLimit: 2 * 1024 * 1024 });
  if (audit) app.addHook('onResponse', async (request, reply) => {
    if (reply.statusCode >= 500) {
      try { audit.record({ status: reply.statusCode, method: request.method }); }
      catch { process.stderr.write('API audit write failed\n'); }
    }
  });
  app.decorate('db', database);
  app.decorate('config', config);
  app.register(fastifyJwt, { secret: config.jwtSecret });
  app.register(multipart, { limits: { fileSize: 2 * 1024 * 1024, files: 1 } });
  app.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });
  app.addHook('onClose', async () => { if (!db) database.close(); });
  app.get('/api/health', async () => {
    database.prepare('SELECT 1 AS ok').get();
    return { status: 'ok' };
  });
  registerAuth(app, { db: database, config });
  registerResources(app, { db: database });
  registerEntries(app, { db: database });
  registerClosings(app, { db: database });
  registerAttachments(app, { db: database, config });
  return app;
}
