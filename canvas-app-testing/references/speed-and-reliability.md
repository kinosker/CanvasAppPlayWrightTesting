# Speed and reliability: Playwright test runs

Read this before any `canvas-app-testing` run. (Build-side routines – compiling, publishing, renaming – belong to a build skill such as `canvas-app-build`, a separate skill not included here, `references/studio-routines.md`; this skill never compiles or publishes.)

Case study: on the Contoso Hub Batch 4/5 build (2 Dec 2026) the 24 Play tests themselves took about 25 minutes, but about **1 hour** went on browser problems. Every row below is a cause that cost real time, with the routine that avoids it.

## 1. Time sinks and the fix for each

| # | Symptom | Cause | Routine |
|---|---|---|---|
| S4 | `click()` times out "waiting for element to be … stable"; clicks change nothing; text checks fail | The VS Code browser tab is **hidden** (`document.visibilityState === 'hidden'`), so animation frames don't run and Power Apps doesn't redraw | §3 helpers: `dispatchEvent('click')` + `flush()` (two screenshots) before reading the page |
| S5 | Play shows the old build | The first load after a publish comes from the browser cache | Load Play in a fresh tab with `&_t=<timestamp>`; click **Refresh** on the "old version" banner and re-check. If the change still isn't there, it isn't published: report **Blocked: feature-not-deployed** (owner: app maker) |
| S6 | App renders tiny and `App.Width` is 2× the window width | The app was created in **phone format** (doubled coordinates) | Not fixable in the tests: report it as a finding for the app maker (rebuild in Tablet format + Responsive). Check: `.app-canvas` width = window width (±1) |
| S11 | Last pass at a size shows the old build or taps fail | Play cache after a publish | Run the first size twice (warm-up), or click **Refresh** on the banner; ignore `tapFailed` lines from a run that shows the banner |
| S12 | A first run has several "failures" that pass when re-run alone | Test-side timing in canvas controls: Back during a text-input re-render runs `Back()` twice; Toggle taps/reads during the knob animation; an Image covering a gallery button's centre | `canvas-playwright.md` §6 "Three canvas timing traps" and the template's `lib/interact.ts`. Probe the one control (`specs/9-probe.spec.ts`) before changing expected values – it took 2 short probes to tell these apart from app defects on Contoso Hub US-02 |
| S13 | Adding a second story to a package means editing the Excel builder, IDs and reporter | Old template assumed one story | Fixed in the template (`stories`, story-prefixed IDs). Follow `test-package.md` "More than one user story" |
| S14 | Dataverse MCP server doesn't start ("lifecycle negotiation did not complete") | MCP host issue | Don't wait on it: read metadata with an `az` token or the package's signed-in browser (`app-source.md`) |
| S7 | Every call is slow and fills the context | Each browser call returns the whole page structure | Return short JSON from the code; never print the page; group 5–15 steps per call |
| S8 | Many small calls | One call per test step with fixed 3–6 s sleeps; one Dataverse call per record | Run a whole case (or several) per call; wait on conditions; set up and restore test data in one call |
| S9 | Visual scores all low | Test user's saved text size was Small | Set the user's settings to Light + Default for the comparison, then restore |

## 2. Waiting: poll, don't sleep

Every wait checks a condition, with a short **poll interval** between checks: `expect(...).toBeVisible()`, `expect.poll(fn)`, the package's `settle()` (rendered labels unchanged on two reads), or a loop of *check → pause 0.2–1 s → check again* with a time limit. That is the allowed way to wait.

Not allowed: a **blind sleep** – waiting a fixed time and assuming the app is ready (`waitForTimeout(3000)` then read the page). If nothing observable tells you the app is ready, find something (a control, a label, a Dataverse value, the render fingerprint) and poll for it.

One exception, in the in-agent browser only: `flush()` takes two screenshots 300 ms apart to make a hidden tab paint (§3). It forces a redraw; it doesn't wait for the app.

## 3. Hidden-tab-safe Play helpers (paste at the top of `runPlaywrightCode`)

```js
// Locate the app, force a redraw, tap by accessible name, read text, check clipping.
const app = () => page.frames().find(f => f.name() === 'fullscreen-app-host');
const flush = async () => { await page.screenshot(); await page.waitForTimeout(300); await page.screenshot(); };   // paint trigger, not a wait (§2)
const fp = () => app().evaluate(() => { const l = [...document.querySelectorAll('.appmagic-label-text')].filter(e => e.offsetParent);
  return l.length + '|' + l.map(e => e.innerText).join('').length; });                                       // render fingerprint
const tap = async (name, exact = true, timeout = 10000) => {
  const before = await fp();
  await app().getByRole('button', { name, exact }).last().dispatchEvent('click');
  for (const end = Date.now() + timeout; Date.now() < end; ) {                                               // poll until the screen changes
    await flush(); if ((await fp()) !== before) return;
  }
};
const text = async () => { await flush(); return app().locator('body').innerText(); };
const toast = async () => (await page.locator('[role=alert]').allInnerTexts()).join('|');   // Notify is in the top page
const clipped = () => app().evaluate(() => [...document.querySelectorAll('.appmagic-label-text')]
  .filter(e => e.offsetParent).filter(e => { const b = e.closest('.appmagic-label');
    return e.innerText.trim().endsWith('…') || e.scrollHeight > b.clientHeight + 1 || e.scrollWidth > b.clientWidth + 1; })
  .map(e => e.innerText.slice(0, 30)));
```

- `fill()` and `setInputFiles()` work in a hidden tab; `click()`, `hover()` and `isVisible()` waits may not.
- Dropdowns (library `cmpDropdown`): `getByRole('button',{name:/^Team/./}).dispatchEvent('click')` → `flush()` → `getByRole('option',{name}).dispatchEvent('click')`.
- `Launch()`: override `window.open` **in the app frame** and read the recorded URL.
- Screenshots written with `{path}` appear a few seconds later. Don't read them in the same parallel batch.

## 4. Play shows the version under test

The tests run against the **published** app. This skill doesn't publish (publishing is a build step, `canvas-app-build`).
1. Read `canvasapps?$filter=canvasappid eq <appId>&$select=lastpublishtime` and record it (the package puts it in the Excel Summary).
2. Open Play in a **new tab** (or the headless package) at the **real** size, `&_t=<timestamp>` in the URL.
3. Wait for the home screen and `.app-canvas` = W × H; if the "old version" banner shows, click **Refresh** and wait again.
4. If the change under test still isn't there, report **Blocked: feature-not-deployed** with the action "app maker publishes the app".

## 5. Run shape

- One call per **test case** (or several short cases), returning `{case: verdict, evidence}` JSON. Take a screenshot only at assertion points.
- Data setup/teardown in one Dataverse `$batch` call, or several PATCHes in one parallel tool block, never spread between browser calls.
- Run the visual capture for all screens in **one** call per size (navigate through the screens, `flush()`, screenshot each), then score them all in one step.
- Keep a list of the test data you changed and restore it at the end in one step.

## 6. Headless runs: use the test package

Play runs **outside** the in-agent browser have normal rendering (no S4), exact viewports and no page dumps (no S7). Use the test package for them – don't start separate headless scripts or detached browsers:
- `npm run login` – sign in once (the profile stays in the package's `.auth/`);
- `npm run test:readability` – every screen at the configured sizes: fit, clipped text, contrast, tap targets;
- `npm run test:quick` – unit + functional cases.

**Galleries scrolling inside themselves:** expected for horizontal carousels and a screen's single main list under a fixed header. Anything else (tile grids, cards, sections) is a finding for the app maker: the gallery should be sized `rows × TemplateHeight` so the screen scrolls instead.
