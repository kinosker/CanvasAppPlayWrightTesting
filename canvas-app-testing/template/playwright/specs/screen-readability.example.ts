// Readability of ONE screen in one or more STATES (e.g. a form: empty, filled, toggles Off) at every window size and
// theme / text-size combination. For a story about one screen; the multi-screen sweep is 3-readability.spec.ts.
// Copy to specs/<n>-<area>-readability.spec.ts, fill the APP-SPECIFIC parts, add the IDs to test-cases.json.
// One sweep per run collects everything (cached in results/, `npm run test:rejudge` re-judges without the app);
// the tests each judge one aspect. Worked example: examples/contoso-hub (US-02, specs/5-feedback-readability.spec.ts).
import fs from 'fs';
import path from 'path';
import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { config, minTarget } from '../lib/config';
import { readControls, judgeControls, readTexts, readLayout, type ControlsInfo, type TextInfo } from '../lib/measure';
import { axeScan, judgeAxe, type AxeFinding } from '../lib/a11y';
import type { CanvasApp } from '../lib/app';
import type { Dataverse } from '../lib/dataverse';

// ---- APP-SPECIFIC -------------------------------------------------------------------------------------------
const AREA = 'screen';                       // used in file names, e.g. 'feedback'
const SCREEN_CONTROL = 'scrX';               // the screen under test
const IDS = { fit: 'TC-R-01', contrast: 'TC-R-02', targets: 'TC-R-03', names: 'TC-R-04', axe: 'TC-R-05' };   // must exist in test-cases.json
// Theme × text-size combinations the app supports. No themes? Keep one entry with an empty apply().
const combos: { label: string; primary: string; apply: (app: CanvasApp) => Promise<void> }[] = [
  { label: 'Default', primary: '', apply: async () => {} },
  // { label: 'Dark/Large', primary: '#9DB5E3', apply: async app => { await app.setTheme('Dark'); await app.setTextSize('Large'); } },
];
/** Data the states need (e.g. list rows, named TEST-<story>-<runId>-…). Returns the cleanup, which always runs. Lists need data:
 *  an empty list measures nothing. */
async function seedData(dv: Dataverse): Promise<() => Promise<void>> { void dv; return async () => {}; }
/** Open the screen fresh (state cleared), e.g. `await app.goTo('Settings'); await app.tap('Suggest Feedback');`. */
async function open(app: CanvasApp): Promise<void> { void app; throw new Error('APP-SPECIFIC: fill open() in this spec'); }
/** States to measure, in order, on the open screen. Each returns after the screen has settled. Never send/save.
 *  Measure a form EMPTY first (hint text only shows then) and filled after. A pop-up, sheet or dialog: set `root` to its
 *  container so it's measured on its own, not together with the screen under its scrim. A screen with a Timer (e.g. an
 *  auto-advancing carousel): end enter() by waiting for a tick, so the measurement isn't taken mid-slide. */
const states: { label: string; root?: string; enter: (app: CanvasApp) => Promise<void>; measure?: (app: CanvasApp) => Promise<{ name: string; w: number; h: number }[]> }[] = [
  { label: 'empty', enter: async () => {} },
  // { label: 'filled', enter: async app => { await tapUncovered(app.frame.getByRole('button', { name: 'Great' })); await app.frame.getByRole('textbox', { name: '…' }).fill('TEST-R line 1\nline 2\nline 3'); await app.settle(); } },
  // { label: 'switch off', enter: async app => { await toggleSwitch(app.frame.getByRole('switch', { name: '…' })); } },
];
/** Leave the screen without saving (e.g. commitThenTap on Back) and put back anything a state changed, so the next combination
 *  starts clean. Never call app.open() here: it resets the window to the default size and every later size is measured wrong. */
async function leave(app: CanvasApp) { await app.tap('Back'); }
/** Accessible names the screen must expose (role + exact name or a pattern); checked in the opened state, plus: no unnamed
 *  button, no two controls with the same name, disabled controls announced as disabled. */
const EXPECTED_NAMES: (string | RegExp)[] = ['Back'];
// Tap targets to measure: buttons whose accessible name matches (per-row names need a pattern, e.g. /^Approve .+'s request/),
// plus every button with visible text, and the inputs and toggles found by readControls.
const TARGETS: RegExp[] = [/^Back$/];
// Buttons NOT to judge by their box – e.g. a library field whose named element isn't the hit area; measure those in a state's
// `measure` with tapArea() instead.
const EXCLUDE_TARGETS: RegExp[] = [];
// The screen's main actions (exact accessible names): each must be found, fully on screen after scrolling to it, and not
// covered (QACHK-PRIMARY-ACTION-REACHABILITY). E.g. ['Send', 'Back'].
const PRIMARY_ACTIONS: string[] = ['Back'];
// -------------------------------------------------------------------------------------------------------------

// A visit stores RAW measurements; the tests judge them (judge()). So a change to a check or threshold is re-judged from the
// cache (`npm run test:rejudge`) instead of re-sweeping.
type Target = { name: string; w: number; h: number };
type Visit = { size: string; combo: string; state: string; shot: string; fit: { canvas: number[]; drawn: number[]; window: number[]; scaled: boolean };
  m: NonNullable<ControlsInfo>; labels: TextInfo[]; extra: Target[]; axe?: AxeFinding[]; layout?: ReturnType<typeof readLayout> };
const judge = (v: Visit) => {
  const j = judgeControls(v.m);
  const lowLabels = v.labels.filter(t => t.bg !== 'image' && t.contrast < ((t.px >= 24 || (t.bold && t.px >= 18.67)) ? 3 : 4.5))
    .map(t => `label "${t.text}" ${t.color} on ${t.bg} = ${t.contrast}:1`);
  return { low: [...lowLabels, ...j.low], exempt: j.exempt, clipped: [...v.labels.filter(t => t.clipped).map(t => `label "${t.text}"`), ...j.clipped],
    measured: v.labels.length + v.m.buttons.length + v.m.html.length + v.m.inputs.length * 3 + v.m.toggles.length,
    targets: [...v.m.buttons.filter(b => (TARGETS.some(r => r.test(b.name)) || b.visibleText) && !EXCLUDE_TARGETS.some(r => r.test(b.name))).map(b => ({ name: b.name, w: b.w, h: b.h })),
      ...v.m.inputs.map(i => ({ name: `input "${i.name}"`, w: i.w, h: i.h })), ...v.m.toggles.map(t => ({ name: `${t.role} "${t.name}"`, w: t.w, h: t.h })), ...v.extra] as Target[] };
};

async function sweep(app: CanvasApp, dv: Dataverse): Promise<Visit[]> {
  const file = path.join(config.resultsDir, `${AREA}-sweep.${process.env.TEST_RUN_ID ?? 'manual'}.tmp.json`);
  const latest = path.join(config.resultsDir, `${AREA}-sweep.latest.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.env.TEST_REUSE_SWEEP && fs.existsSync(latest)) return JSON.parse(fs.readFileSync(latest, 'utf8'));
  const visits: Visit[] = [];
  const cleanup = await seedData(dv);
  try {
  for (const vp of config.readabilitySizes) {
    const size = `${vp.width}x${vp.height}`;
    await app.open(vp);
    for (const c of combos) {
      await c.apply(app);
      await open(app);
      for (const s of states) {
        await s.enter(app);
        const root = s.root ?? SCREEN_CONTROL;
        const m = (await app.frame.evaluate(readControls, [root, c.primary] as [string, string]))!;
        const labels = await app.frame.evaluate(readTexts, root);
        const folder = path.join(config.screenshotDir, 'readability', AREA, size);
        fs.mkdirSync(folder, { recursive: true });
        const shot = path.join(folder, `${c.label.replace(/\W+/g, '-').toLowerCase()}-${s.label.replace(/\W+/g, '-')}.png`);
        await app.page.screenshot({ path: shot });
        const extra = s.measure ? await s.measure(app) : [];   // e.g. tapArea() for library components
        // axe once per combination and state (names and roles don't change with the window size): first size only
        const axe = vp === config.readabilitySizes[0] ? await axeScan(app, root) : undefined;
        const layout = await app.frame.evaluate(readLayout, [root, PRIMARY_ACTIONS] as [string, string[]]);
        visits.push({ size, combo: c.label, state: s.label, shot, fit: m.fit, m, labels, extra, axe, layout });
      }
      await leave(app);
    }
  }
  } finally { await cleanup(); }
  await app.open();
  fs.writeFileSync(file, JSON.stringify(visits, null, 1));
  fs.copyFileSync(file, latest);
  return visits;
}

const where = (v: Visit) => `${v.size} ${v.combo} ${v.state}`;

test.describe(`Readability – ${SCREEN_CONTROL}`, () => {
  test.describe.configure({ timeout: 45 * 60_000 });

  test(title(IDS.fit), async ({ app, dv, evidence }) => {
    const visits = await sweep(app, dv);
    const problems = visits.flatMap(v => [
      ...(Math.abs(v.fit.drawn[0] - v.fit.window[0]) > 2 || Math.abs(v.fit.drawn[1] - v.fit.window[1]) > 2 ? [`${where(v)}: app drawn ${v.fit.drawn.join('×')} in ${v.fit.window.join('×')}${v.fit.scaled ? ' (scale to fit: letterboxed, not responsive)' : ''}`] : []),
      ...(judge(v).clipped.length ? [`${where(v)}: clipped ${judge(v).clipped.join(', ')}`] : []),
      ...(v.layout?.overlaps ?? []).map(o => `${where(v)}: text overlap ${o}`),
      ...(v.layout?.outside ?? []).map(o => `${where(v)}: ${o}`),
      ...(v.layout?.actions ?? []).filter(a => !a.found || !a.onScreen).map(a => `${where(v)}: action "${a.name}" ${a.found ? 'not fully on screen' : 'not found'}`)]);
    const covered = [...new Set(visits.flatMap(v => (v.layout?.actions ?? []).filter(a => a.coveredBy).map(a => `${a.name} covered by ${a.coveredBy} (${v.size})`)))];
    for (const v of visits.filter(v => problems.some(p => p.startsWith(where(v)))).slice(0, 8)) evidence.link(v.shot);
    evidence.actual((problems.length ? `${problems.length} problem(s): ${problems.slice(0, 10).join(' ; ')}` : `${visits.length} checks: no clipped or overlapping text, nothing past the edge, main actions on screen, app fills the window`)
      + (covered.length ? ` || listed: ${covered.slice(0, 5).join(' ; ')}` : ''));
    expect(visits.length, 'the sweep visited the screen').toBeGreaterThan(0);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test(title(IDS.contrast), async ({ app, dv, evidence }) => {
    const visits = await sweep(app, dv);
    const low = [...new Set(visits.flatMap(v => judge(v).low.map(l => `${v.combo} ${v.state}: ${l}`)))];
    const exempt = [...new Set(visits.flatMap(v => judge(v).exempt))];
    for (const v of visits.filter(v => judge(v).low.length).slice(0, 6)) evidence.link(v.shot);
    const measured = visits.reduce((n, v) => n + judge(v).measured, 0);
    evidence.actual(low.length ? `Below WCAG AA: ${low.slice(0, 10).join(' ; ')}${exempt.length ? ` || exempt: ${exempt.slice(0, 3).join(' ; ')}` : ''}`
      : `${measured} measurements meet WCAG AA (text 4.5/3:1, hint text, borders and toggle tracks 3:1)`);
    expect(measured, 'nothing was measured').toBeGreaterThan(0);
    expect(low, low.join('\n')).toEqual([]);
  });

  test(title(IDS.targets), async ({ app, dv, evidence }) => {
    const visits = await sweep(app, dv);
    const small = [...new Set(visits.flatMap(v => judge(v).targets.filter(t => t.w < minTarget || t.h < minTarget).map(t => `${t.name} ${t.w}×${t.h} (${v.size} ${v.combo})`)))];
    const measured = visits.reduce((n, v) => n + judge(v).targets.length, 0);
    for (const v of visits.filter(v => judge(v).targets.some(t => t.w < minTarget || t.h < minTarget)).slice(0, 4)) evidence.link(v.shot);
    evidence.actual(small.length ? `${small.length} under ${minTarget} px: ${small.slice(0, 10).join(' ; ')}` : `${measured} measurements: all ≥ ${minTarget}×${minTarget} px`);
    expect(measured, 'no targets were measured').toBeGreaterThan(0);
    expect(small, small.join('\n')).toEqual([]);
  });
  test(title(IDS.axe), async ({ app, dv, evidence }) => {
    const visits = (await sweep(app, dv)).filter(v => v.axe);
    const fail = [...new Set(visits.flatMap(v => judgeAxe(v.axe!).fail.map(l => `${v.combo} ${v.state}: ${l}`)))];
    const info = [...new Set(visits.flatMap(v => judgeAxe(v.axe!).info))];
    for (const v of visits.filter(v => judgeAxe(v.axe!).fail.length).slice(0, 4)) evidence.link(v.shot);
    evidence.actual(`axe (WCAG 2.1 A/AA) on ${visits.length} state(s): ${fail.length ? `${fail.length} serious/critical on app controls: ${fail.slice(0, 8).join(' ; ')}` : 'no serious/critical findings on app controls'}` +
      (info.length ? ` || listed, not failed: ${info.slice(0, 5).join(' ; ')}` : ''));
    expect(visits.length, 'axe ran').toBeGreaterThan(0);
    expect(fail, fail.join('\n')).toEqual([]);
  });

  test(title(IDS.names), async ({ app, dv, evidence }) => {
    const cleanup = await seedData(dv);
    try {
      await app.open();
      await combos[0].apply(app);
      await open(app);
      const controls = await app.frame.locator(/^[\[.#]|^body$/.test(SCREEN_CONTROL) ? SCREEN_CONTROL : `[data-control-name="${SCREEN_CONTROL}"]`)
        .locator('button, [role=button], [role=switch], [role=checkbox], textarea, input').evaluateAll(es => es.filter(e => (e as HTMLElement).offsetParent !== null)
          .map(e => ({ name: (e.getAttribute('aria-label') || (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' ? '' : (e as HTMLElement).innerText) || '').trim(),
            disabledAttr: (e as HTMLButtonElement).disabled === true, ariaDisabled: e.getAttribute('aria-disabled') === 'true' })));
      const names = controls.map(c => c.name);
      const unnamed = controls.filter(c => !c.name).length;
      const dupes = [...new Set(names.filter((n, i) => n && names.indexOf(n) !== i))];
      const missing = EXPECTED_NAMES.filter(x => !names.some(n => typeof x === 'string' ? n === x : x.test(n))).map(String);
      await evidence.shot();
      evidence.actual(`${controls.length} controls: ${controls.map(c => `"${c.name}"${c.disabledAttr || c.ariaDisabled ? ' (disabled)' : ''}`).join(', ')}; unnamed ${unnamed}; duplicates ${dupes.join(', ') || 'none'}; missing ${missing.join(', ') || 'none'}`);
      await leave(app);
      expect.soft(missing, 'expected accessible names').toEqual([]);
      expect.soft(dupes, 'two controls with the same name').toEqual([]);
      expect(unnamed, 'controls without a name').toBe(0);
    } finally { await cleanup(); }
  });
});