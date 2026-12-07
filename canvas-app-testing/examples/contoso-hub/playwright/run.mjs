// Run presets (cross-platform: sets environment variables, then runs Playwright with any extra arguments).
//   node run.mjs quick          unit + functional, US-01 and US-02 (~7 min) – use while developing
//   node run.mjs readability    readability at 390 and 1280 only (~6 min)
//   node run.mjs rejudge        re-judge the last readability sweeps without opening the app (seconds)
//   node run.mjs feedback       US-02 Suggest Feedback only: specs 4 + 5, all 4 sizes (~12 min)
//   node run.mjs full           everything, all 4 sizes (~25 min) – once, at the end
//   node run.mjs probe          only specs/9-probe.spec.ts (throwaway checks of a new measurement)
import { spawnSync } from 'child_process';
import { createRequire } from 'module';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');   // run Playwright without a shell
const [preset = 'full', ...extra] = process.argv.slice(2);
const presets = {
  quick: { args: ['specs/1-unit.spec.ts', 'specs/2-functional.spec.ts', 'specs/4-feedback.spec.ts'] },
  readability: { args: ['specs/3-readability.spec.ts', 'specs/5-feedback-readability.spec.ts'], env: { TEST_SIZES: '390x844,1280x800' } },
  rejudge: { args: ['specs/3-readability.spec.ts', 'specs/5-feedback-readability.spec.ts'], env: { TEST_REUSE_SWEEP: '1' } },
  feedback: { args: ['specs/4-feedback.spec.ts', 'specs/5-feedback-readability.spec.ts'] },
  full: { args: [] },
  probe: { args: ['specs/9-probe.spec.ts', '--retries=0'] },
};
const p = presets[preset];
if (!p) { console.error(`Unknown preset "${preset}". Use: ${Object.keys(presets).join(', ')}`); process.exit(2); }
const r = spawnSync(process.execPath, [cli, 'test', ...p.args, ...extra], {
  stdio: 'inherit', env: { ...process.env, ...(p.env ?? {}) },
});
process.exit(r.status ?? 1);
