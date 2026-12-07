import fs from 'fs';
import path from 'path';
import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { config, feedback, fbTokens, minTarget, Theme, TextSize } from '../lib/config';
import { fb, openFresh, leave, toggleFollow, pickFace, measure, announcedSelected, scrollSendIntoView } from '../lib/feedback';
import { readTexts } from '../lib/measure';
import type { HubApp } from '../lib/app';
import { testPrefix } from '../lib/test-data';
const P = testPrefix('US02');   // this run's prefix for rows the tests create

// US-02 readability: the Suggest Feedback form, filled in (Great + 3-line suggestion), for every theme × text size
// at each window size. One sweep collects the measurements and screenshots; TC-FB-R-01..03 each judge one aspect.
// Nothing is sent. TEST_SIZES limits the sizes (npm run test:readability = 390 and 1280); TEST_REUSE_SWEEP=1 re-judges.

type Visit = {
  size: string; theme: Theme; text: TextSize; shot: string; offShot?: string;
  fit: { canvas: number[]; window: number[] }; sendInView: boolean;
  clipped: string[];
  lowText: { text: string; ratio: number; color: string; bg: string; px: number }[];
  lowControl: { what: string; ratio: number }[];
  measured: number; minContrast: number; disabledSend: string;
  targets: { name: string; w: number; h: number }[];
};

const combos: [Theme, TextSize][] = [['Light', 'Small'], ['Light', 'Default'], ['Light', 'Large'], ['Dark', 'Small'], ['Dark', 'Default'], ['Dark', 'Large']];
const largeText = (px: number, bold: boolean) => px >= 24 || (bold && px >= 18.67);
const hexLum = (h: string) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const n = parseInt(h.slice(1), 16); return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const ratio = (a: string, b: string) => { const x = hexLum(a), y = hexLum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };

async function sweep(app: HubApp): Promise<Visit[]> {
  const file = path.join(config.resultsDir, `feedback-sweep.${process.env.TEST_RUN_ID ?? 'manual'}.tmp.json`);
  const latest = path.join(config.resultsDir, 'feedback-sweep.latest.json');
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8'));
  if (process.env.TEST_REUSE_SWEEP && fs.existsSync(latest)) return JSON.parse(fs.readFileSync(latest, 'utf8'));
  const visits: Visit[] = [];
  for (const vp of config.readabilitySizes) {
    const size = `${vp.width}x${vp.height}`;
    await app.open(vp);
    for (const [theme, text] of combos) {
      const t = fbTokens[theme];
      await openFresh(app, theme, text);
      const f = fb(app);
      const empty = await measure(app, t.Primary);                 // hint text is only shown while the box is empty
      await pickFace(app, 'Great');
      await f.idea.fill(`${P}R first line of my idea\nsecond line\nthird line`);
      await app.settle();
      const m = await measure(app, t.Primary);
      const labels = await app.frame.evaluate(readTexts, 'scrFeedback');
      await toggleFollow(app);                                       // switch Off: its track must still be visible
      await expect(f.follow).toHaveAttribute('aria-checked', 'false');
      const off = await measure(app, t.Primary);
      const folder = path.join(config.screenshotDir, 'readability', 'feedback', size);
      fs.mkdirSync(folder, { recursive: true });
      const offShot = text === 'Default' ? path.join(folder, `${theme.toLowerCase()}-default-scrFeedback-switch-off.png`) : undefined;
      if (offShot) await app.page.screenshot({ path: offShot });
      await toggleFollow(app);
      await scrollSendIntoView(app);
      const inView = (await measure(app, t.Primary)).sendInView;
      const shot = path.join(folder, `${theme.toLowerCase()}-${text.toLowerCase()}-scrFeedback-filled.png`);
      await app.page.screenshot({ path: shot });

      // Texts: labels (header, switch title/helper) + question HTML + face captions + Send + typed text + hint
      const texts = [
        ...labels.filter(x => x.bg !== 'image').map(x => ({ text: `${x.control} "${x.text}"`, color: x.color, bg: x.bg, px: x.px, bold: x.bold, ratio: x.contrast })),
        ...[m.texts.q1, m.texts.q2].map(x => ({ text: `"${x.text}"`, color: x.color, bg: x.bg, px: x.px, bold: x.weight >= 600, ratio: x.contrast })),
        ...[m.texts.q1, m.texts.q2].filter(x => x.starColor).map(x => ({ text: `"${x.text}" asterisk`, color: x.starColor!, bg: x.bg, px: x.px, bold: true, ratio: x.starContrast! })),
        ...m.faces.map(x => ({ text: `face "${x.caption}"${x.highlighted ? ' (selected)' : ''}`, color: x.color, bg: x.bg, px: x.px, bold: x.weight >= 600, ratio: x.contrast })),
        { text: 'Send', color: m.send.color, bg: m.send.bg, px: m.send.px, bold: m.send.weight >= 600, ratio: ratio(m.send.color, m.send.bg) },
        { text: 'typed suggestion', color: m.idea.color, bg: m.idea.bg, px: m.idea.px, bold: false, ratio: ratio(m.idea.color, m.idea.bg) },
        { text: `hint "${empty.idea.placeholder}"`, color: empty.idea.placeholderColor, bg: empty.idea.bg, px: empty.idea.px, bold: false, ratio: ratio(empty.idea.placeholderColor, empty.idea.bg) },
      ];
      const controls = [
        { what: `text box border ${m.idea.borderColor} vs field ${m.idea.bg}`, ratio: ratio(empty.idea.borderColor, empty.idea.bg) },
        { what: `text box border ${empty.idea.borderColor} vs screen ${empty.idea.outside}`, ratio: ratio(empty.idea.borderColor, empty.idea.outside) },
        { what: `switch On ${m.toggle.track} vs card ${m.card.bg}`, ratio: m.toggle.trackContrast },
        { what: `switch Off ${off.toggle.track} vs card ${off.card.bg}`, ratio: off.toggle.trackContrast },
      ];
      const named = ['Back', ...feedback.faces, 'Send'];
      visits.push({
        size, theme, text, shot, offShot, fit: m.fit, sendInView: inView,
        clipped: [...labels.filter(x => x.clipped).map(x => `${x.control} "${x.text}"`),
          ...[m.texts.q1, m.texts.q2].filter(x => x.clipped).map(x => `question "${x.text}"`),
          ...m.faces.filter(x => x.clipped).map(x => `face "${x.caption}"`)],
        lowText: texts.filter(x => x.ratio < (largeText(x.px, x.bold) ? 3 : 4.5)).map(({ bold, ...x }) => x),
        lowControl: controls.filter(c => c.ratio < 3),
        measured: texts.length + controls.length, minContrast: Math.min(...texts.map(x => x.ratio)),
        disabledSend: `${empty.send.color} on ${empty.send.bg} = ${ratio(empty.send.color, empty.send.bg)}:1 (disabled, exempt)`,
        targets: [
          ...m.buttons.filter(b => named.includes(b.name)).map(b => ({ name: b.name, w: b.w, h: b.h })),
          { name: 'text box', w: m.ideaBox.w, h: m.ideaBox.h },
          { name: 'follow-up switch', w: m.switchBox.w, h: m.switchBox.h },
        ],
      });
      await leave(app);
    }
  }
  await app.open();
  fs.writeFileSync(file, JSON.stringify(visits, null, 1));
  fs.copyFileSync(file, latest);
  return visits;
}

const where = (v: Visit) => `${v.size} ${v.theme}/${v.text}`;

test.describe('US-02 Suggest Feedback – readability and accessibility', () => {
  test.describe.configure({ timeout: 45 * 60_000 });

  test(title('TC-FB-R-01'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const problems: string[] = [];
    for (const v of visits) {
      if (Math.abs(v.fit.canvas[0] - v.fit.window[0]) > 2 || Math.abs(v.fit.canvas[1] - v.fit.window[1]) > 2)
        problems.push(`${where(v)}: app ${v.fit.canvas.join('×')} in window ${v.fit.window.join('×')}`);
      if (v.clipped.length) problems.push(`${where(v)}: clipped ${v.clipped.join(', ')}`);
      if (!v.sendInView) problems.push(`${where(v)}: Send can't be scrolled fully into view`);
    }
    const bad = visits.filter(v => problems.some(p => p.startsWith(where(v))));
    for (const v of bad.slice(0, 10)) evidence.link(v.shot);
    if (!bad.length && visits.length) evidence.link(visits.find(v => v.size === '320x568' && v.text === 'Large')?.shot ?? visits[0].shot);
    const sizes = [...new Set(visits.map(v => v.size))];
    evidence.actual(problems.length ? `${problems.length} problem(s) in ${visits.length} form checks: ${problems.slice(0, 12).join(' ; ')}`
      : `${visits.length} form checks (6 combinations × ${sizes.length} sizes [${sizes.join(', ')}]): no clipped text, app fills the window, Send reachable`);
    expect(visits.length, 'the sweep visited the form').toBeGreaterThan(0);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test(title('TC-FB-R-02'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const textFails = [...new Set(visits.flatMap(v => v.lowText.map(x => `${v.theme} ${x.text} ${x.ratio}:1 (${x.color} on ${x.bg}, ${x.px} px)`)))];
    const ctrlFails = [...new Set(visits.flatMap(v => v.lowControl.map(c => `${v.theme} ${c.what} = ${c.ratio}:1`)))];
    for (const v of visits.filter(v => v.lowText.length || v.lowControl.length).slice(0, 6)) evidence.link(v.shot);
    for (const v of visits.filter(v => v.offShot && v.lowControl.some(c => c.what.startsWith('switch Off'))).slice(0, 2)) evidence.link(v.offShot!);
    const measured = visits.reduce((n, v) => n + v.measured, 0);
    const lowest = visits.reduce((m, v) => v.minContrast < m.minContrast ? v : m, visits[0]);
    const exempt = [...new Set(visits.map(v => `${v.theme} ${v.disabledSend}`))];
    evidence.actual(textFails.length || ctrlFails.length
      ? `Below WCAG AA – text: ${textFails.slice(0, 8).join(' ; ') || 'none'} || controls (need 3:1): ${ctrlFails.slice(0, 8).join(' ; ') || 'none'} || ${exempt.join(' ; ')}`
      : `${measured} measurements meet WCAG AA (lowest text ${lowest.minContrast}:1, ${where(lowest)}); ${exempt.join(' ; ')}`);
    expect(measured, 'nothing was measured').toBeGreaterThan(0);
    expect.soft(textFails, textFails.join('\n')).toEqual([]);
    expect(ctrlFails, ctrlFails.join('\n')).toEqual([]);
  });

  test(title('TC-FB-R-03'), async ({ app, evidence }) => {
    const visits = await sweep(app);
    const small = [...new Set(visits.flatMap(v => v.targets.filter(t => t.w < minTarget || t.h < minTarget).map(t => `"${t.name}" ${t.w}×${t.h} (${v.size} ${v.text})`)))];
    const measured = visits.reduce((n, v) => n + v.targets.length, 0);
    const expectedPerVisit = 1 + feedback.faces.length + 1 + 2;
    const missing = visits.filter(v => v.targets.length < expectedPerVisit).map(v => `${where(v)} measured ${v.targets.length}/${expectedPerVisit}`);
    for (const v of visits.filter(v => v.targets.some(t => t.w < minTarget || t.h < minTarget)).slice(0, 4)) evidence.link(v.shot);
    evidence.actual(small.length ? `${small.length} target size(s) under ${minTarget} px: ${small.slice(0, 10).join(' ; ')}`
      : `${measured} measurements (Back, 5 faces, text box, switch, Send): all at least ${minTarget}×${minTarget} px`);
    expect(missing, `controls not found: ${missing.join('; ')}`).toEqual([]);
    expect(small, small.join('\n')).toEqual([]);
  });

  test(title('TC-FB-R-04'), async ({ app, evidence }) => {
    await openFresh(app, 'Light', 'Default');
    const f = fb(app);
    const found: string[] = [];
    const missing: string[] = [];
    for (const [role, name] of [['button', 'Back'], ...feedback.faces.map(n => ['button', n]), ['list', feedback.ratingList], ['textbox', feedback.ideaBox],
      ['switch', feedback.followSwitch], ['button', 'Send']] as ['button' | 'list' | 'textbox' | 'switch', string][]) {
      (await app.frame.getByRole(role, { name, exact: true }).count()) > 0 ? found.push(`${role} "${name}"`) : missing.push(`${role} "${name}"`);
    }
    const unnamed = await f.screen.locator('button').evaluateAll(bs => bs.filter(b => (b as HTMLElement).offsetParent !== null
      && !(b.getAttribute('aria-label') || (b as HTMLElement).innerText || '').trim()).map(b => b.closest('[data-control-name]')?.getAttribute('data-control-name')));
    const before = await announcedSelected(app);
    await pickFace(app, 'Great');
    await app.settle();
    const after = await announcedSelected(app);
    await evidence.shot();
    await leave(app);
    evidence.actual(`Found: ${found.join(', ')}${missing.length ? `; missing: ${missing.join(', ')}` : ''}; unnamed buttons: ${unnamed.length ? unnamed.join(', ') : 'none'}. ` +
      `Announced as selected – before a choice: ${JSON.stringify(before)}; after tapping Great: ${JSON.stringify(after)}`);
    expect.soft(missing, 'controls without the expected accessible name').toEqual([]);
    expect.soft(unnamed, 'buttons without a name').toEqual([]);
    expect.soft(before, 'no face should be announced as selected before a choice').toEqual([]);
    expect(after, 'only Great should be announced as selected').toEqual(['Great']);
  });
});
