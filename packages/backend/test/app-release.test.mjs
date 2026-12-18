import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/db.js';
import { buildApp } from '../src/app.js';
import { config } from './helpers.mjs';
import { publishRelease } from '../src/services/app-release.js';

// Fase 0.4: the Android release publication (planificación §12). The endpoint is
// public and read-only; the announcement exists only when the publication is
// complete — APK on disk, SHA-256 recorded and release notes written — and
// minSupportedVersionCode stays null unless a deployment sets it on purpose.
const APK_BYTES = Buffer.from('fake-apk-bytes-for-tests');
const APK_SHA256 = createHash('sha256').update(APK_BYTES).digest('hex');
const NO_RELEASE = {
  versionName: null, versionCode: null, downloadUrl: null, apkSizeBytes: null,
  sha256: null, publishedAt: null, notes: null, minSupportedVersionCode: null
};

async function setupApp(t) {
  const dir = mkdtempSync(join(tmpdir(), 'rma-app-release-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const db = openDatabase(':memory:');
  const app = buildApp({ db, config: { ...config, appReleaseDir: dir } });
  t.after(async () => { await app.close(); db.close(); });
  return { app, dir };
}

function publishExample(dir, extra = {}) {
  const source = join(dir, 'source.apk');
  writeFileSync(source, APK_BYTES);
  return publishRelease({
    appReleaseDir: dir,
    apkPath: source,
    versionName: '1.0.0',
    versionCode: 100,
    notes: '• Tela inicial mais rápida.\n• Correção ao salvar lançamentos.',
    publishedAt: '2026-12-18T22:00:00.000Z',
    ...extra
  });
}

test('without a published release, latest-release answers the empty shape and blocks nobody', async (t) => {
  const { app } = await setupApp(t);
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), NO_RELEASE);
});

test('without a published release, the APK download answers 404 no_release', async (t) => {
  const { app } = await setupApp(t);
  const res = await app.inject({ method: 'GET', url: '/api/app/download-apk' });
  assert.equal(res.statusCode, 404);
  assert.deepEqual(res.json(), { error: 'no_release' });
});

test('a published release is announced with version, checksum, size and notes; the minimum stays empty', async (t) => {
  const { app, dir } = await setupApp(t);
  publishExample(dir);
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), {
    versionName: '1.0.0',
    versionCode: 100,
    downloadUrl: '/api/app/download-apk',
    apkSizeBytes: APK_BYTES.length,
    sha256: APK_SHA256,
    publishedAt: '2026-12-18T22:00:00.000Z',
    notes: '• Tela inicial mais rápida.\n• Correção ao salvar lançamentos.',
    minSupportedVersionCode: null
  });
});

test('the announced APK downloads byte for byte', async (t) => {
  const { app, dir } = await setupApp(t);
  publishExample(dir);
  const res = await app.inject({ method: 'GET', url: '/api/app/download-apk' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['content-type'], 'application/vnd.android.package-archive');
  assert.equal(res.body, APK_BYTES.toString());
});

test('a manifest without notes announces nothing (§12: sem notas, não há anúncio)', async (t) => {
  const { app, dir } = await setupApp(t);
  const manifest = publishExample(dir);
  writeFileSync(join(dir, 'release.json'), JSON.stringify({ ...manifest, notes: '' }));
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), NO_RELEASE);
  const download = await app.inject({ method: 'GET', url: '/api/app/download-apk' });
  assert.equal(download.statusCode, 404);
});

test('publishing without notes is refused outright', async (t) => {
  const { dir } = await setupApp(t);
  const source = join(dir, 'source.apk');
  writeFileSync(source, APK_BYTES);
  assert.throws(
    () => publishRelease({ appReleaseDir: dir, apkPath: source, versionName: '1.0.0', versionCode: 100, notes: '  ' }),
    /release_notes_required/
  );
});

test('a malformed manifest answers the empty shape instead of breaking', async (t) => {
  const { app, dir } = await setupApp(t);
  writeFileSync(join(dir, 'release.json'), '{not json');
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), NO_RELEASE);
});

test('a manifest whose APK is missing announces nothing', async (t) => {
  const { app, dir } = await setupApp(t);
  const manifest = publishExample(dir);
  rmSync(join(dir, manifest.apkFile));
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), NO_RELEASE);
});

test('minSupportedVersionCode is published only when a deployment sets it on purpose', async (t) => {
  const { app, dir } = await setupApp(t);
  publishExample(dir, { minSupportedVersionCode: 90 });
  const res = await app.inject({ method: 'GET', url: '/api/app/latest-release' });
  assert.equal(res.statusCode, 200);
  assert.equal(res.json().minSupportedVersionCode, 90);
});
