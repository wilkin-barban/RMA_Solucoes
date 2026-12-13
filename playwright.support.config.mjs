import { defineConfig } from '@playwright/test';

// The support rehearsal runs on its own ports so the mascot specs keep their server.
export default defineConfig({
  testDir: 'packages/web/e2e',
  testMatch: 'support-prompt.spec.mjs',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5298', browserName: 'chromium', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node packages/web/e2e/support-server.mjs', url: 'http://127.0.0.1:3211/api/health', reuseExistingServer: false },
    { command: 'npm run dev --workspace @rma/web -- --host 127.0.0.1 --port 5298 --strictPort', url: 'http://127.0.0.1:5298/app/', reuseExistingServer: false, env: { API_ORIGIN: 'http://127.0.0.1:3211' } }
  ]
});
