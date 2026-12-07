// Setup check for anyone running these tests on a new machine.  Usage: npm run check
// Verifies: Node, Python + openpyxl, Playwright Chromium, app.config.json, the saved sign-in (app + Dataverse).
import { chromium } from '@playwright/test';
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const profile = process.env.PW_PROFILE ?? path.join(here, '.auth', 'profile');
const results = [];
const ok = (name, detail = '') => results.push(['OK  ', name, detail]);
const bad = (name, fix) => results.push(['FAIL', name, fix]);
const signInPage = async page => /login\.microsoftonline\.com|login\.live\.com|login\.windows\.net/.test(page.url())
  && await page.locator('input[type="email"], input[type="password"], #otherTileText, [data-test-id="otherTile"]').first().isVisible().catch(() => false);
const until = async (page, done, ms) => {           // condition loop: returns 'done' | 'signin' | 'timeout'
  const end = Date.now() + ms; let loginSince = 0;
  while (Date.now() < end) {
    if (await done()) return 'done';
    if (await signInPage(page)) { loginSince ||= Date.now(); if (Date.now() - loginSince > 10_000) return 'signin'; } else loginSince = 0;
    await new Promise(r => setTimeout(r, 1000));
  }
  return 'timeout';
};

// 1. Node
const major = Number(process.versions.node.split('.')[0]);
major >= 20 ? ok('Node.js', process.versions.node) : bad('Node.js', `Node 20+ needed (Playwright requires it) (found ${process.versions.node})`);

// 2. Python + openpyxl (for the Excel)
const py = spawnSync(process.platform === 'win32' ? 'python' : 'python3', ['-c', 'import openpyxl; print(openpyxl.__version__)'], { encoding: 'utf8' });
py.status === 0 ? ok('Python + openpyxl', py.stdout.trim()) : bad('Python + openpyxl', 'Install Python 3, then: pip install -r requirements.txt');

// 3. app.config.json
let app = {};
try {
  app = JSON.parse(fs.readFileSync(path.join(here, 'app.config.json'), 'utf8'));
  // Same overrides as the tests (lib/config.ts), so the check and the tests target the same environment.
  const overridden = [];
  if (process.env.TEST_PLAY_URL) { app.playUrl = process.env.TEST_PLAY_URL; overridden.push('TEST_PLAY_URL'); }
  if (process.env.TEST_ORG_URL) { app.orgUrl = process.env.TEST_ORG_URL; overridden.push('TEST_ORG_URL'); }
  const missing = ['appName', 'appId', 'playUrl', 'orgUrl', 'environmentType', 'testUser'].filter(k => !app[k] || /<|TODO/.test(app[k]));
  missing.length ? bad('app.config.json', `Fill in: ${missing.join(', ')}`)
    : ok('app.config.json', `${app.appName} · ${app.orgUrl}${overridden.length ? `  (overridden by ${overridden.join(', ')})` : ''}`);
  if (app.environmentType && !/</.test(app.environmentType)) {
    const devTest = ['dev', 'test'].includes(String(app.environmentType).toLowerCase());
    if (devTest) ok('Environment type', `${app.environmentType} (declared in app.config.json, not verified)`);
    else if (process.env.TEST_ALLOW_ENV) ok('Environment type', `${app.environmentType} – allowed by TEST_ALLOW_ENV (your choice: the tests may change data here)`);
    else bad('Environment type', `"${app.environmentType}": tests change data, so they only run on dev or test (set TEST_ALLOW_ENV=1 to allow it deliberately)`);
  }
  const idFromUrl = (app.playUrl ?? '').match(/\/a\/([0-9a-f-]{36})/i)?.[1];
  if (idFromUrl && app.appId && idFromUrl.toLowerCase() !== String(app.appId).toLowerCase()) bad('app.config.json', `appId ${app.appId} differs from the app ID in playUrl (${idFromUrl})`);
} catch { bad('app.config.json', 'File missing or not valid JSON'); }

// 4. Chromium
let browserOk = false;
try { const b = await chromium.launch({ headless: true }); await b.close(); browserOk = true; ok('Playwright Chromium'); }
catch { bad('Playwright Chromium', 'Run: npx playwright install chromium'); }

// 5–6. Saved sign-in: app and Dataverse
if (!fs.existsSync(profile)) {
  bad('Saved sign-in', `No profile at ${profile}. Run: npm run login`);
} else if (browserOk && app.playUrl) {
  const ctx = await chromium.launchPersistentContext(profile, { headless: true });
  try {
    const page = ctx.pages()[0] ?? await ctx.newPage();
    await page.goto(`${app.playUrl}&_t=${Date.now()}`, { waitUntil: 'commit' });
    const a = await until(page, async () => !!page.frame({ name: 'fullscreen-app-host' }), 120_000);
    a === 'done' ? ok('Sign-in: app opens in Play')
      : bad('Sign-in: app opens in Play', a === 'signin' ? 'Sign-in needed. Run: npm run login' : `App did not load in 120 s – check playUrl and that this user has the app shared (${page.url().slice(0, 70)})`);
    if (app.orgUrl) {
      const dv = await ctx.newPage();
      await dv.goto(`${app.orgUrl}/main.aspx`, { waitUntil: 'commit' });
      const d = await until(dv, async () => dv.url().startsWith(app.orgUrl), 120_000);
      if (d !== 'done') bad('Sign-in: Dataverse', d === 'signin' ? 'Sign-in needed. Run: npm run login' : `Org did not open – check orgUrl (${dv.url().slice(0, 70)})`);
      else {
        const who = await dv.evaluate(async () => {
          const r = await fetch('/api/data/v9.2/WhoAmI'); if (!r.ok) return { error: r.status };
          const id = (await r.json()).UserId;
          const u = await (await fetch(`/api/data/v9.2/systemusers(${id})?$select=fullname,internalemailaddress`)).json();
          return { name: u.fullname, email: u.internalemailaddress };
        }).catch(e => ({ error: String(e).slice(0, 80) }));
        if (who.error) bad('Sign-in: Dataverse', `Web API call failed (${who.error}) – the user needs a Dataverse security role`);
        else if (app.testUser && !/</.test(app.testUser) && String(who.email).toLowerCase() !== String(app.testUser).toLowerCase())
          bad('Sign-in: test account', `Signed in as ${who.email}, expected ${app.testUser}. Run: npm run logout, then npm run login with the test account`);
        else ok('Sign-in: Dataverse', `${who.name} <${who.email}>`);
      }
    }
  } finally { await ctx.close(); }
}

// 7. Extra roles (app.config.json "roles"): each needs its own saved sign-in (checked for presence; lib/roles.ts checks the account at run time)
for (const [role, upn] of Object.entries(app.roles ?? {})) {
  fs.existsSync(path.join(here, '.auth', `profile-${role}`)) ? ok(`Role "${role}" sign-in saved`, String(upn))
    : bad(`Role "${role}" sign-in`, `Run (PowerShell) $env:PW_PROFILE='.auth/profile-${role}'; npm run login  ·  (bash) PW_PROFILE=.auth/profile-${role} npm run login  – sign in as ${upn}`);
}

console.log('\nSetup check');
for (const [s, n, d] of results) console.log(`  ${s}  ${n}${d ? '  –  ' + d : ''}`);
const failed = results.filter(r => r[0] === 'FAIL').length;
console.log(failed ? `\n${failed} problem(s). Fix them, then run npm run check again.` : '\nReady: run npm run test:quick');
process.exit(failed ? 1 : 0);
