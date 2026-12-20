import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH = resolve('.local/browsers');
export default defineConfig({
  testDir: './tests/browser', fullyParallel: false, workers: 1, retries: 0,
  reporter: [['list'], ['json', { outputFile: 'artifacts/e2e-results.json' }]],
  use: { baseURL: 'https://localhost:3444', ignoreHTTPSErrors: true, trace: 'off', video: 'off', screenshot: 'off' },
  webServer: { command: 'npx tsx server/main.ts', url: 'https://localhost:3444', ignoreHTTPSErrors: true, reuseExistingServer: false, env: { PORT: '3444', APP_ORIGIN: 'https://localhost:3444', DATABASE_PATH: `.local/e2e-${Date.now()}.sqlite` } },
});
