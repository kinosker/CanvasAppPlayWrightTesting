# Preflight, verdicts and reporting

How a run starts, how each case is judged, and how results are reported. Adapted from `rapid-test-executor` (campaign preflight, verdict vocabulary, "deployed is not runnable"), without Azure DevOps.

## 1. Preflight: once per run, before any case

Do these once, write the results in the report's **Preflight** section, and **stop** if a blocking check fails. Don't run every case only for each one to rediscover the same environment problem.

| Step | What to do | If it fails |
|---|---|---|
| 1. Fingerprint | Record the Play URL (or, for Studio Preview, the Studio URL + "unpublished" + last compile time), environment ID, app ID, app version (from the About or Settings screen, if shown), signed-in user, theme and text size | If you can't confirm it's the intended app and environment: every case **Blocked: env-unconfirmed** |
| 2. Locator discovery | Find the app frame and how controls are exposed ([canvas-playwright.md](./canvas-playwright.md) §4) | If the app frame isn't found: **Blocked: app-not-reachable** |
| 3. Feature deployed | Run the probe file's `block-all:feature-not-deployed` checks: one cheap check that the change under test is in this version | Every case **Blocked: feature-not-deployed** (usually not published yet). Stop. |
| 4. Fixtures | Check that every named test record and test user the cases need exists | The cases that need it are **Blocked: fixture-missing** (name the record) |
| 5. Settings baseline | Note the user's current theme and text size (and any app config flags the tests will change) | Restore them at the end of the run |

**In the package**, steps 1–2 for the sign-in and the app run automatically once in `global-setup.ts`: Play must open the player frame and Dataverse must answer `WhoAmI`. If either fails, every case is reported **Blocked** with one message (sign-in expired / app-not-reachable / dataverse-not-reachable) instead of each test timing out. Also record the **static findings** for the run: `get_appchecker_errors` / `get_accessibility_errors` from the Canvas Authoring MCP when available, and the source risk scan ([test-design.md](./test-design.md) §3a) – listed in the report, not counted as case results.

**"Deployed" isn't the same as "runnable".** Before reporting *Blocked: feature-not-deployed*, check it isn't something simpler:
- the wrong user (no access to that screen);
- the wrong record (it doesn't meet the rule's conditions);
- a setting (for example an app config flag);
- a wrong name in the probe file.

Say which one you found.

## 2. Verdicts

| Verdict | Meaning | Counted as |
|---|---|---|
| **Pass** | Every assertion in the case was met | Pass |
| **Fail** | At least one assertion wasn't met (or the app showed an error banner during the case) | Fail: a defect or a design mismatch |
| **Blocked: anchor-failed** | The screen or element that must be there first never appeared | Not a pass. Usually navigation, access or data. |
| **Blocked: fixture-missing** | A named test record or user doesn't exist | Not a pass |
| **Blocked: feature-not-deployed** / **env-unconfirmed** / **app-not-reachable** | Preflight stopped the run | Not a pass |
| **Vacuous: zero-population** | The set the check was about was empty ("0 errors out of 0 rows") | **Neither pass nor fail.** Report it loudly. |
| **Deferred** (agreed, or by tier) | Can't run here by design: T4 manual (for example a real phone keyboard), T2 without its second user, or agreed at approval (e.g. needs an account that doesn't exist). In the package: `"deferred": "<reason>"` on the case | Not in the runnable total. Shown as Deferred with its reason; listed with an owner. |
| **Info** | An **informational** case agreed at approval (for example "readability as information only"): it measures and lists what it finds, and only fails if it couldn't measure. Mark it `"informational": true` in `test-cases.json`; the Excel shows a passing run as **Info** (blue) | Not in the pass rate. Its findings go in the report as information, never as defects |

**Rules:**
- **Never turn a Blocked or Vacuous result into a Pass,** and never change the expected result to match what you saw.
- A **Fail** needs evidence: a screenshot at the failing step, the actual vs expected value, and the error banner or console text if there was one.
- If the expected result itself looks wrong (the requirement or plan may be mistaken), still record **Fail** and add a question for the user. Don't decide alone.
- **Design-case verdicts** are per theme and text size (for example `D-COL / Dark = Fail`). One failing combination fails that row, not the whole case.

## 3. Pass rate

```
runnable = all case runs − Deferred
pass rate = Pass ÷ runnable
```

Always show the counts next to the rate: Pass, Fail, Blocked and Vacuous out of runnable, plus Deferred separately. A run with many Blocked or Vacuous results is **not healthy**, even if every case that ran passed.

## 4. Triage each failure

**Diagnose in this order** (fastest first), and write the diagnosis in the same shape every time: *symptom → evidence → cause → test or app → fix*.
1. **Known errors** (seconds): the sign-in page (→ Blocked, `npm run login`); "Sorry, we didn't find that app" (wrong app or environment ID → Blocked); HTTP **429** in the last network calls (Dataverse throttling: wait ~2 minutes, re-run); "… intercepts pointer events" (an overlay: `tapUncovered()`); "element is not stable" in a hidden tab; strict-mode "resolved to N elements" (fix the locator – never `.first()`); a control name that no longer exists (app regenerated or control renamed → update `lib/` and check the source is current).
2. **Re-run the one test alone** (`--retries=0`). Passes alone → a test-side cause (state left by an earlier test, restore timing, a wait). Fix the test.
3. **Open the trace** (`npx playwright show-trace <test-results/…/trace.zip>`, also linked from `npm run report`): the last action, the app frame's DOM at that moment, the last Dataverse calls (`$batch`) and their status, and the console.
4. **Console errors** (the Excel's Remarks column, from `lib/fixtures.ts`): a Power Fx or runtime error raised by the app's formulas during the case points to an **app defect** – quote it. Player noise belongs in `consoleIgnore` (`app.config.json`), never in a defect.
5. **Debug live** only if still unclear: `npx playwright test <file>:<line> --retries=0 --headed` (or `HEADED=1`), or attach a debugger at the failing line with the package's own profile and fixtures.

**Read the case's own evidence before calling a failure a test issue.** If the actual result shows the very fault the case was designed to catch (a mocked server error left a half-saved record, a limit let one character too many through), it's an **app defect**, even when the test had trouble elsewhere. Call it a test issue only when the evidence shows the test didn't reach or didn't cause the condition (a pilot comparison run: a proven half-saved request was mislabelled "test issue").

**Fixing a failing test** may change *how* it finds and waits for things (locators, waits, helpers in `lib/`). It may **never** change an expected value or remove or weaken an assertion: the verdict comes from the test run, not from the agent. If the expected value looks wrong, the case stays **Fail** and becomes a question for the user (Hard rule 2). When a helper in `lib/` drifts after a player release, fix the helper, not each spec.

For each **Fail**, give:
1. **What:** the case, step, expected value and actual value (for example "`Submit Request` background: expected `rgb(0, 32, 91)` (theme primary, Light), actual `rgb(56, 96, 178)`").
2. **Evidence:** the screenshot path, aria snapshot, error banner text and Dataverse response.
3. **Likely cause:**
   - If the `.pa.yaml` source is available, the file, control and property (for example `scrSwap.pa.yaml → btnSubmit.Fill` is a hard-coded hex, not the theme variable).
   - Otherwise, the most likely area: formula, data, role, design token or delegation.
4. **Severity:**
   - **High:** a rule isn't enforced, data is wrong or lost, or the wrong role can act.
   - **Medium:** the main flow is broken but there's a workaround, or a design-rule colour or size is wrong on a main control.
   - **Low:** wording, or a minor visual difference.
5. **Suggested fix:** applied through your app-editing skill (e.g. `edit-canvas-app`), not by this skill.

## 5. Blockers as an action list

List what's needed to unblock the run as **actions with owners**, not as a count:

| # | Action | Owner | Unblocks |
|---|---|---|---|
| 1 | Publish the app (the change is saved but not published) | App maker | All cases |
| 2 | Create duty DUT-TEST-002 starting tomorrow 09:00 for test.officer1 | Tester | TC-swap-003 |
| 3 | Assign the Admin role to test.admin1 | Environment admin | TC-swap-006 |

## 6. The run report

Use [run-report-template.md](../templates/run-report-template.md). It contains:
- the summary;
- preflight (fingerprint, locator discovery, deployed check, fixtures);
- the results table;
- failures with triage;
- the readability baseline results, and the design-rules checklist item by item (only if a design rules file was supplied);
- blockers, Vacuous and Deferred cases;
- cleanup;
- the evidence folder.

Keep it readable for a business user: plain words, the case title before the ID, and the actual vs expected values side by side.
