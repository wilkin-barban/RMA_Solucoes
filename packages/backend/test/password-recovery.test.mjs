import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign as cryptoSign } from 'node:crypto';
import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { totpCode } from '../src/services/totp.js';

const config = loadConfig({ JWT_SECRET: 'test-secret-with-at-least-32-characters!!', ACCESS_TOKEN_TTL: '15m', REFRESH_TOKEN_DAYS: '30' });
const password = 'correct-horse-battery';
const newPassword = 'brand-new-password-1';

function setup(emails = ['operator@example.com']) {
  const db = openDatabase(':memory:');
  const ids = {};
  for (const email of emails) {
    const id = randomUUID();
    ids[email] = id;
    db.prepare('INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, email, 'Operador', hashPassword(password), new Date().toISOString());
  }
  const app = buildApp({ db, config });
  return { db, app, ids };
}

const login = (app, email = 'operator@example.com', candidate = password) =>
  app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: candidate } });
const bearer = token => ({ authorization: `Bearer ${token}` });

async function enableMfa(app, headers) {
  const setupResponse = await app.inject({ method: 'POST', url: '/api/auth/mfa/setup', headers });
  assert.equal(setupResponse.statusCode, 200);
  const secret = setupResponse.json().secret;
  const enabled = await app.inject({ method: 'POST', url: '/api/auth/mfa/enable', headers, payload: { code: totpCode(secret) } });
  assert.equal(enabled.statusCode, 200);
  return { secret, recoveryCodes: enabled.json().recoveryCodes };
}

async function loginWithMfa(app, secret, candidate = password) {
  const challenged = await login(app, 'operator@example.com', candidate);
  assert.equal(challenged.json().mfaRequired, true);
  const verified = await app.inject({ method: 'POST', url: '/api/auth/login/mfa', payload: { mfaToken: challenged.json().mfaToken, code: totpCode(secret) } });
  assert.equal(verified.statusCode, 200);
  return verified.json();
}

function deviceKeypair() {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return { privateKey, publicKeyB64: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') };
}

// Construye el payload EXACTAMENTE como lo firmará la app Android (formato documentado
// en auth.js): líneas unidas con \n, sin salto final, hash SHA-256 hex de la nueva senha.
function payloadToSign({ userId, keyId, nonce, candidate }) {
  const digest = createHash('sha256').update(candidate, 'utf8').digest('hex');
  return ['RMA-DEVICE-RESET-V1', userId, keyId, nonce, digest].join('\n');
}

function signPayload(privateKey, payload) {
  return cryptoSign('sha256', Buffer.from(payload, 'utf8'), { key: privateKey, dsaEncoding: 'der' }).toString('base64');
}

async function registerDeviceKey(app, headers, keypair, label = 'Celular do operador') {
  const response = await app.inject({ method: 'POST', url: '/api/auth/device-keys', headers, payload: { publicKey: keypair.publicKeyB64, label } });
  assert.equal(response.statusCode, 201);
  return response.json();
}

async function challengeAndSign(app, headers, { userId, keyId, privateKey, candidate = newPassword }) {
  const challenge = await app.inject({ method: 'POST', url: '/api/auth/device-reset/challenge', headers, payload: { keyId } });
  assert.equal(challenge.statusCode, 200);
  const { nonce } = challenge.json();
  const signature = signPayload(privateKey, payloadToSign({ userId, keyId, nonce, candidate }));
  return { nonce, signature };
}

// ---------------- Vía B: MFA como factor de reset ----------------

test('vía B: TOTP válido emite token y el reset cambia la senha sin desactivar el MFA', async () => {
  const { db, app } = setup();
  try {
    const session = (await login(app)).json();
    const { secret } = await enableMfa(app, bearer(session.accessToken));
    const before = await loginWithMfa(app, secret);

    const verify = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: totpCode(secret) } });
    assert.equal(verify.statusCode, 200);
    assert.ok(verify.json().resetToken);

    const reset = await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: verify.json().resetToken, newPassword } });
    assert.equal(reset.statusCode, 200);
    assert.ok(reset.json().accessToken);

    const audit = db.prepare("SELECT detail FROM audit_events WHERE action = 'auth.password_reset'").get();
    assert.equal(audit.detail, 'mfa_totp');

    // Las sesiones viejas no valen: refresh revocado y access con auth_version anterior.
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: before.refreshToken } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(before.accessToken) })).statusCode, 401);

    // La senha vieja ya no entra y la nueva exige MFA (el MFA sigue activo).
    assert.equal((await login(app)).statusCode, 401);
    const challenged = await login(app, 'operator@example.com', newPassword);
    assert.equal(challenged.json().mfaRequired, true);
  } finally { await app.close(); }
});

test('vía B: código de recuperación resetea una sola vez y queda consumido', async () => {
  const { db, app, ids } = setup();
  try {
    const session = (await login(app)).json();
    const { recoveryCodes } = await enableMfa(app, bearer(session.accessToken));

    const verify = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: recoveryCodes[0] } });
    assert.equal(verify.statusCode, 200);
    const reset = await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: verify.json().resetToken, newPassword } });
    assert.equal(reset.statusCode, 200);
    assert.equal(db.prepare("SELECT detail FROM audit_events WHERE action = 'auth.password_reset'").get().detail, 'mfa_recovery');
    assert.ok(db.prepare('SELECT used_at FROM mfa_recovery_codes WHERE user_id = ? AND used_at IS NOT NULL').get(ids['operator@example.com']));

    const reuse = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: recoveryCodes[0] } });
    assert.equal(reuse.statusCode, 401);
    assert.equal(reuse.json().error, 'invalid_reset_code');
  } finally { await app.close(); }
});

test('vía B: código incorrecto, cuenta sin MFA y cuenta inexistente responden idéntico', async () => {
  const bodies = [];
  { // código incorrecto en una cuenta con MFA
    const { app } = setup();
    try {
      const session = (await login(app)).json();
      await enableMfa(app, bearer(session.accessToken));
      const response = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: '000000' } });
      bodies.push([response.statusCode, response.body]);
    } finally { await app.close(); }
  }
  { // cuenta sin MFA
    const { app } = setup();
    try {
      const response = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: '123456' } });
      bodies.push([response.statusCode, response.body]);
    } finally { await app.close(); }
  }
  { // cuenta inexistente
    const { app } = setup();
    try {
      const response = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'nobody@example.com', code: '123456' } });
      bodies.push([response.statusCode, response.body]);
    } finally { await app.close(); }
  }
  assert.equal(bodies[0][0], 401);
  assert.deepEqual(bodies[1], bodies[0]);
  assert.deepEqual(bodies[2], bodies[0]);
});

test('vía B: token con purpose erróneo, caducado o con auth_version superada se rechaza', async () => {
  const { app, ids } = setup();
  try {
    const session = (await login(app)).json();
    const { secret } = await enableMfa(app, bearer(session.accessToken));
    const userId = ids['operator@example.com'];
    const dbUser = { sub: userId, ver: 1 };

    const wrongPurpose = app.jwt.sign({ ...dbUser, purpose: 'mfa' }, { expiresIn: '10m' });
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: wrongPurpose, newPassword } })).statusCode, 401);

    const expired = app.jwt.sign({ ...dbUser, purpose: 'password-reset', via: 'mfa_totp', exp: Math.floor(Date.now() / 1000) - 60 });
    const expiredResponse = await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: expired, newPassword } });
    assert.equal(expiredResponse.statusCode, 401);
    assert.equal(expiredResponse.json().error, 'invalid_reset_token');

    // auth_version cambia (cambio de senha normal) y el token de reset queda inválido.
    const verify = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: totpCode(secret) } });
    assert.equal(verify.statusCode, 200);
    const live = await loginWithMfa(app, secret);
    const changed = await app.inject({ method: 'PUT', url: '/api/auth/me/password', headers: bearer(live.accessToken), payload: { currentPassword: password, newPassword: 'another-password-2' } });
    assert.equal(changed.statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: verify.json().resetToken, newPassword } })).statusCode, 401);
  } finally { await app.close(); }
});

test('vía B: senha igual a la actual responde 409 password_unchanged', async () => {
  const { app } = setup();
  try {
    const session = (await login(app)).json();
    const { secret } = await enableMfa(app, bearer(session.accessToken));
    const verify = await app.inject({ method: 'POST', url: '/api/auth/password-reset/verify', payload: { email: 'operator@example.com', code: totpCode(secret) } });
    const reset = await app.inject({ method: 'POST', url: '/api/auth/password-reset', payload: { resetToken: verify.json().resetToken, newPassword: password } });
    assert.equal(reset.statusCode, 409);
    assert.equal(reset.json().error, 'password_unchanged');
  } finally { await app.close(); }
});

// ---------------- Vía A: clave de dispositivo ----------------

test('vía A: registrar una clave exige sesión y la lista la muestra', async () => {
  const { app } = setup();
  try {
    const keypair = deviceKeypair();
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/device-keys', payload: { publicKey: keypair.publicKeyB64 } })).statusCode, 401);
    const session = (await login(app)).json();
    const registered = await registerDeviceKey(app, bearer(session.accessToken), keypair);
    assert.ok(registered.id);
    assert.equal(registered.label, 'Celular do operador');
    assert.equal(registered.lastUsedAt, null);
    const list = await app.inject({ method: 'GET', url: '/api/auth/device-keys', headers: bearer(session.accessToken) });
    assert.equal(list.json().deviceKeys.length, 1);
    assert.equal(list.json().deviceKeys[0].id, registered.id);
    const invalid = await app.inject({ method: 'POST', url: '/api/auth/device-keys', headers: bearer(session.accessToken), payload: { publicKey: 'not-a-key' } });
    assert.equal(invalid.statusCode, 400);
    assert.equal(invalid.json().error, 'invalid_public_key');
  } finally { await app.close(); }
});

test('vía A: desafío con firma válida resetea, devuelve sesión nueva y revoca las demás', async () => {
  const { db, app, ids } = setup();
  try {
    const userId = ids['operator@example.com'];
    const first = (await login(app)).json();
    const otherDevice = (await login(app)).json();
    const keypair = deviceKeypair();
    const registered = await registerDeviceKey(app, bearer(first.accessToken), keypair);

    const { nonce, signature } = await challengeAndSign(app, bearer(first.accessToken), { userId, keyId: registered.id, privateKey: keypair.privateKey });
    const confirm = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers: bearer(first.accessToken), payload: { keyId: registered.id, nonce, signature, newPassword } });
    assert.equal(confirm.statusCode, 200);
    assert.ok(confirm.json().accessToken);
    assert.ok(confirm.json().refreshToken);

    // La sesión nueva sirve y la del otro dispositivo quedó revocada.
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/me', headers: bearer(confirm.json().accessToken) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/refresh', payload: { refreshToken: otherDevice.refreshToken } })).statusCode, 401);
    assert.equal((await login(app)).statusCode, 401);
    assert.equal((await login(app, 'operator@example.com', newPassword)).statusCode, 200);

    assert.equal(db.prepare("SELECT detail FROM audit_events WHERE action = 'auth.password_reset'").get().detail, 'app_biometria');
    assert.ok(db.prepare('SELECT last_used_at FROM device_keys WHERE id = ?').get(registered.id).last_used_at);
  } finally { await app.close(); }
});

test('vía A: firma inválida, nonce reutilizado y nonce caducado se rechazan', async () => {
  const { db, app, ids } = setup();
  try {
    const userId = ids['operator@example.com'];
    const session = (await login(app)).json();
    const keypair = deviceKeypair();
    const other = deviceKeypair();
    const registered = await registerDeviceKey(app, bearer(session.accessToken), keypair);
    const headers = bearer(session.accessToken);

    // Firma de otra clave privada.
    const bad = await challengeAndSign(app, headers, { userId, keyId: registered.id, privateKey: other.privateKey });
    const badConfirm = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers, payload: { keyId: registered.id, nonce: bad.nonce, signature: bad.signature, newPassword } });
    assert.equal(badConfirm.statusCode, 401);
    assert.equal(badConfirm.json().error, 'invalid_device_reset');

    // Firma válida: reset OK; reutilizar el mismo nonce con la sesión nueva falla.
    const good = await challengeAndSign(app, headers, { userId, keyId: registered.id, privateKey: keypair.privateKey });
    const ok = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers, payload: { keyId: registered.id, nonce: good.nonce, signature: good.signature, newPassword } });
    assert.equal(ok.statusCode, 200);
    const reusedSignature = signPayload(keypair.privateKey, payloadToSign({ userId, keyId: registered.id, nonce: good.nonce, candidate: 'yet-another-password-3' }));
    const reused = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers: bearer(ok.json().accessToken), payload: { keyId: registered.id, nonce: good.nonce, signature: reusedSignature, newPassword: 'yet-another-password-3' } });
    assert.equal(reused.statusCode, 401);

    // Nonce caducado.
    const fresh = (await login(app, 'operator@example.com', newPassword)).json();
    const stale = await challengeAndSign(app, bearer(fresh.accessToken), { userId, keyId: registered.id, privateKey: keypair.privateKey, candidate: 'stale-password-4' });
    db.prepare('UPDATE device_reset_challenges SET expires_at = ? WHERE nonce_hash IS NOT NULL AND used_at IS NULL').run(new Date(Date.now() - 1000).toISOString());
    const staleConfirm = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers: bearer(fresh.accessToken), payload: { keyId: registered.id, nonce: stale.nonce, signature: stale.signature, newPassword: 'stale-password-4' } });
    assert.equal(staleConfirm.statusCode, 401);
  } finally { await app.close(); }
});

test('vía A: clave revocada no resetea, clave ajena no sirve y revocar exige la senha actual', async () => {
  const { app, ids } = setup(['operator@example.com', 'second@example.com']);
  try {
    const session = (await login(app)).json();
    const headers = bearer(session.accessToken);
    const keypair = deviceKeypair();
    const registered = await registerDeviceKey(app, headers, keypair);

    // Revocar con la senha incorrecta falla y la clave sigue viva.
    const wrong = await app.inject({ method: 'DELETE', url: `/api/auth/device-keys/${registered.id}`, headers, payload: { currentPassword: 'wrong-password' } });
    assert.equal(wrong.statusCode, 400);
    assert.equal(wrong.json().error, 'invalid_current_password');
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/device-keys', headers })).json().deviceKeys.length, 1);

    // La clave de otro usuario no sirve: el segundo usuario no puede pedir desafío con ella.
    const second = (await login(app, 'second@example.com')).json();
    const foreign = await app.inject({ method: 'POST', url: '/api/auth/device-reset/challenge', headers: bearer(second.accessToken), payload: { keyId: registered.id } });
    assert.equal(foreign.statusCode, 404);
    void ids;

    // Revocación correcta: ya no hay desafío posible ni confirmación válida.
    const { nonce, signature } = await challengeAndSign(app, headers, { userId: ids['operator@example.com'], keyId: registered.id, privateKey: keypair.privateKey });
    const revoked = await app.inject({ method: 'DELETE', url: `/api/auth/device-keys/${registered.id}`, headers, payload: { currentPassword: password } });
    assert.equal(revoked.statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: '/api/auth/device-keys', headers })).json().deviceKeys.length, 0);
    assert.equal((await app.inject({ method: 'POST', url: '/api/auth/device-reset/challenge', headers, payload: { keyId: registered.id } })).statusCode, 404);
    const confirm = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers, payload: { keyId: registered.id, nonce, signature, newPassword } });
    assert.equal(confirm.statusCode, 401);
  } finally { await app.close(); }
});

test('vía A: senha igual a la actual responde 409 password_unchanged', async () => {
  const { app, ids } = setup();
  try {
    const session = (await login(app)).json();
    const keypair = deviceKeypair();
    const registered = await registerDeviceKey(app, bearer(session.accessToken), keypair);
    const { nonce, signature } = await challengeAndSign(app, bearer(session.accessToken), { userId: ids['operator@example.com'], keyId: registered.id, privateKey: keypair.privateKey, candidate: password });
    const confirm = await app.inject({ method: 'POST', url: '/api/auth/device-reset/confirm', headers: bearer(session.accessToken), payload: { keyId: registered.id, nonce, signature, newPassword: password } });
    assert.equal(confirm.statusCode, 409);
    assert.equal(confirm.json().error, 'password_unchanged');
  } finally { await app.close(); }
});
