import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './services/totp.js';

const KEY_LENGTH = 64;
const credentialsSchema = z.strictObject({ email: z.email().max(200), password: z.string().min(8).max(200) });
const profileSchema = z.strictObject({ name: z.string().trim().min(1).max(120), email: z.email().max(200), currentPassword: z.string().max(200).optional() });
const passwordSchema = z.strictObject({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(200) });
const mfaCodeSchema = z.string().regex(/^\d{6}$/);
const mfaLoginSchema = z.strictObject({ mfaToken: z.string().min(1), code: mfaCodeSchema });
const mfaEnableSchema = z.strictObject({ code: mfaCodeSchema });
const recoveryInputSchema = z.string().min(1).max(100);
const mfaDisableSchema = z.strictObject({ password: z.string().min(1).max(200), code: recoveryInputSchema });
const recoveryLoginSchema = z.strictObject({ mfaToken: z.string().min(1), code: recoveryInputSchema });
const refreshSchema = z.strictObject({ refreshToken: z.string().regex(/^[0-9a-f]{64}$/) });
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

function issueRefresh(db, userId, days, sessionStartedAt = now()) {
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + days * 86_400_000).toISOString();
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, session_started_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, hashToken(token), expires, sessionStartedAt, now());
  return token;
}

function revokeFamily(db, userId) {
  const timestamp = now();
  db.prepare('UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?), reuse_detected_at = COALESCE(reuse_detected_at, ?) WHERE user_id = ?').run(timestamp, timestamp, userId);
}

const publicUser = row => ({ id: row.id, name: row.name, email: row.email, mfaEnabled: row.mfa_enabled === 1 });

function createLimiter(db, scope, limit, windowMs) {
  return {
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
  const loginLimiter = createLimiter(db, 'login', 5, 15 * 60_000);
  const mfaLimiter = createLimiter(db, 'mfa', 5, 15 * 60_000);
  const passwordLimiter = createLimiter(db, 'password', 5, 15 * 60_000);
  const refreshIpLimiter = createLimiter(db, 'refresh-ip', 120, 60_000);
  const refreshUserLimiter = createLimiter(db, 'refresh-user', 60, 60_000);
  // One rotation is one immediate transaction: the write lock is taken before the row is read, so two
  // presentations of the same token are serialised instead of both retiring it, and the successor is
  // only committed when exactly the row this rotation read was retired by it. Every decision the
  // endpoint makes about a token is taken inside this lock, never from a read made before it.
  // It is built on the first rotation, not at registration: registering the routes must not depend on
  // a database handle that can transact, and there is no fallback for one that cannot.
  let rotateRefreshToken = null;
  const rotation = () => (rotateRefreshToken ??= db.transaction(tokenHash => {
    const row = db.prepare('SELECT id, user_id, expires_at, revoked_at, reuse_detected_at, session_started_at, created_at FROM refresh_tokens WHERE token_hash = ?').get(tokenHash);
    if (!row) return { kind: 'unknown' };
    if (row.revoked_at) {
      const marked = db.prepare('UPDATE refresh_tokens SET reuse_detected_at = ? WHERE id = ? AND reuse_detected_at IS NULL').run(now(), row.id).changes === 1;
      if (marked) revokeFamily(db, row.user_id);
      return { kind: 'revoked', marked };
    }
    if (row.expires_at <= now()) return { kind: 'stale' };
    const user = db.prepare('SELECT id, name, email, auth_version, mfa_enabled FROM users WHERE id = ?').get(row.user_id);
    if (!user) return { kind: 'stale' };
    const sessionStartedAt = row.session_started_at || row.created_at;
    if (Date.now() - Date.parse(sessionStartedAt) >= config.sessionHours * 3_600_000) {
      revokeFamily(db, user.id);
      return { kind: 'capped' };
    }
    const userLimit = refreshUserLimiter.hit(`user:${user.id}`);
    if (!userLimit.allowed) return { kind: 'limited', retryAfter: userLimit.retryAfter };
    const refreshToken = issueRefresh(db, user.id, config.refreshDays, sessionStartedAt);
    const retired = db.prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE id = ? AND revoked_at IS NULL').run(now(), hashToken(refreshToken), row.id).changes === 1;
    // Retiring nothing means this rotation does not own the presented token. The successor is rolled
    // back with this throw: it is never committed and never answered.
    if (!retired) throw Object.assign(new Error('refresh token was not retired by this rotation'), { code: 'refresh_not_retired' });
    return { kind: 'rotated', user, refreshToken, sessionStartedAt };
  }).immediate);
  const recordAudit = (action, actorId = null) => {
    try { db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(randomUUID(), 'auth', actorId, action, actorId, now()); }
    catch (problem) { app.log.warn({ err: problem, action }, 'audit event could not be recorded'); }
  };
  const issueTokens = (user, sessionStartedAt = now()) => {
    const sessionExpiresAt = new Date(new Date(sessionStartedAt).getTime() + config.sessionHours * 3_600_000).toISOString();
    return {
      accessToken: app.jwt.sign({ sub: user.id, email: user.email, ver: user.auth_version ?? 0, sst: Date.parse(sessionStartedAt) }, { expiresIn: config.accessTokenTtl }),
      refreshToken: issueRefresh(db, user.id, config.refreshDays, sessionStartedAt),
      user: publicUser(user),
      sessionExpiresAt
    };
  };

  app.register(async auth => {
    auth.post('/login', async (request, reply) => {
      const parsed = credentialsSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const email = normalizeEmail(parsed.data.email);
      const attempt = loginLimiter.hit(email);
      if (!attempt.allowed) return tooMany(reply, attempt.retryAfter);
      const user = db.prepare('SELECT id, name, email, password_hash, auth_version, mfa_enabled, mfa_secret FROM users WHERE lower(email) = ?').get(email);
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        recordAudit('auth.login_failed');
        return reply.code(401).send({ error: 'invalid_credentials' });
      }
      loginLimiter.reset(email);
      if (user.mfa_enabled === 1) {
        return reply.send({ mfaRequired: true, mfaToken: app.jwt.sign({ sub: user.id, purpose: 'mfa', ver: user.auth_version ?? 0 }, { expiresIn: '5m' }) });
      }
      return reply.send(issueTokens(user));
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
        recordAudit('auth.mfa_failed', user.id);
        return reply.code(401).send({ error: 'invalid_mfa_code' });
      }
      mfaLimiter.reset(user.id);
      return reply.send(issueTokens(user));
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
        recordAudit('auth.mfa_failed', user.id);
        return reply.code(401).send({ error: 'invalid_recovery_code' });
      }
      recordAudit('auth.mfa_recovery_used', user.id);
      mfaLimiter.reset(user.id);
      return reply.send(issueTokens(user));
    });

    auth.post('/refresh', async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const ipRefusal = () => {
        const ipLimit = refreshIpLimiter.hit(request.ip ?? 'unknown');
        return ipLimit.allowed ? reply.code(401).send({ error: 'invalid_refresh_token' }) : tooMany(reply, ipLimit.retryAfter);
      };
      let outcome;
      try {
        outcome = rotation()(hashToken(parsed.data.refreshToken));
      } catch (problem) {
        // The successor is rolled back together with the retirement that did not happen: a rotation the
        // storage refused leaves no live token behind and no pair is ever returned. The presented token
        // is untouched, so a later attempt can still rotate it.
        if (problem?.code !== 'refresh_not_retired') throw problem;
        recordAudit('auth.refresh_not_rotated');
        return reply.code(401).send({ error: 'invalid_refresh_token' });
      }
      if (outcome.kind === 'rotated') {
        const sessionExpiresAt = new Date(Date.parse(outcome.sessionStartedAt) + config.sessionHours * 3_600_000).toISOString();
        const accessToken = app.jwt.sign({ sub: outcome.user.id, email: outcome.user.email, ver: outcome.user.auth_version ?? 0, sst: Date.parse(outcome.sessionStartedAt) }, { expiresIn: config.accessTokenTtl });
        return reply.send({ accessToken, refreshToken: outcome.refreshToken, user: publicUser(outcome.user), sessionExpiresAt });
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
      if (parsed.success) db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(now(), hashToken(parsed.data.refreshToken));
      return reply.send({ success: true });
    });

    auth.get('/me', { preHandler: app.authenticate }, async (request, reply) => {
      const user = db.prepare('SELECT id, name, email, mfa_enabled FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      const sessionExpiresAt = request.user.sst ? new Date(Number(request.user.sst) + config.sessionHours * 3_600_000).toISOString() : undefined;
      return { ...publicUser(user), ...(sessionExpiresAt ? { sessionExpiresAt } : {}) };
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
            recordAudit('auth.email_changed', current.id);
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
        recordAudit('auth.password_changed', current.id);
      })();
      passwordLimiter.reset(current.id);
      return { success: true };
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
        recordAudit('auth.mfa_enabled', user.id);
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
          recordAudit('auth.mfa_recovery_generated', token.sub);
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
        recordAudit('auth.mfa_disabled', user.id);
        return true;
      })();
      if (!disabled) return reply.code(400).send({ error: 'invalid_mfa_credentials' });
      mfaLimiter.reset(user.id);
      return { success: true, sessionsRevoked: true };
    });
  }, { prefix: '/api/auth' });
}
