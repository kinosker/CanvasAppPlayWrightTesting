# Contoso Hub – automated tests

Playwright tests for the **Contoso Hub** canvas app (Play mode, Contoso default / contoso).

**What we test:**
- **US-01** *Theme and text size*. Users can pick Light or Dark and Small, Medium (shown as "Default") or Large text. The choice applies on every screen, is saved and kept after a restart, and every combination stays readable at phone, tablet and desktop sizes.
- **US-02** *Suggest feedback*. From Settings › Help & Feedback, users rate the app (1–5), write a suggestion and choose whether the team may follow up. Send stays disabled until both are given; the feedback is saved with the rating, suggestion, follow-up choice, app, version and email; a thank-you appears and the form is empty next time. Checked against the Contoso design rules (`design-guardrail.md`).

| Type | Tests | What it covers |
|---|---|---|
| Unit | TC-U-01 – TC-U-10 | Settings screen: the options, selecting each one, colours and font sizes, theme and size independent |
| Functional | TC-F-01 – TC-F-04 | Theme and size on all 8 screens, saved in Dataverse, kept after restart |
| Readability | TC-R-01 – TC-R-03 | 6 combinations × 4 screen sizes × 8 screens: no cut-off text, WCAG AA contrast, 44 px touch targets |
| Unit (US-02) | TC-FB-U-01 – TC-FB-U-04 | Opening the form, the Send rule (every combination), picking each rating, the follow-up switch |
| Functional (US-02) | TC-FB-F-01 – TC-FB-F-06 | What is saved in Dataverse, ratings 1 and 5, 2,000-character limit, no duplicate while saving, empty form afterwards, leaving without sending, a failed save |
| Readability (US-02) | TC-FB-R-01 – TC-FB-R-04 | The filled form in 6 combinations × 4 sizes: fit and clipping, contrast (text and controls), tap sizes, screen-reader names and selected state |
| Design (US-02) | TC-FB-D-01 – TC-FB-D-02 | Exact Contoso token colours (Light and Dark) and font/component sizes |

**Latest result:**
<!-- LAST-RUN:START -->
Pass 29 · Fail 4 · Blocked 0 · Not run 0 (last run 2026-12-03 20:07) – details in `test-cases/Contoso-Hub-Test-Cases.xlsx`.
<!-- LAST-RUN:END -->

## Folders

| Folder | Contents |
|---|---|
| [playwright/](playwright/) | The test project. [TESTS.md](playwright/TESTS.md) explains every test and what to change when the app changes. |
| screenshots/ (not included in the skill copy) | Evidence from the last run: `unit/`, `functional/`, `design/`, `readability/<size>/` (US-01) and `readability/feedback/<size>/` (US-02). `history/<date-time>/` keeps each run's screenshots. |
| test-cases/ (not included in the skill copy) | `Contoso-Hub-Test-Cases.xlsx`: Summary + Test Cases (expected vs actual, status, screenshot links), the latest run. `history/` keeps a dated copy per run. Don't edit by hand – it's rebuilt each run (change cases in `playwright/test-cases.json`). |

## Run

First time on a new machine, or handing this to someone else: follow **[SETUP.md](SETUP.md)** (install, sign in, `npm run check`).

```bash
cd tests/contoso-hub/playwright
npm install; npx playwright install chromium   # first time
npm run login                                  # sign in once (saved in .auth/ – a live credential: never zip/share/sync it);
                                               # run it again if tests stop with "Sign-in needed"
npm run test:quick                             # unit + functional (both stories), ~7 min
npm run test:feedback                          # US-02 only, ~12 min
npm test                                       # everything incl. readability at 4 sizes, ~25 min
```

Test data: the signed-in user's theme and text size are changed during the run and restored at the end. The US-02 tests create a few feedback records (`CNT_Feedbacks`, description starting `TEST-US02-<run>-`); they are deleted at the end of the run (the FB- names are printed). Only rows with this run's ID are deleted; existing records and other testers' rows aren't touched.

## Open findings

| Test | Finding | Where |
|---|---|---|
| TC-F-02 | The page header title on My Unit, Report an Issue, Suggest Feedback and About stays 18 px at every text size (should be 15.75 / 20.25 px at Small / Large). | Library component `cmpScreenHeader` (`lblHubHeaderTitle`) has no text-scale input. Needs a change in Megan Bowen's component library, then pass `TS` from the app. |
| TC-FB-R-02 | Dark theme: the hint "Share your idea." is the Power Apps default grey `#757575` on `#151B27` = 3.74:1 (needs 4.5:1). Light passes (4.61:1). | `scrFeedback` › `txtFbIdea` (classic Text input has no hint-colour property). Options: a themed Label as the hint, or the modern Text input. |
| TC-FB-R-02 | The follow-up switch almost disappears when Off: track `#ECEEF2` on card `#FFFFFF` = 1.16:1 (Dark `#232937` on `#151B27` = 1.19:1); WCAG 1.4.11 needs 3:1. | `tglFbFollow.FalseFill = Th.DisabledBg` follows guardrail §9 – the guardrail's Off colour needs a designer decision (e.g. `FieldBorder` track or a border). |
| TC-FB-R-03 | The switch's tap area is 52 × 27 px (control 52 × 32) at every size – under the 44 px minimum (guardrail §1.7 vs its own switch spec in §9). | `tglFbFollow`; e.g. make the whole follow-up card tappable (transparent button over `conFbFollow` that toggles it). Needs a designer decision. |
| TC-FB-R-04 | Before any rating is chosen, a screen reader hears "Item 1. Selected." on Not Great; the selected face itself has no selected state. | Library component `cmpRatingScale` (`galHubRatingScale` default selection; `btnHubRatingChoice` name has no ", selected"). Library change. |
| – (question for the PO) | `CNT_AppConfig` has a per-app **feedback on/off** switch (`cnt_feedback`, see `commonTables.md`), but Contoso Hub always shows Suggest Feedback – the Settings row and `scrFeedback` don't read it. Should Suggest Feedback be hidden when feedback is Off for Contoso Hub? Not tested (not in US-02). | `scrSettings` › `conSetSuggest` (e.g. `Visible = gblConfig.cnt_feedback`). If agreed, add it as a US-02 rule and test case. |
