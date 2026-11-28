import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

const KEY_LENGTH = 64;
const credentialsSchema = z.strictObject({ email: z.email().max(200), password: z.string().min(8).max(200) });
const refreshSchema = z.strictObject({ refreshToken: z.string().regex(/^[0-9a-f]{64}$/) });
const now = () => new Date().toISOString();
const hashToken = token => createHash('sha256').update(token).digest('hex');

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

function issueRefresh(db, userId, days) {
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + days * 86_400_000).toISOString();
  db.prepare('INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(randomUUID(), userId, hashToken(token), expires, now());
  return token;
}

function revokeFamily(db, userId) {
  db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now(), userId);
}

const publicUser = row => ({ id: row.id, name: row.name, email: row.email });

export function registerAuth(app, { db, config }) {
  app.register(async auth => {
    auth.post('/login', async (request, reply) => {
      const parsed = credentialsSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const user = db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?').get(parsed.data.email);
      if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
        return reply.code(401).send({ error: 'invalid_credentials' });
      }
      const accessToken = app.jwt.sign({ sub: user.id, email: user.email }, { expiresIn: config.accessTokenTtl });
      const refreshToken = issueRefresh(db, user.id, config.refreshDays);
      return reply.send({ accessToken, refreshToken, user: publicUser(user) });
    });

    auth.post('/refresh', async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request' });
      const row = db.prepare('SELECT id, user_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ?').get(hashToken(parsed.data.refreshToken));
      if (!row) return reply.code(401).send({ error: 'invalid_refresh_token' });
      if (row.revoked_at) {
        revokeFamily(db, row.user_id);
        return reply.code(401).send({ error: 'invalid_refresh_token' });
      }
      if (row.expires_at <= now()) return reply.code(401).send({ error: 'invalid_refresh_token' });
      const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(row.user_id);
      if (!user) return reply.code(401).send({ error: 'invalid_refresh_token' });
      let refreshToken;
      db.transaction(() => {
        refreshToken = issueRefresh(db, user.id, config.refreshDays);
        db.prepare('UPDATE refresh_tokens SET revoked_at = ?, replaced_by = ? WHERE id = ?').run(now(), hashToken(refreshToken), row.id);
      })();
      const accessToken = app.jwt.sign({ sub: user.id, email: user.email }, { expiresIn: config.accessTokenTtl });
      return reply.send({ accessToken, refreshToken, user: publicUser(user) });
    });

    auth.post('/logout', async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (parsed.success) db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(now(), hashToken(parsed.data.refreshToken));
      return reply.send({ success: true });
    });

    auth.get('/me', { preHandler: app.authenticate }, async (request, reply) => {
      const user = db.prepare('SELECT id, name, email FROM users WHERE id = ?').get(request.user.sub);
      if (!user) return reply.code(401).send({ error: 'unauthorized' });
      return publicUser(user);
    });
  }, { prefix: '/api/auth' });
}
