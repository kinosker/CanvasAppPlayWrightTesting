// Compare a test package with the skill's current template, before adding a story to an existing package.
//   node <skill>/scripts/compare-template.mjs tests/<app>/playwright
// Shared files (no app-specific parts) that differ or are missing → copy them from the template.
// Files with APP-SPECIFIC parts that differ → review by hand (keep the package's app-specific parts).
// Line endings and the app's class name for the template's CanvasApp are ignored. Read-only: it never changes a file.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const template = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'template', 'playwright');
const pkg = path.resolve(process.argv[2] ?? '.');
if (!fs.existsSync(path.join(pkg, 'playwright.config.ts'))) { console.error(`Not a test package (no playwright.config.ts): ${pkg}`); process.exit(2); }

const list = (dir, rel = '') => fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap(e =>
  ['node_modules', '.auth', 'results', 'test-results', 'playwright-report'].includes(e.name) ? [] :
  e.isDirectory() ? list(dir, path.join(rel, e.name)) : [path.join(rel, e.name)]);
// The package may name the app class after the app (e.g. HubApp); treat it as the template's CanvasApp.
const appClass = (fs.readFileSync(path.join(pkg, 'lib', 'app.ts'), 'utf8').match(/export class (\w+)/) ?? [])[1] ?? 'CanvasApp';
const norm = s => s.replace(/\r\n/g, '\n').replace(/import type \{ \w+ as CanvasApp \}/g, 'import type { CanvasApp }')
  .replace(new RegExp(`\\b${appClass}\\b`, 'g'), 'CanvasApp').trimEnd();
// App content (the stories): never compared. Mixed files (shared code + app-specific parts): review by hand. Everything else: shared.
const APP_CONTENT = /^(app\.config\.json|test-cases\.json|TESTS\.md|README\.md|SETUP\.md|specs[\\/](?!.*\.example\.ts$).*)$/;
const MIXED = /^(lib[\\/](app|config|dataverse|test-data|fixtures)\.ts|package\.json|run\.mjs|playwright\.config\.ts|global-teardown\.ts)$/;

const rows = { copy: [], review: [], same: 0 };
for (const rel of list(template).filter(r => !APP_CONTENT.test(r))) {
  const shared = !MIXED.test(rel);
  const t = fs.readFileSync(path.join(template, rel), 'utf8');
  const p = path.join(pkg, rel);
  if (!fs.existsSync(p)) { (shared ? rows.copy : rows.review).push(`${rel} – missing in the package`); continue; }
  const a = norm(t).split('\n'), b = norm(fs.readFileSync(p, 'utf8')).split('\n');
  if (a.join('\n') === b.join('\n')) { rows.same++; continue; }
  const onlyT = a.filter(x => !b.includes(x)).length, onlyP = b.filter(x => !a.includes(x)).length;
  (shared ? rows.copy : rows.review).push(`${rel} – ${onlyT} template line(s) not in the package, ${onlyP} package line(s) not in the template`);
}
console.log(`Template: ${template}\nPackage:  ${pkg}\n`);
console.log(`Up to date: ${rows.same} file(s)`);
console.log(`\nCopy from the template (shared files, no app-specific parts):${rows.copy.length ? '\n  ' + rows.copy.join('\n  ') : ' none'}`);
console.log(`\nReview by hand (template has APP-SPECIFIC parts; merge the template's non-app changes):${rows.review.length ? '\n  ' + rows.review.join('\n  ') : ' none'}`);
process.exit(rows.copy.length ? 1 : 0);
