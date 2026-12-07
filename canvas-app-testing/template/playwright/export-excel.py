"""Builds test-cases/<App-Name>-Test-Cases.xlsx from test-cases.json + results/results.json,
and refreshes the 'Last run' tables in playwright/TESTS.md and README.md.
Runs automatically after every `npx playwright test` (excel-reporter.ts); run by hand with `npm run excel`."""
import json
import os
import re
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
CASES = json.loads((HERE / 'test-cases.json').read_text(encoding='utf-8'))
# One or more user stories. Older packages have a single "story"; cases without "story" belong to the first one.
STORIES = CASES.get('stories') or [CASES['story']]
STORY_OF = lambda c: c.get('story', STORIES[0]['id'])
RESULTS_FILE = HERE / 'results' / 'results.json'
RESULTS = json.loads(RESULTS_FILE.read_text(encoding='utf-8')) if RESULTS_FILE.exists() else {'lastRun': {}, 'cases': {}}
APP = json.loads((HERE / 'app.config.json').read_text(encoding='utf-8'))
XLSX = ROOT / 'test-cases' / f"{APP['appName'].replace(' ', '-')}-Test-Cases.xlsx"

NAVY, WHITE = '00205B', 'FFFFFF'   # header colours – change to the app's brand if wanted
STATUS_STYLE = {  # status colours (background, text)
    'Pass': ('E2F2E7', '1B6437'), 'Fail': ('FBE4E7', 'A50D26'),
    'Blocked': ('FFF1D6', '7A4E00'), 'Not run': ('ECEEF2', '5F6673'),
    'Info': ('E3EEF9', '1F4E79'),   # a passing case marked "informational": true in test-cases.json (not in the pass rate)
    'Deferred': ('F3EAF7', '5B2C6F'),   # a case with "deferred": "<reason>" in test-cases.json – agreed not to run here (not in the pass rate)
}
thin = Side(style='thin', color='D5D9E0')
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
WRAP = Alignment(wrap_text=True, vertical='top')


def local(ts: str) -> str:
    if not ts:
        return ''
    return datetime.fromisoformat(ts.replace('Z', '+00:00')).astimezone().strftime('%Y-%m-%d %H:%M')


def result(cid: str) -> dict:
    r = RESULTS['cases'].get(cid, {'status': 'Not run', 'actual': '', 'screenshots': [], 'lastRun': '', 'remarks': ''})
    case = next((c for c in CASES['cases'] if c['id'] == cid), {})
    if case.get('deferred'):   # agreed at approval not to run it here: never Pass / Fail / Not run
        return {**r, 'status': 'Deferred', 'actual': f"Deferred – {case['deferred']}"}
    return {**r, 'status': 'Info'} if case.get('informational') and r['status'] == 'Pass' else r


def totals() -> dict:
    t = {k: 0 for k in STATUS_STYLE}
    for c in CASES['cases']:
        t[result(c['id'])['status']] = t.get(result(c['id'])['status'], 0) + 1
    runnable = t['Pass'] + t['Fail']
    t['rate'] = f"{round(100 * t['Pass'] / runnable)}%" if runnable else '–'
    return t


def header(ws, row, values):
    for i, v in enumerate(values, 1):
        c = ws.cell(row=row, column=i, value=v)
        c.font = Font(bold=True, color=WHITE)
        c.fill = PatternFill('solid', fgColor=NAVY)
        c.alignment = Alignment(wrap_text=True, vertical='center')
        c.border = BORDER


def status_cell(cell, status):
    bg, fg = STATUS_STYLE.get(status, STATUS_STYLE['Not run'])
    cell.fill = PatternFill('solid', fgColor=bg)
    cell.font = Font(bold=True, color=fg)


def build_excel(out: Path, shot_root: Path | None = None):
    wb = Workbook()
    last, t = RESULTS.get('lastRun', {}), totals()

    # ---- Summary
    ws = wb.active
    ws.title = 'Summary'
    ws['A1'] = f"{APP['appName']} – Test Summary"
    ws['A1'].font = Font(bold=True, size=16, color=NAVY)
    rows = [
        ('User stories', '\n'.join(f"{s['id']} {s['title']}" for s in STORIES)),
        *[(f"{s['id']}", s['text'] + (f"\nNotes: {s['notes']}" if s.get('notes') else '')) for s in STORIES],
        ('App', f"{APP['appName']} ({APP['appId']})"),
        ('Environment', APP['environment']),
        ('App last published', local(last.get('lastPublished', ''))),
        ('Run by', f"Playwright (signed in as {last.get('user', '?')})"),
        ('Last run', local(last.get('finished', ''))),
        ('Total cases', len(CASES['cases'])),
        ('Pass', t['Pass']), ('Fail', t['Fail']), ('Blocked', t['Blocked']), ('Not run', t['Not run']),
        *([('Info', t['Info'])] if t['Info'] else []),
        *([('Deferred', t['Deferred'])] if t['Deferred'] else []),
        ('Pass rate (Pass ÷ Pass+Fail)', t['rate']),
    ]
    for i, (k, v) in enumerate(rows, 3):
        ws.cell(row=i, column=1, value=k).font = Font(bold=True)
        c = ws.cell(row=i, column=2, value=v)
        c.alignment = WRAP
        if k in STATUS_STYLE:
            status_cell(c, k)
    r = len(rows) + 5
    ws.cell(row=r - 1, column=1, value='Acceptance criteria and rules coverage').font = Font(bold=True, size=12, color=NAVY)
    header(ws, r, ['Criterion', 'Description', 'Test cases', 'Result'])
    i = r
    for story in STORIES:
        for ac, text in story['criteria'].items():
            i += 1
            ids = [c['id'] for c in CASES['cases'] if STORY_OF(c) == story['id'] and ac in [x.strip() for x in c['req'].split(',')]]
            sts = ['Pass' if result(x)['status'] == 'Info' else result(x)['status'] for x in ids]
            overall = 'Fail' if 'Fail' in sts else 'Blocked' if 'Blocked' in sts else 'Not run' if 'Not run' in sts or not sts else 'Deferred' if all(s == 'Deferred' for s in sts) else 'Pass'
            label = f"{story['id']} {ac}" if len(STORIES) > 1 else ac
            for j, v in enumerate([label, text, ', '.join(ids), overall], 1):
                c = ws.cell(row=i, column=j, value=v)
                c.alignment, c.border = WRAP, BORDER
            status_cell(ws.cell(row=i, column=4), overall)
    for col, w in zip('ABCD', (30, 70, 40, 12)):
        ws.column_dimensions[col].width = w

    # ---- Test Cases
    ws = wb.create_sheet('Test Cases')
    cols = [('Test ID', 12), ('Story', 8), ('Type', 12), ('Screen', 18), ('Requirement', 12), ('Scenario', 32),
            ('Pre-conditions / Test data', 30), ('Steps', 42), ('Expected Result', 45), ('Actual Result', 55),
            ('Status', 10), ('Screenshot', 30), ('Playwright test', 34), ('Priority', 9), ('Last Run', 16), ('Remarks', 30)]
    header(ws, 1, [c for c, _ in cols])
    for i, (_, w) in enumerate(cols, 1):
        ws.column_dimensions[get_column_letter(i)].width = w
    xdir = out.parent
    for r, c in enumerate(CASES['cases'], 2):
        res = result(c['id'])
        shots = res.get('screenshots', [])
        steps = '\n'.join(f'{n}. {s}' for n, s in enumerate(c['steps'], 1))
        remarks = '; '.join(x for x in [res.get('remarks', ''), res.get('error', '') if res['status'] == 'Fail' else ''] if x)
        values = [c['id'], STORY_OF(c), c['type'], c['screen'], c['req'], c['scenario'], c['preconditions'], steps, c['expected'],
                  res.get('actual', ''), res['status'], '', f"{c['spec']} › {c['id']}", c['priority'], local(res.get('lastRun', '')), remarks]
        for j, v in enumerate(values, 1):
            cell = ws.cell(row=r, column=j, value=v)
            cell.alignment, cell.border = WRAP, BORDER
        status_cell(ws.cell(row=r, column=11), res['status'])
        if shots:
            first = ROOT / shots[0]
            if shot_root is not None:   # history copy: link to this run's archived image when there is one
                archived = shot_root / Path(shots[0]).relative_to('screenshots')
                if archived.exists():
                    first = archived
            cell = ws.cell(row=r, column=12, value=Path(shots[0]).name + (f'  (+{len(shots) - 1} more)' if len(shots) > 1 else ''))
            cell.hyperlink = os.path.relpath(first, xdir).replace('\\', '/')
            cell.font = Font(color='0563C1', underline='single')
    ws.freeze_panes = 'B2'
    ws.auto_filter.ref = f"A1:{get_column_letter(len(cols))}{len(CASES['cases']) + 1}"
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        wb.save(out)
    except PermissionError:
        raise SystemExit(f'Cannot write {out.name}: it is open in Excel. Close it, then run: npm run excel')


def run_stamp() -> str | None:
    finished = RESULTS.get('lastRun', {}).get('finished', '')
    if not finished:
        return None
    return datetime.fromisoformat(finished.replace('Z', '+00:00')).astimezone().strftime('%Y-%m-%d-%H%M')


def history_path() -> Path | None:
    """Dated copy per run, named after the run's finish time (rebuilding the same run overwrites its own copy)."""
    stamp = run_stamp()
    return XLSX.parent / 'history' / f'{XLSX.stem}-{stamp}.xlsx' if stamp else None


def archive_screenshots() -> Path | None:
    """Copy the screenshots taken during the last run to screenshots/history/<run>/ (same sub-folders)."""
    stamp, started = run_stamp(), RESULTS.get('lastRun', {}).get('started', '')
    if not stamp or not started:
        return None
    since = datetime.fromisoformat(started.replace('Z', '+00:00')).timestamp() - 5
    src = ROOT / 'screenshots'
    dest = src / 'history' / stamp
    count = 0
    for f in src.rglob('*.png'):
        if 'history' in f.relative_to(src).parts or f.stat().st_mtime < since:
            continue
        target = dest / f.relative_to(src)
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(f, target)
        count += 1
    if count:
        print(f'Screenshots archived: {count} -> {dest.relative_to(ROOT)}')
    return dest if count else None

def last_run_table() -> str:
    t, last = totals(), RESULTS.get('lastRun', {})
    lines = [f"Last run: **{local(last.get('finished', '')) or 'not run yet'}** · Pass {t['Pass']} · Fail {t['Fail']} · "
             f"Blocked {t['Blocked']} · Not run {t['Not run']}" + (f" · Info {t['Info']}" if t['Info'] else '') + (f" · Deferred {t['Deferred']}" if t['Deferred'] else '') + f" · pass rate {t['rate']}", '',
             '| Test | Status | Actual result |', '|---|---|---|']
    for c in CASES['cases']:
        res = result(c['id'])
        actual = (res.get('actual') or '').replace('|', '/').replace('\n', ' ')
        lines.append(f"| {c['id']} {c['scenario']} | {res['status']} | {actual[:220]}{'…' if len(actual) > 220 else ''} |")
    return '\n'.join(lines)


def refresh_markdown(path: Path, body: str):
    if not path.exists():
        return
    text = path.read_text(encoding='utf-8')
    new = re.sub(r'(<!-- LAST-RUN:START -->).*?(<!-- LAST-RUN:END -->)', lambda m: f"{m[1]}\n{body}\n{m[2]}", text, flags=re.S)
    path.write_text(new, encoding='utf-8')


if __name__ == '__main__':
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8', errors='replace')   # Windows consoles can't print every character
    build_excel(XLSX)
    hist = history_path()
    if hist:
        build_excel(hist, archive_screenshots())
        print(f'History copy: {hist.relative_to(ROOT)}')
    table = last_run_table()
    refresh_markdown(HERE / 'TESTS.md', table)
    t = totals()
    refresh_markdown(ROOT / 'README.md', f"Pass {t['Pass']} · Fail {t['Fail']} · Blocked {t['Blocked']} · Not run {t['Not run']} "
                     + (f"· Info {t['Info']} " if t['Info'] else '') + (f"· Deferred {t['Deferred']} " if t['Deferred'] else '') + f"(last run {local(RESULTS.get('lastRun', {}).get('finished', '')) or '–'}) – details in `test-cases/{XLSX.name}`.")
    print(f'Excel written: {XLSX}')
