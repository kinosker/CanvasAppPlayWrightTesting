import { expect, Locator, Page, Route } from '@playwright/test';

// Generic interaction helpers for canvas apps in Play mode (learned on Contoso Hub US-02). All waits are on conditions.

/** Wait until a control has stopped animating: its position and every painted colour inside it are equal on two
 *  readings 150 ms apart. Use before AND after tapping a Toggle (its knob slides ~0.3 s; a tap mid-slide is ignored and
 *  a colour read mid-slide returns the old colour). */
export async function waitStill(target: Locator, timeout = 10_000) {
  let last = '';
  await expect.poll(async () => {
    const box = await target.boundingBox();
    const paint = await target.evaluate(el => [el, ...el.querySelectorAll('*')]
      .map(x => `${(x as HTMLElement).getBoundingClientRect().x}:${getComputedStyle(x).backgroundColor}`).join(','));
    const now = `${box?.x}|${box?.width}|${paint}`; const same = now === last; last = now; return same;
  }, { intervals: [150], timeout }).toBe(true);
}

/** Tap a Toggle (role switch) and wait for the new state, with the animation finished on both sides. */
export async function toggleSwitch(sw: Locator) {
  await waitStill(sw);
  const before = await sw.getAttribute('aria-checked');
  await sw.click();
  await expect(sw).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await waitStill(sw);
}

/** Tap a button at a point that isn't covered by another control. Gallery tiles often put an Image over the button
 *  (the image forwards taps with Select(), so a person can tap either), and at small text sizes it can cover the
 *  button's centre, where Playwright clicks by default ("… intercepts pointer events"). `from` = px from the bottom. */
export async function tapUncovered(btn: Locator, from: 'bottom' | 'top' = 'bottom', inset = 10) {
  const b = await btn.boundingBox();
  if (!b) throw new Error('Button is not on screen');
  await btn.click({ position: { x: b.width / 2, y: from === 'bottom' ? b.height - inset : inset } });
}

/** Commit a text input before navigating away. Tapping Back while the input re-renders after typing can make
 *  Playwright's retried click run Back() twice (two screens back). Then tap, and wait for the target screen. */
export async function commitThenTap(input: Locator, tap: () => Promise<void>, arrived: Locator, settle?: () => Promise<void>) {
  await input.blur().catch(() => {});
  if (settle) await settle();
  await tap();
  await expect(arrived).toBeVisible();
  if (settle) await settle();
}

/** Hold or fail a Dataverse write the app makes (Patch/SubmitForm/Remove). Power Apps sends Dataverse writes inside a
 *  `$batch` POST whose body holds one part per call, with a relative request line such as `POST cnt_feedbacks HTTP/1.1`.
 *  - 'hold': the request waits until `state.release()` – check "Saving…" / disabled buttons / a second tap meanwhile.
 *  - 'fail': the request is aborted as if offline – check the app's IfError message and that the form is kept.
 *  Always `await stop()` in a finally block. `state.writes` = how many matching writes were sent (0 → the case is
 *  Blocked: the write couldn't be intercepted, not Pass). */
export async function interceptDataverseWrite(page: Page, entitySet: string, mode: 'hold' | 'fail', method = 'POST') {
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  const state = { writes: 0, release: () => release() };
  const match = new RegExp(`^${method}\\s+(?:\\S*/)?${entitySet}\\b`, 'im');   // inner line is relative: "POST cnt_feedbacks HTTP/1.1"
  const url = /\/api\/data\/v[\d.]+\/\$batch/;
  const handler = async (route: Route) => {
    if (route.request().method() !== 'POST' || !match.test(route.request().postData() ?? '')) return route.fallback();   // let other handlers (e.g. the recorder) see it
    state.writes++;
    if (mode === 'fail') return route.abort('internetdisconnected');
    await gate;
    return route.continue();
  };
  await page.route(url, handler);
  return { state, stop: async () => { release(); await page.unroute(url, handler); } };
}

/** Items of a gallery / list that a screen reader would announce as selected (list item text "Selected.",
 *  aria-selected, or a button inside with aria-pressed / a name ending ", selected"). Galleries announce their
 *  default item ("Item 1. Selected.") even before the user has chosen anything. */
export const announcedSelected = (list: Locator) => list.evaluate(l =>
  [...l.querySelectorAll('[role=listitem]')].filter(li => {
    const b = li.querySelector('button');
    return /\bSelected\b/i.test((li as HTMLElement).innerText) || li.getAttribute('aria-selected') === 'true'
      || b?.getAttribute('aria-pressed') === 'true' || /, selected$/i.test(b?.getAttribute('aria-label') ?? '');
  }).map(li => ((li.querySelector('button') as HTMLElement | null)?.innerText ?? (li as HTMLElement).innerText).trim()));

/** Record the Dataverse writes the app makes while `action` runs – for the discovery probe: shows which table(s) a
 *  Send/Save button writes to, so the `dv.*` checks and the hold/fail interception can be written straight away.
 *  Returns lines like "POST cnt_feedbacks". Uses page.route (pass-through): request *events* don't carry the body of
 *  Power Apps' $batch calls (postData() is null there), a route handler does. */
export async function recordDataverseWrites(page: Page, action: () => Promise<void>) {
  const writes: string[] = [];
  const url = /\/api\/data\/v[\d.]+\//;
  const handler = async (route: Route) => {
    const r = route.request();
    if (r.method() !== 'GET') {
      const body = r.postData() ?? '';
      const inner = [...body.matchAll(/^(POST|PATCH|PUT|DELETE)\s+(?:\S*\/api\/data\/v[\d.]+\/)?([A-Za-z_]+)/gm)].map(m => `${m[1]} ${m[2]}`);
      if (inner.length) writes.push(...inner);
      else if (!/\$batch/.test(r.url())) writes.push(`${r.method()} ${r.url().split(/\/api\/data\/v[\d.]+\//)[1]?.split(/[?(]/)[0]}`);
    }
    return route.fallback();   // pass on to other handlers (hold/fail) – continue() would bypass them
  };
  await page.route(url, handler);
  try { await action(); } finally { await page.unroute(url, handler); }
  return [...new Set(writes)];
}

/** Real tap area of a control whose clickable region differs from its accessible element (library components such as a
 *  dropdown: the named div can be 20 px while taps anywhere in most of the 52 px field work). Taps rows from the top and
 *  bottom edge of `box` inward until a tap works; `worked()` says whether the last tap did something, `undo()` reverts it.
 *  Returns the first and last working row and the height between them. Measure tap targets with this, not the element box,
 *  whenever the two differ. ~10 taps per edge. */
export async function tapArea(page: Page, box: { x: number; y: number; width: number; height: number },
  worked: () => Promise<boolean>, undo: () => Promise<void>, step = 1) {
  const tryAt = async (dy: number) => {
    await page.mouse.click(box.x + box.width / 3, box.y + dy);
    for (let i = 0; i < 6; i++) { if (await worked()) { await undo(); return true; } await page.waitForTimeout(150); }   // poll ~1 s
    return false;
  };
  let top = -1, bottom = -1;
  for (let dy = 0.5; dy < box.height / 2; dy += step) if (await tryAt(dy)) { top = dy; break; }
  for (let dy = box.height - 0.5; dy > box.height / 2; dy -= step) if (await tryAt(dy)) { bottom = dy; break; }
  return { top: Math.floor(top), bottom: Math.ceil(bottom), height: top < 0 || bottom < 0 ? 0 : Math.round(bottom - top + 1) };
}