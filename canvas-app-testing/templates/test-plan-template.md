# Test plan: <Requirement title>

| | |
|---|---|
| **App** | <App name> · app ID `<app-id>` |
| **Play URL** | `https://apps.powerapps.com/play/e/<env-id>/a/<app-id>?tenantId=<tenant-id>&hidenavbar=true` |
| **Environment** | <name> (dev / test) |
| **Requirement** | <link or short title> |
| **App source** | `canvas/<app-folder>/` (if available) |
| **Probe file** | `<slug>.probes.yaml` |
| **Run in** | play / studio-preview |
| **Test data** | delete / keep |
| **Build checklist** | `build-spec.md` (when called from canvas-app-build) |
| **Status** | Draft – waiting for approval |
| **Date** | <yyyy-mm-dd> |

## 1. What is being tested
<Two or three plain sentences: what the requirement changes, for whom, and what "done" looks like.>

## 2. Acceptance criteria, rules and assumptions

| ID | Text | Source |
|---|---|---|
| AC1 | <…> | Requirement §… |
| R1 | <…must not…> | Requirement / formula `scrX.btnY.DisplayMode` |
| NFR1 | <only if stated> | |
| A1 | <assumption for the user to confirm> | — |

## 3. Test users, data and setup

| Item | Value | Created by the run? | Cleanup |
|---|---|---|---|
| Officer user | test.officer1@… (role Officer) | No | — |
| Duty | DUT-TEST-001, Sat 13 Dec 2026, officer test.officer1 | Yes (`dv_create`) | Deleted after the run |
| Theme / text size | Light + Dark; Default + Large | Changed in Settings | Restored |

## 4. Test cases

### TC-<slug>-001 · <Title>
| | |
|---|---|
| Category / tier | happy-path · T1 · automatable |
| Covers | AC1 |
| Falsifiable by | <what app behaviour would make this fail> |
| Start | Play URL · user test.officer1 · Light · Default text |
| Navigation | scrHome → button "Duties" → scrDuties |
| Test data | DUT-TEST-001 |
| Notes | <technique, design-rule section (if any), formula> |

| # | Action (locator hint) | Expected (one typed check) |
|---|---|---|
| 1 | Click button "Duties" [btnNavDuties] | heading "My Duties" is visible *(anchor)* |
| 2 | — | list "Duties" has ≥ 1 row *(population)* |
| 3 | Select the row containing "DUT-TEST-001" | heading "Duty Details" is visible |
| 4 | Click button "Swap" [btnSwap] | heading "Request Swap" is visible |
| 5 | Type "Family event" in textbox "Reason" [txtReason] | textbox "Reason" has value "Family event" |
| 6 | Click button "Submit Request" [btnSubmit] | text "Swap request sent…" is visible |
| 7 | — | Dataverse `cnt_dutyassignments` row DUT-TEST-001: status 200, Swap Status = "Pending" |

Cleanup: <…>

<!-- repeat for each case -->

### Design cases (only with a design rules file – example values from the Contoso guardrail)
| ID | Screen | Check | Expected | Themes × sizes |
|---|---|---|---|---|
| TC-<slug>-D-COL | scrSwap | button "Submit Request" fill / text | `Th.Primary` (L `#00205B` · D `#9DB5E3`) / `Th.OnPrimary` (L `#FFFFFF` · D `#0A1224`) | Light, Dark |
| TC-<slug>-D-FS | scrSwap | title / body / input font size | 26 px / 15 px / 16 px (Default); 29.25 / 16.88 / 16 (Large) | Default, Large |
| TC-<slug>-D-LARGE | scrSwap | no text clipped | 0 clipped text elements | Large |
| TC-<slug>-D-A11Y | scrSwap | icon buttons named; focus ring; targets ≥ 44 px | all pass | Light |

## 5. Coverage matrix

| Item | Cases | Covered? |
|---|---|---|
| AC1 | TC-…-001 | ✅ |
| R1 | TC-…-003 (negative), TC-…-004 (boundary) | ✅ |
| scrSwap (design) | D-COL, D-FS, D-LARGE, D-A11Y | ✅ |

## 6. Summary for approval

| Category | Cases |
|---|---|
| happy-path | n |
| negative | n |
| boundary | n |
| edge-case | n |
| security | n |
| cross-screen | n |
| regression | n |
| design (× themes / sizes) | n (n runs) |
| **Total** | **n** (T1 n · T2 n · T4 manual n) |

- **Data the run creates or changes:** <list>
- **`_TBR_` values resolved at run time:** <list>
- **Gaps:** <criteria with no case, and why>
- **Assumptions to confirm:** <A1…>
