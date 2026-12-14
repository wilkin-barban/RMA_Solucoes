import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'packages/web/e2e',
  // The support rehearsal owns its ports and runs with playwright.support.config.mjs.
  testIgnore: 'support-prompt.spec.mjs',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5299', browserName: 'chromium', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node packages/web/e2e/server.mjs', url: 'http://127.0.0.1:3201/api/health', reuseExistingServer: false },
    { command: 'npm run dev --workspace @rma/web -- --host 127.0.0.1 --port 5299 --strictPort', url: 'http://127.0.0.1:5299/app/', reuseExistingServer: false, env: { API_ORIGIN: 'http://127.0.0.1:3201' } }
  ]
});
