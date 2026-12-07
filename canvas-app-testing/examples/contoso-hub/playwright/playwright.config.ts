import { defineConfig } from '@playwright/test';

// One worker: all tests share one signed-in browser profile (a profile can only be open once).
export default defineConfig({
  testDir: './specs',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  timeout: 5 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  fullyParallel: false,
  retries: 1,
  reporter: [['list'], ['./excel-reporter.ts'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { actionTimeout: 20_000, navigationTimeout: 120_000 },
});
