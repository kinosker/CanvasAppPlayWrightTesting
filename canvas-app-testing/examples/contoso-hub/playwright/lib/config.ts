import fs from 'fs';
import path from 'path';

// Which app and environment: app.config.json (shared with login.mjs). Environment variables override it.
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
  // TEST_SIZES="390x844,1280x800" limits the readability sweep (quick runs); default = all four.
  readabilitySizes: (process.env.TEST_SIZES ?? '320x568,390x844,768x1024,1280x800').split(',')
    .map(s => s.trim().split('x').map(Number)).map(([width, height]) => ({ width, height })),
};

// Expected values, copied from App.Formulas (canvas/contoso-hub/App.pa.yaml: ThLight, ThDark, TS, Fs).
export const tokens = {
  Light: { Bg: '#F4F5F8', Text: '#121A2B', TextMuted: '#535C6D', Surface: '#FFFFFF' },
  Dark: { Bg: '#0C111B', Text: '#E8EBF1', TextMuted: '#A3ABBA', Surface: '#151B27' },
};
// Colours that belong to one theme only: seeing them in the other theme means a control isn't themed.
export const themeOnly = {
  Light: { backgrounds: ['#F4F5F8', '#FFFFFF', '#ECEEF3', '#E3E8F2'], texts: ['#121A2B', '#535C6D'] },
  Dark: { backgrounds: ['#0C111B', '#151B27', '#1D2533', '#35405A'], texts: ['#E8EBF1', '#A3ABBA'] },
};
// TS factor per text size. The app labels Medium as "Default".
export const textScale = { Small: 0.875, Default: 1, Large: 1.125 } as const;
export const fontPx = { Title: 26, Body: 15 }; // Fs.Title 19.5 pt, Fs.Body 11.25 pt at Default

export type Theme = 'Light' | 'Dark';
export type TextSize = keyof typeof textScale;

// Screens covered by the cross-screen and readability tests. `via` = how to reach it.
export const screens = [
  { name: 'Home', control: 'scrHome', via: 'nav', button: 'Home' },
  { name: 'Explore', control: 'scrExplore', via: 'nav', button: 'Explore' },
  { name: 'Requests', control: 'scrRequests', via: 'nav', button: 'Requests' },
  { name: 'Settings', control: 'scrSettings', via: 'nav', button: 'Settings' },
  { name: 'My Unit', control: 'scrMyUnit', via: 'settings', button: 'Open My Unit' },
  { name: 'Report an Issue', control: 'scrReportIssue', via: 'settings', button: 'Report an Issue' },
  { name: 'Feedback', control: 'scrFeedback', via: 'settings', button: 'Suggest Feedback' },
  { name: 'About', control: 'scrAbout', via: 'settings', button: 'About Contoso Hub' },
] as const;
export type ScreenName = typeof screens[number]['name'];

// Minimum touch target (Contoso guardrail / WCAG 2.5.5) and the buttons it applies to.
export const minTarget = 44;
export const navButtons = ['Home', 'Explore', 'Requests', 'Settings'];
export const settingsOptionButtons = ['Theme Light', 'Theme Dark', 'Text size Small', 'Text size Default', 'Text size Large'];

// ---- US-02 Suggest Feedback: expected values ------------------------------------------------------------
// Texts and limits from canvas/contoso-hub/scrFeedback.pa.yaml + scrSettings.pa.yaml; version from App.Formulas (AppVersion).
export const feedback = {
  appName: 'Contoso Hub',
  appVersion: '1.0.0',
  faces: ['Not Great', 'Okay', 'Good', 'Great', 'Love It!'],
  ratingList: 'How are you finding the app? (required)',
  ideaBox: 'What would make the app better? (required)',
  hint: 'Share your idea.',
  followSwitch: 'May we follow up with you on your feedback?',
  thanks: 'Thanks for your feedback!',
  error: "Couldn't send your feedback. Please try again.",
  maxLength: 2000,
};
// Token colours (design-guardrail.md §2 = App.Formulas ThLight / ThDark) used on the Feedback screen.
export const fbTokens = {
  Light: { Bg: '#F4F5F8', Surface: '#FFFFFF', Border: '#D9DDE5', FieldBorder: '#848B99', Text: '#121A2B', TextMuted: '#535C6D',
    Primary: '#00205B', OnPrimary: '#FFFFFF', PrimaryText: '#00205B', PrimarySoft: '#E3E8F2', DisabledBg: '#ECEEF2', DisabledText: '#5F6673' },
  Dark: { Bg: '#0C111B', Surface: '#151B27', Border: '#283142', FieldBorder: '#646E80', Text: '#E8EBF1', TextMuted: '#A3ABBA',
    Primary: '#9DB5E3', OnPrimary: '#0A1224', PrimaryText: '#B2C6EC', PrimarySoft: '#18264A', DisabledBg: '#232937', DisabledText: '#8C94A3' },
};
// Sizes in px (guardrail §5 Fs, §9 components) at Default text size; Fs.Input never scales.
export const fbSizes = { headerTitle: 18, question: 14, followTitle: 15, followHelp: 12, faceCaption: 12, send: 15, input: 16,
  sendHeight: 52, sendRadius: 14, boxRadius: 12, boxHeight: 140, switchW: 52, switchH: 32 };
