// Discovery probe – run FIRST on each screen a requirement touches, before writing any test for it.
// Copy to specs/9-probe.spec.ts, set SCREEN, run `npm run test:probe`, read the console, delete the file when done.
//   PowerShell: $env:SCREEN='Settings'; npm run test:probe        bash/zsh: SCREEN=Settings npm run test:probe
// It prints, for the screen (name from lib/config.ts `screens`):
//   1. every control a test can use: role, accessible name, state (disabled / checked / selected / value), size,
//      the Power Apps control name, and a ready-to-paste locator;
//   2. readControls(): fills, captions, inputs (incl. placeholder colour + max length), toggles, contrast problems,
//      clipped text, Primary-filled buttons – the expected values to compare with the app source / design rules;
//   3. OPTIONAL (SAVE block below): which Dataverse table(s) a Send/Save button writes to, so the dv.* checks and the
//      hold/fail interception (lib/interact.ts) can be written straight away. Uses a TEST- record and deletes it.
// A tab, sheet, dialog or a list that needs data: create the rows in seed() (it runs BEFORE the app opens – Power Apps keeps a
// query's result for the session, so rows created after the screen loaded wouldn't show), tap to the state in prepare(), and set
// ROOT to the container's control name (e.g. a pop-up or gallery) – the probe then lists and measures only that part.
// Titles start with TC-X-, which the Excel reporter ignores. Nothing here is a test result.
import { test } from '../lib/fixtures';
import type { CanvasApp } from '../lib/app';
import type { Dataverse } from '../lib/dataverse';
import { screens, ScreenName } from '../lib/config';
import { readControls, judgeControls } from '../lib/measure';
import { interactionSmoke, type SmokeStep } from '../lib/interact';
// import { recordDataverseWrites } from '../lib/interact';   // for the SAVE block

const screenName = (process.env.SCREEN ?? screens[0].name) as ScreenName;
const PRIMARY = '';   // APP-SPECIFIC (optional): the theme's primary hex, e.g. '#00205B', to list Primary-filled buttons
const ROOT = process.env.ROOT ?? '';   // optional: scope to one control inside the screen (pop-up, sheet, gallery)

/** APP-SPECIFIC (optional): data the screen needs – create TEST- rows and return their cleanup. Runs before the app opens. */
async function seed(dv: Dataverse): Promise<(() => Promise<void>) | void> {
  void dv;
}

/** APP-SPECIFIC (optional): reach the state to discover on the opened screen – tap a tab, open a row (tapRow) or a sheet. */
async function prepare(app: CanvasApp): Promise<void> {
  void app;
}

/** APP-SPECIFIC: the taps the cases will make on this screen (section 4). Empty = skip. Example (a list with a detail screen):
 *  (app) => [
 *    { name: 'open Approvals after start', fresh: true, tap: () => app.frame.locator('[data-control-name="btnNavApprovals"] button'), arrived: () => app.frame.locator('[data-control-name="scrApprovals"]') },
 *    { name: 'open the last row', tap: () => app.frame.locator('[data-control-name="galRows"] [data-control-part="gallery-item"] button').last(), arrived: () => app.frame.locator('[data-control-name="scrDetail"]'), back: () => app.tap('Back') },
 *  ] */
const SMOKE = (app: CanvasApp): SmokeStep[] => { void app; return []; };

test('TC-X-01 discover screen', async ({ app, dv }) => {
  // A start-up screen (Welcome, Maintenance…) isn't navigable: set SCREEN to any listed screen, reach it in prepare() and set ROOT.
  // A screen with via: 'none' (opened from a list row) – set SCREEN to the list's screen and open the row in prepare().
  const s = screens.find(x => x.name === screenName);
  if (!s) throw new Error(`SCREEN "${screenName}" is not in lib/config.ts screens: ${screens.map(x => x.name).join(', ')}`);
  const cleanup = await seed(dv);
  await app.open();                 // a fresh session, so the seeded rows show
  await app.goTo(s.name);
  await app.settle();
  await prepare(app);
  await app.settle();
  const root = ROOT || s.control;
  try {

  // 1. Controls and locators. Library components often get their values AFTER the screen settles (data-driven defaults),
  // so read until two reads in a row agree (max ~15 s) – otherwise a half-loaded state is printed as fact.
  const read = () => app.frame.evaluate((screen: string) => {
    const root = document.querySelector(/^[\[.#]|^body$/.test(screen) ? screen : `[data-control-name="${screen}"]`)!;
    const sel = 'button, [role=button], [role=option], img[alt]:not([alt=""]), textarea, input, select, [role=switch], [role=checkbox], [role=radio], [role=combobox], [role=list], [role=listbox], [role=tab], [role=heading], a[href]';
    return [...root.querySelectorAll(sel)].filter(e => (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().width > 0).map(e => {
      const el = e as HTMLElement; const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      const role = el.getAttribute('role') ?? ({ button: 'button', textarea: 'textbox', input: 'textbox', select: 'combobox', a: 'link' } as Record<string, string>)[tag] ?? tag;
      const name = (el.getAttribute('aria-label') || el.getAttribute('alt') || (tag === 'input' || tag === 'textarea' ? '' : el.innerText) || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      const state = [
        (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' ? 'disabled' : '',
        el.getAttribute('aria-checked') ? `checked=${el.getAttribute('aria-checked')}` : '',
        el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || /, selected$/.test(name) ? 'selected' : '',
        (el as HTMLInputElement).value ? `value="${(el as HTMLInputElement).value.slice(0, 20)}"` : '',
        (el as HTMLInputElement).placeholder ? `hint="${(el as HTMLInputElement).placeholder}"` : '',
        (el as HTMLInputElement).maxLength > 0 ? `max=${(el as HTMLInputElement).maxLength}` : '',
        el.getAttribute('accept') ? `accept="${el.getAttribute('accept')}"` : '',   // file inputs: what a user can pick (setInputFiles ignores it)
        el.classList.contains('appmagic-image-button') ? 'image-button' : '',
        role === 'list' ? `items=${el.querySelectorAll('[role=listitem]').length} first="${(el.querySelector('[role=listitem]') as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').slice(0, 30) ?? ''}"` : '',
      ].filter(Boolean).join(' ');
      return { role, name, state, w: Math.round(r.width), h: Math.round(r.height), control: el.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?' };
    });
  }, root);
  // Labels count too: a data-driven label (e.g. "Hi, <name>") can fill in after the controls are stable.
  const labelsNow = () => app.frame.evaluate((r: string) => [...document.querySelectorAll(`${/^[\[.#]|^body$/.test(r) ? r : `[data-control-name="${r}"]`} .appmagic-label-text`)].map(e => (e as HTMLElement).innerText).join('|'), root).catch(() => '');
  let controls = await read(); let labels = await labelsNow();
  for (let i = 0; i < 30; i++) {
    await new Promise(r => setTimeout(r, 500));   // poll interval of the stability check
    const again = await read(); const againLabels = await labelsNow();
    if (JSON.stringify(again) === JSON.stringify(controls) && againLabels === labels) break;
    controls = again; labels = againLabels;
  }
  console.log(`\n== ${s.name} (${root}): ${controls.length} controls`);
  for (const c of controls) {
    const locator = c.name ? `frame.getByRole('${c.role}', { name: '${c.name.replace(/'/g, "\\'")}', exact: true })` : `frame.locator('[data-control-name="${c.control}"] ${c.role === 'textbox' ? 'textarea, input' : c.role === 'button' ? 'button' : `[role=${c.role}]`}')`;
    console.log(`  ${c.role.padEnd(9)} ${JSON.stringify(c.name).padEnd(40)} ${String(c.w).padStart(4)}×${String(c.h).padEnd(4)} ${c.control.padEnd(24)} ${c.state}\n            ${locator}${c.name ? '' : '   ← no accessible name (R-NAME finding?)'}`);
  }

  // 2. Measurements and baseline problems
  const m = await app.frame.evaluate(readControls, [root, PRIMARY] as [string, string]);
  if (m) {
    console.log(`\n== readControls: screen ${m.screenBg}; canvas ${m.fit.canvas.join('×')} in window ${m.fit.window.join('×')}`);
    for (const b of m.buttons) console.log(`  button  "${b.caption || b.name}" ${b.w}×${b.h} fill ${b.fill ?? 'none'} radius ${b.radius} text ${b.color} ${b.px}px/${b.weight} on ${b.bg} = ${b.contrast}:1${b.disabled ? ' disabled' : ''}`);
    for (const h of m.html) console.log(`  html    "${h.text}" ${h.px}px/${h.weight} ${h.color} on ${h.bg} = ${h.contrast}:1${h.clipped ? ' CLIPPED' : ''}`);
    for (const i of m.inputs) console.log(`  input   "${i.name}" ${i.w}×${i.h} fill ${i.fill} border ${i.border} radius ${i.radius} text ${i.px}px ${i.color}; hint "${i.placeholder}" ${i.placeholderColor} = ${i.placeholderContrast}:1; max ${i.maxLength}`);
    for (const t of m.toggles) console.log(`  ${t.role}  "${t.name}" ${t.checked ? 'On' : 'Off'} drawn ${t.w}×${t.h} (control ${t.controlBox.w}×${t.controlBox.h}) track ${t.track} knob ${t.knob} on ${t.behind} = ${t.trackContrast}:1  ← measure the other state too`);
    const j = judgeControls(m);
    console.log(`\n== Baseline problems (WCAG AA): ${j.low.length ? j.low.join(' ; ') : 'none'}${j.clipped.length ? ` · clipped: ${j.clipped.join(', ')}` : ''}${j.exempt.length ? ` · exempt: ${j.exempt.join(' ; ')}` : ''}`);
    console.log(`   Primary-filled buttons: ${PRIMARY ? m.primaryFilled.join(', ') || 'none' : '(set PRIMARY to list them)'}`);
  }
  await app.page.screenshot({ path: `results/discover-${root}.png` });

  // 3. OPTIONAL – SAVE: uncomment, fill the form with a TEST- value, and name the Send/Save button.
  // const writes = await recordDataverseWrites(app.page, async () => {
  //   await app.frame.getByRole('textbox', { name: '<field name>' }).fill('TEST-DISCOVER');
  //   await app.frame.getByRole('button', { name: '<Send/Save>', exact: true }).click();
  //   await app.settle();
  // });
  // console.log('Dataverse writes:', writes);   // e.g. ["POST cnt_feedbacks"] → dv.* checks + interceptDataverseWrite(page, 'cnt_feedbacks', …)
  // Then delete the TEST-DISCOVER record (lib/dataverse.ts) – the probe must leave no data behind.

  // 4. INTERACTION SMOKE – fill SMOKE (below) with the taps the cases will make: open a row (the LAST one too – it often sits
  // under a bottom bar), switch tabs, open a sheet, go back; one step with `fresh: true` (first tap right after opening).
  // Every problem is printed with the helper that avoids it, so specs are written with the right taps and waits first time.
  const smokeSteps = SMOKE(app);
  if (smokeSteps.length) {
    const r = await interactionSmoke(app, smokeSteps);
    console.log(`\n== Interaction smoke\n${r.rows.map(x => '  ' + x).join('\n')}\n== Use: ${r.advice.length ? '\n' + r.advice.map(x => '  - ' + x).join('\n') : 'plain taps and settle() are fine here'}`);
  }
  } finally {
    if (cleanup) await cleanup();   // seeded rows are removed even when the probe fails
  }
});
