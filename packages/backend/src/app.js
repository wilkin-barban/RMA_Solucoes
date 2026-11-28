import Fastify from 'fastify';
import fastifyJwt from '@fastify/jwt';
import { loadConfig } from './config.js';
import { openDatabase } from './db.js';
import { registerAuth } from './auth.js';

export function buildApp({ config = loadConfig(), db } = {}) {
  const database = db ?? openDatabase(config.databasePath);
  const app = Fastify({ logger: config.production ? { redact: ['req.headers.authorization', 'req.headers.cookie'] } : false });
  app.decorate('db', database);
  app.decorate('config', config);
  app.register(fastifyJwt, { secret: config.jwtSecret });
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
  return app;
}
