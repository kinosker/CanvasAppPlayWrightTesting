import { test as base, chromium, BrowserContext, Page, TestInfo } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { CanvasApp } from './app';
import { Dataverse } from './dataverse';
import { snapshot, runUser } from './test-data';

type WorkerFixtures = { ctx: BrowserContext; app: CanvasApp; dv: Dataverse; openOnStart: boolean };
type TestFixtures = { evidence: Evidence; diagnostics: void };

const testsRoot = path.resolve(config.screenshotDir, '..');
// Case IDs: TC-U-01, or with a story prefix when the package holds several stories (TC-FB-U-01). The letter before the number is the type.
const typeFolder = (id: string) => ({ U: 'unit', F: 'functional', R: 'readability', D: 'design' } as Record<string, string>)[id.split('-').slice(-2)[0]] ?? 'other';
export const caseId = (title: string) => title.match(/^(TC-(?:[A-Z]{2,}-)?[A-Z]-\d+)/)?.[1] ?? 'TC-X-00';

/** Screenshots and the "actual result" text for the Excel report. */
export class Evidence {
  constructor(private app: CanvasApp, private info: TestInfo) {}
  get id() { return caseId(this.info.title); }
  get folder() { return path.join(config.screenshotDir, typeFolder(this.id)); }

  async shot(name?: string) {
    fs.mkdirSync(this.folder, { recursive: true });
    const file = path.join(this.folder, `${this.id}${name ? '-' + name : ''}.png`);
    await this.app.page.screenshot({ path: file });
    this.info.annotations.push({ type: 'screenshot', description: path.relative(testsRoot, file).replace(/\\/g, '/') });
    return file;
  }
  /** Records the screenshot under a custom path (used by the readability sweep). */
  link(file: string) {
    this.info.annotations.push({ type: 'screenshot', description: path.relative(testsRoot, file).replace(/\\/g, '/') });
  }
  actual(text: string) {
    this.info.annotations.push({ type: 'actual', description: text });
  }
}

export const test = base.extend<TestFixtures, WorkerFixtures>({
  ctx: [async ({}, use) => {
    // global-setup.ts checked sign-in and reachability once; if that failed, every test is Blocked at once.
    const pre = path.join(config.resultsDir, 'preflight.tmp.json');
    if (fs.existsSync(pre)) throw new Error(JSON.parse(fs.readFileSync(pre, 'utf8')).blocked);
    // playwright.config.ts `use` options (trace, screenshot, locale) don't reach a persistent context: set them here.
    const ctx = await chromium.launchPersistentContext(config.profileDir, {
      headless: !process.env.HEADED, viewport: config.defaultViewport, locale: config.locale, timezoneId: config.timeZone,
    });
    // TEST_TRACE=off (probes): no trace – stopping a long canvas trace costs 1–3 min per run.
    const trace = process.env.TEST_TRACE !== 'off';
    if (trace) await ctx.tracing.start({ screenshots: true, snapshots: true });
    await use(ctx);
    if (trace) await ctx.tracing.stop().catch(() => {});
    await ctx.close();
  }, { scope: 'worker' }],

  dv: [async ({ ctx }, use) => {
    const dv = new Dataverse(await ctx.newPage());
    await dv.ready();
    // Snapshot the user's settings once per run; global-teardown.ts restores it after the last test.
    fs.mkdirSync(config.resultsDir, { recursive: true });
    const snapFile = path.join(config.resultsDir, `test-data-snapshot.${process.env.TEST_RUN_ID ?? 'manual'}.tmp.json`);
    if (!fs.existsSync(snapFile)) {
      const user = (await runUser(dv).catch(() => '')).toLowerCase();
      if (config.testUser && user && user !== config.testUser) {
        throw new Error(`Sign-in needed: signed in as ${user}, but app.config.json testUser is ${config.testUser}. Run \`npm run logout\` then \`npm run login\` with the test account (or correct testUser).`);
      }
      // After an interrupted run, the baseline is that run's snapshot, not today's (changed) data – global-setup.ts.
      const pending = path.join(config.resultsDir, 'baseline-pending.json');
      const snap = fs.existsSync(pending) ? JSON.parse(fs.readFileSync(pending, 'utf8')).snapshot : await snapshot(dv);
      fs.writeFileSync(snapFile, JSON.stringify(snap, null, 2));
      fs.writeFileSync(path.join(config.resultsDir, 'run-meta.tmp.json'), JSON.stringify({
        user, lastPublished: await dv.appLastPublished().catch(() => ''), locale: config.locale, timeZone: config.timeZone,
      }));
    }
    await use(dv);
  }, { scope: 'worker' }],

  // Power Apps keeps a query's result for the session: rows seeded AFTER the app opened don't show until it reopens. A spec file
  // that seeds before every open sets `test.use({ openOnStart: false })` and calls `app.open()` itself (saves one open, ~20 s).
  openOnStart: [true, { scope: 'worker', option: true }],

  app: [async ({ ctx, dv, openOnStart }, use) => {
    void dv; // make sure the settings snapshot exists before the app changes anything
    const app = new CanvasApp(ctx.pages()[0] ?? await ctx.newPage());
    if (openOnStart) await app.open();
    await use(app);
  }, { scope: 'worker' }],

  evidence: async ({ app }, use, info) => { await use(new Evidence(app, info)); },

  // Every test: a trace chunk (kept only when the test fails), a screenshot on failure, and the browser console errors
  // of the app's page (Power Fx / runtime errors point to an app defect; see verdicts-and-reporting.md §4).
  diagnostics: [async ({ ctx }, use, info) => {
    const errors: string[] = [];
    const ignore = config.consoleIgnore.map(s => new RegExp(s, 'i'));
    const watch = (p: Page) => {
      p.on('console', m => { if (m.type() === 'error' && !ignore.some(r => r.test(m.text()))) errors.push(m.text()); });
      p.on('pageerror', e => { if (!ignore.some(r => r.test(String(e)))) errors.push(`Uncaught: ${String(e)}`); });
    };
    const appPages = () => ctx.pages().filter(p => !p.url().startsWith(config.orgUrl));
    appPages().forEach(watch);
    ctx.on('page', watch);
    await ctx.tracing.startChunk({ title: info.title }).catch(() => {});
    await use();
    ctx.off('page', watch);
    const failed = info.status !== info.expectedStatus;
    if (failed) {
      const trace = info.outputPath('trace.zip');
      await ctx.tracing.stopChunk({ path: trace }).then(() => info.attachments.push({ name: 'trace', path: trace, contentType: 'application/zip' })).catch(() => {});
      const page = appPages()[0];
      if (page) await page.screenshot().then(b => info.attachments.push({ name: 'failure', body: b, contentType: 'image/png' })).catch(() => {});
    } else await ctx.tracing.stopChunk().catch(() => {});
    const unique = [...new Set(errors.map(e => e.replace(/\s+/g, ' ').slice(0, 200)))];
    if (unique.length) info.annotations.push({ type: 'console', description: `${unique.length} console error(s): ${unique.slice(0, 3).join(' | ')}` });
  }, { auto: true }],
});

export { expect } from '@playwright/test';
