# Getting the app source (.pa.yaml) – read only

The tests are better with the app's source: real control and screen names, accessible names, the formulas behind each rule, and the theme / text-size values to expect. The testing skill only **reads** the source; it never edits, compiles, saves or publishes the app.

**First, check the workspace** ([project-context.md](./project-context.md)): if a `.pa.yaml` folder for the app is already there (e.g. `canvas/<app>/`), use it – after checking it isn't older than the published app (project-context.md §2). Only if there is none, or it's stale, try the options below.

Try these in order and record which one was used in the approval summary.

## 1. Canvas Authoring MCP (best)

If the `canvas-authoring` MCP tools are available:

1. The user opens the app in **Power Apps Studio** (edit mode) with **co-authoring on** (Settings › Updates › Co-authoring; new apps have it off), and keeps that Studio tab open.
2. `connect` with the environment ID and app ID from the Studio URL or the run profile's Play URL (`/e/<environment-id>/a/<app-id>`; in a Studio URL the `app-id` parameter is URL-encoded – decode it and take the last path segment). Pass `login_hint`, `tenant_id`, `auth_flow` or `force_account_select` **only** if the user asked for them or a first attempt failed.
3. `sync_canvas` into a **scratch folder** (e.g. `canvas/<app-kebab>/_sync-<date>/`, or a temp folder), never over a working copy someone is editing: `sync_canvas` overwrites matching `.pa.yaml` files. It writes `App.pa.yaml`, one `<screen>.pa.yaml` per screen and the components.
4. Read only. Don't call `compile_canvas`, don't edit the files back into the app, and don't change anything in Studio.
5. Useful read-only tools on the same connection: `list_data_sources` + `get_data_source_schema` (column types, required, **max lengths, choice values** → boundary values without a separate Dataverse call), `get_appchecker_errors` / `get_accessibility_errors` (static findings for the run's Preflight section), `list_controls` / `describe_control`.
6. **What you get is the Studio draft, not the published app.** `sync_canvas` returns the app as it is open in Studio now, including saved or unsaved changes that aren't published yet – and the tests run against the **published** app. Ask the user whether Studio has unpublished changes on the story's screens; if yes (or unknown), list "source = Studio draft" under assumptions, and let the discovery probe confirm each expected text before the specs are written.

**If `connect` fails:**

| Symptom | Do this |
|---|---|
| Tools missing / server not running | Point the user to the `configure-canvas-mcp` skill (needs the .NET 10 SDK) |
| "No coauthoring session" / app not found | Co-authoring is off, or the Studio tab was closed: open the app in Studio, turn co-authoring on, keep the tab open, retry |
| HTTP **404** | Usually the wrong account: retry with `force_account_select: true`, then `auth_flow: "browser"` (or `"devicecode"` on a machine without a browser) |
| Repeated sign-in prompts | `list_accounts`, then `remove_account` for the stale one and connect again |
| `connect` works, but `sync_canvas` says "No files returned from server" and `list_data_sources` is empty | No live Studio co-authoring session for this app right now (`connect` succeeding doesn't prove one). Ask the user to open the app in Studio with co-authoring on and retry once; otherwise use option 2 or 3 – don't keep retrying |

Otherwise move on to option 2.

If newly synced files don't appear straight away, wait a few seconds and list the folder again.

## 2. Source control

If the solution is in Git (Power Platform Git integration, or an exported and unpacked solution), use the canvas app's source folder from there. Ask the user for the path, and check it's the same version as the published app being tested.

## 3. No source: read the running app

Use a probe (`specs/9-probe.spec.ts`, from the template's `specs/discover.example.ts`) to list each screen's controls (`[data-control-name]`), roles, accessible names, states and computed colours and sizes. Then:

- take the expected values from what the design rules say, or from the user. **Never** take them from the app's current behaviour, because the test would then just confirm whatever the app does;
- mark those expected values "confirmed by <user>" in `test-cases.json` notes;
- say "no app source: control names read from the running app" in the approval summary.

## Inventory and risk scan (once per source)

```
node scripts/inventory.mjs <source folder>                      # inventory + risk scan (markdown, ~1 s)
node scripts/inventory.mjs <source folder> --json inventory.json
node scripts/inventory.mjs <source folder> --screens scrList,scrDetail      # only the story's screens (+ app-level)
node scripts/inventory.mjs <source folder> --check tests/<app>/playwright/test-cases.json
```

- **Inventory:** screens, controls (type, Text, AccessibleLabel, MaxLength), navigation edges, the tables the app writes, timers, whether `App.OnError` is set. Use it for locators, boundary values (max lengths) and the "Depends on" lines in `TESTS.md`.
- **Risk scan:** formulas that often hide defects (two or more saves in one handler – not one transaction, so a later failure leaves the earlier save in place; saves without error handling, possibly non-delegable filters, `OnChange` in galleries, search without `DelayOutput`, leaving a form unsaved, cross-screen references, no `App.OnError`, timers). Each finding on a screen the story touches becomes a proposed case ([test-design.md](./test-design.md) §3a). Heuristics: a finding is a question to check, not a defect.
- **`--check`** before approval: every control name the cases mention must exist (exit code 1 if not). Quoted button or field names that aren't literal texts are listed separately – usually built from data (e.g. `"Request access to " & ThisItem.Name`); confirm them in discovery. A case that can't be tied to real controls is written as `test.fixme('<reason>')`.
- Same idea as Microsoft's deterministic app scan (Test Engine) and the canvas performance review (power-cat-skills `analyze-canvas-performance`); this script is our own, read-only, with no dependencies.

## What to read from the source

| Look for | Used for |
|---|---|
| Screen names (`scr…`), control names (`lbl…`, `btn…`) | Locators: `[data-control-name="…"]` |
| `AccessibleLabel` / button `Text` (incl. selected-state text such as `", selected"`) | `getByRole('button', { name })` |
| `App.Formulas` / `OnStart`: theme variables, text-size factor, font scale | Expected colours and px sizes (`lib/config.ts`) |
| `OnSelect`, `DisplayMode`, `Visible` formulas | The rules behind each acceptance criterion (what enables/disables, saves, navigates) |
| `Patch` / `SubmitForm` targets | Which Dataverse table and columns to check and restore (`lib/test-data.ts`) |
| Component library instances | Parts the app can't change itself (report findings against the library) |

**Check which library version the app uses.** A repo can hold several copies of a component (old library, new library, tools folder) whose outputs mean different things. Find the copy whose inputs/outputs match the instance in the screen (e.g. `FieldLabel` + `Rating`), and read its output formula before trusting a rule. Example (Contoso Hub): `Send` is disabled while `IsBlank(cmpFbRating.Rating)`. That works only because the library in use returns **blank** before a choice; an older copy returns **0**, which would have enabled Send with no rating.

**Table and choice metadata** (column names, max lengths, choice values, lookup targets – needed for `dv.*` checks and boundary values). Read-only, in this order. The formulas use the table's **display** name (`'Leave Requests'`); find its logical and entity-set names with `npm run dv -- --tables <part of the name>` (filtering `EntityDefinitions` with `startswith` is not supported – HTTP 501). For each column a rule depends on, `npm run dv -- --metadata <table> <column>` shows its max length, date behaviour (`UserLocal` = compared with a time; `DateOnly`), auto-number format (the app names the record itself – see Hard rule 7), whether it is calculated or rollup, and its choices with their state:
0. If the Canvas Authoring MCP is connected: `get_data_source_schema` for the app's data source (what the **app** sees, incl. max lengths and choices).
1. The Dataverse MCP (`execute_dataverse_http_request` on `EntityDefinitions(LogicalName='<table>')?$expand=Attributes(...)`).
2. If the MCP server isn't available: a Dataverse access token, `az account get-access-token --resource <orgUrl> --query accessToken -o tsv`, held in a shell variable, then a `GET` with `Invoke-RestMethod` / `curl`. Handling (SKILL.md Hard rule 8): never print, echo, save or return the token; check the account with `WhoAmI` first; dev/test only. Picklist options: `…/Attributes(LogicalName='<col>')/Microsoft.Dynamics.CRM.PicklistAttributeMetadata?$expand=OptionSet`.
3. Or the test package's signed-in browser: `npm run dv -- "<query>"` (GET only; `--metadata <table> [<column>]` for columns or one column's choices; `--published` for the app's last publish time). Copy the template and run `npm run setup` + `npm run login` first – design may do that, nothing runs against the app.
Also compare the table's columns with what the app's `Patch` sets: a column the app leaves empty (e.g. `cnt_appname` while only the lookup is set) is a question for the user, not an assumption.
