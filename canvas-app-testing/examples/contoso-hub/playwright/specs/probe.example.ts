// Template for a throwaway probe. Copy to specs/9-probe.spec.ts, run `npm run test:probe`, delete when done.
// Use it to check a new measurement or locator on ONE screen (both themes) before putting it in a long sweep.
// Titles start with TC-X-, which the Excel reporter ignores.
import { test } from '../lib/fixtures';

test('TC-X-01 probe', async ({ app }) => {
  for (const theme of ['Light', 'Dark'] as const) {
    await app.setTheme(theme);
    await app.goTo('Home');
    const t = (await app.texts('scrHome')).slice(0, 10);
    console.log(theme, JSON.stringify(t.map(x => `${x.control} ${x.px}px ${x.color} on ${x.bg} = ${x.contrast}`)));
    await app.page.screenshot({ path: `results/probe-${theme}.png` });   // compare the numbers with what you see
  }
});
