import { expect, Frame, Locator, Page, Route } from '@playwright/test';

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

/** Replace a canvas text input's value. `fill()` can leave the canvas engine unaware of the change (OnChange doesn't run)
 *  and Ctrl+A can be intercepted, so new text is appended to the old. Selects the text in the DOM, types key by key, and
 *  (by default) leaves the field with Tab so the value commits. Returns the field's value: assert it in the test. */
export async function replaceText(input: Locator, text: string, commit = true): Promise<string> {
  await input.click();
  await input.evaluate(e => (e as HTMLInputElement).select());
  if (text === '') await input.press('Delete');
  else await input.pressSequentially(text);
  if (commit) await input.press('Tab');
  return input.inputValue();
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

/** Hold or fail a Dataverse write the app makes (Patch / SubmitForm / Remove). Power Apps sends a write EITHER directly
 *  (`PATCH …/api/data/v9.2/cnt_requests(<id>)`, `POST …/cnt_feedbacks`) OR inside a `$batch` POST whose body holds one part
 *  per call with a relative request line (`PATCH cnt_requests%28<id>%29 HTTP/1.1` – note the encoded brackets). Both are
 *  matched here; which one the app uses varies by formula, so never assume one.
 *  - `method`: 'POST' = create (Patch with Defaults(), SubmitForm of a new record); 'PATCH' = update / status change; 'DELETE' = Remove.
 *  - 'hold': the request waits until `state.release()` – check "Saving…" / disabled buttons / a second tap meanwhile, but only
 *    AFTER `await expect.poll(() => state.writes).toBeGreaterThan(0)`: apps often show "Saving…" before the write is sent.
 *  - 'fail': aborted as if offline · 'error500': the server answers 500 – the app's IfError / OnFailure path.
 *    In a $batch the whole batch fails (every write in it) – say so in the case if the batch holds other writes.
 *  Always `await stop()` in a finally block. `state.writes` = how many matching writes were seen (0 → the case is Blocked:
 *  the write couldn't be intercepted, not Pass). `state.seen` lists them ("direct PATCH cnt_requests", "batch PATCH …"). */
export async function interceptDataverseWrite(page: Page, entitySet: string, mode: 'hold' | 'fail' | 'error500', method: 'POST' | 'PATCH' | 'DELETE' = 'POST') {
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  const state = { writes: 0, seen: [] as string[], release: () => release() };
  const inner = new RegExp(`^${method}\\s+(?:\\S*/)?${entitySet}(?:\\(|%28|\\?|\\s|$)`, 'im');
  const direct = new RegExp(`/api/data/v[\\d.]+/${entitySet}(?:\\(|%28|\\?|$)`, 'i');
  const url = /\/api\/data\/v[\d.]+\//;
  const handler = async (route: Route) => {
    const r = route.request();
    const isDirect = r.method() === method && direct.test(r.url());
    const isBatched = !isDirect && r.method() === 'POST' && /\$batch/.test(r.url()) && inner.test(r.postData() ?? '');
    if (!isDirect && !isBatched) return route.fallback();   // let other handlers (e.g. the recorder) see it
    state.writes++; state.seen.push(`${isDirect ? 'direct' : 'batch'} ${method} ${entitySet}`);
    if (mode === 'fail') return route.abort('internetdisconnected');
    if (mode === 'error500') return route.fulfill({ status: 500, contentType: 'application/json',
      body: JSON.stringify({ error: { code: '0x80040216', message: 'TEST injected server error (interceptDataverseWrite error500)' } }) });
    await gate;
    return route.fallback();   // continue through any other handler (fallback, not continue(), keeps the recorder working)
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
  // EVERY write, in order, repeats included (a second identical write is exactly what a "no double save" case must count):
  // `writes.filter(w => w === 'PATCH cnt_requests').length`. For the list of tables written, use `[...new Set(writes)]`.
  const writes: string[] = [];
  const url = /\/api\/data\/v[\d.]+\//;
  const handler = async (route: Route) => {
    const r = route.request();
    if (r.method() !== 'GET') {
      const body = r.postData() ?? '';
      const inner = [...body.matchAll(/^(POST|PATCH|PUT|DELETE)\s+(?:\S*\/api\/data\/v[\d.]+\/)?([A-Za-z_]+)/gm)].map(m => `${m[1]} ${m[2]}`);
      if (inner.length) writes.push(...inner);
      else if (!/\$batch/.test(r.url())) writes.push(`${r.method()} ${decodeURIComponent(r.url().split(/\/api\/data\/v[\d.]+\//)[1] ?? '').split(/[?(]/)[0]}`);
    }
    return route.fallback();   // pass on to other handlers (hold/fail) – continue() would bypass them
  };
  await page.route(url, handler);
  try { await action(); } finally { await page.unroute(url, handler); }
  return writes;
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
/** Replace what the app READS from one Dataverse table, for states that are hard to reach with real data: an empty list,
 *  more rows than the delegation / row limit, or a server error. Install BEFORE the app first reads the table (open the app
 *  after calling it, or before the first visit to the screen): Power Apps keeps a query's result for the session.
 *  - `{ rows: [] }`: an empty list · `{ rows: fn }`: change the real rows (e.g. repeat them to 2,500) · `{ status: 500 }`.
 *  Results of a mocked case are labelled "mocked" in evidence.actual(). `state.reads` = 0 means the app read the table
 *  another way (e.g. inside a $batch) – the case is Blocked, not Pass. Always `await stop()` in finally. */
export async function mockDataverseRead(page: Page, entitySet: string, mock: { rows?: unknown[] | ((real: any[]) => unknown[]); status?: number }) {
  const state = { reads: 0 };
  const url = new RegExp(`/api/data/v[\\d.]+/${entitySet}(\\?|$)`);
  const handler = async (route: Route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    state.reads++;
    if (mock.status) return route.fulfill({ status: mock.status, contentType: 'application/json', body: JSON.stringify({ error: { code: '0x80040216', message: 'TEST mocked read error' } }) });
    const res = await route.fetch();
    const json = await res.json().catch(() => ({ value: [] }));
    const rows = typeof mock.rows === 'function' ? mock.rows(json.value ?? []) : (mock.rows ?? json.value);
    const { '@odata.nextLink': _next, ...rest } = json;
    return route.fulfill({ response: res, json: { ...rest, value: rows } });
  };
  await page.route(url, handler);
  return { state, stop: () => page.unroute(url, handler) };
}

/** One gallery row, found by the text of a NAMED control inside it (exact), not by position or by text anywhere in the row
 *  (several labels in a row can contain the same TEST- id). Rows are `[data-control-part="gallery-item"]` in Play, with
 *  `role=listitem` as fallback – check which one discovery shows. */
export function galleryRow(frame: Frame, gallery: string, child: string, text: string | RegExp) {
  return frame.locator(`[data-control-name="${gallery}"]`).locator('[data-control-part="gallery-item"], [role=listitem]')
    .filter({ has: frame.locator(`[data-control-name="${child}"]`).getByText(text, { exact: typeof text === 'string' }) }).first();
}

/** Scroll a gallery until `row` is visible. Galleries render only the rows in view (virtualised): a row further down isn't
 *  in the page at all until scrolled to. Scrolls by ~80 % of the gallery's height and waits for the scroll to land (no fixed
 *  pause); throws when the end is reached without finding the row. The FIRST population of a Dataverse gallery after
 *  opening can take 30–60 s: wait for its first row with a longer timeout before calling this. */
export async function scrollGalleryTo(gallery: Locator, row: Locator, maxSteps = 40) {
  for (let i = 0; i < maxSteps; i++) {
    if (await row.isVisible().catch(() => false)) { await row.scrollIntoViewIfNeeded(); return; }
    const moved = await gallery.evaluate(g => {
      const s = [g, ...g.querySelectorAll('*')].find(e => e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) as HTMLElement | undefined;
      if (!s) return -1;
      const before = s.scrollTop; s.scrollTop = before + s.clientHeight * 0.8; return s.scrollTop - before;
    });
    if (moved <= 0) break;
    let last = '';
    await expect.poll(async () => {   // let the virtualised rows render: scroll position and row count equal on two readings
      const now = await gallery.evaluate(g => `${[g, ...g.querySelectorAll('*')].map(e => (e as HTMLElement).scrollTop).join()}|${g.querySelectorAll('[data-control-part="gallery-item"], [role=listitem]').length}`);
      const same = now === last; last = now; return same;
    }, { timeout: 5_000, intervals: [150] }).toBe(true);
  }
  if (!(await row.isVisible().catch(() => false))) throw new Error('scrollGalleryTo: reached the end of the gallery without finding the row');
}

/** Pick a date in a Classic date picker (`dp…`). Typing into its box is ignored: it only changes through its calendar
 *  (a Pikaday pop-up in the app frame) plus the pop-up's **Ok** button. Moves month by month to `d`, taps the day, taps Ok,
 *  and waits for the calendar to close. Returns the box's new text – assert it in the test. (In a pilot run, one agent lost
 *  ~30 min to typed dates that were silently ignored.) */
export async function pickDate(frame: Frame, control: string, d: Date): Promise<string> {
  const box = frame.locator(`[data-control-name="${control}"] input`);
  const cal = frame.locator('.pika-single').locator('visible=true');
  const day = cal.locator(`button.pika-day[aria-label^="${d.toDateString()}"]`);
  // The pop-up can show before its day buttons exist: wait for a day, and choose the direction only from a real month
  // (an empty first label once walked 36 months the wrong way). One retry: close and reopen the pop-up.
  const firstShown = async () => {
    const label = await cal.locator('button.pika-day').first().getAttribute('aria-label', { timeout: 5_000 });
    const shown = new Date((label ?? '').replace(/\..*$/, ''));
    if (Number.isNaN(shown.getTime())) throw new Error(`pickDate: no readable day in the calendar ("${label}")`);
    return { label, shown };
  };
  for (let attempt = 1; ; attempt++) {
    try {
      await box.click();
      await expect(cal).toBeVisible();
      await expect(cal.locator('button.pika-day').first()).toBeVisible();
      for (let i = 0; i < 36 && !(await day.isVisible()); i++) {
        const { label, shown } = await firstShown();
        const sameMonth = shown.getFullYear() === d.getFullYear() && shown.getMonth() === d.getMonth();
        if (sameMonth) throw new Error(`pickDate: ${d.toDateString()} is not selectable in the calendar (disabled or outside the allowed range)`);
        await cal.locator(shown > d ? 'button.pika-prev' : 'button.pika-next').click();
        await expect.poll(() => cal.locator('button.pika-day').first().getAttribute('aria-label'), { timeout: 5_000 }).not.toBe(label);
      }
      await day.click();
      break;
    } catch (e) {
      if (attempt >= 2 || /not selectable/.test(String(e))) throw e;
      await frame.page().keyboard.press('Escape').catch(() => {});
      await expect(cal).toBeHidden({ timeout: 5_000 }).catch(() => {});
    }
  }
  await frame.locator('.appmagic-datepicker-ok-button').locator('visible=true').click();
  await expect(cal).toBeHidden();
  return box.inputValue();
}

/** Tap a control inside a gallery row (or any control near a screen edge) safely: scroll it to the middle of its scroll area,
 *  wait until it stops moving, check that the tap point isn't covered (e.g. a footer or bar over a scroll area), then tap. Throws with
 *  the covering control's name instead of tapping it. */
export async function tapRow(target: Locator) {
  await target.evaluate(e => e.scrollIntoView({ block: 'center' }));
  await waitStill(target);
  const cover = await target.evaluate(e => {
    const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !t || e.contains(t) || t.contains(e) ? '' : (t.closest('[data-control-name]')?.getAttribute('data-control-name') ?? 'another element');
  });
  if (cover) throw new Error(`tapRow: the tap point is covered by ${cover}`);
  await target.click();
}

/** One user step for the interaction smoke: the control to tap (as a test will tap it), what must show afterwards, and how to
 *  get back. `fresh: true` opens the app first, so "the first tap right after open()" is tried too. */
export type SmokeStep = { name: string; tap: () => Locator; arrived: () => Locator; fresh?: boolean; back?: () => Promise<void> };

/** Interaction smoke for the discovery probe (run it BEFORE writing specs). Each step is tried `repeat` times with a plain
 *  click, the way a first-draft test would. Per attempt it records: is the tap point covered (and by what), did the click go
 *  through, did the expected thing appear (or which screen did we land on instead), and how long the screen took to settle.
 *  Every problem comes with the helper that avoids it. (In a pilot story, three of four test-side problems were interaction problems
 *  found one test run at a time – 40–60 min of debugging this check finds in about a minute.) */
export async function interactionSmoke(app: { page: Page; frame: Frame; open: (...a: any[]) => Promise<any>; settle: () => Promise<void>; currentScreen: () => Promise<string | undefined> },
  steps: SmokeStep[], repeat = 2) {
  const rows: string[] = []; const advice = new Set<string>();
  const seen = new Set<string>();
  const edges = async () => {   // deterministic: lists that scroll under a fixed bar, on whatever screen each step lands on
    const scr = await app.currentScreen().catch(() => undefined); if (!scr || seen.has(scr)) return; seen.add(scr);
    for (const c of await app.frame.evaluate(coveredScrollEdges, scr).catch(() => [])) {
      rows.push(`${scr}: the ${c.edge} ${c.px} px of ${c.area} scroll under ${c.by}`);
      advice.add(`${scr} › ${c.area}: rows scrolled to the ${c.edge} edge are covered by ${c.by} – tap rows with tapRow()`);
    }
  };
  for (const s of steps) for (let i = 1; i <= repeat; i++) {
    if (s.fresh) await app.open();
    const t = s.tap(); const notes: string[] = [];
    const found = await t.waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false);
    if (!found) { rows.push(`${s.name} #${i}: tap target not visible in 10 s`); advice.add(`${s.name}: target not found – check the locator against discovery, or wait for the data the screen needs`); continue; }
    await t.scrollIntoViewIfNeeded().catch(() => {});
    const cover = await t.evaluate(e => { const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !x || e.contains(x) || x.contains(e) ? '' : (x.closest('[data-control-name]')?.getAttribute('data-control-name') ?? 'another element'); }).catch(() => '?');
    if (cover) { notes.push(`tap point covered by ${cover}`); advice.add(`${s.name}: covered by ${cover} – tap with tapRow() (scrolls to the middle, checks the point)`); }
    const t0 = Date.now();
    const click = await t.click({ timeout: 8_000 }).then(() => '').catch(e => String(e).split('\n')[0].slice(0, 90));
    if (click) { notes.push(`click failed: ${click}`); advice.add(/intercepts pointer/.test(click) ? `${s.name}: another control intercepts the tap – tapUncovered() / tapRow()` : `${s.name}: the click never went through (stale player frame after open?) – locate through app.fl and retry the tap until the result shows (navigation taps only)`); }
    const ok = await s.arrived().waitFor({ state: 'visible', timeout: 15_000 }).then(() => true).catch(() => false);
    const ms = Date.now() - t0;
    // Still there 3 s later? A late navigation (start-up routing, a timer, OnVisible) can take the user away again right after
    // a tap that worked – the next tap then hits another screen or is lost.
    if (ok) { await new Promise(r => setTimeout(r, 3_000)); const still = await s.arrived().isVisible().catch(() => false);   // a fixed wait IS the check here: does the screen stay?
      if (!still) { const at = await app.currentScreen().catch(() => '?'); notes.push(`left again within 3 s (now on ${at})`); advice.add(`${s.name}: the app navigates on its own right after (to ${at}) – after open(), wait until the start-up routing is done (the start screen stays for 3 s) before the first tap`); } }
    if (!ok) { const at = await app.currentScreen().catch(() => '?'); notes.push(`expected result not shown in 15 s (on ${at})`); advice.add(`${s.name}: ${click ? 'see above' : `the tap landed elsewhere (${at}) – tapRow(), or the tap came too early: wait for this screen's own content first`}`); }
    const s0 = Date.now();
    const settled = await app.settle().then(() => true).catch(() => false);
    const settleMs = Date.now() - s0;
    if (!settled || settleMs > 8_000) { notes.push(`settle() ${settled ? `${Math.round(settleMs / 1000)} s` : 'timed out'}`); advice.add(`${s.name}: the screen keeps re-rendering – wait for its own content (labels / rows equal twice) instead of settle()`); }
    rows.push(`${s.name} #${i}: ${ok ? `ok in ${ms} ms` : 'FAILED'}${notes.length ? ' – ' + notes.join('; ') : ''}`);
    if (ok) await edges();
    if (s.back) await s.back().catch(e => rows.push(`${s.name} #${i}: back failed – ${String(e).slice(0, 80)}`));
  }
  return { rows, advice: [...advice] };
}

/** Deterministic part of the interaction smoke: which scrolling areas (lists, galleries, scrolling containers) of a screen run
 *  UNDER a fixed bar (bottom nav, footer, header)? Samples points along the top and bottom 64 px of each scroll area; a point whose
 *  top element is outside the area means a row scrolled there is covered, and a tap on it hits the bar. Doesn't depend on timing
 *  or on where the rows happen to be. */
export const coveredScrollEdges = (screenControl: string) => {
  const root = document.querySelector(`[data-control-name="${screenControl}"]`) ?? document.body;
  const shown = (e: Element) => (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().height > 40;
  const scrollers = [...root.querySelectorAll('*')].filter(e => shown(e) && /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4);
  const out: { area: string; edge: 'top' | 'bottom'; px: number; by: string }[] = [];
  const name = (e: Element | null) => e?.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?';
  for (const s of scrollers) {
    const r = s.getBoundingClientRect(); const area = name(s);
    for (const edge of ['top', 'bottom'] as const) {
      let covered = 0; let by = '';
      for (let d = 4; d <= 64; d += 4) {
        const y = edge === 'bottom' ? r.bottom - d : r.top + d;
        const hits = [0.25, 0.5, 0.75].map(f => document.elementFromPoint(r.left + r.width * f, y)).filter(x => x && !s.contains(x));
        if (hits.length >= 2) { covered = d; by = name(hits[0]); } else break;
      }
      if (covered >= 16 && by !== area) out.push({ area, edge, px: covered, by });
    }
  }
  return out;
};

/** Tap a NAVIGATION control until its result shows: tap, wait briefly for `arrived`, repeat (up to `timeout`). For taps that
 *  are safe to repeat – a bottom-nav tab, a tab strip, Back, opening a list row – never for a save, submit, approve or delete
 *  (a repeat would act twice). Under load the first tap right after opening the app, or during a re-render, is sometimes lost;
 *  a test that taps once then fails is a false failure. Pass locators made from `app.fl` (re-finds the player frame). */
export async function tapUntil(tap: Locator, arrived: Locator, timeout = 45_000) {
  await expect(async () => {
    await tap.click({ timeout: 5_000 });
    await expect(arrived).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout, intervals: [1_000] });
}

/** Pick an option in a Classic dropdown (`dd…`), the one place a forced click is allowed (Hard rule 6): a normal click with a
 *  SHORT time limit first (a stuck click otherwise waits the full 20 s action timeout and the fallback never runs), then the
 *  forced open + option click, then the selected value is checked – forcing skips the hit-test, so that check is the proof.
 *  Returns 'forced' when the fallback was needed (note it in the actual result), else ''. The selected value is read from the
 *  dropdown button's accessible name ("<control>. <value>" in Play); adjust `selected` if the app shows it differently. */
export async function pickOption(frame: Frame, control: string, option: string): Promise<string> {
  const button = frame.locator(`[data-control-name="${control}"] [role=button]`).first();
  const selected = async () => ((await button.getAttribute('aria-label')) ?? '').replace(new RegExp(`^${control}\\.\\s*`), '').trim();
  if (await selected() === option) return '';
  const opt = frame.getByRole('option', { name: option, exact: true }).first();   // identical options are interchangeable
  let how = '';
  try { await button.click({ timeout: 5_000 }); await opt.click({ timeout: 5_000 }); }
  catch { how = 'forced'; if (!(await opt.isVisible())) await button.click({ force: true }); await opt.click({ force: true }); }
  await expect.poll(selected, { timeout: 10_000 }).toBe(option);
  return how;
}
/** The outcome of a Save / Submit / Approve: polls `read()` (the text the case cares about – a banner, an error label, the
 *  result screen's title) until it is non-empty, `busy()` is false (no "Saving…") and it has stayed the same for `stableMs`.
 *  - An error the app replaces a moment later with the success screen is not taken as the result (the later one is).
 *  - The same refusal shown again still ends the wait (busy → idle, then stable), instead of waiting for a change.
 *  Returns the stable text; assert it in the test. */
export async function stableOutcome(read: () => Promise<string>, busy: () => Promise<boolean> = async () => false,
  { stableMs = 1_500, timeout = 60_000 } = {}): Promise<string> {
  let last = '', since = Date.now();
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const now = (await busy().catch(() => true)) ? '' : (await read().catch(() => '')).trim();
    if (now !== last) { last = now; since = Date.now(); }
    else if (now && Date.now() - since >= stableMs) return now;
    await new Promise(r => setTimeout(r, 250));   // poll interval
  }
  throw new Error(`stableOutcome: no stable outcome within ${timeout / 1000} s (last read "${last}")`);
}