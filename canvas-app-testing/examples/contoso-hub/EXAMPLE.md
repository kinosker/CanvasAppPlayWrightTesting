# Worked example: Contoso Hub – two stories in one package

A package this skill produced and ran (3 Dec 2026), kept as a reference with the app, people and environment renamed (**Contoso Hub** is a fictional app; table prefix `cnt_`). **Read and copy from it; don't run it here.** It has no `node_modules`, sign-in, environment details, screenshots, results or Excel – the run's evidence is described below but not included, because it showed the real app.

It holds two stories, one of each common kind:
- **US-01 Theme and text size** – a setting that must apply on every screen (multi-screen sweep).
- **US-02 Suggest feedback** – a **form**: fill, validate, save to Dataverse, confirm, error path, readability of one screen in several states. **Start here for any form / submit / request story.**

## US-01: from requirement to results

| Step | Where to look |
|---|---|
| 1. The requirement (user story + 5 acceptance criteria) | `playwright/test-cases.json` → `stories[0]` |
| 2. The run profile that was confirmed | `playwright/app.config.json` |
| 3. The 17 approved test cases (10 unit, 4 functional, 3 readability) with real expected values | `playwright/test-cases.json` → `cases` |
| 4. Expected values taken from the app source (`App.pa.yaml`: theme tokens, `TS`, `Fs`) | `playwright/lib/config.ts` |
| 5. The test code | `playwright/specs/1-unit.spec.ts`, `2-functional.spec.ts`, `3-readability.spec.ts` |
| 6. App-specific helpers (`setTheme`, `setTextSize`) and the test-data snapshot/restore | `playwright/lib/app.ts` (bottom), `playwright/lib/test-data.ts` |
| 7. What each test checks and what to change if it fails | `playwright/TESTS.md` |
| 8. The results: 16 Pass, 1 Fail – a real defect (library header doesn't scale with text size) | `test-cases/Contoso-Hub-Test-Cases.xlsx`, `README.md` "Open findings" |
| 9. Evidence | Not included (screenshots of the real app). A run writes them to `screenshots/unit/`, `functional/`, `readability/<size>/` |
| 10. Handover guide | `SETUP.md` |

## US-02 (form): from requirement to results

| Step | Where to look |
|---|---|
| 1. Story, 5 acceptance criteria **and 4 rules found in the app** (R1 Send rule, R2 max length, R3 no duplicate while saving, R4 form clears) | `playwright/test-cases.json` → `stories[1]` |
| 2. Questions asked at approval and the answers (app name = lookup; switch starts On) | `stories[1].notes` |
| 3. 16 cases: 4 unit, 6 functional, 4 readability, 2 design; IDs with a story prefix (`TC-FB-…`) | `test-cases.json` → `cases` with `"story": "US-02"` |
| 4. Expected values: texts and limits from `scrFeedback.pa.yaml`, tokens and sizes from the design rules file, choice values from Dataverse metadata | `lib/config.ts` (`feedback`, `fbTokens`, `fbSizes`), `lib/dataverse.ts` (`choice.rating`, `choice.htd`) |
| 5. Screen helpers: open fresh, leave safely, tap a face, toggle, read selection, hold/fail the save, measure the form | `lib/feedback.ts` (form-specific) – the generic versions are now in the template's `lib/interact.ts` and `lib/measure.ts` `readControls()` |
| 6. The tests | `specs/4-feedback.spec.ts` (unit, functional, design), `specs/5-feedback-readability.spec.ts` (one-screen sweep) |
| 7. Test data: records created with this run's prefix `TEST-US02-<run>-` (`testPrefix()`), and only those deleted after | `lib/test-data.ts`, `lib/dataverse.ts` (`feedbackRows`, `deleteFeedback`) |
| 8. Results: 12 Pass, 4 Fail – real findings (Dark hint contrast 3.74:1, switch Off 1.16:1, switch tap area 52×27, "Not Great" announced as selected before a choice) | Excel, `README.md` "Open findings" |
| 9. Test-side fixes after the first run (Back twice, toggle animation, covered button) – logged, not hidden | `TESTS.md` → change log; `references/canvas-playwright.md` §6 |
| 10. Evidence | Not included. A run writes `screenshots/unit/TC-FB-*`, `functional/TC-FB-*`, `design/`, `readability/feedback/<size>/` |

**Form patterns worth copying (US-02):**
- **Every combination of a "button enabled when…" rule** in one decision-table test (`TC-FB-U-02`), including whitespace-only input.
- **Save checked by content**: exactly 1 row with each column's value, lookup by its formatted name (`TC-FB-F-01`).
- **Boundary at the column limit**: paste max+1 characters, expect max held and saved (`TC-FB-F-02`).
- **No duplicate while saving**: hold the `$batch` write, check "Sending…" + disabled, tap again, release, expect 1 write and 1 row (`TC-FB-F-03`).
- **Failed save**: abort the write, expect the error message and the form kept, 0 rows (`TC-FB-F-06`); Blocked if the write couldn't be intercepted.
- **Leave without saving** with a positive anchor before the "0 rows" check (`TC-FB-F-05`).
- **One-screen readability sweep with states** (empty → filled → switch Off), incl. hint text and non-text contrast (`5-feedback-readability.spec.ts`; template: `specs/screen-readability.example.ts`).

## Patterns worth copying (US-01)

- **Readability sweep** (`3-readability.spec.ts`): one cached sweep, three judging tests, and `rejudge` without re-sweeping.
- **Cross-screen checks** (`TC-F-01`, `TC-F-02`): measure every visible label on each screen, then compare against tokens or a baseline.
- **Dataverse check** (`TC-F-03`): `expect.poll` on the user's newest settings row, with every row listed in the actual result.
- **Restart check** (`TC-F-04`): `app.open()` again, then check the setting was kept.
- **Selection state read from accessible names:** `"Theme Dark, selected"`.

## How it differs from the template

The template (`../../template/`) is the same framework with the Contoso Hub specifics removed:
- `lib/config.ts` values;
- `setTheme` / `setTextSize`;
- `mySettings()`, `feedbackRows()` and `choice` in `lib/dataverse.ts`;
- `lib/test-data.ts`;
- `lib/feedback.ts` (form-specific; its generic parts are the template's `lib/interact.ts` and `readControls()`).

Start a new app from the **template**, and use this example to see how the parts are filled in.

**Note:** `app.config.json` holds placeholders (`<environment-id>`, `<guid>`, `<tenant-id>`, `<org>`); fill in your own app's values when you copy it.
