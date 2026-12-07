# Probe file (`<slug>.probes.yaml`)

The probe file is the **machine version** of the test plan. The runner executes it instead of re-reading the plan's prose, so both must come from the same design (same case IDs, steps and expected values). Adapted from the `rapid-probe-pack/v1` format of `rapid-test-executor`, for canvas apps.

## 1. Structure

```yaml
schema: canvas-probes/v1
slug: duty-swap-request
requirement: "Officers can request a duty swap …"     # short title or file link
criteria: [AC1, AC2, R1, R2]                           # every criterion: coverage is checked against this list
app:
  name: Expense Claims
  app_id: <guid>
  environment: <environment-id>                        # dev/test only if any step writes data
  tenant_id: <tenant-id>
  # the Play URL is built by the runner from these values; never put credentials here
  source: canvas/contoso-rostering                     # optional .pa.yaml folder
run_in: play                 # play (published app) | studio-preview (unpublished, Studio session)
test_data: delete            # delete (clean up after) | keep (leave and list in the report)
checklist: build-spec.md     # optional: canvas-app-build checklist; cases may use checklist_ref
users:
  officer: { login: test.officer1@contoso.com, role: Officer }
  admin:   { login: test.admin1@contoso.com,   role: Admin }
matrix:                                                 # design cases run once per combination
  themes: [Light, Dark]
  text_sizes: [Default, Large]
tokens: <design rules file, optional>                  # e.g. design-guardrail.md (Contoso); omit for baseline checks only

preflight:                                              # runs ONCE before any case
  - id: PF-01
    describe: the app opens on the Home screen
    kind: ui.visible
    target: { role: heading, name: "Home" }
    on_fail: block-all:app-not-reachable
  - id: PF-02
    describe: the swap feature is deployed (Swap button exists on a duty)
    open: [{ click: { role: button, name: "Duties" } }]
    kind: ui.visible
    target: { role: button, name: "Swap" }
    on_fail: block-all:feature-not-deployed
  - id: PF-03
    describe: test duty DUT-TEST-001 exists
    kind: dv.count
    table: cnt_dutyassignments
    filter: "cnt_name eq 'DUT-TEST-001'"
    expect: { min: 1 }
    on_fail: block-cases:fixture-missing:[TC-swap-001, TC-swap-004]

cases:
  - id: TC-swap-003
    title: Swap is blocked for a duty less than 2 days away
    category: negative
    tier: T1
    automatable: true
    covers: [R1]
    falsifiable_by: "a build that allows the swap for a duty tomorrow: Submit Request would be enabled"
    technique: boundary value (1 day = blocked)
    user: officer
    theme: Light
    text_size: Default
    data: { duty: DUT-TEST-002, start: "tomorrow 09:00 SGT" }
    steps:
      - click:  { role: button, name: "Duties" }
      - anchor: { role: heading, name: "My Duties" }                      # rule V1
      - click:  { role: listitem, name_contains: "DUT-TEST-002" }
      - click:  { role: button, name: "Swap" }
      - anchor: { role: heading, name: "Request Swap" }
      - assert: { kind: ui.disabled, target: { role: button, name: "Submit Request", control: btnSubmit } }
      - assert: { kind: ui.text, target: { role: status }, expect: { contains: "_TBR_ at least 2 days" } }
    cleanup: []
```

## 2. Step types

| Step | Meaning |
|---|---|
| `open` | Go to a screen (by Play URL with `screen` / `id` params, or a list of clicks) |
| `click` / `fill` / `select` / `press` / `check` | One user action on a located control. `fill` takes `value:`; `select` takes `option:`. |
| `set_theme` / `set_text_size` | Change the theme or text size through the app's Settings screen (the user's way, saved by the app) |
| `anchor` | Something that must be visible first. If it fails, the case is **Blocked: anchor-failed**. |
| `population` | A set that must be non-empty (`expect: { min: 1 }`). If it's empty, the case is **Vacuous**. |
| `assert` | One typed check (§3). |
| `screenshot` | Extra evidence. Assertions take one automatically. |
| `dv_create` / `dv_delete` | Create or remove a named test record through the Dataverse Web API (setup and cleanup only, dev/test only). With `test_data: keep`, `dv_delete` cleanup steps are skipped. |
| `dv_update` | Change columns on a named fixture record (setup, or restoring configuration in cleanup). Dev/test only. Configuration (feature flags, app settings) is always restored, even with `test_data: keep`. |

## 3. Assertion kinds (typed predicates only)

| `kind` | Check | Playwright |
|---|---|---|
| `ui.visible` | Element is shown | `expect(loc).toBeVisible()` |
| `ui.absent` | Element is not shown (**needs an anchor first**) | `expect(loc).toBeHidden()` / `toHaveCount(0)` |
| `ui.count` | Number of matches | `expect(loc).toHaveCount(n)` (or `min` / `max`) |
| `ui.text` | Exact or contains text | `toHaveText` / `toContainText` |
| `ui.value` | Input value | `toHaveValue` |
| `ui.enabled` / `ui.disabled` | Control state | `toBeEnabled` / `toBeDisabled` (or `aria-disabled="true"`) |
| `ui.editable` / `ui.readonly` | Input editability | `toBeEditable` / `not.toBeEditable` |
| `ui.aria_snapshot` | Exact structure of a region (toolbars, menus, nav) | `toMatchAriaSnapshot` |
| `ui.screen` | The current screen is X | The anchor heading or screen control is visible |
| `style.color` | Computed colour equals a token | `getComputedStyle`: `property` = `background-color` \| `color` \| `border-color`, `token: Primary`, `theme: Light` |
| `style.only_tokens` | Every colour on the screen is a token value | All distinct non-transparent colours in `scope` are in the token set for the current theme (from the design rules file; Contoso: `ThLight` / `ThDark` / `ThScreen` / `Brand`); list any others |
| `style.font_size` | Computed size equals a font-scale value | `font-size` in px = size pt × 4/3 × the app's text-size factor (Contoso: `Fs` × TS) |
| `layout.not_clipped` | Text fits its box | `scrollWidth <= clientWidth` and `scrollHeight <= clientHeight` (+1 px tolerance) |
| `layout.min_size` | Tap target / input size | Bounding box ≥ 44 px (targets), height = 52 px (inputs), allowing for app scaling |
| `a11y.name` | Control has an accessible name | `getByRole(role, { name })` resolves, or `aria-label` is non-empty |
| `a11y.focus_visible` | Focus ring shows on Tab | After `Tab`, the focused element has a visible outline/border (style from the design rules if any; Contoso: 2 px `Th.Primary`) |
| `a11y.contrast` | Text or border contrast | Ratio computed from the computed colours (4.5:1 text, 3:1 borders and focus) |
| `dv.count` | Dataverse row count | `GET /api/data/v9.2/<set>?$filter=…&$count=true` |
| `dv.row` | Dataverse row values | Status 200 **and** the named column values (rule V5: status alone is never enough) |

**Not allowed:** a blind `waitForTimeout` / sleep in place of a condition (poll intervals inside a condition loop are fine), one-off `isVisible()` reads instead of auto-waiting assertions, and the words *observe / inspect / verify it works*.

## 4. Locators

Priority order (see [canvas-playwright.md](./canvas-playwright.md) §4):
1. `role` + `name` (add `exact: true` for short common words like "Save", "Open", "New")
2. `label`
3. `text` / `placeholder`
4. `control`: the `.pa.yaml` control name. How it maps to the page is found in preflight locator discovery.
5. `css`: last resort. The case gets `fragile: true` and the report says so.

Scope locators to a container (`within: { role: list, name: "Duties" }`) for galleries and repeated items. **Never** use `.first()` to settle an ambiguous match: an ambiguous locator is a design bug to fix.

## 5. How the runner judges

| Situation | Verdict |
|---|---|
| Every `assert` met | **Pass** |
| Any `assert` not met | **Fail** |
| An `anchor` not met | **Blocked: anchor-failed** |
| A `population` below `min` | **Vacuous: zero-population** |
| A preflight `block-all` fired | Every case **Blocked** with that reason. The run stops. |
| A preflight `block-cases` fired | Only the listed cases are **Blocked** |
| `automatable: false`, or a tier the current run can't do (T2 without its fixture or user, T4) | **Deferred (tier)**. Not counted in the runnable total. |

Design cases run once for each theme and text size in `matrix` (unless the case pins `theme` / `text_size`). Each combination gets its own verdict, for example `TC-swap-D-COL / Dark`.

## 6. Checks before handing over the plan
- Every `criteria` item is covered by at least one case (or listed as a gap).
- Every `ui.absent` follows an `anchor` on the same screen.
- Every count over a set follows a `population`.
- Every negative, regression and design case has `falsifiable_by`.
- No credentials, tokens or passwords are in the file.
- Test plan and probe file have the same case IDs.
- When built from `canvas-app-build`: no case re-checks layout, text, colour or size that is already a checklist item (use `checklist_ref: [D3]` instead), and `run_in` / `test_data` match the build's settings.
