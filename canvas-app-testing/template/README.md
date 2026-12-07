# <App Name> – automated tests

Playwright tests for the **<App Name>** canvas app (Play mode, <environment>).

**What we test:** <one or two sentences: the story and what "works" means>

| Type | Tests | What it covers |
|---|---|---|
| Unit | TC-U-01 – … | <one rule on one screen> |
| Functional | TC-F-01 – … | <flows across screens / Dataverse> |
| Readability | TC-R-01 – … | <combinations × sizes × screens> |

**Latest result:**
<!-- LAST-RUN:START -->
(not run yet)
<!-- LAST-RUN:END -->

## Folders

| Folder | Contents |
|---|---|
| [playwright/](playwright/) | The test project. [TESTS.md](playwright/TESTS.md) explains every test and what to change when the app changes. |
| [screenshots/](screenshots/) | Evidence from the last run: `unit/`, `functional/`, `readability/<size>/`. `history/<date-time>/` keeps each run's screenshots. |
| [test-cases/](test-cases/) | `<App-Name>-Test-Cases.xlsx`: Summary + Test Cases, the latest run. `history/` keeps a dated copy per run. Rebuilt each run – don't edit by hand. |

## Run

First time on a new machine, or handing this to someone else: follow **[SETUP.md](SETUP.md)**.

```bash
cd playwright
npm run check        # setup and sign-in OK?
npm run test:quick   # unit + functional
npm test             # everything
```

## Open findings

| Test | Finding | Where |
|---|---|---|
