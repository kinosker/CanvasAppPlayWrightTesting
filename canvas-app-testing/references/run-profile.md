# Run profile: what the tests need to run, and where to find it

Ask for the run profile **at the start of every requirement**, before designing tests. Values in the current agent session (open browser tabs, MCP connections, earlier chat) are only **suggestions**: the skill may run in another environment, for another app, or for another person. Pre-fill what you know, then have the user **confirm or correct every field**.

If `tests/<app>/playwright/app.config.json` already exists, pre-fill from it and ask "same as last time?". Also pre-fill from the **project context scan** ([project-context.md](./project-context.md)): the app source folder found in the workspace (and whether it's current), and a design rules file if one exists.

## Fields

| Field | Required | Goes to | Where the user finds it | Example |
|---|---|---|---|---|
| App name | Yes | `appName`, folder `tests/<app-kebab>/`, Excel name | Power Apps › Apps | Expense Claims |
| App Play URL | Yes | `playUrl` (+ `&hidenavbar=true`) | Power Apps › Apps › … › **Details › Web link** | `https://apps.powerapps.com/play/e/<env-id>/a/<app-id>?tenantId=<tenant-id>` |
| App ID | Derived | `appId` | The GUID after `/a/` in the Play URL (check they match) | 1a2b3c4d-… |
| Environment ID / tenant ID | Derived | (inside `playUrl`) | `/e/<env-id>/` and `tenantId=` in the Play URL | Default-5e6f… |
| Dataverse org URL | Yes | `orgUrl` | Power Platform admin center › Environments › the environment › **Environment URL**; or make.powerapps.com › ⚙ › **Session details › Instance url** | `https://contoso-dev.crm.dynamics.com` |
| Environment name | Yes | `environment` (Excel label) | Power Apps environment picker | Contoso Dev – contoso.onmicrosoft.com |
| Environment type | Yes | `environmentType` | Ask. **dev** or **test**: the tests change data. This is what the user declares – the tools can't detect it. Running on another type is the user's deliberate choice with `TEST_ALLOW_ENV=1` (documented in SETUP.md). | dev |
| Test account | Yes | `testUser` | The account the tests sign in as (`npm run login`). It needs the app shared with it, a Dataverse security role, and any app-specific records (e.g. a user row the app looks up). | tester@contoso.onmicrosoft.com |
| Extra accounts per role | If the requirement has role rules | one profile each (`PW_PROFILE=.auth/profile-<role>`), listed in `SETUP.md` | Ask | officer@…, admin@… |
| App source folder | Recommended | used to read control names and expected values | A `.pa.yaml` folder, read-only: Canvas Authoring MCP (`connect` + `sync_canvas`), source control, or none (read the running app). See [app-source.md](./app-source.md). | `canvas/expense-claims/` |
| Design rules file | Optional | design-system cases (`test-design.md` §7b) | The team's design system / UI guardrail document (token colours, font scale, components, wording). Contoso apps: `design-guardrail.md`. None → baseline checks only. | `design-guardrail.md` / none |
| What is tested | Yes | `run_in` | `play` = published app (default; the package runs against it). `studio-preview` = unpublished changes, only for a quick look | play |
| Test data | Yes | `lib/test-data.ts`, `SETUP.md` | `restore` (default: snapshot and put back), `delete` (remove TEST- records the run creates), or `keep` (leave and list them) | restore |
| Language and time zone | Optional | `locale`, `timeZone` | The app users' browser language and time zone. Canvas `Text()`, dates and numbers follow the browser, so expected texts depend on them. Blank = the machine running the tests (recorded in the Excel summary) | en-GB / Europe/London |
| Package folder | Derived | — | `tests/<app-kebab>/`: if it exists, **add to it** rather than creating a new one | tests\expense-claims\ |

Machine prerequisites (Node 20+, Python 3 + openpyxl) aren't asked: `npm run check` reports them.

## How to ask

Ask once with all the fields above, pre-filled from what's known: a form tool such as `ask_user` if the agent has one (example below), otherwise **one** chat message listing each field with its suggested value, and say where each value came from ("from app.config.json", "from the open Studio tab – please confirm"). Example:

```json
{
  "message": "To run the tests I need the app and environment. I've pre-filled what I could find – please confirm or correct each value.",
  "requestedSchema": { "properties": {
    "appName":         { "type": "string", "title": "App name", "default": "<from session or app.config.json>" },
    "playUrl":         { "type": "string", "title": "App Play URL (Details › Web link)", "default": "https://apps.powerapps.com/play/e/…" },
    "orgUrl":          { "type": "string", "title": "Dataverse URL (Session details › Instance url)", "default": "https://org….crm.dynamics.com" },
    "environment":     { "type": "string", "title": "Environment name", "default": "<from session>" },
    "environmentType": { "type": "string", "title": "Environment type", "enum": ["dev", "test"], "default": "dev" },
    "testUser":        { "type": "string", "title": "Test account (UPN)", "default": "tester@…" },
    "appSource":       { "type": "string", "title": "App source folder (.pa.yaml)", "default": "canvas\\<app>\\" },
    "testData":        { "type": "string", "title": "Test data", "enum": ["restore", "delete", "keep"], "default": "restore" },
    "designRules":     { "type": "string", "title": "Design rules file (optional – leave empty for baseline checks only)", "default": "" }
  } }
}
```

If the user says production: stop. Tests that change data are not run on production. Read-only checks on production are a separate decision for the user.

## After confirming

1. Write the values to `playwright/app.config.json`, and show the run profile in the design approval summary.
2. Check that the app ID in the Play URL matches `appId` (`npm run check` does this too).
3. Before the first run: `npm run login` with the **test account**, then `npm run check`. It must show all OK. It also catches:
   - the wrong account (signed in as someone other than `testUser`);
   - a missing Dataverse role;
   - a production `environmentType`.
4. `global-setup.ts` refuses to run when `environmentType` isn't dev or test. The fixtures refuse when the signed-in account isn't `testUser`, and the reporter shows those tests as **Blocked**.
