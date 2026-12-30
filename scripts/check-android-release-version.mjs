#!/usr/bin/env node
// Keeps the Android build version and the published release from drifting apart.
// The project version lives once as appVersionName/appVersionCode in
// build.gradle.kts and feeds both defaultConfig and BuildConfig. CI fails when
// the published release is ahead of the tree, or when the same versionCode
// carries a different versionName.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function parseAndroidVersion(source) {
  const name = source.match(/^val\s+appVersionName\s*=\s*"([^"]+)"\s*$/m)?.[1];
  const codeText = source.match(/^val\s+appVersionCode\s*=\s*(\d+)\s*$/m)?.[1];
  if (!name || !codeText) {
    throw new Error('build.gradle.kts must declare appVersionName and appVersionCode once');
  }
  const versionCode = Number(codeText);
  if (!Number.isInteger(versionCode) || versionCode <= 0) {
    throw new Error('appVersionCode must be a positive integer');
  }
  if (!/buildConfigField\("String", "APP_VERSION_NAME", .*appVersionName/.test(source) ||
      !/buildConfigField\("int", "APP_VERSION_CODE", .*appVersionCode/.test(source)) {
    throw new Error('BuildConfig fields must derive from appVersionName/appVersionCode');
  }
  if (/^\s*versionName\s*=\s*"/m.test(source) || /^\s*versionCode\s*=\s*\d+/m.test(source)) {
    throw new Error('defaultConfig must derive versionName/versionCode from the single constants');
  }
  return { versionName: name, versionCode };
}

export function checkReleaseVersion(declared, published) {
  if (!published || published.versionCode == null) {
    return { ok: true, reason: 'no published release to compare' };
  }
  const publishedCode = Number(published.versionCode);
  const publishedName = String(published.versionName ?? '').trim();
  if (!Number.isInteger(publishedCode) || publishedCode <= 0 || !publishedName) {
    return { ok: false, reason: `malformed published release ${publishedName} (${published.versionCode})` };
  }
  if (publishedCode > declared.versionCode) {
    return {
      ok: false,
      reason: `published release ${publishedName} (${publishedCode}) is ahead of project ${declared.versionName} (${declared.versionCode})`,
    };
  }
  if (publishedCode === declared.versionCode && publishedName !== declared.versionName) {
    return {
      ok: false,
      reason: `versionCode ${publishedCode} is published as ${publishedName} but the project declares ${declared.versionName}`,
    };
  }
  if (publishedCode < declared.versionCode) {
    return {
      ok: true,
      reason: `project ${declared.versionName} (${declared.versionCode}) is ahead of published ${publishedName} (${publishedCode})`,
    };
  }
  return { ok: true, reason: `aligned with published release ${publishedName} (${publishedCode})` };
}

function parseArgs(argv) {
  const args = new Map();
  for (let i = 0; i + 1 < argv.length; i += 2) args.set(argv[i], argv[i + 1]);
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const gradle = args.get('--gradle');
  const release = args.get('--release');
  if (!gradle || !release) {
    console.error('Uso: node scripts/check-android-release-version.mjs --gradle <build.gradle.kts> --release <latest-release.json>');
    process.exit(1);
  }
  const declared = parseAndroidVersion(readFileSync(gradle, 'utf8'));
  const published = JSON.parse(readFileSync(release, 'utf8'));
  const result = checkReleaseVersion(declared, published);
  console.log(result.reason);
  if (!result.ok) process.exit(1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
