# <App Name> – Playwright tests: what each test does

Reference for maintaining the tests. When the app changes and a test fails, read that test's block: what is checked, where the expected values come from, what to change. Give this file, the failing output and the app change to an LLM to update the test.

- **Story:** <US-ID> <title> (full text and criteria in `test-cases.json`)
- **App:** <App Name> (`app.config.json`), tested in **Play** mode (published), signed in as the user in `.auth/profile`
- **Single source of truth for cases:** `test-cases.json`. Add or change a case there first, then the spec.

## How the tests work

| Part | File | What it does |
|---|---|---|
| App/environment | `app.config.json` | App ID, Play URL, Dataverse org URL |
| Expected values | `lib/config.ts` | Tokens, sizes, screens, button names – copied from `App.pa.yaml` |
| Driving the app | `lib/app.ts` (`CanvasApp`) | `open()`, `goTo()`, `tap()`, `settle()`, app-specific helpers |
| Measuring | `lib/measure.ts` | Texts (px, colour, background, contrast, clipping), colours, fit, button sizes |
| Dataverse | `lib/dataverse.ts` | Web API via the signed-in browser |
| Test data | `lib/test-data.ts` + `global-teardown.ts` | Snapshot before the run, restore once after it |
| Results | `excel-reporter.ts` → `export-excel.py` | Excel, the table below, README summary |

**How controls are found:** <accessible names / control names used, and how the selected state is read>

## Sign-in (no API token needed – the saved sign-in is the credential)

- Own Chromium with a saved profile (`.auth/profile`, git-ignored). `npm run login` once; the user signs in normally (MFA included).
- App and Dataverse use that session (Dataverse: `fetch` on the org URL after `/main.aspx`). No app registration or token.
- Tests run as whoever signed in. Other user/role: PowerShell `$env:PW_PROFILE='.auth/profile-<role>'; npm run login` · bash/zsh `PW_PROFILE=.auth/profile-<role> npm run login`.
- Expired session → tests stop within ~25 s with "Sign-in needed… run `npm run login`" and show as **Blocked**.
- `.auth/` holds a live session: never share or commit it.

## Test cases

### TC-U-01 <scenario>
- **Requirement:** AC1 · **Spec:** `specs/1-unit.spec.ts`
- **Checks:** <exact predicates and values>
- **Depends on:** <controls / formulas in the .pa.yaml>
- **If it fails:** <what most likely changed and what to update>

## Running

See `../SETUP.md` for first-time setup. Day to day: `npm run test:quick` · `npm test` (full) · `npx playwright test -g <ID> --retries=0` · `npm run test:rejudge` · `npm run test:probe` · `npm run check`.

## Change log (test side)

| Date | Change | Why |
|---|---|---|

## Last run

<!-- LAST-RUN:START -->
(not run yet)
<!-- LAST-RUN:END -->
