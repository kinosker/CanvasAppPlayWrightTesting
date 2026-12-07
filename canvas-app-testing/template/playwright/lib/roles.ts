import { chromium, BrowserContext } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { config } from './config';
import { CanvasApp } from './app';
import { Dataverse } from './dataverse';
import { runUser } from './test-data';

// A second user in the same test (role rules: an officer approves what the requester sent). Each role has its own saved
// sign-in, created once with:  PowerShell `$env:PW_PROFILE='.auth/profile-<role>'; npm run login`
//                              bash/zsh   `PW_PROFILE=.auth/profile-<role> npm run login`
// and its account in app.config.json "roles": { "<role>": "<UPN>" }. One browser context per user: never sign two users
// into one context.

const roles = (JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'app.config.json'), 'utf8')).roles ?? {}) as Record<string, string>;
export const roleProfile = (role: string) => path.resolve(__dirname, '..', '.auth', `profile-${role}`);

/** Opens the app as `role` in its own browser. Throws "Sign-in needed…" (→ Blocked) if the profile is missing, expired or
 *  signed in as someone else. Close it in `finally`: `await as.close()`. */
export async function openAs(role: string, land?: string | string[] | 'any') {
  const upn = roles[role];
  if (!upn) throw new Error(`Blocked: role "${role}" is not in app.config.json "roles"`);
  const dir = roleProfile(role);
  if (!fs.existsSync(dir)) throw new Error(`Sign-in needed: no saved sign-in for role "${role}". Run PW_PROFILE=.auth/profile-${role} npm run login as ${upn}.`);
  const ctx: BrowserContext = await chromium.launchPersistentContext(dir, {
    headless: !process.env.HEADED, viewport: config.defaultViewport, locale: config.locale, timezoneId: config.timeZone,
  });
  try {
    const dv = new Dataverse(await ctx.newPage());
    await dv.ready();
    const who = (await runUser(dv)).toLowerCase();
    if (who !== upn.toLowerCase()) throw new Error(`Sign-in needed: role "${role}" is signed in as ${who}, expected ${upn}. Run npm run logout / login with PW_PROFILE=.auth/profile-${role}.`);
    const app = new CanvasApp(ctx.pages()[0] ?? await ctx.newPage());
    await app.open(config.defaultViewport, land);
    return { app, dv, user: who, close: () => ctx.close() };
  } catch (e) { await ctx.close(); throw e; }
}
