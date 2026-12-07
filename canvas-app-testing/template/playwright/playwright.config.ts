import { defineConfig } from '@playwright/test';

// One worker: all tests share one signed-in browser profile (a profile can only be open once).
export default defineConfig({
  testDir: './specs',
  // Throwaway probes (specs/9-*.spec.ts) never run in a suite – only through `node run.mjs probe`.
  testIgnore: process.env.TEST_INCLUDE_PROBES ? [] : ['**/9-*.spec.ts'],
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  timeout: 5 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  fullyParallel: false,
  // 1 retry by default (handover runs on other machines). The agent's final run is `node run.mjs final` (no retries): every case
  // has already passed 3 times in a row (`node run.mjs prove …`), so a retry would only run real defects twice.
  retries: Number(process.env.TEST_RETRIES ?? 1),
  reporter: [['list'], ['./excel-reporter.ts'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  // Traces, failure screenshots, locale and time zone are set in lib/fixtures.ts: the tests use a persistent (signed-in)
  // browser profile, which the "use" options for those do not reach.
  use: { actionTimeout: 20_000, navigationTimeout: 120_000 },
});
