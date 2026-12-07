// One-time (or when the sign-in expires): opens a visible browser so the test user can sign in.
// Usage: npm run login  → sign in, wait for the app to open, then close the window.
import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = JSON.parse(fs.readFileSync(path.join(here, 'app.config.json'), 'utf8'));
const profile = process.env.PW_PROFILE ?? path.join(here, '.auth', 'profile');
const ctx = await chromium.launchPersistentContext(profile, { headless: false, viewport: { width: 390, height: 844 } });
const page = ctx.pages()[0] ?? await ctx.newPage();
await page.goto(app.playUrl);
// The app and Dataverse keep separate sessions: open the org too, so both are signed in (tests read and seed data through it).
if (app.orgUrl && !/</.test(app.orgUrl)) await (await ctx.newPage()).goto(`${app.orgUrl}/main.aspx`).catch(() => {});
console.log('Sign in in the browser window. Wait until the app AND the Dataverse tab have opened, then close the window.');
await new Promise(resolve => { ctx.on('close', resolve); ctx.on('page', p => p.on('close', () => ctx.pages().length || resolve())); ctx.pages().forEach(p => p.on('close', () => ctx.pages().length || resolve())); });
await ctx.close().catch(() => {});   // flushes the profile to disk
console.log('Sign-in saved to', profile);
