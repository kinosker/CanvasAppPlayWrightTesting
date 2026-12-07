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
console.log('Sign in in the browser window, wait until the app opens, then close the window.');
await new Promise(resolve => ctx.on('close', resolve));
console.log('Sign-in saved to', profile);
