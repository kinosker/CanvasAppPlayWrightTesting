# Run report: <Requirement title>

| | |
|---|---|
| **App** | <App name> · version <x.y.z> · app ID `<app-id>` |
| **Environment** | <env name / ID> |
| **Signed in as** | <user(s)> |
| **Plan / probe file** | `test-plan-<slug>.md` · `<slug>.probes.yaml` (approved <date>) |
| **Run** | <yyyy-mm-dd hh:mm> SGT · browser tools: <VS Code built-in / Playwright MCP> |
| **Evidence** | `evidence/<yyyy-mm-dd>/` |

## 1. Summary

| Pass | Fail | Blocked | Vacuous | Deferred | Runnable | Pass rate |
|---|---|---|---|---|---|---|
| n | n | n | n | n | n | n % |

<Two or three plain sentences: is the requirement met? What's the most important problem?>

## 2. Preflight

| Check | Result |
|---|---|
| Fingerprint | Play URL …, env …, app version …, user …, theme Light, text Default |
| App frame | <how it was found> |
| Controls exposed by | roles + names: yes/partly · control-name attribute: <name or none> |
| Feature deployed | ✅ / 🚫 <reason> |
| Fixtures | ✅ all present / 🚫 missing: <list> |
| Settings baseline | theme …, text size … (restored ✅) |

## 3. Results

| Case | Title | Category | Theme / size | Verdict | Evidence |
|---|---|---|---|---|---|
| TC-…-001 | <title> | happy-path | Light / Default | ✅ Pass | `evidence/…/TC-…-001/` |
| TC-…-003 | <title> | negative | Light / Default | ❌ Fail | `…` |
| TC-…-D-COL | <title> | design | Dark / Default | ❌ Fail | `…` |

## 4. Failures

### TC-…-003 · <title>: ❌ Fail (severity High / Medium / Low)
- **Step:** <n> · **Expected:** <…> · **Actual:** <…>
- **Evidence:** `<screenshot>`, error banner "<text>", Dataverse response `<file>`
- **Likely cause:** `<screen>.pa.yaml → <control>.<property>` <…>
- **Suggested fix (via your app-editing skill):** <…>

## 5. Readability baseline and design rules (design rules only if a file was supplied)

| Item | Result | Notes |
|---|---|---|
| Colours are exact tokens (Light) | ✅ / ❌ | <non-token colours found> |
| Colours are exact tokens (Dark) | ✅ / ❌ | |
| Hover / pressed / disabled / focus / selection use tokens | ✅ / ❌ | |
| One primary action per screen; no red fill except Danger | ✅ / ❌ | |
| Inputs 16 px and 52 px tall; tap targets ≥ 44 px | ✅ / ❌ | |
| Status shown as chips with words; errors have messages | ✅ / ❌ | |
| Dark + Large text: nothing clipped or overlapping | ✅ / ❌ | |
| Contrast 4.5:1 text, 3:1 borders and focus | ✅ / ❌ | |
| Icon buttons named; focus visible | ✅ / ❌ | |
| Bottom nav / Screen header and sticky footer where required | ✅ / ❌ / n.a. | |
| Wording (§11) | ✅ / ❌ | |
| Mandatory screens and Splash routing | ✅ / ❌ / n.a. | |
| Components match §9 specs | ✅ / ❌ / not checkable | |
| Low code only | not checkable in a browser: see the app source | |

## 6. Blocked, Vacuous and Deferred

| Case | Verdict | Reason | Action to unblock | Owner |
|---|---|---|---|---|
| TC-…-006 | 🚫 Blocked: fixture-missing | user test.admin1 has no Admin role | Assign the Admin role | Environment admin |
| TC-…-D-KEYB | ⏸ Deferred (T4) | Android keyboard needs a real phone | Run on a phone and record the result | Tester |

## 7. Cleanup

| Item | Done? |
|---|---|
| Test records created by the run deleted | ✅ / ❌ <list what remains> |
| Theme / text size restored | ✅ |
| App config flags restored | ✅ / n.a. |
