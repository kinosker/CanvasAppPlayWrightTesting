import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { homeScreen } from '../lib/config';
import { readFit } from '../lib/measure';

// Example unit test. Pattern for every test:
//   1. set the start state through the UI (never rely on the previous test)
//   2. act, then wait on a condition (expect / expect.poll / app.settle) – never a fixed sleep
//   3. evidence.shot() + evidence.actual('<measured values>')
//   4. assert against values from lib/config.ts
test(title('TC-U-01'), async ({ app, evidence }) => {
  await app.open();
  const texts = await app.texts(homeScreen);
  const fit = await app.frame.evaluate(readFit);
  await evidence.shot();
  evidence.actual(`${texts.length} texts on ${homeScreen}; app drawn ${fit.drawn.join('×')}${fit.scaled ? ' (scale to fit)' : ''} in window ${fit.window.join('×')}`);
  expect(texts.length).toBeGreaterThan(0);
  expect(Math.abs(fit.drawn[0] - fit.window[0])).toBeLessThanOrEqual(2);
});
