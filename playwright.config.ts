import { defineConfig, devices } from '@playwright/test';
import { existsSync } from 'node:fs';

/**
 * End-to-end tests (§20.8). They run against a production build (`npm run build` first) on port 3100
 * and a dedicated, freshly created database `forza_e2e` (cloned from the migrated + seeded template).
 *
 *   npm run build && npm run test:e2e
 */
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');
const base = process.env.DATABASE_URL ?? '';
const e2eDb = process.env.E2E_DATABASE_URL ?? base.replace(/\/([^/?]+)(\?|$)/, '/forza_e2e$2');
const PORT = 3100;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ar-LY',
    timezoneId: 'Africa/Tripoli',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1400, height: 950 } } }],
  webServer: {
    command: `node tests/e2e/prepare-db.mjs && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { DATABASE_URL: e2eDb, APP_URL: `http://localhost:${PORT}`, TRACKING_URL: `http://localhost:${PORT}`, E2E_DATABASE_URL: e2eDb },
  },
});
