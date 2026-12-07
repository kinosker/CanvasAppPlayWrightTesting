// Installs the Python package for the Excel export (openpyxl), on Windows, macOS and Linux.
// Used by `npm run setup`. Tries python3 / python / py, using "-m pip" so it doesn't depend on a pip command.
import { spawnSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const candidates = process.platform === 'win32' ? ['python', 'py', 'python3'] : ['python3', 'python'];
for (const py of candidates) {
  const v = spawnSync(py, ['--version'], { encoding: 'utf8' });
  if (v.status !== 0) continue;
  console.log(`Using ${py} (${(v.stdout || v.stderr).trim()})`);
  const r = spawnSync(py, ['-m', 'pip', 'install', '--user', '-r', path.join(here, 'requirements.txt')], { stdio: 'inherit' });
  process.exit(r.status ?? 1);
}
console.error('Python 3 not found. Install it from https://www.python.org/downloads/ (tick "Add to PATH" on Windows), then run npm run setup again.');
process.exit(1);
