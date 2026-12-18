#!/usr/bin/env node
// Fase 0.4 (planificación §12): publica una versión de la app Android en el
// directorio de releases del servidor — copia el APK, calcula su tamaño y su
// SHA-256 y escribe el manifiesto release.json que GET /api/app/latest-release
// anuncia. Las notas de la versión son obligatorias: sin notas redactadas
// (pt-BR, a partir de los cambios reales de la versión, en el mismo acto del
// despliegue) la herramienta se niega a publicar, porque sin notas la versión
// no se anuncia.
//
// Uso:
//   node scripts/publish-app-release.mjs --apk <ruta.apk> --version-name 1.0.0 \
//     --version-code 100 --notes-file <notas.txt> \
//     [--min-supported-version-code 90] [--release-dir <dir>]
//
// --release-dir por defecto es config.appReleaseDir (APP_RELEASE_DIR o
// data/app-release). --min-supported-version-code queda vacío salvo decisión
// expresa: el mecanismo existe, desactivado.
import { readFileSync } from 'node:fs';
import { loadConfig } from '../src/config.js';
import { publishRelease } from '../src/services/app-release.js';

const args = new Map();
for (let i = 2; i + 1 < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);

const apk = args.get('--apk');
const versionName = args.get('--version-name');
const versionCode = Number(args.get('--version-code'));
const notesFile = args.get('--notes-file');
if (!apk || !versionName || !Number.isInteger(versionCode) || versionCode <= 0 || !notesFile) {
  console.error('Uso: node scripts/publish-app-release.mjs --apk <ruta.apk> --version-name <x.y.z> --version-code <n> --notes-file <notas.txt> [--min-supported-version-code <n>] [--release-dir <dir>]');
  process.exit(1);
}

const config = loadConfig();
try {
  const manifest = publishRelease({
    appReleaseDir: args.get('--release-dir') ?? config.appReleaseDir,
    apkPath: apk,
    versionName,
    versionCode,
    notes: readFileSync(notesFile, 'utf8'),
    minSupportedVersionCode: args.has('--min-supported-version-code') ? Number(args.get('--min-supported-version-code')) : null
  });
  console.log(JSON.stringify(manifest, null, 2));
} catch (error) {
  console.error(`No se publicó la release: ${error.message}`);
  process.exit(1);
}
