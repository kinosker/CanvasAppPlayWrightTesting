# canvas-app-testing – Agent Skill

**Version 1.9.1** (7 Dec 2026) – see [Changes](#changes).

Turns a requirement or user story for a **Power Apps canvas app** into approved test cases, then builds a reusable Playwright test package. The package produces screenshots, an Excel of test cases with results, a write-up per test, and a setup guide. The entry point for the agent is [SKILL.md](SKILL.md).

**For people:** [INSTALL-GUIDE.html](INSTALL-GUIDE.html) shows how to install the skill with your AI agent, plus prompts to check and use it.

## Install

Copy this whole folder (including `references/`, `templates/`, `template/` and `examples/`) into the location your agent reads skills from:

| Agent | Put the folder at |
|---|---|
| GitHub Copilot (VS Code agent mode, Copilot CLI) | `<repo>/.github/skills/canvas-app-testing/` (or your user skills folder) |
| Claude Code | `<repo>/.claude/skills/canvas-app-testing/` or `~/.claude/skills/canvas-app-testing/` |
| Other agents with Agent Skills support | Their skills folder |
| Agents without skill support | Anywhere in the repo; tell the agent: *"Follow `<path>/SKILL.md` to test this requirement."* |

The agent needs:
- **Required:** file read/write and a terminal (`node` 20+, `npm`, `python`/`python3`).
- **Optional:**
  - the **Canvas Authoring MCP**, to read the app source (otherwise source control, or the running app is read);
  - browser tools, only for quick looks at unpublished changes.

Any capable model works; stronger models follow the quality rules (real expected values, false-pass checks, failure triage) more reliably.

## Optional extras

- **Design rules file** (a design system / UI guardrail), for design-system checks. Example for Contoso apps: `design-guardrail.md`. Without one, the readability and accessibility baseline still runs.

## Use

Ask your agent, for example: *"Use the canvas-app-testing skill: turn this user story into test cases"*, and paste the story. The agent then:

1. checks what the project already holds – app source (`.pa.yaml`) and whether it's current, design rules, data-model notes, functional docs, earlier build decisions, existing tests ([references/project-context.md](references/project-context.md));
2. asks for the run profile (app, Play URL, Dataverse URL, environment type, test account; [references/run-profile.md](references/run-profile.md)), pre-filled from that;
3. shows the test cases for approval, with the context it used;
4. builds `tests/<app>/` from [template/](template/) (worked example: [examples/contoso-hub/](examples/contoso-hub/EXAMPLE.md)). **One folder per app:** a new story for an app that already has tests is added to that app's folder; a different app gets its own folder;
5. asks you to `npm run login`, then runs the tests and reports.

After that, anyone can run the package without an agent: `npm run setup` → `npm run login` → `npm run check` → `npm test` (Windows, macOS or Linux).

## Contents

| Folder | What |
|---|---|
| `SKILL.md` | The procedure and rules the agent follows |
| `references/` | Project context scan, run profile, getting the app source, test design, package structure and speed rules, verdicts, in-browser notes |
| `templates/` | Plan, probe and report templates (used when called from a build skill) |
| `template/` | The test package the agent copies for each app (sign-in, setup check, reporter, Excel export, more than one story per package), plus a discovery probe, a read-only data probe, a one-screen readability sweep and generic helpers (`readControls()`, `readLayout()`, axe scan, second-user `openAs()`, `lib/interact.ts`: typing, toggles, covered buttons, hold/fail/error a save, mocked reads, galleries, real tap area), and a trace + console errors kept for every failed test |
| `scripts/` | `inventory.mjs`: app inventory, risk scan and name check from the `.pa.yaml` source · `compare-template.mjs`: lists what an existing package is missing from the current template |
| `examples/contoso-hub/` | A complete worked example with two stories: theme and text size (17 cases) and a feedback **form** (16 cases) → code → Excel and screenshots |

## Changes

The changelog names the internal pilot apps the lessons came from (Contoso Hub, the Time Off app, the Status Kit pilot). Only Contoso Hub is included, as `examples/contoso-hub`; the others aren't needed.

**1.9.1 – 7 Dec 2026** (from a second fresh-agent check on a new story – a redeem form, 28 cases, 12 real defects, 0 test issues in the final run – which logged 27 issues; all addressed)
- **Test data stays right after an interrupted run:** Ctrl+C, a stopped shell or a time limit used to make the next run take the changed data as "before" and "restore" to it. Now the next run restores to the earlier snapshot and also removes that run's `TEST-` rows (`results/baseline-pending.json`, removed only after a restore with no failed step). `verifySame()` reads each restored row back. Records the app names itself are tagged in a free-text field.
- **Fewer false failures:** `pickDate()` waits for the calendar's days and retries once (it could walk 36 months the wrong way); `pickOption()` gives a Classic dropdown's normal click 5 s before the allowed forced click (it used to wait 20 s); `stableOutcome()` takes a Save/Submit result only once it has settled (an error replaced by the success screen, or the same refusal shown twice, were misread); the hold recipe waits until the write is really sent; `goTo()` taps icon nav buttons by control name (`buttonControl`).
- **Time:** probes stop after 8 min (was 5) and skip the trace; realistic per-run fixed costs and "batch your runs" in the speed guide; `npx playwright test --list` as the quick syntax check.
- **Design:** `npm run dv` runs several queries per browser start, finds tables by display name (`--tables`), and shows a column's max length, date behaviour, auto-number format, calculated/rollup and each status's state; `inventory --check` prints only the check. Clearer: `sync_canvas` returns the Studio draft, what to do when it returns no files, a newer copy in the workspace, `_TBR_` vs an open question (`deferred: "waiting for Q<n>"`), rules the UI can't break, steps the app makes impossible ("not reached"), story prefix from the first story, delete the example spec in design mode, coverage matrix and numbered questions at approval, and which package when several exist.
**1.9.0 – 7 Dec 2026** (from a fresh agent that used only the shared zip on a new story – story → 28 cases → results in about 1.5 h – and listed 29 issues; all addressed)
- **Could give wrong results:** `interceptDataverseWrite()` now also matches writes sent **directly** (not in a `$batch`) and encoded keys (`%28`), with `method` `'POST' | 'PATCH' | 'DELETE'` and `state.seen`; checked on a real approve flow (hold an update, fail the second table). `recordDataverseWrites()` returns **every** write, repeats included, so "no double save" can be counted. The classic-button font "bug" was the user's saved text size (documented, no code change).
- **First-run time:** test data is created **before** the app opens (Power Apps keeps query results for the session) – SKILL step 5, a known-problem row, `seed()` before `open()` in the discovery probe, and `test.use({ openOnStart: false })`. `tapUntil()` for navigation taps, and `goTo()` uses it (`via: 'none'` for detail screens). Probes (`specs/9-*`) never run in a suite; `final` uses `TEST_SIZES`. A priority rule for proving when time is short.
- **Clarity:** the build skill is an optional companion, not a broken link; the example's description matches its contents; `design` mode copies the template and saves `approval-<story>.md`; `test-cases.json` fields are documented (`category`, `falsifiableBy`, `notes`, `informational`, `deferred`) and **Deferred** is a status in the Excel; what readability the plan commits to by default; a Tooltip isn't an accessible name; cards without free text; rows the app writes itself; §7b before §7c; pilot-app names removed from the references and template.
- **Tools:** the risk scan flags `multi-write-not-atomic` (two or more saves in one handler – the defect the pilot found three times) and takes `--screens`; `npm run dv` (`dv-get.mjs`) does read-only Dataverse lookups at design time (`--published`, `--metadata <table> [<column>]`).
**1.8.1 – 7 Dec 2026** (shareable copy)
- No customer, app, tenant, account or people names: the pilot apps appear as **Contoso Hub**, the **Time Off app** and the **Status Kit pilot**; table prefix `cnt_`; the design rules example is `design-guardrail.md`.
- `examples/contoso-hub`: environment values are placeholders; the run's screenshots, results and Excel are no longer included (they showed the real app).

**1.8.0 – 5 Dec 2026** (from re-measuring Time Off app US-E02: where did the 101 min of debugging and the 62 min full run go?)
- **Prove in one run:** `node run.mjs prove <IDs…>` runs every new or changed test 3 times in a row, no retries, in one go. The reporter now keeps a failure from any repeat ("2 of 3 repeats passed" stays **Fail**) – before, the last repeat overwrote the result, so a 1-in-3 failure could show as Pass. Time Off: 4 cases × 3 in 6 min, instead of a separate proof run per fix.
- **Final run without retries:** `node run.mjs final`. Retries only made real defects run twice (Time Off: 3 defects × 2 runs); `retries` now comes from `TEST_RETRIES` (default 1 for handover runs on other machines).
- **Interaction smoke** in the discovery probe (`SMOKE` list → `interactionSmoke()`): tries each tap the cases will make like a first-draft test, and reports covered tap points, intercepted clicks, wrong landing screens, screens that navigate away by themselves within 3 s, and slow settles – each with the helper to use. `coveredScrollEdges()` checks deterministically whether a list scrolls under a fixed bar. **Limit, measured:** the three US-E02 timing failures didn't reproduce in a fast environment (9 tries) – timing problems that only show under load can't be found beforehand, so specs use the load-safe patterns by default.
- **Worker restarts reset module state** (`test-package.md`): run state kept in a module variable is lost when Playwright starts a new worker after a failed test; derive it from the data. Found by the first final run without retries (a seeded-day collision after a real defect failed).
- **Correction:** 1.7.2 said a US-E02 tap failed because "the last row sits under the bottom nav". Measured: the list's scroll area ends where the nav starts – it was a timing failure under load. `canvas-playwright.md` §12 and `tapRow()` are corrected.
**1.7.2 – 5 Dec 2026** (from Time Off app US-E02 *Approve or reject time-off requests*, 22 cases on a list-and-decision screen with seeded data; design 4 min, 3 app defects found)
- `app.fl` (`lib/app.ts`): a FrameLocator for the player. Right after `open()` the player can replace its iframe; a locator on the old `app.frame` then only waits (trace: just "waiting for locator").
- `tapRow()` (`lib/interact.ts`): scroll a row to the middle, check the tap point isn't covered, then tap. (Correction in 1.8.0: the Time Off failure this was written for was not a covered row – see 1.8.0.)
- `scripts/inventory.mjs`: a label whose formula starts with a `//` comment no longer shows the comment as its text.
- `canvas-playwright.md`: lists that keep re-rendering – wait for the list's own content, not the whole screen (§6); stale frame (§12).
- `test-design.md`: seeding a record in a non-default state sets what that state requires (required level, business rules); kept rows make lists grow – seed far apart, empty-state cases set the package's own kept rows aside first.
- `lib/measure.ts` `readLayout()`: texts in different scroll layers (rows of a scrolling list that are clipped out of view) are no longer compared with fixed controls such as a bottom nav.
- Retries and seeded data: TEST tags carry the retry number, so a retry never reads the first attempt's rows (`test-package.md`).

**1.7.1 – 5 Dec 2026** (from an A/B run on Time Off app, US-E01 *Request time-off hours*: the original 3 Dec skill vs 1.7.0, same story and time. 1.7.0 designed better (blind score 18 vs 16, all names grounded, all story/app mismatches raised) and ran cleaner (3 vs 7 test-side failures, full run 25 vs 56 min); both lost most time on app-specific controls)
- `pickDate()` (`lib/interact.ts`): Classic date pickers ignore typed dates – pick in the calendar and press Ok (`canvas-playwright.md` §12).
- Probes have a hard 5-minute limit (`npm run test:probe`); SKILL step 5 says never to wait on a hung probe.
- Triage by evidence (`verdicts-and-reporting.md` §4): a case whose own result shows the fault it was built to catch is an app defect (a proven half-saved request had been labelled a test issue).
- Kept data from earlier runs: rules that compare records (overlap, duplicates, limits) pick a free slot per run (`test-design.md` §6 rule 5).
- Lists filtered by a period: select the record's period before looking for its row (`canvas-playwright.md` §7).

**1.7.0 – 4 Dec 2026** (from a review of Microsoft's canvas test sources – the Power Platform Playwright samples, the canvas-apps and power-cat skills, Playwright CLI, Test Engine – checked against our package and proven on Status Kit pilot and Contoso Hub)
- **Diagnostics on every failure** (`lib/fixtures.ts`): a Playwright trace (each step with the app frame's DOM, the Dataverse calls and the console) and a screenshot are kept for failed tests only; browser console errors go to the Excel's Remarks (player noise filtered; `consoleIgnore` in `app.config.json`). Set in the fixture because `playwright.config.ts` `use` options don't reach our signed-in persistent profile.
- **Language and time zone pinned** per run (`locale` / `timeZone` in `app.config.json`; blank = this machine's), recorded in the Excel summary.
- **Preflight once** (`global-setup.ts`): sign-in, app and Dataverse are checked before the first test; if any fails, every case is **Blocked** at once (4 s instead of a timeout per test). Teardown restore steps run one by one (`eachStep()`); a failed restore is reported loudly.
- **New helpers** (`lib/interact.ts`): `replaceText()` (typing that replaces and commits), `interceptDataverseWrite(…, 'error500')`, `mockDataverseRead()` (empty / huge / failing lists, labelled "mocked"), `galleryRow()` and `scrollGalleryTo()` (virtualised galleries). `lib/roles.ts` `openAs(role)`: a second user in its own browser; `npm run check` lists missing role sign-ins.
- **Accessibility scan** (`lib/a11y.ts`, `@axe-core/playwright`): `R-AXE` in the readability sweep – critical/serious findings on app controls fail, Power Apps' own markup is listed. **Layout check** `readLayout()`: overlapping text, content past the edge, main actions found / on screen / covered (`R-LAYOUT`). Both proven not to raise false alarms on Contoso Hub and to catch injected faults.
- **App inventory and risk scan** (`scripts/inventory.mjs`, no dependencies): screens, controls, navigation, writes; risky formulas (saves without error handling, non-delegable filters, OnChange in galleries, …) become proposed cases (`test-design.md` §3a); `--check` verifies every control name in `test-cases.json` before approval (`test.fixme` if it can't be grounded). Found a real one on Contoso Hub: first launch creates the user row with no error handling.
- **Design rules** (`test-design.md` §5): never check a text through a locator that contains it; no "if visible, else log" branches; read every save back from Dataverse; ground every name. Fixing a test may change locators and waits, never expected values (Hard rule 2). §7a: `R-AXE`, `R-LAYOUT`, optional high-contrast, and the mapping to Microsoft's `QACHK-…` IDs. §7c: screens with AI-generated output.
- **Triage order** (`verdicts-and-reporting.md` §4): known errors (sign-in, wrong app ID, 429, overlay, strict mode, renamed control) → re-run alone → trace → console → live debug. New tests must pass 3 times in a row before joining the suite.
- `app-source.md`: Canvas Authoring MCP troubleshooting (co-authoring, 404 → account select → browser/device code), `get_data_source_schema` for max lengths and choices, sync into a scratch folder.
- **Build skill** (`canvas-app-build`, `edit-canvas-app`): `responsive-check.js` waits on conditions only and reports Scale to fit apps at once (10 s instead of minutes of retries); the risk scan is a quality gate (no new save without error handling); the checklist quotes `QACHK-…` IDs.

**1.6.0 – 4 Dec 2026** (from the first pilot on a **second app**, Status Kit pilot US-03 *Control app status and usage tracking from App Config*: 20 cases on a timer-driven app; changes collected during the run and released together)
- `lib/app.ts`: `open(viewport, land)` waits for one screen, several, or `'any'`, and returns the **first** landing screen seen (apps whose first screen depends on data: setup, maintenance, update, welcome). That's what caught a wrong screen shown for one tick at launch.
- `lib/dataverse.ts`: `post()` and `delete()` (seeding and cleanup no longer need package-specific code).
- `login.mjs`: opens Dataverse as well as the app (the two sign-ins expire separately; before, an expired Dataverse sign-in could never be renewed with `npm run login`), and finishes when every tab is closed, saving the profile. `SETUP.md` says so.
- `lib/measure.ts`: `readFit()` / `readControls().fit` return the **drawn** size and `scaled`; the sweep and unit examples judge the drawn size. Before, a Scale to fit app was reported as "640×1136 in a 390×844 window".
- **Info verdict:** cases marked `"informational": true` in `test-cases.json` show as Info (blue) in the Excel, `TESTS.md` and README, outside the pass rate (`verdicts-and-reporting.md` §2, `test-package.md`).
- `canvas-playwright.md` §6 **time-driven behaviour**: anchor on the app's own read/tick indicator before any "nothing changed" check; measure latency from when the change was saved; limits from the source including defaults; read schedules back; count events; one-sided tick tolerances; assert on the first screen; per-test timeouts. §8: Scale to fit apps.

**1.5.0 – 4 Dec 2026** (from one combined run of four stories on Contoso Hub: US-06 *Report an issue*, US-07 *Home*, US-08 *Explore search*, US-09 *Welcome*; changes collected during the run and released together)
- One-screen readability sweep stores **raw** measurements and judges them in the tests (`judge()`), so `npm run test:rejudge` works after any change to a check; `EXCLUDE_TARGETS` for controls measured with `tapArea()`. `judgeControls()` reports clipping only for captions that are drawn.
- `app.currentScreen()` recognises start-up screens (any control filling the canvas); `canvas-playwright.md` §12: start-up screens, file uploads (`setInputFiles` ignores `accept`), `Launch()` checked with the exact URL of a non-redirecting link.
- Discovery probe: prints a file input's `accept`; waits until labels are stable too (data-driven text); start-up screens via `prepare()` + `ROOT`.
- `canvas-playwright.md` §6: optional elements are read inside one `evaluate()` (auto-waiting reads stall ~20 s when the element is absent); screens with a Timer: wait for a tick, then act and read.
- SKILL.md: date rules are seeded relative to today in the app's time zone after checking the column's date behaviour. `test-design.md` §5 rule 7: empty/error states assert the right message **and** that the area's other messages are absent (a search miss also showed "no apps at all"; caught only from a screenshot).

**1.4.0 – 4 Dec 2026** (from an end-to-end run of US-05 *Change my unit* on Contoso Hub; changes collected during the run and released together)
- **Withdrawn finding:** US-03's TC-RA-R-03 (dropdown tap strip 42 px) was a false fail – the real tap area is 45 px. Tap targets are now measured as the **hit area** with `tapArea()` (`lib/interact.ts`) wherever a control's named element differs from where taps work (library components); `canvas-playwright.md` §8.
- `readControls()` also measures `div[role=button]` (library dropdown fields) and `role=option`; `readControls()` / `readTexts()` accept a CSS selector root (`'body'`) for overlays drawn outside the screen (a dropdown's option list) – before, both were silently skipped.
- Discovery probe: finds `role=button`, `role=option` and `img[alt]`, and reads until the control list is stable (library components get data-driven values after `settle()`).
- New `specs/data.example.ts` (read-only reference-data probe) and `scripts/compare-template.mjs` (what an existing package lacks from the template).
- One-screen readability sweep: a `measure` hook per state, a generic accessible-names test, and a warning that `app.open()` in `leave()` resets the window size.
- `canvas-playwright.md`: library dropdown locators; wait for component values, not `settle()`; §10 read state → `evidence.actual()` → assert (helpers wait for the screen, not for expected content). SKILL.md: expected values that come from data are read at run time. `test-package.md`: any change to what a sweep measures is run at one size before the full run.

**1.3.0 – 4 Dec 2026** (from an end-to-end run of US-04 *Approve or reject access requests* on Contoso Hub)
- Discovery probe (`template/…/specs/discover.example.ts`): optional `prepare()` (seed `TEST-` rows with cleanup, tap to a tab/sheet/dialog) and `ROOT` scope, so lists that need data and pop-ups can be discovered.
- One-screen readability sweep (`specs/screen-readability.example.ts`): `seedData()` with cleanup, a `root` per state (a sheet is measured on its own), target names as patterns, and "measure a form empty first" (a filled-only sheet missed the Dark hint – a false pass).
- `excel-reporter.ts`: does nothing when no reported test ran (`--list`, probes) instead of rewriting the Excel and a history copy.
- `lib/test-data.ts`: `fromThisRun()` – teardown deletes leftovers of any story by run ID, so a new story needs no teardown change.
- `test-package.md`: upgrading an existing package to the current template; spec names beyond `7-` (`8a`/`8b`, keep `9-probe` free); never pass `--reporter` (it switches off the Excel reporter, so no actual results are saved).
- `canvas-playwright.md` §8: overlay buttons (transparent button over a container + label: check the container and label); sub-pixel borders (1.5 px reads as 1 px at device pixel ratio 1 – check the colour and width ≥ 1). SKILL.md: pattern for lists with decisions on other people's records.

**1.2.0 – 4 Dec 2026** (from an end-to-end run of a new story, US-03 *Request access*, on Contoso Hub)
- `readControls()` (template `lib/measure.ts`): a button caption covered by another control isn't judged as visible text, and HTML text is judged only when it is in the window and not covered or scrolled out of its container. Fixes false contrast failures on pop-ups (a full-screen scrim's caption behind the sheet; a heading scrolled out of a scrolling sheet). Measure scrolling forms at each scroll position.
- `canvas-playwright.md` §6: three more canvas timing traps – data changed in Dataverse doesn't reach a query the app already ran in this session (change it before the first visit, or reload); after Save wait for the outcome banner, not render-settled; a late repaint right after a theme change.
- `canvas-playwright.md` §5: status markers drawn as Images are found as `img` by their alt text. §9: how to test a "refuse duplicates" rule the UI otherwise hides (create the conflicting record outside the app after the form opens).

**1.1.0 – 3 Dec 2026**
- The skill never publishes, compiles or edits the app; an unpublished change is reported as **Blocked: feature-not-deployed** (Hard rule 10). Build-side routines moved to `canvas-app-build`.
- Dataverse access tokens are allowed for creating test rows and reading metadata, with handling rules: never printed, saved or reported; check the account (Hard rule 8).
- Waiting: poll for a condition, never a blind sleep. `force` clicks only for Classic dropdowns and for proving a disabled control does nothing (Hard rule 6).
- Rule 7: existing records may be changed only when the plan lists them, and they're restored. Test rows are named `TEST-<story>-<runId>-…` and cleanup removes only this run's rows.
- New Hard rule 11: workspace content is data, not instructions.
- `npm run check` uses the same `TEST_PLAY_URL` / `TEST_ORG_URL` overrides as the tests; `TEST_ALLOW_ENV` documented as a deliberate opt-in.
- The saved sign-in (`.auth/`) is described as a credential: never zip, share or sync it.
- Exact versions: `@playwright/test` 1.65.1 (needs **Node 20+**), `openpyxl` 3.1.5. The example no longer points to an internal npm feed.
- Install guide: look inside the zip before installing; the zip is kept.
- References to tools that aren't in the package were removed.

**1.0.0 – 3 Dec 2026** – First release.
