// Template for a throwaway probe. Copy to specs/9-probe.spec.ts, run `npm run test:probe`, delete when done.
// Use it to check a new measurement or locator on ONE screen (in each theme) before putting it in a long sweep.
// Titles start with TC-X-, which the Excel reporter ignores.
import { test } from '../lib/fixtures';
import { homeScreen } from '../lib/config';

test('TC-X-01 probe', async ({ app }) => {
  const t = (await app.texts(homeScreen)).slice(0, 10);
  console.log(JSON.stringify(t.map(x => `${x.control} ${x.px}px ${x.color} on ${x.bg} = ${x.contrast}`)));
  await app.page.screenshot({ path: 'results/probe.png' });   // compare the numbers with what you see
});
