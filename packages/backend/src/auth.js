import { createHash, createPublicKey, randomBytes, randomUUID, scryptSync, timingSafeEqual, verify as verifySignature } from 'node:crypto';
import { z } from 'zod';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './services/totp.js';
import { auditContext, isClientOrigin } from './services/request-context.js';
import { recordSessionNotice } from './services/notification-inbox.js';

const KEY_LENGTH = 64;
// Fase 0.2: a login may declare which application opens the session (web | android) and the
// device name. Both fields are optional and additive: the web panel sends neither and is
// recorded as web, exactly as every session was before this field existed. The server only
// accepts the closed enum, so the declared origin can be trusted once it is stamped into
// the session (refresh row + access-token claim).
const clientOriginField = z.enum(['web', 'android']).optional();
const deviceNameField = z.string().trim().min(1).max(120).optional();
const sessionClient = data => ({ origin: isClientOrigin(data?.client) ? data.client : 'web', deviceName: data?.deviceName ?? null });
const credentialsSchema = z.strictObject({ email: z.email().max(200), password: z.string().min(8).max(200), client: clientOriginField, deviceName: deviceNameField });
const profileSchema = z.strictObject({ name: z.string().trim().min(1).max(120), email: z.email().max(200), currentPassword: z.string().max(200).optional() });
const passwordSchema = z.strictObject({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(200) });
const mfaCodeSchema = z.string().regex(/^\d{6}$/);
const mfaLoginSchema = z.strictObject({ mfaToken: z.string().min(1), code: mfaCodeSchema, client: clientOriginField, deviceName: deviceNameField });
const mfaEnableSchema = z.strictObject({ code: mfaCodeSchema });
const recoveryInputSchema = z.string().min(1).max(100);
const mfaDisableSchema = z.strictObject({ password: z.string().min(1).max(200), code: recoveryInputSchema });
const recoveryLoginSchema = z.strictObject({ mfaToken: z.string().min(1), code: recoveryInputSchema, client: clientOriginField, deviceName: deviceNameField });
const refreshSchema = z.strictObject({ refreshToken: z.string().regex(/^[0-9a-f]{64}$/) });
// Recuperación de senha (diseño cerrado, dos vías):
//  A) clave de dispositivo: la app Android registra una clave pública EC P-256 y, para
//     redefinir la senha desde Minha Conta, firma un desafío de un solo uso (ver
//     DEVICE_RESET_PAYLOAD_VERSION más abajo, el formato exacto que firma la app).
//  B) MFA como factor público: un código TOTP o un código de recuperación válido emite
//     un JWT intermedio purpose 'password-reset' (10 min, ligado a auth_version y con la
//     vía en el claim `via`) que el endpoint de reset canjea por la nueva senha.
const deviceKeySchema = z.strictObject({ publicKey: z.string().min(1).max(2000), label: z.string().trim().min(1).max(120).optional() });
const deviceKeyRevokeSchema = z.strictObject({ currentPassword: z.string().min(1).max(200) });
const deviceChallengeSchema = z.strictObject({ keyId: z.string().min(1).max(200) });
const deviceConfirmSchema = z.strictObject({
  keyId: z.string().min(1).max(200), nonce: z.string().min(1).max(200), signature: z.string().min(1).max(2000),
  newPassword: z.string().min(8).max(200), client: clientOriginField, deviceName: deviceNameField
});
const resetVerifySchema = z.strictObject({ email: z.email().max(200), code: recoveryInputSchema });
const resetSchema = z.strictObject({ resetToken: z.string().min(1), newPassword: z.string().min(8).max(200), client: clientOriginField, deviceName: deviceNameField });

// Formato EXACTO del payload que la app Android firma en la vía A (ES256). La cadena es:
//   RMA-DEVICE-RESET-V1\n<user_id>\n<key_id>\n<nonce>\n<sha256_hex_minusculas(newPassword)>
// codificada en UTF-8, SIN salto de línea final. El nonce es el texto tal cual lo devolvió
// el endpoint de desafío (base64url). El hash de la nueva senha es SHA-256 en hexadecimal
// minúsculo de los bytes UTF-8 de la senha. La firma es ECDSA con SHA-256
// (SHA256withECDSA en Android), en formato ASN.1 DER, codificada en base64 estándar.
export const DEVICE_RESET_PAYLOAD_VERSION = 'RMA-DEVICE-RESET-V1';
export function deviceResetPayload({ userId, keyId, nonce, newPassword }) {
  const passwordDigest = createHash('sha256').update(newPassword, 'utf8').digest('hex');
  return [DEVICE_RESET_PAYLOAD_VERSION, userId, keyId, nonce, passwordDigest].join('\n');
}
// Acepta base64 estándar o base64url (Android usa el estándar; la tolerancia no debilita
// la verificación, que se hace sobre los bytes decodificados).
const decodeBase64 = value => Buffer.from(String(value).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
function parseDevicePublicKey(publicKey) {
  try {
    const key = createPublicKey({ key: decodeBase64(publicKey), format: 'der', type: 'spki' });
    if (key.asymmetricKeyType !== 'ec') return null;
    const curve = key.asymmetricKeyDetails?.namedCurve;
    if (curve !== 'P-256' && curve !== 'prime256v1') return null;
    return key;
  } catch { return null; }
}
function verifyDeviceSignature(publicKey, payload, signature) {
  try {
    return verifySignature('sha256', Buffer.from(payload, 'utf8'), { key: parseDevicePublicKey(publicKey), dsaEncoding: 'der' }, decodeBase64(signature));
  } catch { return false; }
}
const normalizeEmail = value => value.trim().toLowerCase();
const now = () => new Date().toISOString();
const hashToken = token => createHash('sha256').update(token).digest('hex');
const recoveryAlphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const normalizeRecovery = code => code.toUpperCase().replace(/[-\s]/g, '');
function replaceRecoveryCodes(db, userId, batch = null) {
  const codes = new Set();
  while (codes.size < 10) codes.add(Array.from(randomBytes(12), byte => recoveryAlphabet[byte & 31]).join(''));
  db.prepare(batch ? 'DELETE FROM mfa_recovery_codes WHERE user_id = ? AND confirmed = 0' : 'DELETE FROM mfa_recovery_codes WHERE user_id = ?').run(userId);
  const insert = db.prepare('INSERT INTO mfa_recovery_codes (id, user_id, code_hash, created_at, confirmed, batch_id) VALUES (?, ?, ?, ?, ?, ?)');
  for (const code of codes) insert.run(randomUUID(), userId, hashToken(code), now(), batch ? 0 : 1, batch);
  return Array.from(codes, code => `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`);
}
function consumeRecoveryCode(db, userId, input) {
  const code = normalizeRecovery(input);
  if (!/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{12}$/.test(code)) return false;
  return db.prepare('UPDATE mfa_recovery_codes SET used_at = ? WHERE user_id = ? AND code_hash = ? AND used_at IS NULL AND confirmed = 1').run(now(), userId, hashToken(code)).changes === 1;
}

export function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = scryptSync(password, salt, KEY_LENGTH).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, stored) {
  const [algorithm, salt, expected] = String(stored).split('$');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const actual = scryptSync(password, salt, KEY_LENGTH);
  const target = Buffer.from(expected, 'hex');
  return target.length === actual.length && timingSafeEqual(target, actual);
}

function issueRefresh(db, userId, days, sessionStartedAt, sessionId, origin = null, client = null) {
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + days * 86_400_000).toISOString();
  const stamped = origin ? null : now();
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at, session_id, legacy_adopted_at, legacy_grace_until, legacy_origin, legacy_origin_at, client_origin, device_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, hashToken(token), expires, sessionStartedAt, now(), sessionId,
      origin?.adoptedAt ?? null, origin?.graceUntil ?? null, origin?.legacy ?? 'modern', origin ? null : stamped,
      isClientOrigin(client?.origin) ? client.origin : 'web', client?.deviceName ?? null);
  return token;
}

function revokeFamily(db, userId) {
  const timestamp = now();
  db.prepare('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?), reuse_detected_at = COALESCE(reuse_detected_at, ?) WHERE user_id = ?').run(timestamp, timestamp, userId);
}

// A deliberate revocation is decided by the owner, not by rotation. Marking every token of the
// session (including the ones rotation already retired) keeps a later retry from being read as
// token theft, which would revoke every other session of the account.
function revokeSession(db, userId, sessionId, reason) {
  return db.prepare('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?), revoked_reason = ? WHERE user_id = ? AND session_id = ?')
    .run(now(), reason, userId, sessionId).changes;
}

const deliberateRevocation = row => row.revoked_reason === 'session_revoked' || row.revoked_reason === 'logout';
// R4-001: when refresh wins a race with logout, logout is presented with a token rotation already
// retired, so that row keeps the `rotated` reason rotation gave it; forcing a new reason onto a row
// that already records a different event would rewrite history. What makes the retry deliberate is
// therefore not the session alone — the account's own rows record a close for any session the owner
// ended, including one where a stolen middle rotation was replayed — but the exact credential: the
// close wrote the hash it was presented with on the live successor it ended (`closed_via_token_hash`),
// and the presented row names that successor as its own replacement (`replaced_by`). So the exemption
// requires all of: the presented row is a retired rotation with no reuse evidence, and the successor
// row it names was closed deliberately by this exact credential. A close presented with an older
// ancestor names a different hash and a different successor, so a rotation it never saw stays reuse.
const closedSessionRotation = (db, row, tokenHash) => row.revoked_reason === 'rotated' && Boolean(row.revoked_at) && !row.reuse_detected_at && Boolean(row.session_id) && Boolean(row.replaced_by)
  && Boolean(db.prepare('SELECT 1 AS proven FROM refresh_tokens WHERE user_id = ? AND token_hash = ? AND closed_via_token_hash = ? LIMIT 1')
    .get(row.user_id, row.replaced_by, tokenHash));

// R1-001: an adopted session may still back an access token without sid, which no revocation can
// reach. Its persisted window is the adoption instant plus the configured access-token lifetime,
// frozen across restarts and rotations and never shortened.
function legacyGraceDeadline(adoptedAt, lifetimeMs, current = null) {
  const deadline = new Date(Date.parse(adoptedAt) + lifetimeMs).toISOString();
  return current && Date.parse(current) >= Date.parse(deadline) ? current : deadline;
}

// Provenance of a session: `legacy` chains were adopted by this build from rows written before
// session ids existed (their own instant is the anchor); `unprovenanced` chains predate the
// columns, so they are classified once by the migration and possibly backed a sessionless token
// then; `modern` sessions were created here and are immediately revocable.
const ADOPTED_ORIGINS = new Set(['legacy', 'unprovenanced']);
const adoptedOrigin = row => ADOPTED_ORIGINS.has(row.legacy_origin);
// The most conservative bound of the session: the latest instant at which a sessionless access
// token of that session could still be alive. The whole session history is read, because the row
// that started the adoption is retired by rotation while its instant still bounds the residual.
// Overstating here is safe (it delays no revocation, it only names a residual); understating would
// let the answer claim a cutoff it cannot prove. Only adopted chains ever have a residual.
function residualUntil(rows, lifetimeMs) {
  let until = null;
  for (const row of rows) {
    if (!adoptedOrigin(row)) continue;
    const anchor = row.legacy_origin === 'legacy' ? row.legacy_adopted_at : row.legacy_origin_at;
    const deadline = anchor ? legacyGraceDeadline(anchor, lifetimeMs, row.legacy_grace_until) : row.legacy_grace_until;
    if (!deadline) continue;
    if (!until || Date.parse(deadline) > Date.parse(until)) until = deadline;
  }
  return until;
}

const publicUser = row => ({ id: row.id, name: row.name, email: row.email, mfaEnabled: row.mfa_enabled === 1 });

function createLimiter(db, scope, limit, windowMs) {
  return {
    limit,
    peek(key) {
      const current = Date.now();
      const row = db.prepare('SELECT count, expires_at FROM rate_limits WHERE scope = ? AND key_hash = ?').get(scope, hashToken(key));
      if (!row || row.expires_at <= current) return { count: 0, retryAfter: 0 };
      return { count: row.count, retryAfter: Math.max(1, Math.ceil((row.expires_at - current) / 1000)) };
    },
    hit(key) {
      return db.transaction(() => {
        const current = Date.now();
        const keyHash = hashToken(key);
        db.prepare('DELETE FROM rate_limits WHERE expires_at <= ?').run(current);
        const existing = db.prepare('SELECT count, expires_at FROM rate_limits WHERE scope = ? AND key_hash = ?').get(scope, keyHash);
        if (!existing) {
          db.prepare('INSERT INTO rate_limits (scope, key_hash, window_start, count, expires_at) VALUES (?, ?, ?, 1, ?)').run(scope, keyHash, current, current + windowMs);
          return { allowed: 1 <= limit, retryAfter: Math.ceil(windowMs / 1000) };
        }
        const count = existing.count + 1;
        db.prepare('UPDATE rate_limits SET count = ? WHERE scope = ? AND key_hash = ?').run(count, scope, keyHash);
        return { allowed: count <= limit, retryAfter: Math.max(1, Math.ceil((existing.expires_at - current) / 1000)) };
      })();
    },
    reset(key) { db.prepare('DELETE FROM rate_limits WHERE scope = ? AND key_hash = ?').run(scope, hashToken(key)); }
  };
}

const tooMany = (reply, retryAfter, message = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.') =>
  reply.code(429).header('Retry-After', String(retryAfter)).send({ error: 'too_many_requests', message });

export function registerAuth(app, { db, config, audit }) {
  // Login is defended per address, not per account alone. The 'login' limiter is keyed by
  // (email, ip): five attempts per window exhaust only the pair that made them, so an
  // attacker who knows the operator's public email can no longer lock the account for
  // everyone — the hard lock lands on the attacking address, and the operator keeps a
  // fresh budget from any other network. The 'login-ip' limiter counts FAILED attempts
  // per address across all accounts (successes never consume it: the operator's own
  // address legitimately logs in all day), which stops one address spraying guesses at
  // many emails. Recovery needs no operator action: a successful login resets its pair
  // at once, and every window expires on its own within 15 minutes (Retry-After says
  // how long).
  const loginLimiter = createLimiter(db, 'login', 5, 15 * 60_000);
  const loginIpLimiter = createLimiter(db, 'login-ip', 30, 15 * 60_000);
  const mfaLimiter = createLimiter(db, 'mfa', 5, 15 * 60_000);
  const passwordLimiter = createLimiter(db, 'password', 5, 15 * 60_000);
  const deviceResetLimiter = createLimiter(db, 'device-reset', 5, 15 * 60_000);
  const refreshIpLimiter = createLimiter(db, 'refresh-ip', 120, 60_000);
  const refreshUserLimiter = createLimiter(db, 'refresh-user', 60, 60_000);
  // One rotation is one immediate transaction: the write lock is taken before the row is read, so two
  // presentations of the same token are serialised instead of both retiring it, and the successor is
  // only committed when exactly the row this rotation read was retired by it. Every decision this
  // transaction makes about a token is taken inside the lock, never from a read made before it.
  // It is built on the first rotation, not at registration: registering the routes must not depend on
  // a database handle that can transact, and there is no fallback for one that cannot.
  const tokenColumns = 'id, user_id, expires_at, revoked_at, revoked_reason, reuse_detected_at, session_started_at, session_id, legacy_adopted_at, legacy_grace_until, legacy_origin, legacy_origin_at, created_at, replaced_by, client_origin, device_name';
  let rotateRefreshToken = null;
  const rotation = () => (rotateRefreshToken ??= db.transaction(tokenHash => {
    const row = db.prepare(`SELECT ${tokenColumns} FROM refresh_tokens WHERE token_hash = ?`).get(tokenHash);
    // A presentation that owns no row writes nothing.
    if (!row) return { kind: 'unknown' };
    // A deliberate revocation is decided by the owner, not by rotation: retrying a token of a session
    // the owner ended is refused without being read as theft, so the other sessions of the account
    // survive it. Rotation-marked and reuse-marked rows keep their own meaning.
    if (deliberateRevocation(row)) return { kind: 'revoked', marked: false };
    // R4-001: a token of a session the owner ended, retired by a rotation that raced that close, is
    // refused on the same deliberate terms: no reuse is inferred from it and no other session is hit.
    if (closedSessionRotation(db, row, tokenHash)) return { kind: 'revoked', marked: false };
    if (row.revoked_at) {
      const marked = db.prepare('UPDATE refresh_tokens SET reuse_detected_at = ? WHERE id = ? AND reuse_detected_at IS NULL').run(now(), row.id).changes === 1;
      if (marked) revokeFamily(db, row.user_id);
      return { kind: 'revoked', marked };
    }
    if (row.expires_at <= now()) return { kind: 'stale' };
    const user = db.prepare('SELECT id, name, email, auth_version, mfa_enabled FROM users WHERE id = ?').get(row.user_id);
    if (!user) return { kind: 'stale' };
    const sessionStartedAt = row.session_started_at || row.created_at;
    // Remediation round 2 (22/12/2026): the absolute cap is the web panel's design and
    // only binds web sessions. An Android session is governed by the rotating refresh
    // token alone — every use renews it for config.refreshDays, disuse lets it lapse,
    // and only a credential change (auth_version) or a deliberate revocation ends it
    // sooner — so reaching the cap here neither refuses the rotation nor revokes the
    // family. A row written before origins existed carries none and rotates as web.
    const sessionOrigin = isClientOrigin(row.client_origin) ? row.client_origin : 'web';
    if (sessionOrigin !== 'android' && Date.now() - Date.parse(sessionStartedAt) >= config.sessionHours * 3_600_000) {
      revokeFamily(db, user.id);
      return { kind: 'capped' };
    }
    const userLimit = refreshUserLimiter.hit(`user:${user.id}`);
    if (!userLimit.allowed) return { kind: 'limited', retryAfter: userLimit.retryAfter };
    // A token written before session ids existed has no session yet: the live leaf becomes its own
    // session instead of being merged with every token that shares its timestamp.
    const sessionId = row.session_id ?? randomUUID();
    // A sessionless live leaf is adopted now and states it was written before session ids existed;
    // an adopted session keeps its own provenance, its frozen bound and its anchor. A session this
    // build creates states `modern` on insert, so it is immediately revocable and names no residual.
    const origin = row.session_id
      ? (adoptedOrigin(row) && { legacy: row.legacy_origin, adoptedAt: row.legacy_origin === 'legacy' ? row.legacy_adopted_at : null, graceUntil: row.legacy_grace_until })
      : { legacy: 'legacy', adoptedAt: now() };
    // Fase 0.2: the successor inherits the application and device the session opened with.
    // A row written before this build has neither and rotates as web, which is what it is.
    const client = { origin: isClientOrigin(row.client_origin) ? row.client_origin : 'web', deviceName: row.device_name ?? null };
    const refreshToken = issueRefresh(db, user.id, config.refreshDays, sessionStartedAt, sessionId, origin, client);
    // The retired token joins the session it was rotated for. Without this, a late retry of the very
    // token that started adoption would look like a live token of no session and be read as theft,
    // revoking every other session of the account.
    const retired = db.prepare("UPDATE refresh_tokens SET session_id = ?, revoked_at = ?, revoked_reason = 'rotated', replaced_by = ? WHERE id = ? AND revoked_at IS NULL")
      .run(sessionId, now(), hashToken(refreshToken), row.id).changes === 1;
    // Retiring nothing means this rotation does not own the presented token. The successor is rolled
    // back with this throw: it is never committed and never answered.
    if (!retired) throw Object.assign(new Error('refresh token was not retired by this rotation'), { code: 'refresh_not_retired' });
    return { kind: 'rotated', user, refreshToken, sessionId, sessionStartedAt, clientOrigin: client.origin };
  }).immediate);
  const recordAudit = (action, actorId = null, request = null, detail = null) => {
    const { clientOrigin, correlationId } = auditContext(request);
    try { db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(randomUUID(), 'auth', actorId, action, actorId, now(), clientOrigin, correlationId, detail); }
    catch (problem) { app.log.warn({ err: problem, action }, 'audit event could not be recorded'); }
  };
  // EL BLOQUE DE RESET, compartido por las dos vías de recuperación: hash scrypt nuevo,
  // auth_version+1 (invalida todo access token vivo, incluido cualquier JWT intermedio
  // ligado a la versión anterior) y revokeFamily (revoca todos los refresh tokens).
  // La auditoría es siempre auth.password_reset y la vía viaja en el detalle
  // ('app_biometria' | 'mfa_totp' | 'mfa_recovery'). `extra` corre dentro de la misma
  // transacción (p. ej. consumir el nonce y marcar last_used_at en la vía A).
  const executePasswordReset = (user, newPassword, via, request, extra = null) => {
    const hash = hashPassword(newPassword);
    db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?').run(hash, user.id);
      revokeFamily(db, user.id);
      if (extra) extra();
      recordAudit('auth.password_reset', user.id, request, via);
    })();
    return db.prepare('SELECT id, name, email, auth_version, mfa_enabled FROM users WHERE id = ?').get(user.id);
  };
  // Fase 0.2: the access token carries the session origin as an additive claim. Tokens issued
  // before this build have no claim and are read as web, which is what every one of them is.
  const signAccessToken = (user, sessionStartedAt, sessionId, clientOrigin = 'web') => app.jwt.sign(
    { sub: user.id, email: user.email, ver: user.auth_version ?? 0, sst: Date.parse(sessionStartedAt), sid: sessionId, origin: isClientOrigin(clientOrigin) ? clientOrigin : 'web' },
    { expiresIn: config.accessTokenTtl }
  );
  const issueTokens = (user, sessionStartedAt = now(), sessionId = randomUUID(), client = { origin: 'web', deviceName: null }) => {
    // Remediation round 2 (22/12/2026): for Android the honest bound is the refresh
    // token just issued (now + config.refreshDays), not the web cap, so what Minha
    // Conta reports is the session's real expiry.
    const sessionExpiresAt = (isClientOrigin(client.origin) ? client.origin : 'web') === 'android'
      ? new Date(Date.now() + config.refreshDays * 86_400_000).toISOString()
      : new Date(new Date(sessionStartedAt).getTime() + config.sessionHours * 3_600_000).toISOString();
    const refreshToken = issueRefresh(db, user.id, config.refreshDays, sessionStartedAt, sessionId, null, client);
    // Fase 0.3: a brand-new session is one of the mailbox's two alert events. This is the
    // single place sessions are born (login, MFA and recovery all end here; refresh
    // rotation does not), so one login is exactly one notice. The recorder is guarded:
    // a mailbox failure can never break a login.
    recordSessionNotice(db, { userId: user.id, sessionId, clientOrigin: client.origin, deviceName: client.deviceName });
    return {
      accessToken: signAccessToken(user, sessionStartedAt, sessionId, client.origin),
      refreshToken,
      user: publicUser(user),
      sessionExpiresAt
    };
  };
  // ACCESS_TOKEN_TTL is read from the JWT implementation itself, whatever format it accepts.
  let accessLifetimeMs = null;
  const accessLifetime = () => accessLifetimeMs ??= (d => Math.max(0, (d.exp - d.iat) * 1000))(app.jwt.decode(app.jwt.sign({ sub: 'ttl-probe' }, { expiresIn: config.accessTokenTtl })));
  // Persist the bound of adopted sessions whose anchor predates this build; it only grows.
  const syncLegacyGrace = () => {
    if (typeof db.prepare !== 'function' || !db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'refresh_tokens'").get()) return;
    const update = db.prepare('UPDATE refresh_tokens SET legacy_grace_until = ? WHERE session_id = ?');
    const adopted = db.prepare("SELECT session_id AS id, MIN(COALESCE(legacy_adopted_at, legacy_origin_at)) AS anchor, MAX(legacy_grace_until) AS grace_until FROM refresh_tokens WHERE session_id IS NOT NULL AND legacy_origin IN ('legacy', 'unprovenanced') GROUP BY session_id").all();
    for (const row of adopted) {
      if (!row.anchor) continue;
      const deadline = legacyGraceDeadline(row.anchor, accessLifetime(), row.grace_until);
      if (deadline !== row.grace_until) update.run(deadline, row.id);
    }
  };

  app.register(async auth => {
    auth.addHook('onReady', async () => { syncLegacyGrace(); });

    auth.post('/login', async (request, reply) => {
      const parsed = credentialsSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const email = normalizeEmail(parsed.data.email);
      const ipFailures = loginIpLimiter.peek(request.ip);
      if (ipFailures.count >= loginIpLimiter.limit) return tooMany(reply, ipFailures.retryAfter);
      const pairKey = `${email}|${request.ip}`;
      const attempt = loginLimiter.hit(pairKey);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter);
      const user = db.prepare('SELECT id, name, email, password_hash, auth_version, mfa_enabled, mfa_secret FROM users WHERE lower(email) = ?').get(email);
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        loginIpLimiter.hit(request.ip);
        recordAudit('auth.login_failed', null, request);
        return reply.code(401).send({ error: 'invalid_credentials' });
      }
      loginLimiter.reset(pairKey);
      if (user.mfa_enabled === 1) {
        return reply.send({ mfaRequired: true, mfaToken: app.jwt.sign({ sub: user.id, purpose: 'mfa', ver: user.auth_version ?? 0 }, { expiresIn: '5m' }) });
      }
      return reply.send(issueTokens(user, now(), randomUUID(), sessionClient(parsed.data)));
    });

    auth.post('/login/mfa', async (request, reply) => {
      const parsed = mfaLoginSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      let challenge;
      try { challenge = app.jwt.verify(parsed.data.mfaToken); } catch { return reply.code(401).send({ error: 'invalid_mfa_challenge' }); }
      if (challenge?.purpose !== 'mfa' || !challenge.sub) return reply.code(401).send({ error: 'invalid_mfa_challenge' });
      const user = db.prepare('SELECT id, name, email, auth_version, mfa_enabled, mfa_secret FROM users WHERE id = ?').get(challenge.sub);
      if (!user || user.mfa_enabled !== 1 || !user.mfa_secret || Number(challenge.ver ?? 0) !== Number(user.auth_version ?? 0)) return reply.code(401).send({ error: 'invalid_mfa_challenge' });
      const attempt = mfaLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      if (!verifyTotp(user.mfa_secret, parsed.data.code)) {
        recordAudit('auth.mfa_failed', user.id, request);
        return reply.code(401).send({ error: 'invalid_mfa_code' });
      }
      mfaLimiter.reset(user.id);
      return reply.send(issueTokens(user, now(), randomUUID(), sessionClient(parsed.data)));
    });

    auth.post('/login/recovery', async (request, reply) => {
      const parsed = recoveryLoginSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      let challenge;
      try { challenge = app.jwt.verify(parsed.data.mfaToken); } catch { return reply.code(401).send({ error: 'invalid_mfa_challenge' }); }
      if (challenge?.purpose !== 'mfa' || !challenge.sub) return reply.code(401).send({ error: 'invalid_mfa_challenge' });
      const user = db.prepare('SELECT id, name, email, auth_version, mfa_enabled, mfa_secret FROM users WHERE id = ?').get(challenge.sub);
      if (!user || user.mfa_enabled !== 1 || !user.mfa_secret || Number(challenge.ver ?? 0) !== Number(user.auth_version ?? 0)) return reply.code(401).send({ error: 'invalid_mfa_challenge' });
      const attempt = mfaLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      if (!consumeRecoveryCode(db, user.id, parsed.data.code)) {
        recordAudit('auth.mfa_failed', user.id, request);
        return reply.code(401).send({ error: 'invalid_recovery_code' });
      }
      recordAudit('auth.mfa_recovery_used', user.id, request);
      mfaLimiter.reset(user.id);
      return reply.send(issueTokens(user, now(), randomUUID(), sessionClient(parsed.data)));
    });

    auth.post('/refresh', async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const ipRefusal = () => {
        const ipLimit = refreshIpLimiter.hit(request.ip ?? 'unknown');
        return ipLimit.allowed ? reply.code(401).send({ error: 'invalid_refresh_token' }) : tooMany(reply, ipLimit.retryAfter);
      };
      // Read once without the writer lock only for the decisions that need no other state: a token
      // that owns no row and a session the owner ended deliberately are refused without writing, which
      // keeps a deliberate revocation deliberate. Expiry is NOT decided here: a retired row can also be
      // expired, and the retired classification (reuse evidence and family revocation) is the existing
      // policy that must still run, so the transaction decides it. Neither pre-read answer is
      // authoritative about the rotation, and the presentation never resurrects what this read saw.
      const tokenHash = hashToken(parsed.data.refreshToken);
      const row = db.prepare(`SELECT ${tokenColumns} FROM refresh_tokens WHERE token_hash = ?`).get(tokenHash);
      if (!row) return ipRefusal();
      if (deliberateRevocation(row) || closedSessionRotation(db, row, tokenHash)) return ipRefusal();
      let outcome;
      try {
        // Every decision that can race is taken inside the immediate transaction, which re-reads the
        // row under the write lock: a logout that commits between this request arriving and the
        // rotation starting is never overwritten by a successor that resurrects the ended session.
        outcome = rotation()(tokenHash);
      } catch (problem) {
        // The successor is rolled back together with the retirement that did not happen: a rotation the
        // storage refused leaves no live token behind and no pair is ever returned. The presented token
        // is untouched, so a later attempt can still rotate it.
        if (problem?.code !== 'refresh_not_retired') throw problem;
        recordAudit('auth.refresh_not_rotated', null, request);
        return reply.code(401).send({ error: 'invalid_refresh_token' });
      }
      if (outcome.kind === 'rotated') {
        const sessionExpiresAt = outcome.clientOrigin === 'android'
          ? new Date(Date.now() + config.refreshDays * 86_400_000).toISOString()
          : new Date(Date.parse(outcome.sessionStartedAt) + config.sessionHours * 3_600_000).toISOString();
        return reply.send({ accessToken: signAccessToken(outcome.user, outcome.sessionStartedAt, outcome.sessionId, outcome.clientOrigin), refreshToken: outcome.refreshToken, user: publicUser(outcome.user), sessionExpiresAt });
      }
      if (outcome.kind === 'capped') return reply.code(401).send({ error: 'session_expired' });
      if (outcome.kind === 'limited') return tooMany(reply, outcome.retryAfter);
      // Only a presentation that the transaction found already revoked, already detected or already
      // spent answers the legacy refusal after the IP limiter, exactly as before.
      if (outcome.kind === 'revoked' && outcome.marked) return reply.code(401).send({ error: 'invalid_refresh_token' });
      return ipRefusal();
    });

    auth.post('/logout', async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (parsed.success) {
        db.transaction(() => {
          const time = now();
          const row = db.prepare('SELECT id, user_id, session_id, revoked_at, revoked_reason FROM refresh_tokens WHERE token_hash = ? AND expires_at > ?')
            .get(hashToken(parsed.data.refreshToken), time);
          if (!row) return;
          if (row.revoked_at) {
            // Rotation may have won the race. End the live successor, but never let a
            // rotated credential mark itself (or any other retired token) as deliberate. The
            // successor also records the exact credential this close was presented with, which is
            // the only durable proof that this rotation — and no other — raced the close.
            if (row.session_id && row.revoked_reason === 'rotated') {
              db.prepare("UPDATE refresh_tokens SET revoked_at = ?, revoked_reason = 'logout', closed_via_token_hash = ? WHERE user_id = ? AND session_id = ? AND revoked_at IS NULL")
                .run(time, hashToken(parsed.data.refreshToken), row.user_id, row.session_id);
            }
            return;
          }
          if (row.session_id) revokeSession(db, row.user_id, row.session_id, 'logout');
          else db.prepare("UPDATE refresh_tokens SET revoked_at = ?, revoked_reason = 'logout' WHERE id = ?").run(time, row.id);
        }).immediate();
      }
      return reply.send({ success: true });
    });

    auth.get('/me', { preHandler: app.authenticate }, async (request, reply) => {
      const user = db.prepare('SELECT id, name, email, mfa_enabled, created_at FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      // Remediation round 2 (22/12/2026): an Android session reports the live expiry
      // of its own refresh chain, not the web cap derived from its start.
      let sessionExpiresAt;
      if (request.user.origin === 'android' && request.user.sid) {
        const live = db.prepare('SELECT expires_at FROM refresh_tokens WHERE session_id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at DESC, rowid DESC LIMIT 1')
          .get(String(request.user.sid), request.user.sub, now());
        if (live) sessionExpiresAt = live.expires_at;
      }
      if (!sessionExpiresAt && request.user.sst) {
        sessionExpiresAt = new Date(Number(request.user.sst) + config.sessionHours * 3_600_000).toISOString();
      }
      return { ...publicUser(user), createdAt: user.created_at, ...(sessionExpiresAt ? { sessionExpiresAt } : {}) };
    });

    auth.get('/sessions', { preHandler: app.authenticate }, async request => {
      const currentSessionId = request.user.sid ?? null;
      const rows = db.prepare(`SELECT session_id AS id, MIN(COALESCE(session_started_at, created_at)) AS started_at, MAX(created_at) AS last_refreshed_at,
          (SELECT MAX(live.expires_at) FROM refresh_tokens live WHERE live.session_id = refresh_tokens.session_id AND live.revoked_at IS NULL) AS live_expires_at,
          (SELECT client_origin FROM refresh_tokens latest WHERE latest.session_id = refresh_tokens.session_id ORDER BY latest.created_at DESC, latest.rowid DESC LIMIT 1) AS client_origin,
          (SELECT device_name FROM refresh_tokens latest WHERE latest.session_id = refresh_tokens.session_id ORDER BY latest.created_at DESC, latest.rowid DESC LIMIT 1) AS device_name
        FROM refresh_tokens WHERE user_id = ? AND session_id IS NOT NULL AND revoked_at IS NULL AND expires_at > ?
        GROUP BY session_id`).all(request.user.sub, now());
      const sessions = rows
        // Remediation round 2 (22/12/2026): the web cap bounds web rows only. An
        // Android row stays listed while its refresh chain is alive and reports
        // that chain's real expiry, so Minha Conta never hides a live session.
        .filter(row => (isClientOrigin(row.client_origin) ? row.client_origin : 'web') === 'android'
          ? row.live_expires_at != null && Date.parse(row.live_expires_at) > Date.now()
          : Date.parse(row.started_at) + config.sessionHours * 3_600_000 > Date.now())
        .map(row => ({
          id: row.id,
          startedAt: row.started_at,
          lastRefreshedAt: row.last_refreshed_at,
          expiresAt: (isClientOrigin(row.client_origin) ? row.client_origin : 'web') === 'android' && row.live_expires_at
            ? row.live_expires_at
            : new Date(Date.parse(row.started_at) + config.sessionHours * 3_600_000).toISOString(),
          current: row.id === currentSessionId,
          // Fase 0.2: which application opened the session, so Minha Conta can tell web and
          // Android sessions apart. Rows written before this build carry no origin and are
          // web sessions, which is what the fallback states.
          clientOrigin: isClientOrigin(row.client_origin) ? row.client_origin : 'web',
          deviceName: row.device_name ?? null
        }))
        .sort((left, right) => Date.parse(right.lastRefreshedAt) - Date.parse(left.lastRefreshedAt));
      return { sessions };
    });

    auth.delete('/sessions/:id', { preHandler: app.authenticate }, async (request, reply) => {
      const sessionId = typeof request.params.id === 'string' ? request.params.id : '';
      // Fail closed: an id that is not a live session of the caller is refused exactly like an
      // id that does not exist, so the endpoint never reveals or revokes another account's data.
      // The whole history of the session is read because a retired row still bounds its residual.
      const rows = sessionId ? db.prepare('SELECT revoked_at, legacy_origin, legacy_origin_at, legacy_adopted_at, legacy_grace_until FROM refresh_tokens WHERE session_id = ? AND user_id = ?')
        .all(sessionId, request.user.sub) : [];
      if (!rows.length || rows.every(row => row.revoked_at)) return reply.code(404).send({ error: 'session_not_found' });
      // REG-001: the owner's decision is never deferred. Cut the refresh chain and the sid access
      // immediately, whatever compatibility window the session carries.
      const current = request.user.sid != null && sessionId === request.user.sid;
      db.transaction(() => {
        revokeSession(db, request.user.sub, sessionId, 'session_revoked');
        recordAudit('auth.session_revoked', request.user.sub, request);
      })();
      // R1-001: a sessionless access token minted before session ids existed cannot be reached by
      // any revocation. When one could still exist, the answer names the residual until its own
      // expiry instead of claiming a cutoff it cannot prove.
      const residual = residualUntil(rows, accessLifetime());
      if (!residual || Date.parse(residual) <= Date.now()) return { success: true, current };
      return reply.code(409).send({
        error: 'session_revocation_partial',
        message: 'Sessão encerrada: esta sessão não pode mais ser renovada nem usar o acesso com identificação de sessão. Um acesso antigo emitido sem identificação de sessão só deixa de funcionar ao expirar por conta própria, no prazo indicado.',
        revocationApplied: true,
        partial: true,
        current,
        noSidAccessPossibleUntil: residual
      });
    });

    auth.put('/me', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = profileSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const current = db.prepare('SELECT id, name, email, password_hash, auth_version, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!current) return reply.code(401).send({ error: 'unauthorized' });
      const email = normalizeEmail(parsed.data.email);
      const emailChanged = email !== normalizeEmail(current.email);
      if (emailChanged) {
        if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, current.password_hash)) return reply.code(400).send({ error: 'invalid_current_password' });
        if (db.prepare('SELECT 1 FROM users WHERE lower(email) = ? AND id != ?').get(email, current.id)) return reply.code(409).send({ error: 'email_in_use' });
      }
      try {
        db.transaction(() => {
          db.prepare('UPDATE users SET name = ?, email = ? WHERE id = ?').run(parsed.data.name, email, current.id);
          if (emailChanged) {
            db.prepare('UPDATE users SET auth_version = auth_version + 1 WHERE id = ?').run(current.id);
            revokeFamily(db, current.id);
            recordAudit('auth.email_changed', current.id, request);
          }
        })();
      } catch (problem) {
        if (String(problem.code).includes('SQLITE_CONSTRAINT')) return reply.code(409).send({ error: 'email_in_use' });
        throw problem;
      }
      const updated = db.prepare('SELECT id, name, email, mfa_enabled FROM users WHERE id = ?').get(current.id);
      return { ...publicUser(updated), ...(emailChanged ? { sessionsRevoked: true } : {}) };
    });

    auth.put('/me/password', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = passwordSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const current = db.prepare('SELECT id, password_hash, auth_version FROM users WHERE id = ?').get(request.user.sub);
      if (!current) return reply.code(401).send({ error: 'unauthorized' });
      const attempt = passwordLimiter.hit(current.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitas tentativas de senha. Aguarde alguns minutos e tente novamente.');
      if (!verifyPassword(parsed.data.currentPassword, current.password_hash)) return reply.code(400).send({ error: 'invalid_current_password' });
      if (verifyPassword(parsed.data.newPassword, current.password_hash)) return reply.code(409).send({ error: 'password_unchanged' });
      const hash = hashPassword(parsed.data.newPassword);
      db.transaction(() => {
        db.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?').run(hash, current.id);
        revokeFamily(db, current.id);
        recordAudit('auth.password_changed', current.id, request);
      })();
      passwordLimiter.reset(current.id);
      return { success: true };
    });

    // --- Recuperación de senha, vía A: clave de dispositivo (biometría Android) ---
    const deviceResetRefused = (reply, request, userId = null) => {
      recordAudit('auth.password_reset_failed', userId, request, 'app_biometria');
      return reply.code(401).send({ error: 'invalid_device_reset', message: 'Não foi possível redefinir a senha com este dispositivo. Verifique e tente novamente.' });
    };

    auth.post('/device-keys', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = deviceKeySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const user = db.prepare('SELECT id FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      if (!parseDevicePublicKey(parsed.data.publicKey)) return reply.code(400).send({ error: 'invalid_public_key', message: 'Chave pública inválida. Use uma chave EC P-256 (SPKI).' });
      const publicKey = decodeBase64(parsed.data.publicKey).toString('base64');
      const id = randomUUID();
      try {
        db.prepare('INSERT INTO device_keys (id, user_id, public_key, label, created_at) VALUES (?, ?, ?, ?, ?)').run(id, user.id, publicKey, parsed.data.label ?? null, now());
      } catch (problem) {
        if (String(problem.code).includes('SQLITE_CONSTRAINT')) return reply.code(409).send({ error: 'device_key_already_registered', message: 'Este dispositivo já está registrado.' });
        throw problem;
      }
      recordAudit('auth.device_key_registered', user.id, request);
      const row = db.prepare('SELECT id, label, created_at, last_used_at FROM device_keys WHERE id = ?').get(id);
      return reply.code(201).send({ id: row.id, label: row.label, createdAt: row.created_at, lastUsedAt: row.last_used_at });
    });

    auth.get('/device-keys', { preHandler: app.authenticate }, async request => {
      const rows = db.prepare('SELECT id, label, created_at, last_used_at FROM device_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at, rowid').all(request.user.sub);
      return { deviceKeys: rows.map(row => ({ id: row.id, label: row.label, createdAt: row.created_at, lastUsedAt: row.last_used_at })) };
    });

    auth.delete('/device-keys/:id', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = deviceKeyRevokeSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const user = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      const attempt = passwordLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitas tentativas de senha. Aguarde alguns minutos e tente novamente.');
      if (!verifyPassword(parsed.data.currentPassword, user.password_hash)) return reply.code(400).send({ error: 'invalid_current_password' });
      const keyId = typeof request.params.id === 'string' ? request.params.id : '';
      const revoked = db.transaction(() => {
        const changed = db.prepare('UPDATE device_keys SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL').run(now(), keyId, user.id).changes === 1;
        if (changed) {
          db.prepare('UPDATE device_reset_challenges SET used_at = ? WHERE key_id = ? AND used_at IS NULL').run(now(), keyId);
          recordAudit('auth.device_key_revoked', user.id, request);
        }
        return changed;
      })();
      if (!revoked) return reply.code(404).send({ error: 'device_key_not_found', message: 'Dispositivo não encontrado.' });
      passwordLimiter.reset(user.id);
      return { success: true };
    });

    auth.post('/device-reset/challenge', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = deviceChallengeSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const key = db.prepare('SELECT id FROM device_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL').get(parsed.data.keyId, request.user.sub);
      if (!key) return reply.code(404).send({ error: 'device_key_not_found', message: 'Dispositivo não encontrado.' });
      const nonce = randomBytes(32).toString('base64url');
      const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
      db.transaction(() => {
        // Un solo desafío vivo por clave: emitir uno nuevo invalida los anteriores.
        db.prepare('UPDATE device_reset_challenges SET used_at = ? WHERE user_id = ? AND key_id = ? AND used_at IS NULL').run(now(), request.user.sub, key.id);
        db.prepare('INSERT INTO device_reset_challenges (id, user_id, key_id, nonce_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(randomUUID(), request.user.sub, key.id, hashToken(nonce), expiresAt, now());
      })();
      return { keyId: key.id, nonce, expiresAt };
    });

    auth.post('/device-reset/confirm', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = deviceConfirmSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const user = db.prepare('SELECT id, name, email, password_hash, auth_version, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      const attempt = deviceResetLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
      const key = db.prepare('SELECT id, public_key FROM device_keys WHERE id = ? AND user_id = ? AND revoked_at IS NULL').get(parsed.data.keyId, user.id);
      if (!key) return deviceResetRefused(reply, request, user.id);
      const challenge = db.prepare('SELECT id, expires_at, used_at FROM device_reset_challenges WHERE nonce_hash = ? AND user_id = ? AND key_id = ?')
        .get(hashToken(parsed.data.nonce), user.id, key.id);
      if (!challenge || challenge.used_at || challenge.expires_at <= now()) return deviceResetRefused(reply, request, user.id);
      const payload = deviceResetPayload({ userId: user.id, keyId: key.id, nonce: parsed.data.nonce, newPassword: parsed.data.newPassword });
      if (!verifyDeviceSignature(key.public_key, payload, parsed.data.signature)) return deviceResetRefused(reply, request, user.id);
      if (verifyPassword(parsed.data.newPassword, user.password_hash)) return reply.code(409).send({ error: 'password_unchanged' });
      const updated = executePasswordReset(user, parsed.data.newPassword, 'app_biometria', request, () => {
        const consumed = db.prepare('UPDATE device_reset_challenges SET used_at = ? WHERE id = ? AND used_at IS NULL').run(now(), challenge.id).changes === 1;
        if (!consumed) throw Object.assign(new Error('device reset challenge was already used'), { code: 'device_challenge_used' });
        db.prepare('UPDATE device_keys SET last_used_at = ? WHERE id = ?').run(now(), key.id);
      });
      deviceResetLimiter.reset(user.id);
      // La app queda dentro con una sesión nueva (origen android por defecto en esta vía).
      return reply.send(issueTokens(updated, now(), randomUUID(), sessionClient({ client: parsed.data.client ?? 'android', deviceName: parsed.data.deviceName })));
    });

    // --- Recuperación de senha, vía B: MFA como factor de reset (público, web) ---
    // Anti-enumeración: TODO fallo de este endpoint —cuenta inexistente, cuenta sin MFA,
    // código erróneo— responde exactamente lo mismo (status, error y message), y el
    // intento fallido se audita sin actor, para que ni la respuesta ni el registro
    // filtren si la cuenta existe.
    const resetVerifyRefused = (reply, request) => {
      recordAudit('auth.password_reset_failed', null, request);
      return reply.code(401).send({ error: 'invalid_reset_code', message: 'Código inválido. Verifique o código e tente novamente.' });
    };

    auth.post('/password-reset/verify', async (request, reply) => {
      const parsed = resetVerifySchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const email = normalizeEmail(parsed.data.email);
      const user = db.prepare('SELECT id, auth_version, mfa_enabled, mfa_secret FROM users WHERE lower(email) = ?').get(email);
      const limitKey = user ? user.id : `reset:${email}`;
      const attempt = mfaLimiter.hit(limitKey);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      let via = null;
      if (user && user.mfa_enabled === 1 && user.mfa_secret) {
        if (/^\d{6}$/.test(parsed.data.code) && verifyTotp(user.mfa_secret, parsed.data.code)) via = 'mfa_totp';
        else if (consumeRecoveryCode(db, user.id, parsed.data.code)) via = 'mfa_recovery';
      }
      if (!via) return resetVerifyRefused(reply, request);
      if (via === 'mfa_recovery') recordAudit('auth.mfa_recovery_used', user.id, request, 'password_reset');
      mfaLimiter.reset(limitKey);
      // La vía viaja en el claim `via` del JWT intermedio: el endpoint de reset la lee de
      // ahí para auditar auth.password_reset con el detalle correcto, sin estado extra.
      const resetToken = app.jwt.sign({ sub: user.id, purpose: 'password-reset', ver: user.auth_version ?? 0, via }, { expiresIn: '10m' });
      return reply.send({ resetToken });
    });

    auth.post('/password-reset', async (request, reply) => {
      const parsed = resetSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const refused = () => reply.code(401).send({ error: 'invalid_reset_token', message: 'Este pedido de redefinição expirou ou é inválido. Comece novamente.' });
      let challenge;
      try { challenge = app.jwt.verify(parsed.data.resetToken); } catch { return refused(); }
      if (challenge?.purpose !== 'password-reset' || !challenge.sub || !['mfa_totp', 'mfa_recovery'].includes(challenge.via)) return refused();
      const user = db.prepare('SELECT id, name, email, password_hash, auth_version, mfa_enabled FROM users WHERE id = ?').get(challenge.sub);
      if (!user || Number(challenge.ver ?? 0) !== Number(user.auth_version ?? 0)) return refused();
      if (verifyPassword(parsed.data.newPassword, user.password_hash)) return reply.code(409).send({ error: 'password_unchanged' });
      // El MFA NO se desactiva: solo cambia la senha y se revocan todas las sesiones.
      const updated = executePasswordReset(user, parsed.data.newPassword, challenge.via, request);
      return reply.send(issueTokens(updated, now(), randomUUID(), sessionClient(parsed.data)));
    });

    auth.post('/mfa/setup', { preHandler: app.authenticate }, async (request, reply) => {
      const user = db.prepare('SELECT id, name, email, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      if (user.mfa_enabled === 1) return reply.code(409).send({ error: 'mfa_already_enabled' });
      const secret = generateTotpSecret();
      db.prepare('UPDATE users SET mfa_secret = ?, mfa_enabled = 0 WHERE id = ?').run(secret, user.id);
      return { secret, otpauth: otpauthUrl({ secret, email: user.email }), mfaEnabled: false };
    });

    auth.post('/mfa/enable', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = mfaEnableSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const user = db.prepare('SELECT id, mfa_secret, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!user || !user.mfa_secret) return reply.code(409).send({ error: 'mfa_setup_required' });
      const attempt = mfaLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      if (!verifyTotp(user.mfa_secret, parsed.data.code)) return reply.code(400).send({ error: 'invalid_mfa_code' });
      const recoveryCodes = db.transaction(() => {
        db.prepare('UPDATE users SET mfa_enabled = 1, auth_version = auth_version + 1 WHERE id = ?').run(user.id);
        revokeFamily(db, user.id);
        const codes = replaceRecoveryCodes(db, user.id);
        recordAudit('auth.mfa_enabled', user.id, request);
        return codes;
      })();
      mfaLimiter.reset(user.id);
      return { mfaEnabled: true, sessionsRevoked: true, recoveryCodes };
    });

    auth.post('/mfa/recovery-codes', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = mfaDisableSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const user = db.prepare('SELECT id, password_hash, mfa_secret, mfa_enabled, auth_version FROM users WHERE id = ?').get(request.user.sub);
      if (!user || user.mfa_enabled !== 1 || !user.mfa_secret) return reply.code(409).send({ error: 'mfa_not_enabled' });
      const attempt = mfaLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      if (!verifyPassword(parsed.data.password, user.password_hash)) return reply.code(400).send({ error: 'invalid_mfa_credentials' });
      const batch = randomUUID();
      const codes = db.transaction(() => {
        if (!verifyTotp(user.mfa_secret, parsed.data.code) && !consumeRecoveryCode(db, user.id, parsed.data.code)) return null;
        return replaceRecoveryCodes(db, user.id, batch);
      })();
      if (!codes) return reply.code(400).send({ error: 'invalid_mfa_credentials' });
      mfaLimiter.reset(user.id);
      return { recoveryCodes: codes, confirmationToken: app.jwt.sign({ sub: user.id, purpose: 'recovery-confirm', batch, ver: user.auth_version }, { expiresIn: '5m' }) };
    });

    auth.post('/mfa/recovery-codes/confirm', { preHandler: app.authenticate }, async (request, reply) => {
      const invalid = () => reply.code(400).send({ error: 'invalid_recovery_confirmation' });
      const parsed = z.strictObject({ confirmationToken: z.string().min(1) }).safeParse(request.body);
      if (!parsed.success) return invalid();
      let token, expired = false;
      try { token = app.jwt.verify(parsed.data.confirmationToken); } catch {
        try { token = app.jwt.verify(parsed.data.confirmationToken, { ignoreExpiration: true }); expired = true; } catch { return invalid(); }
      }
      const user = db.prepare('SELECT auth_version, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!user || user.mfa_enabled !== 1 || token.purpose !== 'recovery-confirm' || token.sub !== request.user.sub || typeof token.batch !== 'string' || token.ver !== user.auth_version) return invalid();
      if (expired) {
        const already = db.prepare('SELECT 1 FROM mfa_recovery_codes WHERE user_id = ? AND batch_id = ? AND confirmed = 1 LIMIT 1').get(token.sub, token.batch);
        return already ? { success: true } : invalid();
      }
      const confirmed = db.transaction(() => {
        const changed = db.prepare('UPDATE mfa_recovery_codes SET confirmed = 1 WHERE user_id = ? AND batch_id = ? AND confirmed = 0').run(token.sub, token.batch).changes;
        if (changed) {
          db.prepare('DELETE FROM mfa_recovery_codes WHERE user_id = ? AND (batch_id IS NULL OR batch_id != ?)').run(token.sub, token.batch);
          recordAudit('auth.mfa_recovery_generated', token.sub, request);
          return true;
        }
        return Boolean(db.prepare('SELECT 1 FROM mfa_recovery_codes WHERE user_id = ? AND batch_id = ? AND confirmed = 1 LIMIT 1').get(token.sub, token.batch));
      })();
      if (!confirmed) return invalid();
      return { success: true };
    });

    auth.post('/mfa/disable', { preHandler: app.authenticate }, async (request, reply) => {
      const parsed = mfaDisableSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const user = db.prepare('SELECT id, password_hash, mfa_secret, mfa_enabled, auth_version FROM users WHERE id = ?').get(request.user.sub);
      if (!user || user.mfa_enabled !== 1 || !user.mfa_secret) return reply.code(409).send({ error: 'mfa_not_enabled' });
      const attempt = mfaLimiter.hit(user.id);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter, 'Muitos códigos inválidos. Aguarde alguns minutos e tente novamente.');
      if (!verifyPassword(parsed.data.password, user.password_hash)) return reply.code(400).send({ error: 'invalid_mfa_credentials' });
      const disabled = db.transaction(() => {
        if (!verifyTotp(user.mfa_secret, parsed.data.code) && !consumeRecoveryCode(db, user.id, parsed.data.code)) return false;
        db.prepare('DELETE FROM mfa_recovery_codes WHERE user_id = ?').run(user.id);
        db.prepare('UPDATE users SET mfa_secret = NULL, mfa_enabled = 0, auth_version = auth_version + 1 WHERE id = ?').run(user.id);
        revokeFamily(db, user.id);
        recordAudit('auth.mfa_disabled', user.id, request);
        return true;
      })();
      if (!disabled) return reply.code(400).send({ error: 'invalid_mfa_credentials' });
      mfaLimiter.reset(user.id);
      return { success: true, sessionsRevoked: true };
    });
  }, { prefix: '/api/auth' });
}
