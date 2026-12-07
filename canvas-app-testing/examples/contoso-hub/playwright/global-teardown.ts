import fs from 'fs';
import path from 'path';
import { chromium } from '@playwright/test';
import { config } from './lib/config';
import { Dataverse } from './lib/dataverse';
import { restore } from './lib/test-data';

// Runs once after all tests: puts the test data back (lib/test-data.ts → restore()).
// (Done here, not per worker, so a restore can never overlap a running test.)
export default async function globalTeardown() {
  const snapFile = path.join(config.resultsDir, `test-data-snapshot.${process.env.TEST_RUN_ID ?? 'manual'}.tmp.json`);
  if (!fs.existsSync(snapFile)) return;
  const snap = JSON.parse(fs.readFileSync(snapFile, 'utf8'));
  const ctx = await chromium.launchPersistentContext(config.profileDir, { headless: true });
  try {
    const dv = new Dataverse(await ctx.newPage());
    await dv.ready();
    console.log(await restore(dv, snap));
  } finally {
    await ctx.close();
  }
}
