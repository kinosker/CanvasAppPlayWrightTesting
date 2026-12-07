# Test package: the deliverable folder for every tested app

Every `run` produces the same package, so tests can be re-run later, **handed to other people**, and repaired when the app changes.

**Always start from the template in [../template/](../template/)** (copy it to `tests/<app>/`). It already contains the sign-in, setup check, handover guide, reporter and Excel export, tested and working. Then fill in only the app-specific parts (marked `APP-SPECIFIC` / `<…>`):

| Fill in | File |
|---|---|
| App and environment | `playwright/app.config.json` |
| Expected values (tokens, sizes, home screen, screens, nav buttons) | `playwright/lib/config.ts` |
| App-specific helpers (e.g. `setTheme`) | bottom of `playwright/lib/app.ts` |
| What the tests change and how to restore it | `playwright/lib/test-data.ts` |
| Choice values | `playwright/lib/dataverse.ts` |
| The cases | `playwright/test-cases.json`, `playwright/specs/*.spec.ts` |
| Write-ups | `README.md`, `SETUP.md` (prerequisites, test data, app-specific errors), `playwright/TESTS.md` |

The full working example (theme/text-size story: requirement, cases, code, results, screenshots) is in [../examples/contoso-hub/](../examples/contoso-hub/EXAMPLE.md). Read it to see how the template's parts are filled in, and copy patterns from it (e.g. the readability sweep spec). Don't run it from the skill folder.

**Never remove or bypass these from a package** (they're what lets someone else run it):

- `login.mjs`, `logout.mjs`, `check.mjs` and `SETUP.md`.
- `needsSignIn()` / `SIGN_IN_EXPIRED` in `lib/app.ts` and `lib/dataverse.ts`.
- The Blocked mapping for sign-in in `excel-reporter.ts`.
- `.gitignore` (excludes `.auth/`).
- `requirements.txt`.

## Folder

```
tests/<app>/
├── README.md                 short: what is tested, how to run, latest result (auto-updated block), open findings
├── SETUP.md                  handover guide: prerequisites, install, sign in, check, run, troubleshooting, what not to share
├── playwright/               Playwright Test project (TypeScript, headless, one worker)
│   ├── app.config.json       app name/ID, Play URL, Dataverse org URL, environment
│   ├── test-cases.json       SINGLE SOURCE of the cases: `stories` (id, title, text, criteria incl. rules R1…, notes) and per case id/story/type/screen/req/scenario/preconditions/steps/expected/priority/spec
│   ├── TESTS.md              write-up per test: requirement, what is checked, where expected values come from, "if it fails"; sign-in; change log; auto-updated "Last run"
│   ├── specs/1-unit.spec.ts, 2-functional.spec.ts, 3-readability.spec.ts   (number prefix = run order)
│   ├── lib/config.ts         expected values (tokens, font sizes, screens, button names) copied from App.Formulas
│   ├── lib/app.ts            CanvasApp: open() (with sign-in detection), goTo(), tap(), settle(), app-specific helpers
│   ├── lib/measure.ts        in-frame measurements: readTexts (labels), readControls + judgeControls (buttons, HTML text, inputs incl. hint text, toggles, all WCAG contrast incl. non-text, clipping, Primary-filled buttons), colours, fit, targets
│   ├── lib/interact.ts       generic canvas helpers: tapUntil (navigation taps that survive load), pickOption (Classic dropdown with the allowed forced fallback), pickDate, stableOutcome (the settled result of a Save/Submit), tapRow, interactionSmoke, waitStill / toggleSwitch (animations), tapUncovered (covered buttons), replaceText (typing that commits), commitThenTap (Back after typing), interceptDataverseWrite (hold / fail / error500 a save), mockDataverseRead (empty / huge / failing reads), galleryRow + scrollGalleryTo (virtualised galleries), announcedSelected (screen-reader selection), tapArea (real hit area)
│   ├── lib/a11y.ts           axeScan() + judgeAxe(): axe-core WCAG 2.1 A/AA scan of the app frame, findings tied to app control vs player
│   ├── lib/roles.ts          openAs(role): a second user in its own browser (app.config.json "roles", profile .auth/profile-<role>)
│   ├── lib/dataverse.ts      Web API via the signed-in browser (fetch on the org URL after opening /main.aspx)
│   ├── lib/test-data.ts      snapshot() / restore() of the data the tests change; runUser()
│   ├── lib/fixtures.ts       worker fixtures ctx/app/dv (locale + time zone pinned) + evidence (shot(), actual()) + diagnostics (trace and screenshot kept on failure, console errors → Remarks)
│   ├── global-setup.ts / global-teardown.ts   run ID; preflight (sign-in + app + Dataverse once → every case Blocked at once if not); restore test data once at the end, each step on its own
│   ├── excel-reporter.ts     results/results.json (merged per test ID; sign-in failures = Blocked) → export-excel.py
│   ├── export-excel.py       Excel + TESTS.md / README "Last run" blocks
│   ├── login.mjs             headed sign-in once; profile in .auth/ (git-ignored)
│   ├── dv-get.mjs            `npm run dv -- "<query>"`: read-only Dataverse lookups with the signed-in profile (design: metadata, choices, last publish)
│   ├── check.mjs             `npm run check`: Node, Python+openpyxl, Chromium, config, sign-in to app and Dataverse, role sign-ins
│   ├── run.mjs               presets: quick, readability (2 sizes), rejudge (cached sweep), full, probe
│   ├── requirements.txt      Python packages (openpyxl)
│   ├── specs/discover.example.ts       discovery probe: every control's role, name, state, size and a ready locator; readControls values and baseline problems; optional "which table does Save write to"
│   ├── specs/screen-readability.example.ts   one-screen readability sweep over states (empty → filled → toggles Off) × combinations × sizes
│   └── specs/probe.example.ts  template for a throwaway one-screen probe (TC-X-…, not reported)
├── screenshots/unit/, functional/, design/, readability/<size>/
└── test-cases/<App>-Test-Cases.xlsx
```

## test-cases.json fields

Per case: `id`, `story`, `type` (Unit / Functional / Readability / Design), `screen`, `req` (criteria and rules, comma-separated), `scenario`, `preconditions`, `steps` (array), `expected`, `priority`, `spec`. Optional, all read by the agent and kept in the file:
- `category` (happy-path, negative, boundary, edge-case, security, cross-screen, regression, performance) and `falsifiableBy` (what would make the case fail – required for negative and regression cases, test-design §5 rule 4);
- `notes` (assumptions, links to questions);
- `informational: true` – shown as **Info**, outside the pass rate (agreed "information only" cases);
- `deferred: "<reason>"` – agreed at approval not to run here (e.g. needs an account that doesn't exist): shown as **Deferred** with the reason, outside the pass rate. Keep the case in the file so the gap stays visible; its spec may `test.skip()`.

After copying the template, fill in the README placeholders (`<App Name>`, the "What we test" line, the test-type table) and the "Open findings" table yourself; the reporter only refreshes the "Latest result" block.
## More than one user story in a package

One package per **app**, not per story. A new story for the same app is added to the existing package:
1. Add it to `stories` in `test-cases.json`, with its acceptance criteria **and** the rules found in the app source (`R1`, `R2`… marked "(From the app)"), so the Excel coverage table shows both.
2. Give its cases a **story prefix**: `TC-<XX>-<type>-<nn>` (e.g. `TC-FB-U-01` for "Feedback"), with `"story": "US-02"`. The letter before the number is still the type, so the reporter, screenshot folders and Excel work unchanged. Existing stories keep their IDs.
3. Put its tests in new spec files named after the story's area (`<n><letter>-<area>.spec.ts`, e.g. `8a-approve.spec.ts` + `8b-approve-readability.spec.ts`), shared helpers for its screen in `lib/<area>.ts`, and expected values in `lib/config.ts` under a named block. Keep `9-probe.spec.ts` free for throwaway probes – from the 4th story on, use letters (`8a`/`8b`) rather than running into `9-`.
4. Add a `run.mjs` preset for the story alone (`npm run test:<area>`), and add its specs to `quick` / `readability` / `rejudge`.
5. Name rows the story creates with `testPrefix('<story>')` (`TEST-<story>-<runId>-`). Each saving or seeding test deletes its own `<prefix><case>` rows at its start and in `finally`. `restore()` must also delete leftovers by **run ID across all stories** (`fromThisRun()` in the Contoso example's `lib/test-data.ts`) – then a new story needs no teardown change and a crash in any story is still cleaned up. Other people's runs use a different run ID, so their rows are never touched.
6. Update README, SETUP (account permissions for the new tables, run times) and TESTS.md (one block per new test, change log).
7. From the second story on, keep screen helpers in **one file per screen or area** (`lib/<area>.ts`, e.g. `lib/report.ts`, `lib/home.ts`): locators and actions there, assertions in the specs. A control rename then needs one change.

**Upgrading an existing package.** A package copied from an older template doesn't get later template files or fixes. Before adding a story, run **`node <skill>/scripts/compare-template.mjs tests/<app>/playwright`**: it lists shared files that are missing or differ (copy them from the template) and files with app-specific parts that differ (merge the template's changes by hand, keeping the app's parts). Note the upgrade in TESTS.md's change log.

Older packages with a single `"story"` object still work: `export-excel.py` treats it as a one-item `stories` list, and cases without `"story"` belong to the first story.

## Handing the package to someone else

1. Check the package runs from a clean copy: copy it to a temp folder without `.auth/` and `node_modules/`, run `npm run setup`, `npm run login`, `npm run check`, `npm run test:quick`. (Or at least run `npm run check` here.)
2. `SETUP.md` lists everything the recipient's **account** needs: the app shared with them, a Dataverse security role, and any app-specific records (e.g. a user row the app looks up). Tests run as whoever signs in.
3. Don't include `playwright/.auth/` (a live session), `node_modules/`, `test-results/`, `playwright-report/` or `results/*.tmp.json`. `.gitignore` already excludes them, so sharing through git is safe; when zipping, leave them out.
4. Tell the recipient: `npm run setup` → `npm run login` → `npm run check` → `npm run test:quick`.

## Unit vs functional vs readability

| Type | ID | Scope |
|---|---|---|
| Unit | `TC-U-nn` | One rule on one screen (options shown, a selection's effect, a disabled button) |
| Functional | `TC-F-nn` | A flow across screens and/or Dataverse (applies everywhere, saved, kept after restart) |
| Readability | `TC-R-nn` | Sweep of combinations × window sizes × screens: clipping, fit, WCAG AA contrast, 44 px targets |
| Design | `TC-D-nn` | Only with a design rules file: exact token colours, font and component sizes (`test-design.md` §7b) |

With several stories, add the story prefix: `TC-FB-U-01`.

**Information-only cases:** if the user agrees at approval that a group of cases is information only (typically the readability baseline on a spike or a third-party app), add `"informational": true` to each case. The test still measures everything and lists it in the actual result, and asserts only that the measurement was taken (so a blank screen still fails). A passing run shows as **Info** in the Excel, `TESTS.md` and README, outside the pass rate (`verdicts-and-reporting.md` §2).

## Excel template (2 sheets)

**Summary:** the stories (id, title, text, notes), app + ID, environment, app last published, run by, last run, totals (Pass / Fail / Blocked / Not run, plus Info when there are information-only cases), pass rate (Pass ÷ Pass+Fail), and a coverage table with one row per story criterion and rule (criterion, description, test IDs, worst status).

**Test Cases:** Test ID · Story · Type · Screen · Requirement · Scenario · Pre-conditions / Test data · Steps (numbered) · Expected Result · Actual Result · Status · Screenshot (hyperlink, "+N more") · Playwright test · Priority · Last Run · Remarks (retry/flaky note, failure message). Status cells are colour-coded (green Pass, red Fail, amber Blocked, grey Not run, blue Info). Header navy, frozen, filtered.

Static columns come from `test-cases.json`; Actual / Status / Screenshot / Last Run / Remarks come from the run.

**Each run:**
- **Latest Excel:** rebuilt in place. One file per app holds the latest results. Tests not in this run keep their last result (merged by ID in `results/results.json`).
- **Screenshots:** the run's screenshots are copied to `screenshots/history/<yyyy-mm-dd-HHmm>/`, with the same sub-folders.
- **History Excel:** a dated copy is saved to `test-cases/history/<App>-Test-Cases-<yyyy-mm-dd-HHmm>.xlsx`. Its screenshot links point to that run's archived images. Tests that weren't in the run link to their latest image.
- **Naming:** everything is named after the run's finish time, so `npm run excel` on the same run overwrites its own copies instead of adding new ones.
- **Size:** a full run adds about 250 images (20–40 MB). Delete old `history/` folders when they're no longer needed.
- **If the Excel is open,** the export stops with "close it, then run `npm run excel`". Never edit the Excel by hand: change `test-cases.json`.

## Rules for the scripts

1. **Poll, don't sleep**: `expect(...).toBeVisible()`, `expect.poll`, `settle()` (rendered labels unchanged on two reads), or a check → short poll interval → check loop with a time limit. No blind `waitForTimeout(n)` to "give the app time".
2. **Locate by accessible name** (button `Text` / `AccessibleLabel`) and Power Apps control name (`[data-control-name="…"]`). Put the selected state in accessible names (`"Theme Dark, selected"`) when building, so tests can read it.
3. **Every test records evidence**: at least one `evidence.shot()` and one `evidence.actual("…measured values…")`. The actual text must contain the measured values, not "OK".
4. **Expected values live in `lib/config.ts`** with the `.pa.yaml` source named, so a design change is a one-line update.
5. **Test data:** snapshot before, restore once in global teardown (never per worker: a worker restart after a failure would restore in the middle of the next test). Created records are named `TEST-<story>-<runId>-…` (`testPrefix()`), cleanup removes only this run's rows, and they are listed in the actual result.
6. **Long sweeps are cached per run** (`results/*.<runId>.tmp.json`) so a failure in one judging test doesn't repeat the sweep.
7. A failure is reported, never "fixed" by loosening the check. Real app defects go in the run summary with the control name.
8. **Contrast:** take the background from what's painted under the text (elements that contain the text's centre and come before it in the DOM, plus its parents), composited over the screen fill. Power Apps draws cards as sibling shapes, so walking up the parents alone gives false failures. Skip text over images and say how many were skipped.
9. **Triage before blaming the app:** a test that fails in the full run but passes alone is a test-side problem (left-over state, restore timing, measurement). Fix it and record it in the `TESTS.md` change log.
10. **Sign-in and tokens:** one interactive `npm run login` per profile; the app and Dataverse (browser `fetch` on the org URL after `/main.aspx`) both use that session. The profile **is a credential** (live session cookies): `.gitignore` only protects Git, so never zip, copy, email or sync (OneDrive/SharePoint) `.auth/`. Detect the Microsoft sign-in page and fail fast with "Sign-in needed… run `npm run login`"; the reporter marks such tests **Blocked**, not Fail. One profile per test user/role (`PW_PROFILE`). Don't reuse the VS Code browser or MCP sign-ins: the package must run from any terminal. A Dataverse token (`az`) may be used for test-row setup or metadata outside the package (SKILL.md Hard rule 8): never printed, saved or put in reports.

## Speed: don't spend the time on re-runs

The first Contoso Hub package took ~70 min; ~30 min of that was re-running long suites because of test bugs that a short check would have caught. Work in this order.

**Every Playwright run has a fixed cost** on top of its tests: about 1–2 min before the first test (browser profile, Dataverse ready, app open) and up to 1–3 min after (trace, close, teardown) – more on a busy environment. A one-test probe can take 4–6 min wall clock. So **batch**: run several cases in one `-g "TC-A|TC-B"` run rather than one run each, and fix all failures from one run before running again. Probes skip the trace (`TEST_TRACE=off`, set by the probe preset) and stop after 8 min. The times below are test time only.

| Step | Do | Command | Time |
|---|---|---|---|
| 1 | **Look at the page once** before writing tests: run the **discovery probe** (`specs/discover.example.ts` → `9-probe.spec.ts`, `SCREEN=<name>`) on each screen the requirement touches. A tab, sheet, dialog or a list that needs data: fill its `prepare()` (seed `TEST-` rows and return their cleanup, tap to open) and set `ROOT=<container>`; run it once per state. It prints the locators, states (disabled, checked, max length, hint), measured colours/sizes/contrast and baseline problems, and – with its SAVE block – which Dataverse table a Save button writes to. Fill its **SMOKE** list with the taps the cases will make (one step right after opening, the last row of a list, tab switches, sheets): it tries each like a first-draft test would and names the helper for every problem (covered tap point, intercepted click, wrong landing screen, a screen that navigates away by itself, slow settle), and checks deterministically whether any list scrolls under a fixed bar. It can't prove timing problems that only show under load – so specs use the load-safe patterns anyway (wait for the screen's own content; navigation taps repeated until their result shows). Write the specs from its output, not from guesses. To see **reference data** (lookup tables, hierarchies, existing records) use `specs/data.example.ts` (`QUERY=<entity set + OData options>`, read-only). | `npm run test:probe` | 1–2 min per screen or state, + the fixed cost |
| 2 | **Prove every new measurement on one screen** (contrast, scaling, clipping…) in a probe and compare it with the screenshot. Do this for both themes. Only then put it in a sweep. | `npm run test:probe` | 1 min each |
| 3 | Write the unit tests; run them; read the actual results and one screenshot (false-pass check). | `npm run test:unit` | 1 min |
| 4 | Functional tests; fix each failure with **that test alone**. Then **prove all new and changed tests in ONE run**: each must pass **3 times in a row** (`node run.mjs prove TC-F-01 TC-F-03 …` = those IDs, `--repeat-each=3`, no retries). The Excel shows "n of 3 repeats passed"; one failed repeat keeps the case Fail. Don't prove each fix separately. **Short on time?** Prove, in this order: the cases changed during triage, every case that failed or passed only on retry, then one case per spec file; list the cases not proved in the report. | `npx playwright test -g TC-F-03 --retries=0` then `node run.mjs prove …` | < 1 min each; prove ≈ 3 × the cases |
| 5 | Readability at **two** sizes first. | `npm run test:readability` | ~4 min |
| 6 | Changed only a check, threshold or the wording of a result? **Re-judge, don't re-sweep.** | `npm run test:rejudge` | < 1 min |
| 7 | **One** final run at the end, **without retries** (every case is already proved – a retry would only run real defects twice), in the background while writing `TESTS.md` / README. Handover users keep `npm test` (1 retry, for slower machines). Set `TEST_SIZES` to the sizes the plan committed to (e.g. `390x844,1280x800`); throwaway probes (`specs/9-*`) never run in a suite. | `node run.mjs final` | ~13 min |

Rules:
- **Never pass `--reporter`** (e.g. `--reporter=line`): it replaces the configured reporters, so the Excel reporter doesn't run, no actual results are saved and the false-pass check has nothing to read. The config already prints a line per test.
- **Never debug with the full suite.** Re-run only the failing test (`-g <ID> --retries=0`), then the file, then the full run once. For a failure you can't explain, open its **trace** first (`npx playwright show-trace test-results/<test>/trace.zip`: every step with the app frame, the `$batch` calls and the console), then watch it live with the package's own profile and fixtures: `HEADED=1 npx playwright test <file>:<line> --retries=0` (or `--debug`).
- **Quick syntax check:** `npx playwright test --list` compiles every spec in seconds without opening the app (the package has no `tsc`). Run it after editing specs, before any real run.
- **An interrupted run is safe to re-run.** Ctrl+C, a stopped shell or a time limit skip the teardown; the next run finds the old snapshot, restores to it instead of today's changed data, and removes the old run's `TEST-` rows (`results/baseline-pending.json`, removed after a clean restore). Anything a probe's or test's `seed()` changes on an **existing** row must be in `snapshot()` / `restore()` – a test's own `finally` is skipped when a run is stopped.
- **Single-test runs skip ~15 s** with `TEST_SKIP_PREFLIGHT=1` (the preflight checks sign-in and the app once per run; `npm run test:probe` skips it already).
- **Never keep run state only in a module variable** (a set of used days, a counter, a cached id): Playwright starts a **new worker after every failed test**, which resets module state – the next case then reuses what an earlier case already took. Derive it from the data instead (e.g. treat every existing row as taken, this run's included). In a pilot run, after one case failed, four seeded requests landed on one day and a later case rejected another case's request.
- **Retries and seeded data:** a retried test seeds again. Put the retry number in the TEST tag (`test.info().retry` → `…-<case>-r1`) or keep the created record's id, so the retry never reads the first attempt's rows (a pilot story: two retries reported a wrong status).
- **Second user / role:** `openAs('<role>')` from `lib/roles.ts` opens the app as that user in its own browser (profile `.auth/profile-<role>`, account in `app.config.json` "roles"; `npm run check` lists missing role sign-ins). Close it in `finally`.
- **Write `evidence.actual()` with measured numbers the first time** (counts, min/max, px, hex), so you never re-run just to improve the wording.
- **Store raw values in sweeps** (counts, minimum contrast, sizes), not only failures, so new checks can be judged from the cache.
- **Know the traps before the first run:**
  - Power Apps draws cards as sibling shapes, so a text's background isn't its parent's.
  - Scrolled content is outside the screen's box.
  - Notify banners are in the top page, not the app frame.
  - A worker restarts after a failure, so do restores in global teardown.
  - Selection state belongs in accessible names.
- **Estimate before you run:** if a run takes more than 5 min, everything it measures must already have passed a probe. **Any change to what a sweep measures** (a new state, a different root, a new helper) counts: run it at one size (`TEST_SIZES=390x844`) before the full run – a crash in a 12-minute run costs 12 minutes.
- Delete `specs/9-probe.spec.ts` when done (probe results titled `TC-X-…` are never written to the Excel).
