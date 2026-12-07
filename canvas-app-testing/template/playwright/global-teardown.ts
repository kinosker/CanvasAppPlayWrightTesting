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
    const result = await restore(dv, snap);
    console.log(result);
    // Done only when every step worked. Otherwise the snapshot stays, and the next run restores to it (global-setup.ts).
    if (!/FAILED/.test(result)) {
      fs.rmSync(snapFile, { force: true });
      fs.rmSync(path.join(config.resultsDir, 'baseline-pending.json'), { force: true });
    } else console.error(`RESTORE INCOMPLETE – the snapshot is kept; the next run restores to it. ${snapFile}`);
  } catch (e) {
    // Never silent: the snapshot file stays in results/ so the data can be put back by hand.
    console.error(`RESTORE FAILED – test data may not be back as it was. Snapshot kept in ${snapFile}. ${String(e).slice(0, 300)}`);
  } finally {
    await ctx.close();
  }
}
