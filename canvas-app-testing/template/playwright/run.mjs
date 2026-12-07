// Run presets (cross-platform: sets environment variables, then runs Playwright with any extra arguments).
//   node run.mjs quick          unit + functional (~4 min) – use while developing
//   node run.mjs readability    readability at 390 and 1280 only (~4 min)
//   node run.mjs rejudge        re-judge the last readability sweep without opening the app (seconds)
//   node run.mjs full           everything, all 4 sizes (~13 min) – once, at the end
//   node run.mjs probe          only specs/9-probe.spec.ts (throwaway checks of a new measurement; stops after 8 min, no trace)
//   node run.mjs prove TC-F-03 TC-F-05 …   the given cases 3 times in a row, no retries – ONE run for every new or changed test
//   node run.mjs final          everything, no retries – the agent's last run (every case already proved). Readability uses
//                               TEST_SIZES if set (the sizes the approved plan committed to), else all 4. Probes never run.
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');   // run Playwright without a shell
const [preset = 'full', ...rest] = process.argv.slice(2);
// prove: the case IDs become one -g pattern; anything else (e.g. --headed) is passed on.
const ids = preset === 'prove' ? rest.filter(a => /^TC-/.test(a)) : [];
const extra = preset === 'prove' ? rest.filter(a => !/^TC-/.test(a)) : rest;
if (preset === 'prove' && !ids.length) { console.error('Usage: node run.mjs prove TC-… [TC-…]'); process.exit(2); }
const presets = {
  quick: { args: ['specs/1-unit.spec.ts', 'specs/2-functional.spec.ts'] },
  readability: { args: ['specs/3-readability.spec.ts'], env: { TEST_SIZES: '390x844,1280x800' } },
  rejudge: { args: ['specs/3-readability.spec.ts'], env: { TEST_REUSE_SWEEP: '1' } },
  full: { args: [] },
  final: { args: ['--retries=0'] },
  prove: { args: ['-g', ids.map(i => `${i}\\b`).join('|'), '--repeat-each=3', '--retries=0'] },
  // A probe stops after 8 min (start-up + two app opens + teardown take 3–6 min on a busy environment). No trace: saves ~1–2 min.
  probe: { args: ['specs/9-probe.spec.ts', '--retries=0', '--timeout=300000', '--global-timeout=480000'], env: { TEST_SKIP_PREFLIGHT: '1', TEST_INCLUDE_PROBES: '1', TEST_TRACE: 'off' } },
};
const p = presets[preset];
if (!p) { console.error(`Unknown preset "${preset}". Use: ${Object.keys(presets).join(', ')}`); process.exit(2); }
const r = spawnSync(process.execPath, [cli, 'test', ...p.args, ...extra], {
  stdio: 'inherit', env: { ...process.env, ...(p.env ?? {}) },
});
process.exit(r.status ?? 1);
