import fs from 'fs';
import path from 'path';

// Which app and environment: app.config.json (shared with login.mjs / check.mjs). Environment variables override it.
const app = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', 'app.config.json'), 'utf8'));

export const config = {
  appName: app.appName as string,
  appId: app.appId as string,
  playUrl: process.env.TEST_PLAY_URL ?? app.playUrl as string,
  orgUrl: process.env.TEST_ORG_URL ?? app.orgUrl as string,
  environment: app.environment as string,
  environmentType: String(app.environmentType ?? '').toLowerCase(),   // dev | test – tests refuse to run on anything else
  testUser: String(app.testUser ?? '').toLowerCase(),                 // the account the saved sign-in must belong to
  profileDir: process.env.PW_PROFILE ?? path.resolve(__dirname, '..', '.auth', 'profile'),
  screenshotDir: path.resolve(__dirname, '..', '..', 'screenshots'),
  resultsDir: path.resolve(__dirname, '..', 'results'),
  defaultViewport: { width: 390, height: 844 },
  // Canvas Text(), dates and numbers follow the browser's language and time zone. Pinned per run so expected values don't
  // drift between machines: app.config.json locale / timeZone (the app users' ones); blank = this machine's.
  locale: process.env.TEST_LOCALE || app.locale || Intl.DateTimeFormat().resolvedOptions().locale,
  timeZone: process.env.TEST_TIMEZONE || app.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  // Browser console errors that are Power Apps player noise, not the app's (regex sources), plus app.config.json consoleIgnore.
  // Everything else is recorded in the Remarks column. Built in: the player's unload policy warning and its resource 404s
  // (seen on every load in two pilot apps; a broken app image still shows in the screenshots).
  consoleIgnore: ['Permissions policy violation: unload', 'Failed to load resource: the server responded with a status of 404', ...(app.consoleIgnore ?? [])] as string[],
  // TEST_SIZES="390x844,1280x800" limits the readability sweep (quick runs); default = all four.
  readabilitySizes: (process.env.TEST_SIZES ?? '320x568,390x844,768x1024,1280x800').split(',')
    .map(s => s.trim().split('x').map(Number)).map(([width, height]) => ({ width, height })),
};

// ---- APP-SPECIFIC: fill from the app source (.pa.yaml) and name the source of each value.

// The screen shown after the app has loaded (open() waits for it).
export const homeScreen = 'scrHome';

// Screens the cross-screen and readability tests visit. via: 'nav' = tap `button` (e.g. a bottom tab); 'none' = reached only from data (a detail
// screen opened from a list row, a result screen: button '') – the tests open those themselves (goTo() refuses them);
// 'settings' = entry on a hub screen (`button` is its accessible name) with a Back button to return.
// A nav button with no accessible name (an icon with Text "" + Tooltip): add buttonControl: '<its control name>' – goTo() taps that.
export const screens = [
  { name: 'Home', control: 'scrHome', via: 'nav', button: 'Home' },
  { name: 'Settings', control: 'scrSettings', via: 'nav', button: 'Settings' },
] as const;
export type ScreenName = typeof screens[number]['name'];

// Minimum touch target (WCAG 2.5.5 / Apple & Microsoft guidance) and the buttons it applies to.
export const minTarget = 44;
export const navButtons = ['Home', 'Settings'];

// ---- OPTIONAL: only if the app has themes or a design system (design rules file / App.Formulas tokens).
// Leave as is (unused) if not. Example values are from the Contoso Hub app – replace them.
export type Theme = 'Light' | 'Dark';
export const tokens: Record<Theme, { Bg: string; Text: string; TextMuted: string; Surface: string }> = {
  Light: { Bg: '#F4F5F8', Text: '#121A2B', TextMuted: '#535C6D', Surface: '#FFFFFF' },
  Dark: { Bg: '#0C111B', Text: '#E8EBF1', TextMuted: '#A3ABBA', Surface: '#151B27' },
};
// Colours that belong to one theme only: seeing them in the other theme means a control isn't themed.
export const themeOnly: Record<Theme, { backgrounds: string[]; texts: string[] }> = {
  Light: { backgrounds: ['#F4F5F8', '#FFFFFF'], texts: ['#121A2B', '#535C6D'] },
  Dark: { backgrounds: ['#0C111B', '#151B27'], texts: ['#E8EBF1', '#A3ABBA'] },
};