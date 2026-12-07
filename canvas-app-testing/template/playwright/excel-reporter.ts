import type { Reporter, TestCase, TestResult, FullResult } from '@playwright/test/reporter';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

// Collects Status / Actual result / Screenshots per test ID into results/results.json (merged with earlier runs,
// so running a subset keeps the other rows), then runs export-excel.py to refresh the Excel, TESTS.md and README.
const resultsDir = path.resolve(__dirname, 'results');
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');

class ExcelReporter implements Reporter {
  private rows: Record<string, any> = {};
  private started = new Date();

  onTestEnd(test: TestCase, result: TestResult) {
    const id = test.title.match(/^(TC-(?:[A-Z]{2,}-)?[A-WYZ]-\d+)/)?.[1];   // TC-X-… = throwaway probes, never reported
    if (!id) return;
    const ann = ((result as any).annotations ?? test.annotations) as { type: string; description?: string }[];
    const actual = ann.filter(a => a.type === 'actual').map(a => a.description).pop();
    const shots = [...new Set(ann.filter(a => a.type === 'screenshot').map(a => a.description!))];
    const blocked = ann.find(a => a.type === 'skip' && /^BLOCKED/i.test(a.description ?? ''));
    const error = result.error?.message ? stripAnsi(result.error.message).split('\n').filter(Boolean).slice(0, 3).join(' ') : '';
    const signIn = /^Error: (Sign-in needed|Blocked:)|Sign-in needed:/.test(error);   // environment problem (sign-in, app unreachable), not an app failure
    const consoleErr = ann.find(a => a.type === 'console')?.description ?? '';
    const status = result.status === 'passed' ? 'Pass'
      : signIn ? 'Blocked'
      : result.status === 'failed' || result.status === 'timedOut' ? 'Fail'
      : result.status === 'skipped' ? (blocked ? 'Blocked' : 'Not run') : 'Not run';
    const row = {
      id, title: test.title, status,
      actual: actual ?? (blocked?.description ?? (signIn ? `BLOCKED – ${/Sign-in needed/.test(error) ? 'saved sign-in expired; run `npm run login`' : error.replace(/^Error: Blocked:\s*/, '')}` : error)),
      error: status === 'Fail' ? error : '',
      remarks: [status === 'Pass' && result.retry > 0 ? `Passed on retry ${result.retry} (flaky)` : '', consoleErr].filter(Boolean).join('; '),
      screenshots: shots,
      durationSec: Math.round(result.duration / 1000),
      lastRun: new Date().toISOString(),
    };
    // --repeat-each (node run.mjs prove): one row per case for ALL its repeats. A failure in any repeat stays the result –
    // a later passing repeat must never hide it. A retry of the same repeat still replaces that repeat's result.
    const rep = (this.repeats[id] ??= {});
    rep[test.repeatEachIndex] = row;
    const all = Object.values(rep);
    const worst = all.find(r => r.status === 'Fail') ?? all.find(r => r.status === 'Blocked') ?? all[all.length - 1];
    const passed = all.filter(r => r.status === 'Pass').length;
    this.rows[id] = all.length > 1
      ? { ...worst, durationSec: all.reduce((n, r) => n + r.durationSec, 0), remarks: [`${passed} of ${all.length} repeats passed`, worst.remarks].filter(Boolean).join('; ') }
      : row;
  }
  private repeats: Record<string, Record<number, any>> = {};

  onEnd(result: FullResult) {
    if (!Object.keys(this.rows).length) return;   // no reported test ran (`--list`, probes only): leave results and the Excel as they are
    fs.mkdirSync(resultsDir, { recursive: true });
    const file = path.join(resultsDir, 'results.json');
    const prev = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { cases: {} };
    const metaFile = path.join(resultsDir, 'run-meta.tmp.json');
    const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};
    const out = {
      lastRun: { started: this.started.toISOString(), finished: new Date().toISOString(), status: result.status, ...meta },
      cases: { ...prev.cases, ...this.rows },
    };
    fs.writeFileSync(file, JSON.stringify(out, null, 2));
    const py = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [path.resolve(__dirname, 'export-excel.py')], { encoding: 'utf8' });
    console.log(py.status === 0 ? (py.stdout || '').trim() : `export-excel.py failed: ${py.stderr || py.error}`);
  }
}

export default ExcelReporter;
