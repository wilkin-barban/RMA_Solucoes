import { createReadStream, statSync } from 'node:fs';
import { announcedApkPath, readLatestRelease } from '../services/app-release.js';

// Fase 0.4: the public, read-only surface of the Android release publication.
// Public like /api/health (the app must be able to check for an update before
// and outside any session) and read-only: publishing happens on the server
// filesystem at deployment time, never through the API.
export function registerAppRelease(app, { config }) {
  app.register(async api => {
    api.get('/app/latest-release', async () => readLatestRelease(config.appReleaseDir));

    api.get('/app/download-apk', async (request, reply) => {
      const apkPath = announcedApkPath(config.appReleaseDir);
      if (!apkPath) return reply.code(404).send({ error: 'no_release' });
      return reply
        .header('content-type', 'application/vnd.android.package-archive')
        .header('content-length', statSync(apkPath).size)
        .send(createReadStream(apkPath));
    });
  }, { prefix: '/api' });
}
