// Signs the tests out: moves the saved browser profile aside (.auth/profile → .auth/profile.signed-out-<time>).
// Usage: npm run logout          then npm run login to sign in again (as the same or another account).
// Undo: delete .auth/profile and rename the backup back to "profile". Only affects these tests, not your browser or VS Code.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const profile = process.env.PW_PROFILE ?? path.join(here, '.auth', 'profile');
if (!fs.existsSync(profile)) {
  console.log(`Already signed out (no profile at ${profile}).`);
} else {
  const backup = `${profile}.signed-out-${new Date().toISOString().replace(/[:.]/g, '-')}`;
  try {
    fs.renameSync(profile, backup);
  } catch (e) {
    console.error(`Could not move the profile – close any test run or "npm run login" window first.\n${e.message}`);
    process.exit(1);
  }
  console.log(`Signed out. Saved sign-in moved to ${backup}\nRun "npm run login" to sign in again. Delete the backup folder when you no longer need it.`);
}
