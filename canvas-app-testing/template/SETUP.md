# Setting up and running these tests (handover guide)

For anyone who receives this folder. Works on Windows, macOS and Linux. About 10 minutes the first time.

## 1. What you need

| Need | Why |
|---|---|
| **Node.js 20+** | Runs Playwright (Playwright needs Node 20 or later) |
| **Python 3** (`python` on Windows, `python3` on macOS/Linux) | Writes the Excel (`openpyxl`) |
| **A Microsoft 365 account in the app's tenant** that: has the app **shared** with it · has a **Dataverse security role** that can read/write the tables the tests use · <any app-specific user records the app needs> | The tests run as this account |
| The app **published** in the environment in `playwright/app.config.json` | Tests run in Play mode (the published version) |

No API token, app registration or client secret is needed to run the tests: they use a normal browser sign-in. **That saved sign-in (`playwright/.auth/`) is itself a credential** – live session cookies for the app and Dataverse – so treat it like a password: never zip, copy, email or sync it (OneDrive/SharePoint). `.gitignore` only keeps it out of Git.

## 2. Install (once)

```bash
cd tests/<app>/playwright        # same in PowerShell, bash and zsh
npm run setup        # = npm install + Chromium + the Python package for the Excel (openpyxl)
```

## 3. Point it at your environment (only if different)

Edit `playwright/app.config.json`: `appId`, `playUrl` (Play link from Power Apps › … › Details › Web link, plus `&hidenavbar=true`), `orgUrl` (`https://<org>.crm.dynamics.com`, from ⚙ › Session details › Instance url), `environment` (label for the Excel), `environmentType` (`dev` or `test` – the tests refuse anything else) and `testUser` (the account you will sign in with – the tests refuse to run as anyone else).

- **Choosing another environment type:** the tests refuse anything but `environmentType` dev/test. To run elsewhere on purpose (e.g. read-only checks), set `TEST_ALLOW_ENV=1` for that run (PowerShell `$env:TEST_ALLOW_ENV=1` · bash `TEST_ALLOW_ENV=1 npm test`). The run prints a warning; data changes are then your responsibility. `environmentType` is what you declare – the tools don't detect it.

If the app's design changed (colours, font sizes), update `playwright/lib/config.ts`; `TESTS.md` says which test uses which value.

## 4. Sign in (once, and again when it expires)

```bash
npm run login
```

A browser window opens with two tabs: the app and Dataverse. Sign in with the test account (MFA works), wait until **both** have opened, then **close the window**. The app and Dataverse keep separate sign-ins that can expire separately: if `npm run check` fails only on Dataverse, run `npm run login` again. The sign-in is saved in `playwright/.auth/` on your machine only.

- To sign out or switch account: `npm run logout`, then `npm run login`.
- To run as a different user/role, use a separate profile, and set the same `PW_PROFILE` when running tests:
  - PowerShell: `$env:PW_PROFILE = ".auth/profile-officer"; npm run login`
  - bash / zsh: `PW_PROFILE=.auth/profile-officer npm run login`
- **Tests with a second user** (e.g. an officer approving a request) use `.auth/profile-<role>` and need the role in `app.config.json` `"roles": { "<role>": "<account>" }`; `npm run check` lists any role that isn't signed in yet.
- **Never share or commit `.auth/`**: it holds a live session.

## 5. Check everything

```bash
npm run check
```

Every line should say `OK`. Each `FAIL` line says what to do.

## 6. Run

| Command | What | Time |
|---|---|---|
| `npm run test:quick` | Unit + functional | ~4 min |
| `npm run test:readability` | Readability at 2 sizes | ~4 min |
| `npm test` | Everything, 4 sizes | ~13 min |
| `npx playwright test -g TC-U-05 --retries=0` | One test | < 1 min |

Results: `test-cases/<App-Name>-Test-Cases.xlsx` (updated each run; dated copies in `test-cases/history/`; close it in Excel before running), screenshots in `screenshots/` (each run's copies in `screenshots/history/`), the "Last run" table in `playwright/TESTS.md`. `npm run report` opens Playwright's HTML report. **Every failed test keeps a trace** (each step with the screen, the Dataverse calls and the browser console: open it from the report, or `npx playwright show-trace test-results/<test>/trace.zip`) and a screenshot; browser console errors seen during a test are listed in the Excel's Remarks column.

**Language and time zone:** the browser uses `locale` / `timeZone` from `app.config.json` (blank = this machine's), because dates and numbers in the app follow them. Tests that check dates or times expect the app users' ones; set them if this machine differs.

**Test data:** <what the tests change or create, and how it is restored – from lib/test-data.ts>

## 7. When something goes wrong

| You see | Do |
|---|---|
| `Sign-in needed … run npm run login` (tests show **Blocked**) | The saved sign-in expired: `npm run login` |
| `PREFLIGHT: Blocked: app-not-reachable …` (every test **Blocked** at once) | The app didn't open: check `playUrl` (app and environment ID), that the app is shared with the test account and published |
| `RESTORE FAILED …` at the end of a run | The test data may not be back as it was: the snapshot file named in the message (`results/`) holds the original values – put them back by hand or re-run |
| `App did not reach Home within 150 s` | Check `playUrl`, that the app is shared with the account and published; run `npm run check` |
| `Dataverse … 401/403` | The account needs a Dataverse security role |
| <app-specific data errors> | <fix> |
| A test fails after an app change | Read that test's block in `playwright/TESTS.md` ("If it fails") – it says which value or control to update |

## What not to hand over

Leave these out when copying or zipping the folder (they're in `.gitignore`): `playwright/.auth/` (your sign-in), `playwright/node_modules/`, `playwright/test-results/`, `playwright/playwright-report/`, `playwright/results/*.tmp.json`.
