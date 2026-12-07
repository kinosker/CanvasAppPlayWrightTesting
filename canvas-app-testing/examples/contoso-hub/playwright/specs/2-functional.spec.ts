import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { screens, themeOnly, tokens, textScale, fontPx, Theme } from '../lib/config';
import { choice } from '../lib/dataverse';
import type { TextInfo } from '../lib/measure';

// Functional tests: the setting across all screens, saved in Dataverse, and kept after a restart.

test.describe('Theme and text size across the app', () => {
  test(title('TC-F-01'), async ({ app, evidence }) => {
    test.setTimeout(8 * 60_000);
    await app.setTextSize('Default');
    const problems: string[] = [];
    let checked = 0;
    for (const theme of ['Dark', 'Light'] as Theme[]) {
      const other: Theme = theme === 'Dark' ? 'Light' : 'Dark';
      await app.setTheme(theme);
      for (const s of screens) {
        await app.goTo(s.name);
        const c = await app.colours(s.control);
        const texts = await app.texts(s.control);
        checked++;
        if (c.screenBg !== tokens[theme].Bg) problems.push(`${theme} ${s.name}: screen background ${c.screenBg}, expected ${tokens[theme].Bg}`);
        const wrongBg = [...new Set(c.backgrounds.filter(b => themeOnly[other].backgrounds.includes(b.hex)).map(b => `${b.control} ${b.hex}`))];
        if (wrongBg.length) problems.push(`${theme} ${s.name}: ${other}-theme background on ${wrongBg.slice(0, 5).join(', ')}`);
        const wrongText = [...new Set(texts.filter(t => themeOnly[other].texts.includes(t.color)).map(t => `"${t.text}" ${t.color}`))];
        if (wrongText.length) problems.push(`${theme} ${s.name}: ${other}-theme text colour on ${wrongText.slice(0, 5).join(', ')}`);
        await evidence.shot(`${theme.toLowerCase()}-${s.control}`);
      }
    }
    evidence.actual(problems.length ? `${problems.length} problem(s): ${problems.join(' ; ')}` : `${checked} screen checks: every screen used the selected theme's colours`);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test(title('TC-F-02'), async ({ app, evidence }) => {
    test.setTimeout(10 * 60_000);
    await app.setTheme('Light');
    const sweep = async (size: 'Small' | 'Default' | 'Large') => {
      await app.setTextSize(size);
      const out: Record<string, Record<string, TextInfo>> = {};
      for (const s of screens) {
        await app.goTo(s.name);
        out[s.name] = Object.fromEntries((await app.texts(s.control)).map(t => [t.key, t]));
        await evidence.shot(`${size.toLowerCase()}-${s.control}`);
      }
      return out;
    };
    const base = await sweep('Default');
    const problems: string[] = [];
    let compared = 0;
    for (const size of ['Large', 'Small'] as const) {
      const now = await sweep(size);
      for (const s of screens) {
        const notScaled: string[] = [];
        for (const [key, t] of Object.entries(base[s.name])) {
          const m = now[s.name][key];
          if (!m) continue; // text not on screen in both runs (e.g. wraps into a different row) – not comparable
          compared++;
          const want = t.px * textScale[size];
          if (Math.abs(m.px - want) > 0.75) notScaled.push(`${t.control} "${t.text}" ${t.px}→${m.px} px (want ${want.toFixed(2)})`);
        }
        if (notScaled.length) problems.push(`${size} ${s.name}: ${notScaled.length} text(s) not scaled – ${notScaled.slice(0, 6).join('; ')}`);
      }
    }
    evidence.actual(problems.length ? problems.join(' ; ') : `${compared} text measurements on 8 screens: all scaled ×${textScale.Large} (Large) and ×${textScale.Small} (Small)`);
    expect(problems, problems.join('\n')).toEqual([]);
  });

  test(title('TC-F-03'), async ({ app, dv, evidence }) => {
    await app.setTheme('Light');
    await app.setTextSize('Default');
    await app.setTheme('Dark');
    await app.setTextSize('Large');
    const want = `${choice.theme.Dark}/${choice.textSize.Large}`;
    await expect.poll(async () => {
      const r = (await dv.mySettings()).rows[0];
      return r && `${r.cnt_theme}/${r.cnt_textsize}`;
    }, { timeout: 30_000 }).toBe(want).catch(() => {});
    const mine = await dv.mySettings();
    const rows = mine.rows.map(r => `${r.cnt_usersettingid.slice(0, 8)} theme=${r.cnt_theme === choice.theme.Dark ? 'Dark' : 'Light'} size=${Object.entries(choice.textSize).find(([, v]) => v === r.cnt_textsize)?.[0]} modified=${r.modifiedon}`);
    const ui = await app.selectedOptions();
    await evidence.shot();
    evidence.actual(`On screen: ${ui.join(', ')}. CNT_UserSettings rows (newest first): ${rows.join(' ; ')}`);
    expect(mine.rows[0] && `${mine.rows[0].cnt_theme}/${mine.rows[0].cnt_textsize}`, 'newest settings row should be Dark/Large').toBe(want);
  });

  test(title('TC-F-04'), async ({ app, evidence }) => {
    await app.setTheme('Dark');
    await app.setTextSize('Large');
    await app.open();                                    // close and reopen
    const home = await app.colours('scrHome');
    const hiPx = await app.fontPxOf('lblHomeHi');
    await evidence.shot('home');
    await app.goTo('Settings');
    const selected = await app.selectedOptions();
    await evidence.shot('settings');
    evidence.actual(`Home background ${home.screenBg}, title ${hiPx} px; Settings selected: ${selected.join(', ')}`);
    expect(home.screenBg).toBe(tokens.Dark.Bg);
    expect(hiPx).toBeCloseTo(fontPx.Title * textScale.Large, 1);
    expect(selected).toEqual(expect.arrayContaining(['Theme Dark, selected', 'Text size Large, selected']));
  });
});
