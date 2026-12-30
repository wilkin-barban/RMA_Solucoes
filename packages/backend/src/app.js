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
import { registerParts } from './routes/parts.js';
import { registerNotifications } from './routes/notifications.js';
import { registerInbox } from './routes/inbox.js';
import { registerAppRelease } from './routes/app-release.js';
import { registerTrash } from './routes/trash.js';
import { registerSupport } from './routes/support.js';
import { attachRequestContext } from './services/request-context.js';

export function buildApp({ config = loadConfig(), db, audit, supportFetch = globalThis.fetch } = {}) {
  const database = db ?? openDatabase(config.databasePath);
  // The body limit must cover the largest upload the API accepts (a 10 MB part photo plus its
  // multipart envelope). A smaller global limit silently overrides the route-level one.
  // trustProxy trusts only the internal networks, never the world: the API is reachable
  // solely through the web container's nginx, itself reached only through the public
  // edge proxy (portfolio-nginx), and both append the peer address they observed to
  // X-Forwarded-For. Walking the header from the right, every hop inside our own Docker
  // networks is private and trusted, and the walk stops at the first public address —
  // the client address the edge itself appended. Entries a client forged further left
  // are never reached, so a spoofed X-Forwarded-For cannot mint a fresh IP identity.
  const app = Fastify({ logger: config.production ? { redact: ['req.headers.authorization', 'req.headers.cookie'] } : false, bodyLimit: 12 * 1024 * 1024, trustProxy: config.trustProxy });
  app.setErrorHandler((error, request, reply) => {
    const statusCode = error.statusCode ?? 500;
    const exposed = statusCode < 500 || error.exposeDetail === true;
    const integrityMessage = String(error.message ?? '');
    const integrityConflict = error.code === 'SQLITE_CONSTRAINT_FOREIGNKEY'
      || error.code === 'SQLITE_CONSTRAINT_UNIQUE'
      || error.code === 'SQLITE_CONSTRAINT_PRIMARYKEY'
      || (error.code === 'SQLITE_CONSTRAINT_TRIGGER' && (integrityMessage.includes('part_client_mismatch') || integrityMessage.includes('cnpj_already_used')));
    const invalidInput = error.code === 'SQLITE_CONSTRAINT_CHECK' || error.code === 'SQLITE_CONSTRAINT_NOTNULL';
    let responseStatus = statusCode;
    let body;
    if (statusCode >= 500 && !exposed && (integrityConflict || invalidInput)) {
      responseStatus = invalidInput ? 400 : 409;
      body = invalidInput
        ? { error: 'invalid_request', message: 'Dados inválidos para a operação.' }
        : { error: 'conflict', message: 'A operação não pôde ser concluída porque o registro está vinculado a outros dados.' };
    } else {
      body = exposed ? { error: error.code ?? 'internal_error', message: error.message } : { error: 'internal_error', message: 'Erro interno. Tente novamente ou entre em contato com o suporte.' };
      if (exposed && error.detail != null) body.detail = error.detail;
      if (exposed && (error.issues ?? error.validation) != null) body.issues = error.issues ?? error.validation;
    }
    if (responseStatus >= 500) {
      try {
        request.log.error({
          err: error,
          stack: error?.stack,
          correlationId: request.correlationId ?? null,
          method: request.method,
          route: request.routeOptions?.url ?? request.url,
          statusCode: responseStatus,
        }, `request failed (${request.correlationId ?? 'no-correlation-id'})`);
      } catch {
        /* diagnostic logging must never replace the error response */
      }
    }
    return reply.code(responseStatus).send(body);
  });
  if (audit) app.addHook('onResponse', async (request, reply) => {
    if (reply.statusCode >= 500) {
      try { audit.record({ status: reply.statusCode, method: request.method, correlationId: request.correlationId, client: request.clientOrigin }); }
      catch { process.stderr.write('API audit write failed\n'); }
    }
  });
  // Fase 0.2: per-request origin (web | android) and correlation id, bound into the request
  // log and echoed on every response. Registered before every route so no surface misses it.
  attachRequestContext(app);
  app.decorate('db', database);
  app.decorate('config', config);
  app.register(fastifyJwt, { secret: config.jwtSecret });
  app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
  app.decorate('authenticate', async (request, reply) => {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    if (request.user.purpose) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    // Remediation round 2 (22/12/2026): the absolute session cap is the web panel's
    // design. An Android session (the access token carries its origin since Fase 0.2;
    // a token without the claim is a web token) is bounded by its rotating refresh
    // token instead, so this per-request check skips it.
    if (request.user.sst && request.user.origin !== 'android' && Date.now() - Number(request.user.sst) >= config.sessionHours * 3_600_000) {
      return reply.code(401).send({ error: 'session_expired' });
    }
    const user = database.prepare('SELECT auth_version FROM users WHERE id = ?').get(request.user.sub);
    if (!user || Number(request.user.ver ?? 0) !== Number(user.auth_version ?? 0)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
    // H52: an access token belongs to one revocable session. When that session is revoked the
    // token stops working immediately instead of waiting for its own expiry. A token issued
    // before session ids existed carries no sid and keeps its current bounded lifetime.
    if (request.user.sid) {
      const alive = database.prepare('SELECT 1 AS alive FROM refresh_tokens WHERE session_id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ? LIMIT 1')
        .get(String(request.user.sid), request.user.sub, new Date().toISOString());
      if (!alive) return reply.code(401).send({ error: 'unauthorized' });
    }
  });
  // These routes live in separate plugins; protect both the current and destination
  // parents before their handlers can mutate or calculate against archived data.
  app.addHook('preHandler', async (request, reply) => {
    const route = request.routeOptions.url;
    const method = request.method;
    const body = request.body && typeof request.body === 'object' ? request.body : {};
    const id = request.params?.id;
    const trashedClient = value => typeof value === 'string' && database.prepare('SELECT 1 FROM clients WHERE id = ? AND deleted_at IS NOT NULL').get(value);
    const trashedContract = value => typeof value === 'string' && database.prepare(`SELECT 1 FROM contracts c JOIN clients cl ON cl.id = c.client_id WHERE c.id = ? AND (c.deleted_at IS NOT NULL OR cl.deleted_at IS NOT NULL)`).get(value);
    let blocked = false;
    if (route === '/api/contracts' && method === 'POST') blocked = trashedClient(body.clientId);
    if (route?.startsWith('/api/equipments') && method !== 'GET') {
      const current = typeof id === 'string' && database.prepare('SELECT client_id FROM equipments WHERE id = ?').get(id);
      blocked = trashedClient(body.clientId) || trashedClient(current?.client_id);
    }
    if (route?.startsWith('/api/contracts/:id') && route !== '/api/contracts/:id/restore' && (method !== 'GET' || route.endsWith('/summary'))) blocked ||= trashedContract(id);
    if (route?.startsWith('/api/entries') && method !== 'GET') {
      const current = typeof id === 'string' && database.prepare('SELECT contract_id FROM service_entries WHERE id = ?').get(id);
      const duplicate = typeof body.clientUuid === 'string' && database.prepare('SELECT contract_id FROM service_entries WHERE client_uuid = ?').get(body.clientUuid);
      blocked ||= trashedContract(body.contractId) || trashedContract(current?.contract_id) || trashedContract(duplicate?.contract_id);
    }
    if (route?.startsWith('/api/closings') && method !== 'GET') {
      const current = typeof id === 'string' && database.prepare('SELECT contract_id FROM monthly_closings WHERE id = ?').get(id);
      blocked ||= trashedContract(body.contractId) || trashedContract(current?.contract_id);
    }
    if (blocked) return reply.code(404).send({ error: 'not_found' });
  });
  app.addHook('onClose', async () => { if (!db) database.close(); });
  app.get('/api/health', async () => {
    database.prepare('SELECT 1 AS ok').get();
    return { status: 'ok' };
  });
  registerAuth(app, { db: database, config, audit });
  registerResources(app, { db: database });
  registerTrash(app, { db: database, config });
  registerEntries(app, { db: database });
  registerClosings(app, { db: database });
  registerAttachments(app, { db: database, config });
  registerParts(app, { db: database, config });
  registerNotifications(app, { db: database });
  registerInbox(app, { db: database });
  registerAppRelease(app, { config });
  registerSupport(app, { db: database, config, fetcher: supportFetch });
  return app;
}
