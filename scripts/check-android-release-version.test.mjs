import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkReleaseVersion, parseAndroidVersion } from './check-android-release-version.mjs';

const gradleSource = `
val appVersionCode = 15
val appVersionName = "1.2.9"
android {
    defaultConfig {
        versionCode = appVersionCode
        versionName = appVersionName
        buildConfigField("String", "APP_VERSION_NAME", "\\"$appVersionName\\"")
        buildConfigField("int", "APP_VERSION_CODE", "$appVersionCode")
    }
}
`;

test('reads the single declared Android version', () => {
  assert.deepEqual(parseAndroidVersion(gradleSource), { versionName: '1.2.9', versionCode: 15 });
});

test('rejects a tree older than the published release or with a mismatched name', () => {
  assert.equal(checkReleaseVersion({ versionName: '1.2.9', versionCode: 15 }, { versionName: '1.2.9', versionCode: 15 }).ok, true);
  assert.equal(checkReleaseVersion({ versionName: '1.2.8', versionCode: 14 }, { versionName: '1.2.9', versionCode: 15 }).ok, false);
  assert.equal(checkReleaseVersion({ versionName: '1.2.10', versionCode: 15 }, { versionName: '1.2.9', versionCode: 15 }).ok, false);
  assert.equal(checkReleaseVersion({ versionName: '1.3.0', versionCode: 16 }, { versionName: '1.2.9', versionCode: 15 }).ok, true);
  assert.equal(checkReleaseVersion({ versionName: '1.2.9', versionCode: 15 }, { versionName: null, versionCode: null }).ok, true);
});

test('the CLI fails for a stale tree and passes when aligned', () => {
  const dir = mkdtempSync(join(tmpdir(), 'android-version-check-'));
  const gradle = join(dir, 'build.gradle.kts');
  const release = join(dir, 'release.json');
  writeFileSync(gradle, gradleSource);
  writeFileSync(release, JSON.stringify({ versionName: '1.2.9', versionCode: 15 }));
  const args = ['scripts/check-android-release-version.mjs', '--gradle', gradle, '--release', release];
  const out = execFileSync(process.execPath, args, { encoding: 'utf8' });
  assert.match(out, /aligned/);
  writeFileSync(release, JSON.stringify({ versionName: '1.2.9', versionCode: 15 }));
  writeFileSync(gradle, gradleSource.replace('15', '14').replace('1.2.9', '1.2.8'));
  assert.throws(() => execFileSync(process.execPath, args, { encoding: 'utf8', stdio: 'pipe' }), /Command failed/);
});

test('CI compares the project version with the published release', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(workflow, /node scripts\/check-android-release-version\.mjs/);
  assert.match(workflow, /latest-release/);
});
