# Contoso Hub – Playwright tests: what each test does

This is the reference for maintaining the tests. When the app changes and a test fails, read the test's block below: it says what is checked, where the expected values come from, and what to change. Give this file, the failing test's output and the app change to an LLM to update the test.

- **Stories:** US-01 Theme and text size · US-02 Suggest feedback (see `test-cases.json` for the full text, acceptance criteria and the rules found in the app)
- **App:** Contoso Hub (`app.config.json`), tested in **Play** mode (the published version), signed in as the user saved in `.auth/profile`
- **Single source of truth for cases:** `test-cases.json`. Test titles, the Excel and this file's IDs all come from it. Add or change a case there first, then the spec. Case IDs: `TC-U-01` (US-01) and `TC-FB-U-01` (US-02, prefix `FB`); the letter before the number is the type (U unit, F functional, R readability, D design).

## How the tests work

| Part | File | What it does |
|---|---|---|
| App/environment | `app.config.json` | App ID, Play URL, Dataverse org URL. Change these to test another environment. |
| Expected values | `lib/config.ts` | Theme colours (`tokens`, `themeOnly`), text scale (`textScale`), font sizes (`fontPx`), the screens to visit (`screens`), button names. Copied from `canvas/contoso-hub/App.pa.yaml` (`ThLight`, `ThDark`, `TS`, `Fs`). US-02: `feedback` (texts, version, limits), `fbTokens` and `fbSizes` (from `design-guardrail.md` §2, §5, §9). |
| Driving the app | `lib/app.ts` (`HubApp`) | `open()` loads Play and waits for Home; `goTo(screen)`; `setTheme()`, `setTextSize()`; `selectedOptions()`; `settle()` waits until the screen stops changing (no fixed sleeps). |
| Suggest Feedback | `lib/feedback.ts` | `openFresh()` (Settings → Suggest Feedback, form cleared), `leave()` (Back to Settings, safely), `pickFace()`, `toggleFollow()`, `selectedFaces()` / `announcedSelected()`, `interceptSave()` (hold or fail the save request), `measureFeedback()` (colours, sizes, contrast, clipping, tap sizes of the form in one pass). |
| Measuring | `lib/measure.ts` | Runs inside the app: every visible label's font size, colour, background, contrast and clipping; screen colours; canvas vs window; button sizes. `readControls()` + `judgeControls()`: buttons, HTML text, inputs (incl. hint text), toggles and every WCAG contrast of one screen in one call (generic; same values as `lib/feedback.ts` `measureFeedback`). |
| Generic interactions | `lib/interact.ts` | From the skill template: `waitStill` / `toggleSwitch`, `tapUncovered`, `commitThenTap`, `interceptDataverseWrite`, `recordDataverseWrites`, `announcedSelected`. The US-02 specs use the form-specific versions in `lib/feedback.ts`; use these for new screens. |
| Dataverse | `lib/dataverse.ts` | Web API through the signed-in browser (`fetch` on the org URL). Reads the user's `cnt_usersettings`; reads and deletes `cnt_feedbacks` test rows (`feedbackRows()`, `deleteFeedback()`). Choice values in `choice`. |
| Fixtures | `lib/fixtures.ts` | One browser for the whole run (`ctx`), the open app (`app`), Dataverse (`dv`), and `evidence` (screenshots + the "actual result" text). |
| Test data | `lib/test-data.ts` + `global-teardown.ts` | `snapshot()` reads the user's settings rows before the first test; `restore()` puts them back and **deletes the feedback rows this run created** – only rows named with this run's prefix `TEST-US02-<run>-` (`testPrefix()`), so other testers' rows are never touched (their FB- names are printed). |
| Setup check | `check.mjs` (`npm run check`) | Node, Python + openpyxl, Chromium, `app.config.json`, and that the saved sign-in opens the app and Dataverse |
| Results | `excel-reporter.ts` → `results/results.json` → `export-excel.py` | After every run: Excel (one coverage row per story criterion and rule), the "Last run" table below, and the README summary are refreshed. Running a subset keeps the other rows' last results. |

**How controls are found:** by accessible name (button text such as `Theme Dark`, `Text size Large`, `Open My Unit`, `Back`) and by Power Apps control name (`[data-control-name="lblSetTitle"]`, screen names like `scrSettings`). The selected option is in the button name: `Theme Dark, selected`. If a control is renamed in the `.pa.yaml`, update the name here.

## Test cases

### TC-U-01 Theme options are shown
- **Requirement:** AC1 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** buttons `Theme Light` and `Theme Dark` visible on Settings; exactly one button name ends with `, selected`.
- **Depends on:** `btnSetLight` / `btnSetDark` Text = `"Theme Light" & If(!gblDark, ", selected", "")` in `scrSettings.pa.yaml`.
- **If it fails:** a button was renamed, or the `, selected` suffix was removed (then use another way to read the selection, e.g. the segment's fill `Th.SegOn`).

### TC-U-02 Select Dark theme / TC-U-03 Select Light theme
- **Requirement:** AC1 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** after the tap, the selected button changes; `scrSettings` background = `tokens.Dark.Bg` `#0C111B` (Light `#F4F5F8`); `lblSetTitle` colour = `Th.Text` `#E8EBF1` (Light `#121A2B`).
- **If it fails:** compare with `ThDark` / `ThLight` in `App.pa.yaml`. If the design colours changed on purpose, update `tokens` in `lib/config.ts`.

### TC-U-04 Text size options are shown
- **Requirement:** AC2 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** `Text size Small`, `Text size Default`, `Text size Large` visible; exactly one selected. "Medium" in the story = "Default" in the app (agreed).
- **If it fails:** if the app renames Default to Medium, change `TextSize` / `textScale` keys in `lib/config.ts` and the names in `settingsOptionButtons`.

### TC-U-05 / 06 / 07 Select Small / Medium (Default) / Large text
- **Requirement:** AC2 · **Spec:** `specs/1-unit.spec.ts` (one loop)
- **Checks:** `lblSetTitle` = 26 px × scale (22.75 / 26 / 29.25); `lblSetPreview` = 15 px × scale (13.13 / 15 / 16.88).
- **Depends on:** `TS = Switch(gblTextSize, "Small", 0.875, "Large", 1.125, 1)`, `Fs.Title` 19.5 pt, `Fs.Body` 11.25 pt.
- **If it fails:** the scale or base sizes changed → update `textScale` / `fontPx`.

### TC-U-08 Changing theme keeps the text size / TC-U-09 Changing text size keeps the theme
- **Requirement:** AC4 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** U-08: Light+Large → tap Dark → background Dark, title still 29.25 px, Large still selected. U-09: Dark+Large → tap Small → title 22.75 px, background still `#0C111B`, Dark still selected.
- **If it fails:** one setting resets the other (look at the button `OnSelect` in `scrSettings.pa.yaml`).

### TC-U-10 Tapping the option that is already selected
- **Requirement:** AC1, AC2 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** selection, background and title size identical before/after tapping the selected Dark and Large again; no `Couldn't save…` / error notification (read from `[role=alert]` in the top page).

### TC-F-01 Theme applies on every screen (Light and Dark)
- **Requirement:** AC3 · **Spec:** `specs/2-functional.spec.ts`
- **Checks, per theme, on the 8 screens in `screens`:** screen background = theme `Bg`; no opaque background from the other theme's `themeOnly.backgrounds`; no text in the other theme's `themeOnly.texts`.
- **Screenshots:** `screenshots/functional/TC-F-01-<theme>-<screen>.png`.
- **If it fails:** the message names the screen and control (`data-control-name`) – usually a control or library component using a fixed colour instead of `Th.*`. A new screen → add it to `screens`.

### TC-F-02 Text size applies on every screen (Small and Large vs Default)
- **Requirement:** AC3 · **Spec:** `specs/2-functional.spec.ts`
- **Checks:** reads every visible label's font size on the 8 screens at Default, Large and Small, matches labels by control name + text, and expects Large = Default × 1.125 and Small = Default × 0.875 (±0.75 px).
- **Screenshots:** `screenshots/functional/TC-F-02-<size>-<screen>.png`.
- **If it fails:** the message lists each label that didn't scale (`control "text" default→actual px`). Either the control uses a fixed size instead of `Fs.*`, or a library component doesn't receive the text scale.

### TC-F-03 The choice is saved
- **Requirement:** AC3 · **Spec:** `specs/2-functional.spec.ts`
- **Checks:** after Light/Default → Dark → Large, the user's most recently changed `cnt_usersettings` row has `cnt_theme` = Dark (121780001) and `cnt_textsize` = Large (121780002). The actual result lists every settings row of the user.
- **Depends on:** choice values in `lib/dataverse.ts` (`choice`), the user lookup `cnt_dfusers.cnt_useremail` = signed-in user's email.
- **Note:** the test user has **two** settings rows; the app uses the first one found.

### TC-F-04 The choice is kept after restarting the app
- **Requirement:** AC3 · **Spec:** `specs/2-functional.spec.ts`
- **Checks:** Dark + Large set, app reloaded → `scrHome` background `#0C111B`, `lblHomeHi` 29.25 px, Settings shows both selected.

### TC-R-01 No cut-off text and the app fills the window / TC-R-02 Text contrast / TC-R-03 Buttons big enough to tap
- **Requirement:** AC5 · **Spec:** `specs/3-readability.spec.ts`
- **How:** one sweep visits the 8 screens for each of the 6 theme × size combinations at each of `config.readabilitySizes` (320×568, 390×844, 768×1024, 1280×800) = 192 screen visits, with a screenshot each (`screenshots/readability/<size>/<theme>-<text>-<screen>.png`). The sweep is cached for the run in `results/readability-sweep.<run>.tmp.json`.
- **R-01:** no label clipped/truncated (`…`, or text larger than its box); app canvas = window ±2 px.
- **R-02:** contrast ≥ 4.5:1, or ≥ 3:1 for large text (≥ 24 px, or ≥ 18.67 px bold). Background = the composited background behind the label (text over images isn't measured).
- **R-03:** the 4 bottom tabs and 5 Settings option buttons ≥ 44 × 44 px.
- **If it fails:** the message lists size, combination, screen and control. Open the screenshot listed in the Excel.

## US-02 Suggest feedback

All US-02 tests start from Settings with a freshly opened form (`openFresh`; the screen resets the rating, text box and switch in `scrFeedback.OnVisible`). Source: `canvas/contoso-hub/scrFeedback.pa.yaml`, the Suggest Feedback row in `scrSettings.pa.yaml`, library component `cmpRatingScale` (`galHubRatingScale`, `btnHubRatingChoice`, `conHubRatingHighlight`). Agreed with the PO (3 Dec 2026): "app name" = the App lookup (`cnt_appid` → CNT_AppConfig "Contoso Hub"), `cnt_appname` may stay empty; the switch starts On.

**Locators:** faces = buttons `Not Great` / `Okay` / `Good` / `Great` / `Love It!` (tapped on the caption with `pickFace`: at Small text the face image covers the button centre); text box = textbox `What would make the app better? (required)`; switch = role `switch` `May we follow up with you on your feedback?` (`aria-checked`); Send = `[data-control-name="btnFbSend"] button` (by control, because its name changes to "Sending…"); thanks / error = the Notify banner (`[role=alert]` in the top page).

**Timing rules (learned during the first run, all condition waits):** `leave()` commits the text box (blur + settle) before tapping Back – tapping Back while it re-renders made Playwright's retried click run `Back()` twice (to Home). `toggleFollow()` waits until the knob and track colours have stopped moving before and after a tap – a tap during the 0.3 s slide is ignored, and a colour read mid-slide is the old colour.

### TC-FB-U-01 Open Suggest Feedback from Settings
- **Requirement:** AC1 · **Spec:** `specs/4-feedback.spec.ts`
- **Checks:** Settings shows `HELP & FEEDBACK`, `Suggest Feedback`, `Ideas to make Contoso Hub better`; after the tap: header `lblHubHeaderTitle` = "Suggest Feedback", the 5 faces, list `How are you finding the app? (required)`, the text box with placeholder `Share your idea.`, the switch and Send.
- **If it fails:** a label or `AccessibleLabel` changed in `scrFeedback.pa.yaml` / `scrSettings.pa.yaml` → update `feedback` in `lib/config.ts`.

### TC-FB-U-02 Send stays disabled until a rating and a suggestion are both given
- **Requirement:** AC2, R1 · **Spec:** `specs/4-feedback.spec.ts` · decision table
- **Checks:** `btnFbSend` disabled for (a) nothing, (b) Great only, (c) text only, (d) Great + spaces/line breaks only, (f) text cleared again; enabled only for (e) Great + "TEST-US02-<run>-U02". Nothing is sent.
- **Depends on:** `btnFbSend.DisplayMode = If(locBusy || IsBlank(cmpFbRating.Rating) || IsBlank(Trim(txtFbIdea.Text)), Disabled, Edit)`. The library's `Rating` output is **blank** until a face is picked (an older library version returned 0, which would break this rule).
- **Falsifiable by:** Send enabled in any incomplete combination.

### TC-FB-U-03 Each rating 1–5 can be picked, and only one at a time
- **Requirement:** AC2 · **Spec:** `specs/4-feedback.spec.ts`
- **Checks:** after each face tap `selectedFaces()` = exactly that face; highlight fill `PrimarySoft` `#E3E8F2`, border `Primary` `#00205B`, caption `PrimaryText` `#00205B` Bold.

### TC-FB-U-04 Follow-up switch turns on and off
- **Requirement:** AC3 · **Spec:** `specs/4-feedback.spec.ts`
- **Checks:** `aria-checked` true → false → true (`tglFbFollow.Default = true`, agreed).

### TC-FB-F-01 Send saves every detail, thanks the user and returns to Settings
- **Requirement:** AC4, AC5 · **Spec:** `specs/4-feedback.spec.ts` · creates 1 row
- **Checks:** banner `Thanks for your feedback!`; `scrSettings` visible; exactly 1 `cnt_feedbacks` row with `cnt_description` "TEST-US02-<run>-F01 Make search faster", `cnt_rating` 121780003 (4), `cnt_followup` true, `cnt_appid` → "Contoso Hub", `cnt_appversion` "1.0.0", `cnt_cnt_useremail` = `testUser` (lower case), `cnt_htd` 121780001 (Contoso), `cnt_newcolumn` `FB-yymmdd-hhmmss`. The actual result also shows `cnt_appname` (empty, agreed).
- **Depends on:** the `Patch(CNT_Feedbacks, …)` in `btnFbSend.OnSelect`; `AppVersion` in App.Formulas (update `feedback.appVersion` when it changes); choice values in `choice.rating` / `choice.htd`.

### TC-FB-F-02 Lowest rating, follow-up Off and the longest suggestion
- **Requirement:** AC3, AC4, R2 · **Spec:** `specs/4-feedback.spec.ts` · boundary · creates 1 row
- **Checks:** 2,001 characters pasted → the box holds 2,000 (`MaxLength`); saved row: rating 121780000 (1), follow-up false, description = the first 2,000 characters (column max 2,000).

### TC-FB-F-03 Highest rating; no second record while saving; spaces trimmed
- **Requirement:** AC4, R3 · **Spec:** `specs/4-feedback.spec.ts` · creates 1 row
- **How:** `interceptSave(app, 'hold')` holds the Dataverse `$batch` POST that contains `POST …/cnt_feedbacks` until the test has checked the button and tapped it again.
- **Checks:** while held: button text `Sending…` and disabled; after release: thanks banner, exactly **1** save request and **1** row, rating 121780004 (5), description "TEST-US02-<run>-F03 trim me" (leading/trailing spaces removed by `Trim`).
- **If it fails with "the save request was sent" never reaching 1:** Power Apps changed how it calls Dataverse – update the URL/body match in `interceptSave`.

### TC-FB-F-04 After sending, Suggest Feedback opens with an empty form
- **Requirement:** AC5 · **Spec:** `specs/4-feedback.spec.ts` · creates 1 row
- **Checks:** after Send → Settings; reopened: no face highlighted, text "" with hint, switch On, Send disabled.

### TC-FB-F-05 Leaving without sending saves nothing and clears the form
- **Requirement:** R4 · **Spec:** `specs/4-feedback.spec.ts`
- **Checks:** anchor – the feedback table query returns ≥ 1 row; then 0 rows start "TEST-US02-<run>-F05"; the reopened form is empty.

### TC-FB-F-06 If the save fails, the user is told and keeps what they typed
- **Requirement:** AC4 (error path) · **Spec:** `specs/4-feedback.spec.ts`
- **How:** `interceptSave(app, 'fail')` aborts the save request as if offline.
- **Checks:** banner `Couldn't send your feedback. Please try again.` (no thanks banner); still on Feedback with Great and the text kept; button "Send" enabled; 0 rows. **Blocked** if no save request could be intercepted.

### TC-FB-R-01 / R-02 / R-03 Readability of the filled form
- **Requirement:** AC1–AC3 · **Spec:** `specs/5-feedback-readability.spec.ts`
- **How:** one sweep per run: for each window size (`config.readabilitySizes`) × 6 theme/text combinations, open the form, read the empty state (hint), pick Great, type 3 lines, measure, switch Off (measure + screenshot at Default), switch back On, scroll Send into view, screenshot (`screenshots/readability/feedback/<size>/<theme>-<text>-scrFeedback-filled.png`). Nothing is sent. Cached in `results/feedback-sweep.<run>.tmp.json`; `npm run test:rejudge` re-judges the last sweep.
- **R-01:** no clipped label, question text or face caption; app canvas = window ±2 px; Send fully visible after scrolling.
- **R-02:** text ≥ 4.5:1 (≥ 3:1 large) – labels, questions and their red asterisk, face captions (selected ones on `PrimarySoft`), Send, typed text and the **hint**; controls ≥ 3:1 (WCAG 1.4.11) – text box border against the field and the screen, switch track On and **Off** against the card. A disabled Send is recorded but exempt.
- **R-03:** Back, the 5 faces, Send, the text box and the switch's tap area ≥ 44 × 44 px.

### TC-FB-R-04 Screen readers get a name for every control and know which face is selected
- **Requirement:** AC2, AC3 · **Spec:** `specs/5-feedback-readability.spec.ts`
- **Checks:** every control is found by role + exact name; no unnamed button; `announcedSelected()` (list item text "Selected.", `aria-selected`, `aria-pressed`, or a name ending ", selected") = `[]` before a choice and `["Great"]` after tapping Great.

### TC-FB-D-01 Exact Contoso token colours, Light and Dark
- **Requirement:** AC2, AC3 · **Spec:** `specs/4-feedback.spec.ts` · design rules: `design-guardrail.md` §2, §9
- **Checks:** per theme, `fbTokens`: Send enabled `Primary`/`OnPrimary`, disabled `DisabledBg`/`DisabledText`; selected face `PrimarySoft` + `Primary` border, caption `PrimaryText` Bold; unselected no fill/border, caption `TextMuted`; text box `Surface`, 1 px `FieldBorder`, focused 2 px `Primary`; switch On `Primary`, Off `DisabledBg`; follow-up card `Surface` + `Border`; screen `Bg`; only `btnFbSend` filled with `Primary`.
- **If it fails:** the message names the part and the measured hex. If the design changed on purpose, update `fbTokens` (and the guardrail).

### TC-FB-D-02 Font sizes and component sizes
- **Requirement:** AC2, AC3 · **Spec:** `specs/4-feedback.spec.ts` · design rules: guardrail §5 (`Fs`), §9
- **Checks:** at Default: header 18 px Bold, questions 14 px Bold, switch title 15 px SemiBold (600), helper 12 px, face captions 12 px, Send 15 px Bold / 52 px / radius 14, text box radius 12 / 140 px (app's Figma; the guardrail's general multi-line height is 100), typed text 16 px, switch control 52 × 32. At Large: questions 15.75 px, typed text still 16 px.

## Running

```bash
cd tests/contoso-hub/playwright
npm install                     # first time only
npx playwright install chromium # first time only
npm run login                   # first time, or when the sign-in has expired
npm run test:quick              # unit + functional, US-01 and US-02, ~7 min – the everyday run
npm run test:feedback           # US-02 Suggest Feedback only (specs 4 + 5, all 4 sizes), ~12 min
npm run test:readability        # readability at 390 and 1280 only (both stories), ~6 min
npm run test:rejudge            # re-check the last readability sweeps without the app (after changing a check), <1 min
npm test                        # everything, all 4 sizes, ~25 min – before a release
npx playwright test -g TC-FB-F-03 --retries=0   # one test, while fixing it
npm run test:probe              # specs/9-probe.spec.ts: try out a new measurement on one screen
npm run report                  # Playwright's HTML report (traces, errors)
```

Run against another environment: edit `app.config.json` (or set the `TEST_PLAY_URL` / `TEST_ORG_URL` environment variables), then `npm run login`.

## Sign-in (no API token needed – the saved sign-in is the credential)

- The tests run in their own Chromium with a saved browser profile (`.auth/profile`, git-ignored). `npm run login` opens a visible window once; the test user signs in normally (MFA included). Microsoft's "stay signed in" session is then reused silently.
- **The app** opens in Play with that session.
- **Dataverse** is called with `fetch` from a page on the org URL (`/main.aspx` first, which signs in silently with the same session). No app registration, client secret or API token.
- The tests run as whoever signed in (now `admin@contoso.onmicrosoft.com`). To test as another user or role, use another profile: PowerShell `$env:PW_PROFILE='.auth/profile-officer'; npm run login` · bash/zsh `PW_PROFILE=.auth/profile-officer npm run login`.
- The VS Code browser and the MCP servers have their own sign-ins; the tests don't use them, so they run from any terminal (or a build agent).
- When the session expires (tenant policy, password change, long idle), tests stop within ~25 s with **"Sign-in needed… run `npm run login`"**, and the Excel shows them as **Blocked**, not Fail.
- **Sign out / switch account:** `npm run logout` moves the saved sign-in aside (`.auth/profile.signed-out-<time>`), then `npm run login`.
- `.auth/` holds a live session. Don't copy it outside the machine or commit it.

## Change log (test side)

| Date | Change | Why |
|---|---|---|
| 2026-12-03 | Settings restore moved from the worker fixture to `global-teardown.ts` | After a failed test, Playwright restarts the worker; its restore ran while the next test (TC-F-03) was saving, which made TC-F-03 fail once although the app was right |
| 2026-12-03 | `readTexts` background = what's painted under the text (siblings and images in paint order), on top of the screen fill | Power Apps draws cards as sibling shapes, so walking up the parents gave the page colour (false contrast failures on the announcement card, and on text below the fold) |
| 2026-12-03 | US-02 added: `specs/4-feedback.spec.ts`, `specs/5-feedback-readability.spec.ts`, `lib/feedback.ts`; `test-cases.json` holds `stories` (US-01, US-02); IDs may carry a story prefix (`TC-FB-…`); Excel shows a Story column and coverage per story criterion and rule | New user story in the same app |
| 2026-12-03 | US-02 helpers `leave()`, `toggleFollow()`, `pickFace()` | First run: Back tapped during a text-box re-render ran `Back()` twice (to Home); switch taps/reads during its slide animation were ignored or read the old colour; at Small text the face image covers the button centre. All test-side; no app change |
| 2026-12-03 | Added generic `readControls()` / `judgeControls()` (`lib/measure.ts`) and `lib/interact.ts` (from the skill template); checked against the US-02 form in both themes – same values and the same 3 contrast findings | Make the next screen's tests faster to write; no existing test changed |

## Last run

<!-- LAST-RUN:START -->
Last run: **2026-12-03 20:07** · Pass 29 · Fail 4 · Blocked 0 · Not run 0 · pass rate 88%

| Test | Status | Actual result |
|---|---|---|
| TC-U-01 Theme options are shown | Pass | Light and Dark shown; selected: Theme Light, selected |
| TC-U-02 Select Dark theme | Pass | Dark selected; background #0C111B; title #E8EBF1 |
| TC-U-03 Select Light theme | Pass | Light selected; background #F4F5F8; title #121A2B |
| TC-U-04 Text size options are shown | Pass | Small, Default (Medium) and Large shown; selected: Text size Large, selected |
| TC-U-05 Select Small text | Pass | Small selected; title 22.75 px; preview 13.125 px |
| TC-U-06 Select Medium (Default) text | Pass | Default selected; title 26 px; preview 15 px |
| TC-U-07 Select Large text | Pass | Large selected; title 29.25 px; preview 16.875 px |
| TC-U-08 Changing theme keeps the text size | Pass | Background #0C111B; title 29.25 px; selected: Theme Dark, selected, Text size Large, selected |
| TC-U-09 Changing text size keeps the theme | Pass | Title 22.75 px; background #0C111B; selected: Theme Dark, selected, Text size Small, selected |
| TC-U-10 Tapping the option that is already selected | Pass | Before {"selected":["Text size Large, selected","Theme Dark, selected"],"bg":"#0C111B","px":29.25}; after {"selected":["Text size Large, selected","Theme Dark, selected"],"bg":"#0C111B","px":29.25}; messages: none |
| TC-F-01 Theme applies on every screen (Light and Dark) | Pass | 16 screen checks: every screen used the selected theme's colours |
| TC-F-02 Text size applies on every screen (Small and Large vs Default) | Fail | Large My Unit: 1 text(s) not scaled – lblHubHeaderTitle "My Unit" 18→18 px (want 20.25) ; Large Report an Issue: 1 text(s) not scaled – lblHubHeaderTitle "Report an Issue" 18→18 px (want 20.25) ; Large Feedback: 1 text(s… |
| TC-F-03 The choice is saved | Pass | On screen: Theme Dark, selected, Text size Large, selected. CNT_UserSettings rows (newest first): e7d912a4 theme=Dark size=Large modified=2026-12-03T08:26:27Z ; e8d912a4 theme=Dark size=Large modified=2026-12-03T08:21:28Z |
| TC-F-04 The choice is kept after restarting the app | Pass | Home background #0C111B, title 29.25 px; Settings selected: Theme Dark, selected, Text size Large, selected |
| TC-R-01 No cut-off text and the app fills the window, for every combination | Pass | 192 screen checks (6 combinations × 4 sizes [320x568, 390x844, 768x1024, 1280x800] × 8 screens): no clipped text, app always fills the window |
| TC-R-02 Text contrast, for every combination | Pass | 4830 text measurements in 192 screen checks all meet WCAG AA; lowest 5.8:1 (320x568 Light/Small Requests); 0 text(s) over images not measured |
| TC-R-03 Buttons stay big enough to tap, for every combination | Pass | 504 button measurements: all at least 44×44 px |
| TC-FB-U-01 Open Suggest Feedback from Settings | Pass | Settings: HELP & FEEDBACK › Suggest Feedback ("Ideas to make Contoso Hub better"). Feedback screen: header "Suggest Feedback"; faces Not Great, Okay, Good, Great, Love It!; text box with hint "Share your idea."; follow-up sw… |
| TC-FB-U-02 Send stays disabled until a rating and a suggestion are both given (every combination) | Pass | Send – (a) nothing: disabled; (b) Great only: disabled; (c) text only: disabled; (d) Great + spaces/line breaks: disabled; (e) Great + text: enabled; (f) text cleared: disabled |
| TC-FB-U-03 Each rating 1–5 can be picked, and only one at a time | Pass | Not Great: highlighted ["Not Great"], fill #E3E8F2, border 1px #00205B, caption #00205B 700 ; Okay: highlighted ["Okay"], fill #E3E8F2, border 1px #00205B, caption #00205B 700 ; Good: highlighted ["Good"], fill #E3E8F2, … |
| TC-FB-U-04 Follow-up switch turns on and off | Pass | Switch "May we follow up with you on your feedback?": On → Off → On |
| TC-FB-F-01 Send saves every detail, thanks the user and returns to Settings | Pass | Banner "Thanks for your feedback!"; on Settings; 1 row(s): FB-261203-200131, rating 121780003, follow-up Yes, app "Contoso Hub", version 1.0.0, email admin@contoso.onmicrosoft.com, HTD 121780001, cnt_appname "" (agreed:… |
| TC-FB-F-02 Lowest rating, follow-up Off and the longest suggestion (2,000 characters) | Pass | Typed 2001 characters, the box held 2000; 1 row(s): FB-261203-200143, rating 121780000, follow-up No, description length 2000 |
| TC-FB-F-03 Highest rating; no second record while saving; spaces trimmed | Pass | While saving: label "Sending…", disabled; save requests sent: 1; rows: 1 (FB-261203-200154, rating 121780004, description "TEST-US02-1796299232979-F03 trim me") |
| TC-FB-F-04 After sending, Suggest Feedback opens with an empty form | Pass | Returned to Settings after Send (1 row saved: FB-261203-200205). Reopened form: faces highlighted [], text "", hint "Share your idea.", switch On, Send disabled |
| TC-FB-F-05 Leaving without sending saves nothing and clears the form | Pass | Back went to Settings; feedback table query works (1 row sampled); rows starting "TEST-US02-1796299232979-F05": 0; reopened form: faces [], text "", switch On, Send disabled |
| TC-FB-F-06 If the save fails, the user is told and keeps what they typed | Pass | Save request failed on purpose (1 attempt(s)). Banner: "Couldn't send your feedback. Please try again.". Still on Feedback: true; faces ["Great"]; text "TEST-US02-1796299232979-F06 offline"; button "Send" enabled; rows s… |
| TC-FB-R-01 Filled form fits and nothing is cut off, for every theme × text size and window size | Pass | 24 form checks (6 combinations × 4 sizes [320x568, 390x844, 768x1024, 1280x800]): no clipped text, app fills the window, Send reachable |
| TC-FB-R-02 Text and control contrast, for every combination | Fail | Below WCAG AA – text: Dark hint "Share your idea." 3.74:1 (#757575 on #151B27, 16 px) // controls (need 3:1): Light switch Off #ECEEF2 vs card #FFFFFF = 1.16:1 ; Dark switch Off #232937 vs card #151B27 = 1.19:1 // Light … |
| TC-FB-R-03 Everything you tap is big enough, for every combination | Fail | 12 target size(s) under 44 px: "follow-up switch" 52×27 (320x568 Small) ; "follow-up switch" 52×27 (320x568 Default) ; "follow-up switch" 52×27 (320x568 Large) ; "follow-up switch" 52×27 (390x844 Small) ; "follow-up swit… |
| TC-FB-R-04 Screen readers get a name for every control and know which face is selected | Fail | Found: button "Back", button "Not Great", button "Okay", button "Good", button "Great", button "Love It!", list "How are you finding the app? (required)", textbox "What would make the app better? (required)", switch "May… |
| TC-FB-D-01 Exact Contoso token colours, Light and Dark (design-guardrail.md §2, §9) | Pass | All token colours match. Light: Send #ECEEF2/#5F6673 → #00205B/#FFFFFF; selected #E3E8F2 + 1px #00205B, caption #00205B; text box #FFFFFF, 1px #848B99 → focused 2px #00205B; switch #00205B / #ECEEF2; card #FFFFFF + #D9DD… |
| TC-FB-D-02 Font sizes and component sizes (design-guardrail.md §5, §9) | Pass | All sizes match. Default: header 18 px/700; questions 14/14 px; switch title 15 px/600, helper 12 px; captions 12 px; Send 15 px/700, 52 px tall, radius 14; text box radius 12, 141 px tall, text 16 px; switch 52×32 (draw… |
<!-- LAST-RUN:END -->
