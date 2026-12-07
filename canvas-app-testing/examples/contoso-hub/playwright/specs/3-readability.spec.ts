import fs from 'fs';
import path from 'path';
import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { config, screens, minTarget, navButtons, settingsOptionButtons, Theme, TextSize } from '../lib/config';
import { readFit, readTargets } from '../lib/measure';
import type { HubApp } from '../lib/app';

// Readability: every theme × text size combination, at 4 window sizes, on 8 screens.
// One sweep collects the measurements (and screenshots); TC-R-01..03 each judge one aspect.
// The sweep is cached for the run, so a failing test doesn't make the next one re-sweep.

type Visit = {
  size: string; theme: Theme; text: TextSize; screen: string; shot: string;
  fit: { canvas: number[]; window: number[] };
  clipped: string[];
  lowContrast: { text: string; ratio: number; color: string; bg: string; px: number }[];
  measured: number; minContrast: number; overImage: number;
  targets: { name: string; w: number; h: number }[];
};

const combos: [Theme, TextSize][] = [['Light', 'Small'], ['Light', 'Default'], ['Light', 'Large'], ['Dark', 'Small'], ['Dark', 'Default'], ['Dark', 'Large']];

async function sweep(app: HubApp): Promise<Visit[]> {
  const file = path.join(config.resultsDir, `readability-sweep.${process.env.TEST_RUN_ID ?? 'manual'}.tmp.json`);
  const latest = path.join(config.resultsDir, 'readability-sweep.latest.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  // TEST_REUSE_SWEEP=1: re-judge the last sweep without visiting the app again (for changes to checks or wording only).
  if (process.env.TEST_REUSE_SWEEP && fs.existsSync(latest)) return JSON.parse(fs.readFileSync(latest, 'utf8'));
  const visits: Visit[] = [];
  for (const vp of config.readabilitySizes) {
    const size = `${vp.width}x${vp.height}`;
    await app.open(vp);
    for (const [theme, text] of combos) {
      await app.setTheme(theme);
      await app.setTextSize(text);
      for (const s of screens) {
        await app.goTo(s.name);
        const texts = await app.texts(s.control);
        const names = s.via === 'nav' ? [...navButtons, ...(s.name === 'Settings' ? settingsOptionButtons : [])] : [];
        const folder = path.join(config.screenshotDir, 'readability', size);
        fs.mkdirSync(folder, { recursive: true });
        const shot = path.join(folder, `${theme.toLowerCase()}-${text.toLowerCase()}-${s.control}.png`);
        await app.page.screenshot({ path: shot });
        visits.push({
          size, theme, text, screen: s.name, shot,
          fit: await app.frame.evaluate(readFit),
          clipped: texts.filter(t => t.clipped).map(t => `${t.control} "${t.text}"`),
          lowContrast: texts.filter(t => t.contrast < ((t.px >= 24 || (t.bold && t.px >= 18.67)) ? 3 : 4.5))
            .map(t => ({ text: `${t.control} "${t.text}"`, ratio: t.contrast, color: t.color, bg: t.bg, px: t.px })),
          measured: texts.filter(t => t.bg !== 'image').length,
          minContrast: Math.min(...texts.filter(t => t.bg !== 'image').map(t => t.contrast), 99),
          overImage: texts.filter(t => t.bg === 'image').length,
          targets: names.length ? await app.frame.evaluate(readTargets, names) : [],
        });
      }
    }
  }
  await app.open(); // back to the default size for any test that runs after
  fs.writeFileSync(file, JSON.stringify(visits, null, 1));
  fs.copyFileSync(file, latest);
  return visits;
}

const where = (v: Visit) => `${v.size} ${v.theme}/${v.text} ${v.screen}`;

test.describe('Readability – all combinations', () => {
  test.describe.configure({ timeout: 45 * 60_000 });

  test(title('TC-R-01'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const problems: string[] = [];
    for (const v of visits) {
      if (Math.abs(v.fit.canvas[0] - v.fit.window[0]) > 2 || Math.abs(v.fit.canvas[1] - v.fit.window[1]) > 2)
        problems.push(`${where(v)}: app ${v.fit.canvas.join('×')} in window ${v.fit.window.join('×')}`);
      if (v.clipped.length) problems.push(`${where(v)}: clipped ${v.clipped.slice(0, 4).join(', ')}`);
    }
    for (const v of visits.filter(v => problems.some(p => p.startsWith(where(v))))) evidence.link(v.shot);
    evidence.link(path.join(config.screenshotDir, 'readability', '390x844', 'dark-large-scrHome.png'));
    evidence.actual(problems.length ? `${problems.length} of ${visits.length} screen checks failed: ${problems.slice(0, 12).join(' ; ')}`
      : `${visits.length} screen checks (6 combinations × ${new Set(visits.map(v => v.size)).size} sizes [${[...new Set(visits.map(v => v.size))].join(', ')}] × ${screens.length} screens): no clipped text, app always fills the window`);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test(title('TC-R-02'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const fails = visits.filter(v => v.lowContrast.length);
    const unique = [...new Set(fails.flatMap(v => v.lowContrast.map(c => `${v.theme} ${c.text} ${c.ratio}:1 (${c.color} on ${c.bg}, ${c.px} px)`)))];
    for (const v of fails.slice(0, 10)) evidence.link(v.shot);
    const measured = visits.reduce((n, v) => n + v.measured, 0);
    const lowest = visits.reduce((m, v) => v.minContrast < m.minContrast ? v : m, visits[0]);
    const overImage = visits.reduce((n, v) => n + v.overImage, 0);
    evidence.link(lowest.shot);
    evidence.actual(unique.length ? `${unique.length} text/colour pair(s) below AA: ${unique.slice(0, 12).join(' ; ')}`
      : `${measured} text measurements in ${visits.length} screen checks all meet WCAG AA; lowest ${lowest.minContrast}:1 (${where(lowest)}); ${overImage} text(s) over images not measured`);
    expect(measured, 'no texts were measured').toBeGreaterThan(0);
    expect(unique, unique.join('\n')).toEqual([]);
  });

  test(title('TC-R-03'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const small = [...new Set(visits.flatMap(v => v.targets.filter(t => t.w < minTarget || t.h < minTarget)
      .map(t => `${v.size} ${v.text} "${t.name}" ${t.w}×${t.h}`)))];
    const measured = visits.reduce((n, v) => n + v.targets.length, 0);
    for (const v of visits.filter(v => v.targets.some(t => t.w < minTarget || t.h < minTarget)).slice(0, 10)) evidence.link(v.shot);
    evidence.actual(small.length ? `${small.length} button size(s) under ${minTarget} px: ${small.slice(0, 12).join(' ; ')}`
      : `${measured} button measurements: all at least ${minTarget}×${minTarget} px`);
    expect(measured, 'no buttons were measured – the sweep did not reach the screens').toBeGreaterThan(0);
    expect(small, small.join('\n')).toEqual([]);
  });
});
