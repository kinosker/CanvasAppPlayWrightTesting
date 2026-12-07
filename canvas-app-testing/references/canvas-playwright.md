# Driving a canvas app with Playwright (Play mode)

How to open, drive and check a Power Apps canvas app in the browser. Based on `rapid-test-executor` (browser driver and product notes) and what we learned running Contoso canvas apps in this repo. **Canvas page structure changes between Power Apps releases**, so always run locator discovery (§4) at the start of a run instead of assuming selectors.

## 1. Tools

| Need | VS Code built-in browser | Playwright MCP |
|---|---|---|
| Open a page | `openBrowserPage` | `browser_navigate` |
| Read the page structure | `readPage` | `browser_snapshot` |
| Run Playwright code | `runPlaywrightCode` (use `page.…`, never `document` directly) | `browser_evaluate` / `browser_run_code` |
| Screenshot | `screenshotPage` | `browser_take_screenshot` |

Keep each Playwright snippet short and single-purpose. Long scripts time out (default 5 s). Raise `timeoutMs` only for slow loads.

## 2. Open the app

- **Play URL:** `https://apps.powerapps.com/play/e/<env-id>/a/<app-id>?tenantId=<tenant-id>&loginHint=<user>&hidenavbar=true`
  - `tenantId` + `loginHint` stop the portal landing in the wrong tenant (this happened often in this repo).
  - `hidenavbar=true` removes the Power Apps header, so screenshots show only the app.
  - Deep links: add `&screen=<name>&id=<record-id>` if the app reads `Param("screen")` / `Param("id")` (a common deep-link pattern).
- **Play mode runs the last *published* version.** If the change is only saved in Studio, Play won't show it, and preflight blocks with `feature-not-deployed`. This skill **never publishes** (publishing is a build step): report **Blocked: feature-not-deployed** with the action "app maker publishes the app", and record the app's `lastpublishtime` (`canvasapps?$select=lastpublishtime`) so the report shows which version was tested.
- **Phone apps:** set the viewport to a phone size (for example 390 × 844) before opening, so the layout matches the device.
- **First launch:** Power Apps may show a **permissions/consent dialog** for connections. The user approves it once; don't click Allow for them unless asked.

## 2a. Studio Preview instead of Play (`run_in: studio-preview`)

Use this to test changes that are **not published yet**, for example straight after `canvas-app-build` compiles them.
- Open the app in **Studio** (`https://make.powerapps.com/e/<env-id>/canvas/?action=edit&app-id=%2Fproviders%2FMicrosoft.PowerApps%2Fapps%2F<app-id>&tenant=<tenant-id>&loginHint=<user>`), or reuse the Studio tab the MCP is connected to. Wait for a full load.
- Open **Preview** (F5 or the Preview button), and close it with **Esc**. Don't click Save or Publish, or change anything in Studio.
- **Fresh start per case:** close Preview, then open it again. Navigate from the start screen as a user would.
- **Finding the app:** Preview shows the app **scaled** inside Studio. Find the app root: the element holding the rendered screen, with aspect ratio = design width ÷ design height (check inside an iframe too). Scale = its rendered width ÷ the app's design width. Then use the same locator rules (§4–5 below) inside it.
- **Fingerprint** = the Studio URL, app ID, "unpublished Studio session", signed-in user and the time of the last compile.
- **Deployed check** = the new controls from the build exist in Preview (not a published version number).
- **Data is real:** Preview uses the same Dataverse data as Play, so saves are real. The same safe-data rules apply.
- **Roles:** Studio runs as the maker. A case that needs another role (for example Officer vs Admin) can't run in Preview: mark it **Deferred (needs Play as <role>)**, with an owner.

## 3. Sign-in

- The user signs in themselves in the browser. **Never** ask for, type or store a password.
- Wait for either result with one condition: the app's first screen **or** a Microsoft sign-in / "Pick an account" page:
  ```js
  const app = page.frameLocator('iframe').first();            // refine after discovery (§4)
  await expect(app.getByRole('heading', { name: 'Home' })
      .or(page.getByText('Pick an account'))).toBeVisible({ timeout: 60000 });
  ```
  If it's the sign-in page, ask the user to sign in, then continue.
- Sign in once per run and reuse the session for all cases. For **role cases**, sign in as each test user in a separate browser context (or ask the user to switch), and record which user ran which case.

## 4. Locator discovery (preflight, once per run)

The player hosts the app inside an **iframe**. Model-driven apps use `iframe[name="fullscreen-app-host"]`. For canvas Play, **find the frame, don't assume it**:

```js
// 1. which frame holds the app?
return page.frames().map(f => ({ name: f.name(), url: f.url().slice(0, 120) }));
```
```js
// 2. inside that frame: how do controls show up?
const f = page.frames().find(fr => /* the app frame from step 1 */ fr.url().includes('/play/'));
return f.evaluate(() => ({
  roles:        [...document.querySelectorAll('[role]')].slice(0, 400).reduce((a, e) => (a[e.getAttribute('role')] = (a[e.getAttribute('role')] || 0) + 1, a), {}),
  buttons:      [...document.querySelectorAll('button,[role=button]')].slice(0, 15).map(e => e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40)),
  controlAttr:  ['data-control-name', 'data-control-part', 'data-testid'].map(a => [a, document.querySelectorAll(`[${a}]`).length]),
}));
```

Record the result in the preflight section of the run report:
- **App frame:** how it was found (name, URL pattern or `iframe` index).
- **Role coverage:** do buttons, inputs and lists expose roles and names?
- **Control-name attribute:** whether one exists (for example `data-control-name`). If it does, `control:` locators map to `[data-control-name="btnSubmit"]`; if not, `control:` locators can't be used and the case falls back to role/name or is marked fragile.

Then take an **aria snapshot** of the first screen (`frame.locator('body').ariaSnapshot()`) and keep it as evidence of how the app was exposed in this run.

**In a test package, use the discovery probe instead of writing these by hand:** `specs/discover.example.ts` (copy to `specs/9-probe.spec.ts`, set `SCREEN`) prints, for one screen, every control's role, accessible name, state and size with a ready-to-paste locator, the `readControls()` values, and the baseline problems it already sees (e.g. a gallery announcing "Item 1. Selected." before any choice). Its optional SAVE block records which Dataverse table a Send/Save writes to (`recordDataverseWrites`).

**Long flows:** to see the locators of a long, many-screen flow quickly, record it once with the package's own profile: `npx playwright codegen --user-data-dir=.auth/profile <playUrl>` (close every test run first: a profile can only be open once). Use the recording as a **discovery aid only**: rewrite it with the package helpers and rules (frame-scoped locators, no `.first()`, no `waitForTimeout`, one typed check per step) – never paste it in as a test.

## 5. Finding controls

Use the locator order from [probe-pack.md](./probe-pack.md) §4: role + name → label → text → control name → CSS (fragile).

**A `Tooltip` is not an accessible name in Play.** An icon button with `Text: ""` and only a Tooltip ("Back", "Close") is read as unnamed; find it by control name and report the missing `AccessibleLabel` (`R-NAME`). The app maker often believes the Tooltip names it – say so in the finding.

**Expected mapping. Confirm it in discovery and record any differences:**

| Canvas control | Likely role | Accessible name comes from |
|---|---|---|
| Button (classic / modern) | `button` | `Text`, or `AccessibleLabel` if set |
| Icon / Image with `OnSelect` | `button` (or `img`) | `AccessibleLabel` (needed for accessibility and for stable tests) |
| Text input (classic / modern) | `textbox` | `AccessibleLabel`, else the hint text |
| Drop down / Combo box | `combobox` / `listbox` + `option` | `AccessibleLabel` |
| Toggle / Checkbox | `switch` / `checkbox` | `Text` / `AccessibleLabel` |
| Gallery | `list` + `listitem` (sometimes `grid`) | `AccessibleLabel` of the gallery |
| Label / Text | often no role | Use `getByText` |
| Status marker drawn as an Image (e.g. a "Pending" pill) | `img` | its `AccessibleLabel`, exposed as the `alt` text – find it with `getByRole('img', { name })`, not as a button name |
| Library dropdown (e.g. Contoso `cmpDropdown`) | a `div` with `role=button` (not a `<button>`); options `role=option` | `"<FieldLabel>. <value>"` (e.g. `Division. A Div`); `aria-disabled="true"` while disabled. The option list is drawn **outside the screen's control tree** – find options frame-wide (`getByRole('option')`), measure them with root `'body'` |
| Date picker | `textbox` / `combobox` + calendar `dialog` | `AccessibleLabel` |
| Canvas component | Its inner controls | As above. Name inner controls with `AccessibleLabel` in the component. |

**Rules:**
- Use `exact: true` for short common names ("Save", "New", "Open", "Back").
- **Scope** repeated controls to their container: `app.getByRole('list', { name: 'Duties' }).getByRole('listitem').filter({ hasText: 'DUT-TEST-001' })`.
- **Never use `.first()`** to settle an ambiguous match. Fix the locator, or note the missing `AccessibleLabel` as an accessibility finding.
- If a control has no accessible name and no stable attribute, that is itself an accessibility failure (`R-NAME`). Report it.

## 6. Waiting

- Use **auto-waiting assertions** (`toBeVisible`, `toHaveText`, `toHaveCount`) and wait on the screen's **anchor** after every navigation. Poll for a condition; never a blind sleep.
- Dataverse-backed galleries can take several seconds to fill. Wait for the population (`toHaveCount` with a minimum, or the anchor item) rather than reading at once.
- For actions with two possible results (saved **or** an error banner), wait on both with `.or()` and branch:
  ```js
  const ok = app.getByText('Swap request sent', { exact: false });
  const err = app.getByRole('alert');
  await expect(ok.or(err).first()).toBeVisible();
  ```
- The Power Apps **error banner** (red bar at the top: formula, network or Dataverse errors) during a step is a **Fail**. Capture its text.
- Read raw DOM values with `evaluate` only **after** a web-first assertion has confirmed the screen is settled.

**Three canvas timing traps** (found on Contoso Hub US-02; helpers in the template's `lib/interact.ts`):

| Symptom | Cause | Do this |
|---|---|---|
| Back lands **two** screens back (e.g. Home instead of Settings) | Back was tapped while a text input was re-rendering after typing; Playwright's click retried on the re-rendered button and `Back()` ran twice | `commitThenTap()`: blur the input, wait for the screen to settle, tap, wait for the **target** screen's anchor |
| A Toggle tap does nothing, or a colour read returns the previous state's colour | The knob slides for ~0.3 s; taps during the slide are ignored and colours are mid-transition | `toggleSwitch()` / `waitStill()`: wait until position and colours are equal on two readings, before **and** after the tap. (A person can't tap twice within 0.3 s either, so this isn't an app defect.) |
| `click()` times out: "`<div class="appmagic-image-pseudo-button">` intercepts pointer events" | An Image (with `OnSelect = Select(button)`) sits over the button's centre – common in gallery tiles, and only at some text sizes | `tapUncovered()`: tap a point the image doesn't cover (e.g. the caption). Don't `force` the click: that skips the real hit-test (`force` is only allowed for Classic dropdowns, §12, and for tapping a control that should be disabled, to prove it does nothing) |

**Three more, found on Contoso Hub US-03:**

| Symptom | Cause | Do this |
|---|---|---|
| A record changed in Dataverse by the test (e.g. the user's unit cleared) never shows in the app, even after re-visiting the screen whose `OnVisible` re-reads it | Power Apps keeps the result of a query it has **already run in this session**; running the identical `LookUp` again returns the kept result | Change the data **before** the first visit to any screen that reads it (open the app → change → first visit), or reload the app (`app.open()`). Then wait until the screen shows the new value before going on. Never rely on "visit the screen again" |
| After Save/Submit, the next check reads the old state (button still "Sending…", no record yet) | `settle()` (render stable) can return while the save and its `Refresh()` are still running | Wait for the **outcome** with `stableOutcome(read, busy)` (`lib/interact.ts`): poll for any of the expected outcome texts (success, refused, error) **and** for it to stay the same for ~1.5 s with the button idle (not "Saving…") and no screen change – then record which one it was and assert. Returning at the first matching text records the wrong outcome when the app shows an error and then moves on to the success screen (a half-saved record, seen in a pilot), and waiting for "a message appears" hangs when the same message is set again (it is already there). Before each submit, note the current message so a repeat is detected by the button going busy and idle again. That also makes a wrong outcome self-explanatory in the actual result |
| One theme/text-size combination reports a wrong text colour that the next visit doesn't | Right after a theme change a control can repaint late | Before measuring, poll until a known control shows the theme's text colour (time-boxed); measure anyway if it never does, so a real defect is still reported. Re-run before reporting: a defect that reproduces in the same combination stays (US-03: Dark typed text black, 2 of 2 at 390 px) |
| A library component shows no value / is "disabled" right after the screen opens, then fills in (Contoso US-05) | Components with a data-driven `DefaultValue` (e.g. a dropdown defaulting to the user's saved unit) get it **after** `settle()` returns | Wait for the component's value (e.g. `expect.poll(() => field.getAttribute('aria-label')).toBe('Division. A Div')`), not for `settle()`. Discovery reads until the control list is stable |
| A read takes ~20 s and returns stale or wrong data (Contoso US-07) | `locator.getAttribute()` / `innerText()` **auto-wait** for the element; on an element that may not exist (an image on some cards only) they wait the whole action timeout | Read optional parts inside **one `evaluate()`** (or check `count()` first). Never use an auto-waiting read on something that may be absent |
| A screen with a **Timer** (auto-advancing carousel) gives the "next" state now and then (Contoso US-07) | A tap just before a tick is overtaken by the tick; reading twice doesn't catch it | **Synchronise with the timer:** wait until the state changes (a tick), then act and read at once – the next tick is a full interval away. Prove with `--repeat-each=2` |

**Taps the first-draft way vs. the load-safe way.** A navigation tap (tab, Back, a list row) done once and asserted is a common false failure on a busy environment. Use `tapUntil(tap, arrived)` – it repeats the tap until the result shows, which is safe only because a navigation tap does the same thing twice. Never use it for Save, Submit, Approve or Delete.

**Lists that keep re-rendering while data loads:** the generic `settle()` (a fingerprint of the whole screen) can keep seeing changes for 20 s or more. Wait for the list's **own** content instead – its count labels and row texts equal on two readings 400 ms apart (e.g. a `listStable()` helper in the package) – then act.

**Time-driven behaviour** (found on a pilot app: an app that re-reads a config row every 60 s, saves usage every 60 s and follows a maintenance schedule):

- **Find the app's own "I looked" indicator first**: a debug or "last updated" label, a timestamp column the app writes, a tick counter. Every "nothing changed" check (*Coming Soon set while open → still on Home*) must first wait for a read that happened **after** the change (compare the indicator with the time the change was saved), otherwise it passes just because the app hasn't looked yet. No indicator → ask for one, or state the gap.
- **Make the change outside the app** (Web API, `lib/dataverse.ts`), note when it was **saved**, and measure latency from there: `screen seen − change saved ≤ interval + check + render`. Take the limits from the app source, including defaults that apply when a value is missing (no config row → the kit's 300 s default, not the row's 60 s).
- **Schedules:** write the time, **read it back** (columns may drop seconds or shift time zones) and compute every expected text and limit from the stored value. Format expected times the way Power Apps does in the browser's language and time zone (build `h:mm AM/PM` yourself: `toLocaleTimeString` inserts a narrow no-break space).
- **Count events, don't just look for them:** a warning shown "once" is counted as separate appearances over a window that includes at least one more read.
- **Timer-quantised times:** if the app timestamps on ticks (every 5 s), a saved time is up to one tick **after** what the test did. Tolerances are one-sided: −1 s … + tick + 1 s. Decide them at design time from the source, not from the first run.
- **The first screen counts:** `app.open(viewport, land)` returns the **first** landing screen seen. Assert on it: a wrong screen shown for one tick before the right one is a defect (a pilot app: switches ignored at launch), which waiting for the final screen would hide.
- **Long tests:** `test.setTimeout()` per case (a 4-minute schedule test), `--retries=0` while developing, a `quick` preset with the launch-only cases, and reset the shared config to neutral in `finally` so one failure can't block every later test.

## 7. Galleries and lists

- Galleries **only render the rows in view**. Counting `listitem`s gives the visible count, not the total. For totals, use a count label in the app, scroll to the end, or a Dataverse count (`dv.count`). Say which in the case.
- Find a row by the text of a **named control inside it** (`galleryRow(frame, 'galRequests', 'lblReqName', 'TEST-…')`), not by position and not by `hasText` on the whole row (several labels in a row can contain the same test ID). Rows are `[data-control-part="gallery-item"]` in Play (fallback `role=listitem`).
- A row further down isn't in the page until scrolled to: `scrollGalleryTo(gallery, row)` scrolls step by step and waits for the rows to render (no fixed pause). The **first** population of a Dataverse gallery after opening can take 30–60 s: wait for its first row with a longer timeout (e.g. `{ timeout: 60_000 }`) and keep 20 s elsewhere.
- Check the **sort order** by reading the visible rows' text in order.
- **Delegation:** a gallery with a non-delegable filter only sees the first 500–2,000 rows. If the requirement involves large lists, add a case with more test rows than that limit, or flag the formula from the `.pa.yaml` (`Filter` / `Search` / `SortByColumns` on non-delegable columns; `scripts/inventory.mjs` lists them). Without seeding thousands of rows, `mockDataverseRead(page, '<entityset>', { rows: real => Array.from({ length: 2500 }, (_, i) => real[i % real.length]) })` (installed before the first read) shows how the screen handles the size – label the result "mocked".
- **Lists filtered by a period** (a month or week picker above the list, e.g. My Requests): a record outside the period shown isn't in the list at all. Select the record's period first, then look for its row – otherwise the case fails as "row not found" (a pilot comparison run: 4 false fails).
- **Galleries used as option pickers** (rating faces, tiles): the gallery announces its own selected item ("Item 1. Selected.") from the start, even when the app's own selection is blank. Check what a screen reader hears with `announcedSelected()` (template `lib/interact.ts`) before and after a choice – see `test-design.md` §7a `R-NAME`.

## 8. Visual and design checks

The readability checks (clipping, contrast, targets, theme/text size applied) apply to every app. The **token** checks apply only when a design rules file was supplied (`test-design.md` §7b); the examples below use the Contoso guardrail (`design-guardrail.md`) as that file.

**Theme and text size** (if the app has them). Switch them through the app's own Settings screen, as a user would, and restore the original values at the end of the run (`lib/test-data.ts`).

**Scale to fit apps** (a fixed design size such as 640×1136, scaled by CSS; the Power Apps default when responsive settings are off): the canvas's layout size isn't what the user sees. `readFit()` returns `drawn` (on-screen size) and `scaled`; judge "fills the window" and touch targets on drawn sizes. A scaled app is letterboxed at most window sizes and its 50-unit buttons are drawn ~30 px high on a phone – report both (seen on a pilot app), instead of the layout size that looks like "640×1136 in a 390×844 window".

**Colours.** Read computed colours and compare them with the exact token for the current theme: from the design rules file if there is one, otherwise from the app's theme variables (`App.Formulas`):
```js
return app.getByRole('button', { name: 'Submit Request', exact: true }).evaluate(el => {
  const s = getComputedStyle(el);
  return { bg: s.backgroundColor, fg: s.color, border: s.borderTopColor };
});
// e.g. Contoso: compare with Th.Primary Light #00205B → rgb(0, 32, 91); Th.OnPrimary #FFFFFF → rgb(255, 255, 255)
```
- Convert the token hex to `rgb(r, g, b)` before comparing. Alpha tokens (`#RRGGBBAA`) compare as `rgba(r, g, b, a)` with `a = AA / 255`, rounded to 2 decimals.
- The visible fill may be on a **child element** (canvas wraps controls in several layers). Walk down to the element whose box matches the control and whose background isn't transparent, and record which element was read.
- **Only token colours on screen:** collect every distinct non-transparent `background-color`, `color` and `border-color` inside the app frame. Any value not in the token set for the current theme (Contoso: `ThLight` / `ThDark` / `ThScreen` / `Brand`) is a **D-COL failure**. List each one with the element it was on.

**Font sizes.** Canvas sizes are in points: px = pt × 4/3 (× the app's text-size factor, if it has one). Example (Contoso `Fs`, factor 0.875 / 1 / 1.125): Title 19.5 pt → 26 px (Default), 29.25 px (Large); Body 11.25 pt → 15 px; inputs always 16 px. Allow ±0.5 px for rounding. CSS scaling doesn't change computed `font-size`, so no scale correction is needed here. **Read the test user's current text size before judging a size:** the factor comes from their saved settings, so the same button measures 15 px at Default and 13.125 px at Small (11.25 pt × 4/3 × 0.875). `readControls()` reads the caption element (`.appmagic-button-label`) – a "wrong" size is almost always the factor, not the measurement (a zip-check run reported this as a bug; it wasn't).

**Sizes and clipping.**
- If the app uses *Scale to fit*, bounding boxes are scaled. Divide by the scale factor (the app frame's rendered width ÷ the app's design width) before comparing with 44 px targets or 52 px inputs.
- **Clipping:** for each text element, `scrollWidth > clientWidth + 1` or `scrollHeight > clientHeight + 1` means it's clipped. Run this at **Large** text, and add a screenshot.

**Focus and contrast.**
- Press `Tab` through the screen. Each focused control must show a visible focus indicator (the design rules may fix its style, e.g. Contoso: 2 px in `Th.Primary`).
- Compute contrast from the computed text and background colours (WCAG formula): text needs 4.5:1, borders and focus rings 3:1.

**One call for a whole screen:** `frame.evaluate(readControls, ['<screen>', '<primary hex>'])` (template `lib/measure.ts`) returns buttons (fill, caption colour/size/weight, radius, disabled), HTML text (each coloured span), inputs (fill, border, radius, text and hint colour, max length), toggles (track/knob, drawn and control size) with every contrast and the Primary-filled buttons; `judgeControls()` turns it into WCAG problem lines. Backgrounds are what's painted under the element (sibling highlight shapes count). Use it for design (`D-COL`, `D-FS`) and readability checks instead of writing per-screen measuring code; add screen-specific reads only for what it doesn't cover. Validated on Contoso Hub US-02: same values as the hand-written measurement in both themes. The root can be any control, not only a screen (US-03 scoped it to a pop-up container and a gallery). A button caption covered by another control (e.g. a full-screen scrim's caption behind a pop-up sheet) isn't judged as visible text, and HTML text is judged only when its centre is inside the window and not covered or scrolled out of its container – so measure a scrolling form at each scroll position (e.g. at the top, and again after typing, which scrolls the field into view).

**Two more measuring facts (Contoso Hub US-04):**
- **Overlay buttons.** A common canvas pattern draws a button as a container (fill, border) with a label, and puts a transparent Classic button on top for the tap and the accessible name. `readControls()` rightly skips the transparent caption; check the design on the **container** (`.appmagic-borderfill-container` fill/border) and the **label** (`.appmagic-label-text` colour), located inside the row/card the button belongs to. The discovery probe shows the pattern as a button with `fill none` and caption `#000000` on the container's colour.
- **Sub-pixel borders.** At device pixel ratio 1, Chrome draws and reports borders in whole pixels: `BorderThickness: 1.5` reads as `1px` (any element, not only Power Apps). Check the border **colour** exactly and the width as ≥ 1 px, and say so in the test; don't report it as a defect.

**Tap targets: measure the hit area, not the named element (Contoso Hub US-05).** For plain buttons the accessible element's box is the tap area. For library components it often isn't: an Contoso `cmpDropdown`'s named `div` is 42 px when filled and **20 px when empty**, while real taps work across ~45 px of the 52 px field. Judging the element box reported false failures (and a wrong US-03 finding that had to be withdrawn). When the element box differs from the control, measure with **`tapArea()`** (template `lib/interact.ts`): it taps rows inward from the top and bottom edge until a tap works and returns the working height. Say in the actual result how each target was measured.

**Overlays outside the screen.** Some components draw their pop-up part (a dropdown's option list, menus) outside the screen's control tree. Anything scoped to the screen (`readControls`, `readTexts`, locators under the screen) silently misses it. `readControls()` / `readTexts()` accept a CSS selector as the root – measure overlay states with `'body'`.

## 9. Checking data in Dataverse

To prove a save really happened (rule V5), read the record through the Dataverse Web API **from a page on the environment's own domain**, so the signed-in session is used and no token is needed:

1. Open `https://<org>.crm.dynamics.com/api/data/v9.2/WhoAmI` in a second page. Sign-in uses the same account. If it shows JSON, the session works.
2. Read the data from that page:
   ```js
   return page.evaluate(async () => {
     const r = await fetch("/api/data/v9.2/cnt_dutyassignments?$select=cnt_name,cnt_swapstatus&$filter=cnt_name eq 'DUT-TEST-001'",
       { headers: { Accept: 'application/json', 'OData-MaxVersion': '4.0', 'OData-Version': '4.0',
                    Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' } });
     return { status: r.status, body: r.ok ? (await r.json()).value : await r.text() };
   });
   ```
3. Check the **status and the column values**. A 200 with an empty `value` list isn't a pass.

**Rules:**
- Only `GET` in assertions.
- `POST` / `PATCH` / `DELETE` are allowed **only** for named test records in setup (`dv_create`) and cleanup (`dv_delete`), in dev/test, and must be listed in the approved plan.
- Use the table's **entity set name** (plural logical name) and column **logical names**. A 404 or 400 often means a wrong name, not a missing feature: check `/api/data/v9.2/EntityDefinitions(LogicalName='<table>')?$select=EntitySetName` before reporting.

**Saving states and failed saves without touching data rules.** Power Apps sends Dataverse writes inside a `$batch` POST; each part has a **relative** request line (`POST cnt_feedbacks HTTP/1.1`, `PATCH cnt_feedbacks(<id>) HTTP/1.1`). Read it in a `page.route` handler – request *events* (`page.on('request')`) don't carry the `$batch` body (`postData()` is null there). `interceptDataverseWrite(page, '<entitySet>', 'hold' | 'fail')` in the template's `lib/interact.ts` uses `page.route` to:
- **hold** the write: first wait until it has actually been sent – `await expect.poll(() => state.writes).toBeGreaterThan(0)` (the app often shows "Saving…" seconds **before** the write, while it reads or validates; a check or a second tap made then sees `state.writes = 0` and the case is wrongly Blocked). Then check the "Saving…/Sending…" label and the disabled button, tap again to prove no duplicate is sent (`state.writes` stays 1), then `state.release()`;
- **fail** the write (aborted as if offline): check the app's `IfError` message, that the user stays on the screen and keeps what they typed, and that no record exists.
If `state.writes` stays 0, the case is **Blocked** (the write couldn't be intercepted), never Pass. Always `stop()` in `finally`.

**"Refuse a duplicate" rules.** When the UI hides the action for records that already exist (e.g. no Request button once a request is Pending), the app's duplicate check can only be reached by a record created **elsewhere**: open the form, then create the conflicting record through the Dataverse API (named test record), then Save. This is the realistic case (a second device or tab) and the only way to prove the check works. Assert the refusal message, exactly one record, and nothing saved from the form.

## 10. Evidence

**Order in every test: read the state → `evidence.actual()` → assert.** A navigation or wait helper must wait for the *screen* (its anchor), not for the expected *content*: if it asserts content and fails, the test stops before recording what was actually shown, and the Excel only gets a raw error – on exactly the failures that matter (Contoso US-05: the reopened screen showed the abandoned choice, but the first run only recorded "Expected A Div, Received E Div"). Time-boxed waits for expected content end with `.catch(() => {})`, then the test records and asserts.

| Evidence | When | Where |
|---|---|---|
| Screenshot | Every assertion point (and each theme / text size for design cases) | `evidence/<date>/<case-id>/<step>-<theme>-<size>.png` |
| Aria snapshot (YAML) | First screen in preflight; any `ui.aria_snapshot` check; every failure | same folder, `.aria.yaml` |
| Computed values | Every `style.*` / `layout.*` check | in the report table |
| Error banner text + console errors | Every failure | in the report |
| Dataverse response | Every `dv.*` check | `.json` in the case folder (never include tokens or cookies) |

## 11. Isolation and test data

- **Reload the app** (open the Play URL again) at the start of each case, so variables and collections start fresh. Never rely on state from the previous case.
- Name test records with the run's prefix, `TEST-<story>-<runId>-<case>` (the package's `testPrefix()`), so they can be found and removed safely, and cleanup only ever removes **this run's** records – never another tester's.
- `test_data: delete`: run the case's `cleanup` steps even when it fails, and record anything that couldn't be cleaned up.
- `test_data: keep`: don't delete anything. List every record created (table, name, ID, which case) in the report. The run ID in the name keeps repeated runs from colliding with records kept from earlier runs.
- Restore any app settings the run changed (theme, text size, config flags for routing tests).

## 12. Known problems in this repo

| Problem | What to do |
|---|---|
| Portal or Play opens in the wrong tenant | Add `tenantId=` and `loginHint=` to the URL |
| A Play link opens an old version | Load Play in a fresh tab with `&_t=<timestamp>` (the first load can come from cache: click **Refresh** on the "old version" banner). If the change still isn't there, it isn't published: **Blocked: feature-not-deployed** (owner: app maker). |
| Studio crashes when controls are renamed | Not a Play issue. Reload Studio; don't test in a crashed session. |
| A control can't be located by role and name | Usually a missing `AccessibleLabel`. Report it under D-A11Y and fall back to the control name (if discovery found one), marked fragile. |
| Theme looks wrong only in Dark | Check that every colour property is bound to the theme variables (Contoso: `Th`); default Power Apps colours show through |
| Library component output stays blank (`cmp.SelectedValue`) | Studio Preview doesn't pass library component outputs to the screen; Play does. Run these cases in Play, on the published app. |
| Picking a Classic dropdown option does nothing | Keyboard selection (ArrowDown + Enter) doesn't select. **The one allowed `force` click:** only for a Classic dropdown, only after a normal click failed. Use `pickOption()` (`lib/interact.ts`): a normal click with a **5 s** limit first (without a short limit a stuck click waits the full 20 s action timeout and the fallback is never reached), then `click({force:true})` on the dropdown and the option, then **assert the selected value** (forcing skips the hit-test, so the assertion is what proves it worked). Note "forced click" in the actual result. |
| A button click doesn't run `OnSelect` | Some Classic buttons ignore synthetic mouse clicks; `focus()` then `keyboard.press('Enter')` works |
| `Launch()` opens no tab | The embedded browser blocks popups. Override `window.open` in the app frame (`fullscreen-app-host`) and assert the recorded URL. In the test package (Playwright's own browser) the tab does open: catch it with `context.waitForEvent('page')`, assert its URL **exactly**, close it. Launch a URL that doesn't redirect (e.g. `<orgUrl>/api/data/v9.2/WhoAmI?marker=…`) – a redirect to an error page once made a loose check pass by luck. |
| Uploading a file (`AddMedia`, attachment pickers) | `setInputFiles` on the control's `input[type=file]`. It **ignores the `accept` attribute**, so a test can upload a file a user could never pick: read `accept` (discovery prints it) and upload only allowed types. A mismatch between `accept` and the UI wording ("Upload File" but `image/*`) is a finding. Create test files in memory (`{ name, mimeType, buffer }`), padded buffers for size limits. |
| Start-up screens (Welcome, Maintenance, Update required) | They're reached only from the splash routing, not by navigation: change the data that routes there (e.g. clear the user's unit), load the Play URL and wait for that screen's control – `app.open()` waits for Home and would time out. `app.currentScreen()` recognises any screen that fills the canvas. Discovery: `prepare()` + `ROOT=<screen>`. Restore the data in `finally`. |
| Notify text not found in the app frame | Notifications render in the **top** page (`role=alert`), not in `fullscreen-app-host` |
| "You're using an old version… Refresh" | A cached build: click **Refresh** (`dispatchEvent('click')`) and wait; "A new version is coming" means wait 15–30 s and reload |
| Layout looks half-size / tablet-like | The app is in **phone format** (coordinates doubled: `App.Width` = 2 × window width). Report it to the app maker (rebuild in **Tablet** format + **Responsive** layout); don't shrink the viewport to compensate. Test real sizes through the test package (`npm run test:readability`, [speed-and-reliability.md](./speed-and-reliability.md) §6) and check `.app-canvas` width = window width. Needs `App.MinScreenWidth/Height` ≤ the smallest size (we use 320 × 568). |
| Previous screen still in the DOM (two headings) | Fade transitions stall while the tab isn't rendered. Assert the active screen by its `aria-label="scr…"` element, not by heading count. |
| Screenshots | `screenshotPage` lags one action. For files, return `page.screenshot()` as base64 from `runPlaywrightCode` and decode it with any base64 decoder (one line of Node or Python). |
| `page.screenshot({path})` file "doesn't exist" | The write lands a few seconds later. Wait before reading it, and don't run the downscale/compare step in the same parallel batch. |
| Clicks after load hit Splash, or the nav does nothing | `scrHome` is in the DOM before Splash leaves. Wait for a Home data control to be **visible** (e.g. `Open HR Portal` with `state: 'visible'`), not just present. |
| Tabs/tiles squeezed, canvas size doesn't match the viewport, nothing navigates | The player tab is wedged after many viewport changes. Open a **fresh tab** and set the viewport before the first `goto`. Viewports taller than about 844 logical (or 1280 × 800) don't fit the panel: mark them Blocked. |
| `getByRole('button',{name:'Request Access'})` matches several | Names match as substrings ("Request access to …"); use `exact: true` |
| `click()` times out "waiting for element to be … stable", or a click changes nothing on screen | The Play tab isn't visible in VS Code (`document.visibilityState === 'hidden'`), so `requestAnimationFrame` never fires and Power Apps doesn't redraw. Use `dispatchEvent('click')`, then take `page.screenshot()` (twice) to force a redraw **before** reading text or measuring. `fill()` and `setInputFiles()` still work. |
| Visual score far below the design everywhere | Check the test user's saved **text size**: a Small/Large setting scales all text and spacing. Set Default (and Light) for the Figma comparison, then restore. |
| Library dropdown options | `getByRole('button',{name:/^Team/./})` opens it; options are `role=option` in the app frame (`dispatchEvent('click')`). |
| Upload a file to `cmpAttachmentPicker` | `setInputFiles` on `[data-control-name="addHubAttachmentUpload"] input[type=file]` |
| "Sorry, we didn't find that app" / "You don't have access" in Play | A wrong app or environment ID in `playUrl`, or the app isn't shared with the test account. The package's preflight reports it as **Blocked: app-not-reachable** |
| Dataverse calls answer **429** (or "customization lock") | Throttling: wait ~2 minutes and re-run. Don't add retries inside tests |
| A `data-control-name` that the tests used no longer exists | The app was regenerated or controls were renamed: refresh the `.pa.yaml` inventory, update `lib/config.ts` / the helper, and re-check the plan's names (never guess the new name) |
| Typed text is appended to the old value, or `OnChange` doesn't run after `fill()` | Use `replaceText()` (`lib/interact.ts`): DOM `select()`, type key by key, Tab to commit. Assert the field's value afterwards |
| Element found in the inspector but not in the run | Wrong scope (page vs `fullscreen-app-host` frame), or attached but not visible yet. Maker-shell parts use the page; everything inside the app uses the frame |
| A tap right after `app.open()` waits 20 s and the trace shows only "waiting for locator", although the control is on screen | The player replaced its iframe after loading; a locator built on the old `app.frame` waits forever. Use `app.fl` (a FrameLocator that re-finds the iframe) for taps right after opening |
| A tap opens something else (e.g. Home), or the first tap after opening the app is lost – only sometimes, and only when the environment is slow | A timing problem under load (a pilot story, afternoon run: ~3× slower environment; not reproducible later in 9 tries). Seen: a tap right after `open()` went nowhere, and a row tap ended on Home. Use the patterns that hold under load: wait for the screen's **own** content before the first tap (not just `settle()`), tap through `app.fl`, and repeat a **navigation** tap until its result shows (`tapUntil()` in `lib/interact.ts`; `goTo()` already does – navigation only, never a save). A covered tap point is ruled out first with `coveredScrollEdges()` / `tapRow()` |
| Rows created through the API don't appear in the app, although Dataverse has them | Power Apps keeps a query's result for the session. Create the rows **before** `app.open()` (or reopen the app); a spec file that seeds for every case uses `test.use({ openOnStart: false })` |
| Typing a date into a Classic date picker (`dp…`) changes nothing | The box only changes through its calendar: `pickDate(frame, 'dpStart', date)` (`lib/interact.ts`) opens it, moves month by month, taps the day and the pop-up's **Ok**, and returns the box's text to assert. Never `fill()` a date picker |
| A test plan's expected count changes after earlier cases | Cases that create records change later state (e.g. a Pending request removes Request). Order the cases, or use another record, and note the deviation in the report. |
