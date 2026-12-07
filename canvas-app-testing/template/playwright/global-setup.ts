import fs from 'fs';
import path from 'path';
import { chromium } from '@playwright/test';
import { config } from './lib/config';
import { needsSignIn, SIGN_IN_EXPIRED } from './lib/app';

// Runs once before all tests: safety checks, a run ID (used for the test-data snapshot), removing old temp files, and one
// preflight of the sign-in and the app. If the preflight fails, every test is reported Blocked at once (lib/fixtures.ts)
// instead of each one waiting for its own timeout. TEST_SKIP_PREFLIGHT=1 skips it (saves ~15 s on single-test runs).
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
  adoptInterruptedBaseline();
  for (const f of fs.readdirSync(config.resultsDir)) {
    if (f.endsWith('.tmp.json')) fs.rmSync(path.join(config.resultsDir, f));
  }
  if (process.env.TEST_SKIP_PREFLIGHT) return;
  const blocked = await preflight().catch(e => `Blocked: preflight could not run (${String(e).slice(0, 150)})`);
  if (blocked) {
    fs.writeFileSync(path.join(config.resultsDir, 'preflight.tmp.json'), JSON.stringify({ blocked }));
    console.error(`PREFLIGHT: ${blocked}`);
  }
}

/** A test-data snapshot still in results/ means an earlier run stopped before global-teardown restored the data (Ctrl+C, a
 *  stopped shell, the global timeout). Snapshotting again now would take the CHANGED data as "before" and restore to it.
 *  So the oldest leftover snapshot becomes results/baseline-pending.json: this run's snapshot is taken from it (lib/fixtures.ts),
 *  its TEST- rows count as this run's (fromThisRun), and it is removed only after a restore with no failed step. */
function adoptInterruptedBaseline() {
  const pending = path.join(config.resultsDir, 'baseline-pending.json');
  const left = fs.readdirSync(config.resultsDir).filter(f => /^test-data-snapshot\.\d+\.tmp\.json$/.test(f)).sort();
  if (left.length) {
    const runIds = left.map(f => f.split('.')[1]);
    const base = fs.existsSync(pending)   // keep the oldest baseline: it is the data as it was before any interrupted run
      ? JSON.parse(fs.readFileSync(pending, 'utf8'))
      : { snapshot: JSON.parse(fs.readFileSync(path.join(config.resultsDir, left[0]), 'utf8')), runIds: [] as string[] };
    base.runIds = [...new Set([...base.runIds, ...runIds])];
    fs.writeFileSync(pending, JSON.stringify(base, null, 2));
    console.warn(`TEST DATA: run(s) ${runIds.join(', ')} stopped before restoring the test data. This run restores to the earlier snapshot (results/baseline-pending.json) and removes those runs' TEST- rows too.`);
  }
  if (fs.existsSync(pending)) process.env.TEST_PRIOR_RUN_IDS = JSON.parse(fs.readFileSync(pending, 'utf8')).runIds.join(',');
}

/** Opens Play (until the player frame exists) and Dataverse (until WhoAmI answers). Returns why the run is blocked, or ''. */
async function preflight(): Promise<string> {
  if (!fs.existsSync(config.profileDir)) return SIGN_IN_EXPIRED;
  const ctx = await chromium.launchPersistentContext(config.profileDir, { headless: true });
  try {
    const wait = async (page: import('@playwright/test').Page, done: () => Promise<boolean>, ms: number) => {
      const end = Date.now() + ms; let login = 0;
      while (Date.now() < end) {
        if (await done().catch(() => false)) return 'ok';
        if (await needsSignIn(page)) { login ||= Date.now(); if (Date.now() - login > 10_000) return 'signin'; } else login = 0;
        await new Promise(r => setTimeout(r, 1000));   // poll interval
      }
      return 'timeout';
    };
    const app = ctx.pages()[0] ?? await ctx.newPage();
    await app.goto(`${config.playUrl}&_t=${Date.now()}`, { waitUntil: 'commit' });
    const a = await wait(app, async () => !!app.frame({ name: 'fullscreen-app-host' }) || await app.getByText(/didn.t find that app|don.t have access/i).isVisible(), 120_000);
    if (a === 'signin') return SIGN_IN_EXPIRED;
    if (a === 'timeout') return `Blocked: app-not-reachable – the player did not open in 120 s (${app.url().slice(0, 80)}). Check playUrl and that the app is shared with ${config.testUser}.`;
    if (await app.getByText(/didn.t find that app|don.t have access/i).isVisible().catch(() => false))
      return `Blocked: app-not-reachable – "${(await app.getByText(/didn.t find that app|don.t have access/i).first().innerText()).trim()}". Check appId/playUrl (wrong app or environment ID) and that the app is shared with ${config.testUser}.`;
    const dv = await ctx.newPage();
    await dv.goto(`${config.orgUrl}/main.aspx`, { waitUntil: 'commit' });
    const d = await wait(dv, async () => dv.url().startsWith(config.orgUrl) && (await dv.evaluate(async () => (await fetch('/api/data/v9.2/WhoAmI')).ok)), 90_000);
    if (d === 'signin') return SIGN_IN_EXPIRED;
    if (d === 'timeout') return `Blocked: dataverse-not-reachable – ${config.orgUrl} did not answer in 90 s, or the account has no Dataverse security role.`;
    return '';
  } finally {
    await ctx.close();
  }
}
