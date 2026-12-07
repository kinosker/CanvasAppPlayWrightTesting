import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { tokens, textScale, fontPx } from '../lib/config';

// Unit tests: one rule on the Settings screen. Each test sets its own starting state through the UI.
const titlePx = (s: keyof typeof textScale) => fontPx.Title * textScale[s];
const bodyPx = (s: keyof typeof textScale) => fontPx.Body * textScale[s];

test.describe('Settings – theme and text size', () => {
  test(title('TC-U-01'), async ({ app, evidence }) => {
    await app.goTo('Settings');
    await expect(app.button(/^Theme Light/)).toBeVisible();
    await expect(app.button(/^Theme Dark/)).toBeVisible();
    const selected = (await app.selectedOptions()).filter(n => n.startsWith('Theme'));
    await evidence.shot();
    evidence.actual(`Light and Dark shown; selected: ${selected.join(', ') || 'none'}`);
    expect(selected).toHaveLength(1);
  });

  test(title('TC-U-02'), async ({ app, evidence }) => {
    await app.setTheme('Light');
    await app.tap('Theme Dark');
    await expect(app.button('Theme Dark, selected')).toBeAttached();
    await expect(app.button('Theme Light')).toBeAttached();
    await expect.poll(async () => (await app.colours('scrSettings')).screenBg).toBe(tokens.Dark.Bg);
    const titleColour = await app.colourOf('lblSetTitle');
    await evidence.shot();
    evidence.actual(`Dark selected; background ${tokens.Dark.Bg}; title ${titleColour}`);
    expect(titleColour).toBe(tokens.Dark.Text);
  });

  test(title('TC-U-03'), async ({ app, evidence }) => {
    await app.setTheme('Dark');
    await app.tap('Theme Light');
    await expect(app.button('Theme Light, selected')).toBeAttached();
    await expect(app.button('Theme Dark')).toBeAttached();
    await expect.poll(async () => (await app.colours('scrSettings')).screenBg).toBe(tokens.Light.Bg);
    const titleColour = await app.colourOf('lblSetTitle');
    await evidence.shot();
    evidence.actual(`Light selected; background ${tokens.Light.Bg}; title ${titleColour}`);
    expect(titleColour).toBe(tokens.Light.Text);
  });

  test(title('TC-U-04'), async ({ app, evidence }) => {
    await app.goTo('Settings');
    for (const s of ['Small', 'Default', 'Large']) await expect(app.button(new RegExp(`^Text size ${s}`))).toBeVisible();
    const selected = (await app.selectedOptions()).filter(n => n.startsWith('Text size'));
    await evidence.shot();
    evidence.actual(`Small, Default (Medium) and Large shown; selected: ${selected.join(', ') || 'none'}`);
    expect(selected).toHaveLength(1);
  });

  for (const [id, size] of [['TC-U-05', 'Small'], ['TC-U-06', 'Default'], ['TC-U-07', 'Large']] as const) {
    test(title(id), async ({ app, evidence }) => {
      await app.setTextSize(size === 'Large' ? 'Default' : 'Large');
      await app.tap(`Text size ${size}`);
      await expect(app.button(`Text size ${size}, selected`)).toBeAttached();
      await expect.poll(() => app.fontPxOf('lblSetTitle')).toBeCloseTo(titlePx(size), 1);
      await app.settle();
      const preview = await app.fontPxOf('lblSetPreview');
      await evidence.shot();
      evidence.actual(`${size} selected; title ${await app.fontPxOf('lblSetTitle')} px; preview ${preview} px`);
      expect(preview).toBeCloseTo(bodyPx(size), 1);
    });
  }

  test(title('TC-U-08'), async ({ app, evidence }) => {
    await app.setTheme('Light');
    await app.setTextSize('Large');
    await app.tap('Theme Dark');
    await expect.poll(async () => (await app.colours('scrSettings')).screenBg).toBe(tokens.Dark.Bg);
    await app.settle();
    const px = await app.fontPxOf('lblSetTitle');
    const selected = await app.selectedOptions();
    await evidence.shot();
    evidence.actual(`Background ${tokens.Dark.Bg}; title ${px} px; selected: ${selected.join(', ')}`);
    expect(px).toBeCloseTo(titlePx('Large'), 1);
    expect(selected).toContain('Text size Large, selected');
  });

  test(title('TC-U-09'), async ({ app, evidence }) => {
    await app.setTheme('Dark');
    await app.setTextSize('Large');
    await app.tap('Text size Small');
    await expect.poll(() => app.fontPxOf('lblSetTitle')).toBeCloseTo(titlePx('Small'), 1);
    await app.settle();
    const bg = (await app.colours('scrSettings')).screenBg;
    const selected = await app.selectedOptions();
    await evidence.shot();
    evidence.actual(`Title ${titlePx('Small')} px; background ${bg}; selected: ${selected.join(', ')}`);
    expect(bg).toBe(tokens.Dark.Bg);
    expect(selected).toContain('Theme Dark, selected');
  });

  test(title('TC-U-10'), async ({ app, evidence }) => {
    await app.setTheme('Dark');
    await app.setTextSize('Large');
    const state = async () => ({
      selected: (await app.selectedOptions()).sort(),
      bg: (await app.colours('scrSettings')).screenBg,
      px: await app.fontPxOf('lblSetTitle'),
    });
    const before = await state();
    await app.tap('Theme Dark, selected');
    await app.settle();
    await app.tap('Text size Large, selected');
    await app.settle();
    const after = await state();
    const warning = await app.notifications();
    await evidence.shot();
    evidence.actual(`Before ${JSON.stringify(before)}; after ${JSON.stringify(after)}; messages: ${warning || 'none'}`);
    expect(after).toEqual(before);
    expect(warning).not.toMatch(/couldn't save|error/i);
  });
});
