import { test as base, chromium, BrowserContext, TestInfo } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { HubApp } from './app';
import { Dataverse } from './dataverse';
import { snapshot, runUser } from './test-data';

type WorkerFixtures = { ctx: BrowserContext; app: HubApp; dv: Dataverse };
type TestFixtures = { evidence: Evidence };

const testsRoot = path.resolve(config.screenshotDir, '..');
// Case IDs: TC-U-01 (US-01) or TC-FB-U-01 (story prefix). The letter before the number is the type.
const typeFolder = (id: string) => ({ U: 'unit', F: 'functional', R: 'readability', D: 'design' } as Record<string, string>)[id.split('-').slice(-2)[0]] ?? 'other';
export const caseId = (title: string) => title.match(/^(TC-(?:[A-Z]{2,}-)?[A-Z]-\d+)/)?.[1] ?? 'TC-X-00';

/** Screenshots and the "actual result" text for the Excel report. */
export class Evidence {
  constructor(private app: HubApp, private info: TestInfo) {}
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
    const ctx = await chromium.launchPersistentContext(config.profileDir, {
      headless: !process.env.HEADED, viewport: config.defaultViewport,
    });
    await use(ctx);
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
      fs.writeFileSync(snapFile, JSON.stringify(await snapshot(dv), null, 2));
      fs.writeFileSync(path.join(config.resultsDir, 'run-meta.tmp.json'), JSON.stringify({
        user, lastPublished: await dv.appLastPublished().catch(() => ''),
      }));
    }
    await use(dv);
  }, { scope: 'worker' }],

  app: [async ({ ctx, dv }, use) => {
    void dv; // make sure the settings snapshot exists before the app changes anything
    const app = new HubApp(ctx.pages()[0] ?? await ctx.newPage());
    await app.open();
    await use(app);
  }, { scope: 'worker' }],

  evidence: async ({ app }, use, info) => { await use(new Evidence(app, info)); },
});

export { expect } from '@playwright/test';
