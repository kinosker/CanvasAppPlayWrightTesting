# CanvasAppPlayWrightTesting

AI agent skill for testing Power Apps canvas apps **from user story to verified results**. It turns acceptance criteria into test cases for your approval, then builds and runs a reusable Playwright package with screenshots, an Excel report, readability and accessibility checks, safe test data and clear defect evidence.

Works with GitHub Copilot (Agent mode) and Claude Code, or any agent that can read files and run terminal commands.

## How it works

1. **You give a user story** with acceptance criteria.
2. **The agent designs the tests**: unit, functional and readability cases with real expected values read from the app's source and Dataverse, plus numbered questions where the story is unclear.
3. **You approve** the cases. Nothing runs before that.
4. **The agent builds and runs** a Playwright package against the published app: one sign-in in a browser window, headless runs, screenshots for every check.
5. **You get a report**: Pass / Fail / Blocked with evidence, each failure triaged as an app defect or a test problem, and the test data restored.

The package stays in your project (`tests/<app>/`), so anyone can re-run it later with `npm test`.

## What's checked

- **The story's behaviour**: happy path, negative and boundary cases, status changes, roles, failed saves (simulated server errors), double taps.
- **Readability and accessibility, always**: no clipped or overlapping text, the app fills every screen size, WCAG AA contrast, 44 px touch targets, accessible names, every theme and text size.
- **Your design system, optionally**: exact token colours, font sizes and component rules, when you supply a design rules file.

## Install

Download `canvas-app-testing.zip` and `INSTALL-GUIDE.html` from the [latest release](../../releases/latest) and follow the guide. Or copy the [`canvas-app-testing/`](./canvas-app-testing) folder into your project's skills folder:

| Agent | Put the folder in |
|---|---|
| GitHub Copilot | `.github/skills/canvas-app-testing/` |
| Claude Code | `.claude/skills/canvas-app-testing/` |

Then start a new chat and ask:

```text
Use the canvas-app-testing skill to turn this requirement into test cases for my canvas app:
<paste the user story and acceptance criteria>
```

## Requirements

- Node 20+ and Python 3
- A **published** canvas app in a **dev or test** environment, and an account that can open it
- Recommended: the app's source (`.pa.yaml`), or the Canvas Authoring MCP so the agent can read it

## Safety

- Changes data only in environments you declare as dev or test.
- Records the tests create are tagged `TEST-<story>-<run>-…` and removed afterwards; existing records it changes are snapshotted and restored, also after an interrupted run.
- Never edits, compiles or publishes your app.
- Your browser sign-in stays in `tests/<app>/playwright/.auth/` (git-ignored). Never share or commit it.

## What's in the folder

| Path | Contents |
|---|---|
| `SKILL.md` | The procedure the agent follows |
| `references/` | Test design, Playwright for canvas apps, verdicts, speed and reliability |
| `template/` | The test package copied for each app (sign-in, setup check, reporter, Excel export) |
| `examples/contoso-hub/` | A worked example: two stories, 33 cases |
| `scripts/` | App inventory and risk scan, template comparison |
| `INSTALL-GUIDE.html` | Step-by-step install and use |

Version history: [`canvas-app-testing/README.md`](./canvas-app-testing/README.md#changes).

## License

[MIT](./LICENSE)
