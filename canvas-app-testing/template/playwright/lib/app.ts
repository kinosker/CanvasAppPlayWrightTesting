import { expect, Frame, Page } from '@playwright/test';
import { config, screens, ScreenName, homeScreen } from './config';
import { readColours, readTexts, renderFingerprint } from './measure';
import { tapUntil } from './interact';

export const SIGN_IN_EXPIRED = 'Sign-in needed: the saved browser sign-in has expired or is missing. Run `npm run login`, sign in as the test user, close the window, then run the tests again.';

/** True when the page is a Microsoft sign-in / account-picker page waiting for a person. */
export async function needsSignIn(page: Page): Promise<boolean> {
  if (!/login\.microsoftonline\.com|login\.live\.com|login\.windows\.net/.test(page.url())) return false;
  return page.locator('input[type="email"], input[type="password"], #otherTileText, [data-test-id="otherTile"]').first()
    .isVisible().catch(() => false);
}

/** Drives a canvas app in Play mode. All waits are on visible conditions.
 *  Generic part: keep as is. Add app-specific helpers (e.g. setTheme) at the bottom of the class. */
export class CanvasApp {
  constructor(public page: Page) {}

  get frame(): Frame {
    const f = this.page.frame({ name: 'fullscreen-app-host' });
    if (!f) throw new Error('Power Apps player frame not found – is the app open?');
    return f;
  }

  /** The player frame as a FrameLocator: re-finds the iframe on every use. Use it for taps right after open(): the player can
   *  replace its iframe after loading, and a locator built on the old `frame` then just waits (trace: only "waiting for locator"). */
  get fl() { return this.page.frameLocator('iframe[name="fullscreen-app-host"]'); }

  /** Open (or reload) the app and wait for its first screen: Home by default, or `land` – one screen, several (when the first
   *  screen depends on data, e.g. maintenance / update / welcome gates) or 'any' (any screen that fills the canvas).
   *  Returns the screen it landed on. Clicks "Refresh" if the player shows an old cached version.
   *  Fails fast with a clear message if Microsoft asks to sign in (saved sign-in expired → `npm run login`). */
  async open(viewport = config.defaultViewport, land: string | string[] | 'any' = homeScreen): Promise<string> {
    await this.page.setViewportSize(viewport);
    await this.page.goto(`${config.playUrl}&_t=${Date.now()}`);
    const refresh = this.page.getByRole('button', { name: 'Refresh' });
    const deadline = Date.now() + 150_000;
    let onLoginSince = 0;
    let landed = '';
    for (;;) {
      if (await needsSignIn(this.page)) {
        onLoginSince ||= Date.now();
        if (Date.now() - onLoginSince > 15_000) throw new Error(SIGN_IN_EXPIRED);
      } else onLoginSince = 0;
      if (await refresh.isVisible().catch(() => false)) await refresh.click().catch(() => {});
      const f = this.page.frame({ name: 'fullscreen-app-host' });
      const now = f ? await this.currentScreen().catch(() => undefined) : undefined;
      if (now && (land === 'any' ? true : (Array.isArray(land) ? land : [land]).includes(now))) { landed = now; break; }
      if (Date.now() > deadline) throw new Error(`App did not reach ${Array.isArray(land) ? land.join(' / ') : land} within 150 s (on ${now ?? 'no screen'}; ${this.page.url().slice(0, 80)})`);
      await new Promise(r => setTimeout(r, 1000));   // poll interval of the condition loop above
    }
    await this.settle();
    return landed;
  }

  button(name: string | RegExp) {
    return this.frame.getByRole('button', { name, exact: typeof name === 'string' }).last();
  }

  async tap(name: string | RegExp) {
    await this.button(name).click();
  }

  /** Wait until the rendered labels stop changing (two equal readings in a row). */
  async settle() {
    let last = '';
    await expect.poll(async () => {
      const now = await this.frame.evaluate(renderFingerprint).catch(() => '');
      const stable = now !== '' && now === last; last = now; return stable;
    }, { timeout: 20_000, intervals: [400] }).toBe(true);
  }

  async currentScreen(): Promise<string | undefined> {
    // Known (navigable) screens first; otherwise any visible control that fills the app canvas – start-up screens such as a
    // Welcome or Maintenance screen are not in config.screens but must still be recognised.
    return this.frame.evaluate((names: string[]) => {
      const shown = (e: Element | null) => !!e && (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().width > 0;
      const known = names.find(n => shown(document.querySelector(`[data-control-name="${n}"]`)));
      if (known) return known;
      const c = (document.querySelector('.app-canvas') as HTMLElement | null)?.getBoundingClientRect();
      const full = [...document.querySelectorAll('[data-control-name]')].find(e => shown(e) && !!c && e.getBoundingClientRect().width >= c.width - 2 && e.getBoundingClientRect().height >= c.height - 2);
      return full?.getAttribute('data-control-name') ?? undefined;
    }, screens.map(s => s.control));
  }

  /** Navigate to a screen: bottom tabs for main screens, via Settings for the task screens. Navigation taps are repeated until
   *  the target shows (tapUntil – safe because a nav tap does the same thing twice). Screens reached only from data (a detail
   *  screen opened from a list row, a result screen) have `via: 'none'`: reach them in the test, e.g. tapRow() on the row. */
  async goTo(name: ScreenName) {
    const target = screens.find(s => s.name === name)!;
    const via = (s?: { via: string }) => s?.via as 'nav' | 'none' | 'settings' | undefined;
    // buttonControl: the nav button's control name, for icon buttons without an accessible name (Text "" + Tooltip).
    const navCtl = (s: object) => (s as { buttonControl?: string }).buttonControl;
    const navTap = (s: { button: string }) => navCtl(s)
      ? this.fl.locator(`[data-control-name="${navCtl(s)}"]`).locator('button, [role=button]').first()
      : this.fl.getByRole('button', { name: s.button, exact: true }).last();
    if ((!target.button && !navCtl(target)) || via(target) === 'none')
      throw new Error(`goTo('${name}'): ${target.control} is reached from data (a row, a result), not by navigation – open it in the test (e.g. tapRow on its row)`);
    const current = await this.currentScreen();
    if (current === target.control) return;
    const currentDef = screens.find(s => s.control === current);
    const at = (c: string) => this.fl.locator(`[data-control-name="${c}"]`);
    if (via(currentDef) === 'settings') await tapUntil(this.fl.getByRole('button', { name: 'Back', exact: true }).last(), at('scrSettings'));
    if (via(target) === 'settings' && (await this.currentScreen()) !== 'scrSettings') await this.goTo('Settings');
    await tapUntil(navTap(target), at(target.control));
    await this.settle();
  }
  /** Names of the Settings option buttons that are currently selected. */
  async selectedOptions(): Promise<string[]> {
    const names = await this.frame.getByRole('button', { name: /, selected$/ }).allInnerTexts().catch(() => []);
    const labels = await this.frame.locator('button[aria-label$=", selected"]').evaluateAll(b => b.map(x => x.getAttribute('aria-label')!));
    return [...new Set([...names, ...labels].map(n => n.trim()).filter(n => /, selected$/.test(n)))];
  }

  async texts(screenControl: string) { return this.frame.evaluate(readTexts, screenControl); }
  async colours(screenControl: string) { return this.frame.evaluate(readColours, screenControl); }

  /** Font size (px) and colour of one label control. */
  async fontPxOf(control: string): Promise<number> {
    return this.frame.locator(`[data-control-name="${control}"] .appmagic-label-text`).first()
      .evaluate(e => parseFloat(getComputedStyle(e).fontSize));
  }
  async colourOf(control: string): Promise<string> {
    return this.frame.locator(`[data-control-name="${control}"] .appmagic-label-text`).first()
      .evaluate(e => '#' + getComputedStyle(e).color.match(/\d+/g)!.slice(0, 3).map(v => Number(v).toString(16).padStart(2, '0')).join('').toUpperCase());
  }

  /** Text of any Notify() banner currently shown (rendered in the top page, not the app frame). */
  async notifications(): Promise<string> {
    return (await this.page.locator('[role=alert]').allInnerTexts()).join(' | ').trim();
  }

  // ---- APP-SPECIFIC helpers go here. Example: set a Settings option and wait until it has applied (from the Contoso Hub example).
  // async setTheme(theme: 'Light' | 'Dark') {
  //   await this.goTo('Settings');
  //   if (!(await this.selectedOptions()).includes(`Theme ${theme}, selected`)) await this.tap(`Theme ${theme}`);
  //   await expect(this.button(`Theme ${theme}, selected`)).toBeAttached();
  //   await expect.poll(async () => (await this.colours('scrSettings')).screenBg).toBe(tokens[theme].Bg);
  //   await this.settle();
  // }
}