import fs from 'fs';
import path from 'path';
import { config } from './lib/config';

// Runs once before all tests: safety checks, a run ID (used for the test-data snapshot), and removing old temp files.
export default async function globalSetup() {
  // environmentType is declared by the user in app.config.json (not detected). TEST_ALLOW_ENV=1 is a deliberate,
  // documented opt-in to run on another environment type (e.g. read-only checks) – the user's choice, at their risk.
  if (!['dev', 'test'].includes(config.environmentType)) {
    if (!process.env.TEST_ALLOW_ENV) {
      throw new Error(`app.config.json environmentType is "${config.environmentType || 'missing'}". These tests change data, so they only run on a dev or test environment. Set environmentType to "dev" or "test" (only if that is true), or set TEST_ALLOW_ENV=1 to run here deliberately.`);
    }
    console.warn(`WARNING: running on environmentType "${config.environmentType}" because TEST_ALLOW_ENV is set. Tests may create, change or delete data here.`);
  }
  process.env.TEST_RUN_ID = String(Date.now());
  fs.mkdirSync(config.resultsDir, { recursive: true });
  for (const f of fs.readdirSync(config.resultsDir)) {
    if (f.endsWith('.tmp.json')) fs.rmSync(path.join(config.resultsDir, f));
  }
}
