import { randomUUID } from 'node:crypto';

// Fase 0.2: every request carries the application it came from and one correlation id, so a
// problem can be audited per application (web vs Android) and followed end to end. The session
// origin is authoritative: the client declares it at login, the server validates it against
// this closed set and stamps it into the signed session (refresh row + access-token claim).
// Anything a request merely declares in a header is log context only, never proof of origin.
export const CLIENT_ORIGINS = ['web', 'android'];
export const isClientOrigin = value => CLIENT_ORIGINS.includes(value);

// A correlation id is a bounded opaque token: safe to print in logs, headers and audit rows.
// Anything outside this shape is refused and replaced by a server-generated id, so a caller
// can never inject log content through the header.
export const CORRELATION_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/;
const APP_VERSION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,39}$/;

const headerValue = (request, name) => {
  const value = request.headers?.[name];
  return typeof value === 'string' ? value : null;
};

export function resolveCorrelationId(request) {
  const declared = headerValue(request, 'x-correlation-id');
  return declared && CORRELATION_ID_PATTERN.test(declared) ? declared : randomUUID();
}

// The origin a request is registered under. Order matters: the signed session claim (written
// by the server at login/refresh) wins; the declared header is only a fallback for requests
// that carry no session yet (login itself, public routes); the default is 'web', because
// every client that predates this field is the web panel.
export function resolveClientOrigin(request, app) {
  const authorization = headerValue(request, 'authorization');
  if (app?.jwt && authorization?.startsWith('Bearer ')) {
    try {
      const payload = app.jwt.verify(authorization.slice('Bearer '.length));
      if (payload && !payload.purpose && isClientOrigin(payload.origin)) return payload.origin;
    } catch { /* not a verifiable session token: fall through to the declared/default origin */ }
  }
  const declared = headerValue(request, 'x-client');
  return isClientOrigin(declared) ? declared : 'web';
}

export function resolveAppVersion(request) {
  const declared = headerValue(request, 'x-app-version');
  return declared && APP_VERSION_PATTERN.test(declared) ? declared : null;
}

// The context written into audit rows (audit_events, closing_events) inside a handler, where
// the authenticated user is already established: the session claim wins over the value the
// onRequest hook resolved, so a row can never be attributed to an application the session
// does not belong to.
export function auditContext(request) {
  const claimed = request?.user?.origin;
  return {
    clientOrigin: isClientOrigin(claimed) ? claimed : (isClientOrigin(request?.clientOrigin) ? request.clientOrigin : 'web'),
    correlationId: typeof request?.correlationId === 'string' && CORRELATION_ID_PATTERN.test(request.correlationId) ? request.correlationId : null
  };
}

// Registers the per-request context: correlation id (echoed on every response, errors
// included, so the caller can quote it), resolved client origin and app version, all bound
// into the request logger so every server log line of the request carries them.
export function attachRequestContext(app) {
  app.addHook('onRequest', async request => {
    request.correlationId = resolveCorrelationId(request);
    request.clientOrigin = resolveClientOrigin(request, app);
    request.appVersion = resolveAppVersion(request);
    try {
      const bindings = { correlationId: request.correlationId, client: request.clientOrigin };
      if (request.appVersion) bindings.appVersion = request.appVersion;
      if (typeof request.log?.child === 'function') request.log = request.log.child(bindings);
    } catch { /* log context must never break a request */ }
  });
  app.addHook('onSend', async (request, reply) => {
    if (request.correlationId && !reply.hasHeader('x-correlation-id')) reply.header('x-correlation-id', request.correlationId);
  });
}
