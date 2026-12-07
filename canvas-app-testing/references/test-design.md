# Test design: requirement → test cases

How to turn a requirement into a small, complete set of test cases that a person **and** Playwright can run. Adapted from `rapid-test-designer` (test-design method, execution readiness, automation contract) for Power Apps canvas apps.

## 1. Pull the criteria and rules out of the requirement

Number everything so coverage can be checked:

| Item | What it is | Example |
|---|---|---|
| `AC<n>` acceptance criterion | Something the app must do | "AC1: An officer can submit a swap request for one of their own future duties." |
| `R<n>` rule | Anything the app must prevent or limit: *must not, only, required, at most, cannot, read-only*, roles, limits, status changes | "R1: A swap can't be requested for a duty less than 2 days away." |
| `NFR<n>` | Stated performance, accessibility or volume needs (only if written) | "NFR1: The list loads in under 3 s for 200 duties." |
| `A<n>` assumption | Your reading of anything unclear. List them in the plan for the user to confirm. | "A1: 'Future duty' means a start date after today (SGT)." |

If the app source (`.pa.yaml`) is available, read the formulas behind each rule (`DisplayMode`, `Visible`, `OnSelect`, `Filter`, `Patch`, validation `If`s). They show the real conditions and control names, and often reveal rules the requirement doesn't state.

## 2. Triage: is there something to test?

Before designing, confirm the requirement changes something **visible or checkable** in the app (a screen, control, rule, saved record or navigation). If it's only a decision, a back-end change with no app effect, or not yet built, say so and produce a short note instead of a plan.

## 3. The 8 categories

| Category | Proves | Derive from |
|---|---|---|
| `happy-path` | The main flow works | Each AC |
| `negative` | The app **prevents** what it must | Each rule (R) |
| `boundary` | Behaviour at a limit | Numbers, lengths, dates, counts |
| `edge-case` | Awkward but legal input | Empty, maximum length, special characters, optional fields, no records, many records, offline / slow data |
| `security` | The right role can, the wrong role can't | Role or ownership statements ("only Admin", "own duties only") |
| `cross-screen` | Data and navigation hold across screens and to Dataverse | Saves, lookups, flows started by the app, Param deep links |
| `regression` | Existing behaviour still works | Anything the requirement says stays the same, plus nearby features on the same screen |
| `performance` | A stated NFR is met | Only explicit NFRs |

A plan with only happy-path cases is **incomplete**. The value is in the negative and regression cases.

**Non-UI paths:** a rule that protects data (for example "only Admin can approve") isn't proven by hiding a button. Add a security or negative case that checks the data path too: the button is hidden **and** the record can't be changed by another route the user has (another screen, a gallery edit, or a flow the app starts). If the only other route is outside the app (for example Dataverse security roles), note it in the plan as **Deferred (outside app)** with an owner.

### 3a. Cases from the source risk scan

`node scripts/inventory.mjs <app source>` lists formulas that often hide defects. For each finding **on a screen the story touches**, propose one case at approval (the user may decline it; say so in "not covered"). Quote the formula (≤ 120 characters) as the reason.

| Finding | Proposed case | Helper |
|---|---|---|
| `multi-write-not-atomic` (High) | Make the **last** write fail (500): the user sees an error, and the earlier write is **not** left saved – read every table back. Power Apps has no transaction; a handler with two Patches inside one IfError leaves a half-saved record (a pilot app had this in submit, approve and withdraw) | `interceptDataverseWrite(…, 'error500', 'PATCH')` on the last table |
| `save-without-error-handling` / `submitform-without-onfailure` (High) | Make the save fail: the user sees an error, the entered values stay, nothing is half-saved (read Dataverse back) | `interceptDataverseWrite(…, 'fail' / 'error500')` |
| `possibly-non-delegable` (Medium) | More rows than the row limit: the right rows are still found (seed > 2,000 rows only in dev, or mock the read) | `mockDataverseRead({ rows: fn })`, labelled "mocked" |
| `onchange-in-gallery` (Medium) | Change one row (and scroll): OnChange runs once, for that row only | `recordDataverseWrites()` |
| `search-without-delayoutput` (Low) | Type a term key by key: the list ends with the right rows | `replaceText()` |
| `leave-without-saving` (Low) | Type, then leave: a confirmation is shown – or the story says losing the input is fine (ask) | `commitThenTap()` |
| `cross-screen-reference` (Low) | Open the screen in a fresh app without visiting the other screen: the value is still right | `app.open()` |
| `no-app-onerror` (Low) | A forced failure shows a friendly message (and is logged if the app logs errors) | `mockDataverseRead({ status: 500 })` |
| `time-driven` (Info) | Follow canvas-playwright.md §6 "Time-driven behaviour" for any case on those screens | — |

Mocked cases prove the app's **handling**; they never replace a case against real data for the same rule.

## 4. Choosing values (standard techniques)

| Technique | Use when | Cases |
|---|---|---|
| Equivalence classes | A field has groups of values that behave the same | One value per valid group, plus one per invalid group |
| Boundary values | A limit (number, length, date, count) | At, just below and just above (for example 2 days: 1 day blocked, 2 days allowed, 3 days allowed) |
| Decision table | The outcome depends on **several conditions together** | One case per meaningful combination. The valuable negatives are the combinations. |
| State transition | A record has statuses (Draft → Pending → Approved / Rejected) | Each allowed move, plus the key forbidden ones (for example Approved → Pending) |

Write the technique in the case's **Notes** when it explains why these values were chosen.

## 5. Rules that stop false passes (from the automation contract)

1. **Positive anchor before absence.** Before "X is not shown", check that something that must be on that screen **is** shown (the screen title, for example). If the anchor fails, the case is **Blocked**, not Pass.
2. **Declare the population for counts.** "0 overdue rows" only means something if the list has rows. Check the population (rows ≥ 1) first; an empty population is **Vacuous**.
3. **Exact lists for menus and toolbars.** For "the screen has exactly these buttons", compare the full list (aria snapshot) rather than checking each missing one, so an unexpected extra button is caught.
4. **Say what would make it fail** (`falsifiable_by`) for every negative and regression case. If nothing could, don't write the case.
5. **Missing test data is Blocked.** Name the record. If it doesn't exist, the case is Blocked, never skipped.
6. **Data checks check content, not just success.** After a save, check the record's **values** in Dataverse, not just that a success message appeared. A notify banner or label can say "Saved" while the write failed or saved other values: read the record back (by the `TEST-` name the test typed) and compare every field the case set.
7. **Empty and error states: the right message AND none of the wrong ones.** An area often has several messages (no data at all, no search match, no items in a filter, error). For each state, assert the expected message **and** that the area's other messages are absent (the expected one is the anchor). Contoso US-07: a search with no match correctly showed "No apps match …" but also "No enterprise apps yet. Stay tuned!" – a test that only looked for the right message passed. Also look at one screenshot per empty state before reporting.
8. **Never check a text through a locator that already matches it.** `getByText('Saved')` followed by `toHaveText('Saved')` can't fail: if the text were different, the locator would find nothing and the case would time out as a locator problem, not report the wrong text. Find the control by its name (`[data-control-name="lblStatus"]`, a role + accessible name) and assert its text. Canvas labels often have no role, so this trap is common.
9. **No "if visible, check it, otherwise log" branches.** A part that may be missing is either a **precondition** (missing → Blocked, with the reason) or an **assertion** (missing → Fail). A branch that logs and carries on passes whatever happens (Microsoft's own canvas sample test does this).
10. **Ground every name.** Screen names, control names, choice values and texts come from the `.pa.yaml` inventory or discovery ([app-source.md](./app-source.md) "Inventory"). A case whose controls can't be found there is written as `test.fixme('<reason>')` and shown at approval as a question, never guessed.

## 6. Case format (execution-ready)

```
ID:             TC-<slug>-<NNN>
Title:          <what it proves, as an action>
Category:       happy-path | negative | boundary | edge-case | security | cross-screen | regression | performance | design
Tier:           T1 (runs now in the browser) | T2 (needs a fixture or second user) | T4 (manual only, e.g. real phone keyboard)
Automatable:    true | false
Covers:         AC1, R2
Falsifiable by: <the app behaviour that would make this case fail>   (required for negative / regression / design)
Start:          Play URL + user/role + theme (Light/Dark) + text size
Navigation:     scrHome → button "Duties" → scrDuties → select row "Sat 13 Dec"
Test data:      named records and values (for example duty DUT-TEST-001, Sat 13 Dec 2026, officer test.officer1)
Steps:          action (locator hint) → one typed check
Cleanup:        what to delete or reset afterwards
Notes:          technique, design-rule section (if any), source formula
```

**Execution-ready rules:**
1. **Start point named:** the Play URL, the user or role, the theme and the text size.
2. **Navigation is explicit,** screen by screen, using visible labels (plus the control name if the source is known).
3. **Every step is one action and one check.** If a step only checks, write the action as `—`.
4. **Locator hints use role and visible name:** `button "Submit Request"`, `textbox "Reason"`, `combobox "Duty type"`, `list "Duties"`. The `.pa.yaml` control name goes in brackets as a fallback: `button "Submit Request" [btnSubmit]`.
5. **Named test data, never "any record".** If a value can only be found during the run, say how ("the first row whose Status is Pending"). With `test_data: keep` (or rows a crashed run left behind), records from **earlier runs** are still there: any rule that compares records (overlaps, duplicates, limits, counts, "latest") must pick its own free slot per run – e.g. each case uses a date nobody else's `TEST-` row uses, found at run time – and never assume an empty starting state (a pilot comparison run: kept requests from one case blocked the next with an overlap). Kept rows also make lists grow run after run (slower list cases, the newest row at the bottom); seed far-apart days, and empty-state cases first set this package's own kept rows aside (e.g. withdraw them – they're the tests' own records) and are Blocked only by real data. **Seeding a record in a non-default state** (Rejected, Approved…) must set what that state requires: read the columns' `RequiredLevel` and the table's business rules first (pilot: a Rejected request needs a rejection reason).
6. **Give the target value:** exact text, count, colour hex, size in px, or enabled/disabled.
7. **Self-contained:** list every precondition. Never rely on a previous case.
8. **Prefer a state check** when it proves the same rule. "The Approve button is disabled" is better than "click Approve and nothing happens", unless the click behaviour itself is what's being tested.
9. **Unknown at design time:** write `_TBR_` with a short note – only for a detail that **doesn't decide pass or fail** and can be read from the app (for example the exact wording of an error whose meaning is fixed). The run resolves it and records the value used. A value that depends on an **open question** to the user (which number is right, should it be refused) is never `_TBR_` – the run would take it from the app, a false pass. Ask it as a numbered question; until it is answered the case is `"deferred": "waiting for Q<n>"`.

**Weak vs specific expected results:**

| Weak (reject) | Specific (accept) |
|---|---|
| Check the form validates | Text "Reason is required" is visible and button "Submit Request" is disabled |
| Make sure the list filters | List "Duties" shows exactly 3 rows, all with Status "Pending" |
| Colours look right | Button "Submit Request" background = `Th.Primary` (Light `#00205B`, Dark `#9DB5E3`) |
| Save works | Toast "Swap request sent…" is visible, **and** Dataverse row DUT-TEST-001 has Swap Status = "Pending" |

## 7. Readability, accessibility and design checks

### 7a. Baseline (always, any canvas app)

For every screen the requirement creates or changes. These need no design system: the expected values are fixed standards. Run them in every theme and text size the app supports (if it has none, just the default).

**What the plan commits to** (the full matrix of themes × text sizes × 4 window sizes × states grows fast – 120 sweeps for a 5-state screen with 2 themes and 3 text sizes): by default, every state at **390×844 and 1280×800** in each theme at the default text size, plus the **largest** text size at the **smallest** window (where clipping shows first). Name the sizes and combinations in the approval summary; run all four sizes and every combination only when the user asks. The run sets `TEST_SIZES` to what the plan committed to.

| ID suffix | Check | How |
|---|---|---|
| `R-FIT` | The app fills the window at each supported size (e.g. 320×568, 390×844, 768×1024, 1280×800) and nothing is cut off | `.app-canvas` = window ±2 px; no label whose text overflows its box or ends in `…` (`lib/measure.ts` `readTexts().clipped`). Also HTML text (`HtmlViewer`: `scrollHeight > clientHeight`) and button captions, which `readTexts` doesn't cover |
| `R-CONTRAST` | Text contrast ≥ 4.5:1, or ≥ 3:1 for large text (≥ 24 px, or ≥ 18.67 px bold), WCAG 2.1 AA. Include **placeholder / hint text** (`getComputedStyle(input, '::placeholder').color` – classic Text inputs use a fixed grey that fails on dark surfaces). Disabled controls are exempt: record, don't fail | Colour vs. the background actually painted under the text (`readTexts().contrast`, which handles sibling shapes and the screen fill) |
| `R-NONTEXT` | Control boundaries ≥ 3:1 against what's next to them (WCAG 1.4.11): input borders (vs the field and vs the screen), toggle tracks in **both** On and Off states, checkboxes, selected-state indicators | Read the border / track colour and the adjacent background; measure the Off state too (it's often a near-white track on a white card) |
| `R-TARGET` | Tap targets ≥ 44 × 44 px (navigation, primary actions, option buttons, **toggles**, inputs) | `readTargets()` for buttons; the `role=switch` element's box for toggles (the classic Toggle draws 27 px tall inside its control box) |
| `R-NAME` | Every control has an accessible name, **and selection state is announced**: an option picker (gallery of tiles, faces, segments) says which item is selected, and says nothing is selected before a choice | `getByRole(role, { name })` finds each control; no unnamed buttons in the tab order; selection via `", selected"` in the name, `aria-pressed`, `aria-selected`, or the gallery's "Selected." text (galleries announce item 1 as selected by default – a common defect) |
| `R-AXE` | No **critical or serious** axe-core (WCAG 2.1 A/AA) finding on an **app** control: names, roles, ARIA, keyboard access to scrolling regions | `lib/a11y.ts` `axeScan()` scoped to the app frame, once per theme/state at the first size; findings in Power Apps' own markup (owner `PLAYER`) and moderate/minor ones are listed, not failed. Disabling a rule needs a reason and a work item (`AXE_DISABLED`). Measured cost: ~1–5 s per screen; Contoso Hub (8 screens) had 2 findings, both app-owned |
| `R-SCROLL` | Only the screen (or one intended list) scrolls; no gallery scrolling inside itself by accident | Gallery content size vs. its box |
| `R-LAYOUT` | No two texts drawn over each other, nothing reaching past the app's right edge, and the screen's **main actions** are found, fully on screen after scrolling to them, and not covered | `readLayout()` (`lib/measure.ts`), at every size; gallery rows and sideways-scrolling rows are skipped (off-screen on purpose). A covering control is listed, not failed (a tap may still work: `tapUncovered()`). Checked on Contoso Hub: 0 false alarms on 16 screen × size checks, and it caught injected faults |
| `R-STATE` (if the app has themes / text sizes) | Every visible text follows the selected theme and text size on every screen | Per screen: background = theme background; label font sizes scale by the text-size factor vs. default (see the worked example TC-F-01 / TC-F-02) |
| `R-HICONTRAST` (optional) | In Windows high-contrast mode, controls keep visible borders and text (fills set by theme variables can disappear) | `page.emulateMedia({ forcedColors: 'active' })`, then a screenshot per screen; judged by eye or by `readControls()` border contrast. Only when the users need it |

Take the expected theme colours and text-size factor from the app source (`App.Formulas` / theme variables) when there's no design rules file.

**Same checks, Microsoft's names.** The canvas build plugin (microsoft/power-platform-skills, `QAChecks.md`) checks `.pa.yaml` before publishing; these tests check the running app. Quote both IDs in findings so the app-editing skill knows which rule to fix:

| Our check | QACHK ID(s) |
|---|---|
| `R-FIT` | `QACHK-TEXT-CONTENT-FIT`, `QACHK-ACTION-LABEL-FIT`, `QACHK-ROOT-CONTAINMENT`, `QACHK-ROOT-NOT-SCROLLABLE` |
| `R-CONTRAST` | `QACHK-LOW-CONTRAST-TEXT`, `QACHK-VARIANT-SURFACE-CONTRAST` |
| `R-NAME`, `R-AXE` | `QACHK-ACCESSIBLE-LABEL-MISSING` |
| `R-SCROLL` | `QACHK-SCROLL-TRAP`, `QACHK-HIDDEN-BOUNDED-LIST`, `QACHK-GALLERY-ROW-FITS-CONTENT` |
| `R-LAYOUT` | `QACHK-MANUAL-BOUNDS`, `QACHK-HORIZONTAL-BUDGET`, `QACHK-PRIMARY-ACTION-REACHABILITY` |
| Save read back (§5 rule 6) | `QACHK-MUTATION-OUTCOME` |
| Time-driven cases (risk scan `time-driven`) | `QACHK-TIMER-LIFECYCLE` |
| `R-TARGET`, `R-NONTEXT`, `R-STATE` | – (WCAG 2.5.5 / 1.4.11; theme rules) |

### 7b. Design-system cases (optional, only with a design rules file)

If the user supplied a **design rules file** (a design system or UI guardrail: token colours, font scale, component specs, wording rules), add design cases (category `design`) for every changed screen. Read the values from that file at design time and write them into the expected results (exact hex, px).

The file is the **independent** source: expected values taken only from the app's own source prove the app is consistent with itself, not that it matches the design system. Without a file, skip 7b and say "design-system checks not included" in the approval summary.

Typical cases (adapt the IDs and values to the file):

| ID suffix | Check | How (see [canvas-playwright.md](./canvas-playwright.md) §8) |
|---|---|---|
| `D-COL-<theme>` | Surfaces, text, primary button, chips and inputs use the exact token colours in each theme; only token colours appear | Computed `background-color`, `color`, `border-color` = token hex |
| `D-STATE` | Disabled, selected and focused states use their tokens | Disable / select / focus, then read colours |
| `D-FS` | Text uses the font scale (title, heading, body, caption…; input size) | Computed `font-size` in px |
| `D-A11Y` | Focus ring style, input height and other component specs from the file | Element sizes and styles |
| `D-PRIMARY` | One primary action per screen; accent colours not used as button fills (if the file says so) | Count filled buttons by colour |
| `D-TEXT` | Wording rules (capitalisation, date format…) | Text checks on buttons, titles, messages, dates |
| `D-SCREENS` | Mandatory screens or start-up routing the file requires | Screen exists / routing with test config rows |

**Example: Contoso apps** use `design-guardrail.md`:
- **Tokens and sizes:** `Th` / `ThScreen` / `Brand` colours; `Fs` sizes (title 26 px, H 18, body 15, small 13, caption 12, input 16 at every text size; px = pt × 4/3 × TS); a 2 px `Primary` focus ring; 52 px inputs.
- **Mandatory screens:** Maintenance, Update Required and Coming Soon, using `ThScreen` in both themes (guardrail §10).
- **Splash routing:** Maintenance → Update Required (version compared as a number) → Coming Soon → Home. Needs `CNT_AppConfig` test rows; restore them afterwards.
- **Settings:** a Theme or Text Size change applies instantly and is still applied after reopening the app (saved in `CNT_UserSetting`).

Mark anything that can't be checked in a desktop browser (for example a phone keyboard covering fields) as **T4 manual**.
### 7c. Screens that show AI-generated output (AI Builder, prompts, Copilot)

The text changes every run, so an exact expected text would make the case flaky – and Hard rule 5 still needs a checkable predicate. Use only predicates that hold for **every** correct answer:
- **structure:** not blank, no error banner, the expected fields are filled, length ≤ N characters;
- **allowed values:** a category or label is one of a named set; a number is within a range; a date is in a window;
- **grounding:** values that must come from the input or the data are present (the request's ID, the user's name);
- **repeat:** run the case N times (`--repeat-each=N`, N from the risk: 3 by default) and require **all** to pass;
- **one invalid input:** empty or nonsense input gives the app's own "can't answer" message, not a made-up answer.
Never judge the wording itself; if the story asks for tone or quality, that's a human review case (**Deferred: manual**).

## 8. Coverage rule (the quality gate)

The plan passes only when:
- every AC has at least one covering case;
- every rule has at least one **negative** case;
- every changed screen has the baseline checks (§7a), and the design-system cases when a design rules file was supplied (§7b);
- no expected result is vague (§6), and no test data is a placeholder (only `_TBR_` with a note).

Show the coverage matrix (rows = AC, R, NFR and screens; columns = case IDs) in the plan. A gap doesn't stop you writing the plan, but it must be listed under **Gaps** for the user to decide.

**A rule the UI can't break.** When the input that would break a rule can't be produced through the app (a required date that always has a default and can't be cleared, a choice list without the invalid value), there's no case for it: list it under "not covered" with the reason, and – if the story asks for a message the user can never see – as a mismatch between the story and the app. Never force it through the API and call it a UI test.

## 9. How many cases?

Use the **smallest set that meets §8**. Combine checks into one case only when they share the same start and flow and one failing wouldn't hide the others (run them as soft checks). Split them when an early failure would stop the later checks being observed.
