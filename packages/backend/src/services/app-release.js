import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// Fase 0.4: publication of the Android app release — the server side of the
// non-blocking update system (planificación §12). The server announces at most one
// release: the one described by release.json inside the app release directory,
// next to the APK file it names. The Fase 1 deployment fills that directory with
// scripts/publish-app-release.mjs; until then the directory stays empty and the
// endpoint answers the documented "no release" shape.
//
// Announcement rules (§12): a release is announced only when it is complete —
// the APK is present on disk, its SHA-256 is recorded and the release notes are
// written (pt-BR, for the operator). Without notes there is no announcement,
// ever. minSupportedVersionCode travels with the announcement, is null by
// default and blocks nobody: nothing here, or anywhere in the server, rejects
// a request because of the client's version.

export const APP_RELEASE_MANIFEST = 'release.json';
export const APP_DOWNLOAD_PATH = '/api/app/download-apk';

const SHA256_HEX = /^[a-f0-9]{64}$/;

const emptyRelease = () => ({
  versionName: null,
  versionCode: null,
  downloadUrl: null,
  apkSizeBytes: null,
  sha256: null,
  publishedAt: null,
  notes: null,
  minSupportedVersionCode: null
});

function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const versionName = typeof raw.versionName === 'string' ? raw.versionName.trim() : '';
  const versionCode = Number(raw.versionCode);
  const apkFile = typeof raw.apkFile === 'string' ? basename(raw.apkFile) : '';
  const sha256 = typeof raw.sha256 === 'string' ? raw.sha256.toLowerCase() : '';
  const publishedAt = typeof raw.publishedAt === 'string' ? raw.publishedAt : '';
  const notes = Array.isArray(raw.notes)
    ? raw.notes.filter(line => typeof line === 'string').join('\n').trim()
    : typeof raw.notes === 'string' ? raw.notes.trim() : '';
  if (!versionName || !Number.isInteger(versionCode) || versionCode <= 0) return null;
  if (!apkFile.toLowerCase().endsWith('.apk')) return null;
  if (!SHA256_HEX.test(sha256)) return null;
  if (!publishedAt || Number.isNaN(Date.parse(publishedAt))) return null;
  // Sin notas, la versión no se anuncia (§12): an incomplete publication is
  // indistinguishable from no publication at all.
  if (!notes) return null;
  const min = Number(raw.minSupportedVersionCode);
  return {
    versionName,
    versionCode,
    apkFile,
    sha256,
    publishedAt: new Date(publishedAt).toISOString(),
    notes,
    minSupportedVersionCode: Number.isInteger(min) && min > 0 ? min : null
  };
}

// The announced release, or null when there is nothing complete to announce:
// missing/unreadable/malformed manifest, incomplete manifest, or the APK it
// names is not on disk. Reading never throws — a broken publication directory
// must not break the endpoint (or the app checking it while working).
function loadAnnounced(appReleaseDir) {
  try {
    const manifest = normalizeManifest(JSON.parse(readFileSync(join(appReleaseDir, APP_RELEASE_MANIFEST), 'utf8')));
    if (!manifest) return null;
    const apkPath = join(appReleaseDir, manifest.apkFile);
    if (!existsSync(apkPath)) return null;
    return { manifest, apkPath };
  } catch {
    return null;
  }
}

export function readLatestRelease(appReleaseDir) {
  const announced = loadAnnounced(appReleaseDir);
  if (!announced) return emptyRelease();
  const { manifest, apkPath } = announced;
  return {
    versionName: manifest.versionName,
    versionCode: manifest.versionCode,
    downloadUrl: APP_DOWNLOAD_PATH,
    apkSizeBytes: statSync(apkPath).size,
    sha256: manifest.sha256,
    publishedAt: manifest.publishedAt,
    notes: manifest.notes,
    minSupportedVersionCode: manifest.minSupportedVersionCode
  };
}

export function announcedApkPath(appReleaseDir) {
  return loadAnnounced(appReleaseDir)?.apkPath ?? null;
}

// Publishes a release into the release directory: copies the APK under its
// versioned name, computes size and SHA-256 from the copied bytes and writes
// the manifest atomically (tmp + rename), so a reader never sees half a
// publication. Notes are mandatory — that refusal is the §12 rule enforced at
// the only place a release can be created.
export function publishRelease({ appReleaseDir, apkPath, versionName, versionCode, notes, minSupportedVersionCode = null, publishedAt = new Date().toISOString() }) {
  const cleanNotes = typeof notes === 'string' ? notes.trim() : '';
  if (!cleanNotes) throw new Error('release_notes_required');
  if (typeof versionName !== 'string' || !versionName.trim()) throw new Error('release_version_name_required');
  if (!Number.isInteger(versionCode) || versionCode <= 0) throw new Error('release_version_code_invalid');
  const min = Number(minSupportedVersionCode);
  const manifest = {
    versionName: versionName.trim(),
    versionCode,
    apkFile: `central-noturna-${versionName.trim()}.apk`,
    sha256: '',
    sizeBytes: 0,
    publishedAt: new Date(publishedAt).toISOString(),
    notes: cleanNotes,
    minSupportedVersionCode: Number.isInteger(min) && min > 0 ? min : null
  };
  mkdirSync(appReleaseDir, { recursive: true });
  const target = join(appReleaseDir, manifest.apkFile);
  copyFileSync(apkPath, target);
  const bytes = readFileSync(target);
  manifest.sha256 = createHash('sha256').update(bytes).digest('hex');
  manifest.sizeBytes = bytes.length;
  const tmp = join(appReleaseDir, `${APP_RELEASE_MANIFEST}.tmp`);
  writeFileSync(tmp, `${JSON.stringify(manifest, null, 2)}\n`);
  renameSync(tmp, join(appReleaseDir, APP_RELEASE_MANIFEST));
  return manifest;
}
