import { expect, Route } from '@playwright/test';
import type { HubApp } from './app';
import { feedback, Theme, TextSize } from './config';

// US-02 Suggest Feedback: navigation, locators and in-frame measurements shared by specs 4 and 5.

export const fb = (app: HubApp) => ({
  screen: app.frame.locator('[data-control-name="scrFeedback"]'),
  settings: app.frame.locator('[data-control-name="scrSettings"]'),
  face: (name: string) => app.frame.getByRole('button', { name, exact: true }),
  idea: app.frame.getByRole('textbox', { name: feedback.ideaBox }),
  follow: app.frame.getByRole('switch', { name: feedback.followSwitch }),
  send: app.frame.locator('[data-control-name="btnFbSend"] button'),   // by control: its name changes to "Sending…"
});

/** Settings → Suggest Feedback with a freshly opened form (the screen clears itself when it opens). */
export async function openFresh(app: HubApp, theme: Theme = 'Light', text: TextSize = 'Default') {
  if ((await app.currentScreen()) === 'scrFeedback') await leave(app);
  await app.setTheme(theme);          // both leave the app on Settings
  await app.setTextSize(text);
  await app.tap('Suggest Feedback');
  await expect(fb(app).screen).toBeVisible();
  await app.settle();
}

/** Back to Settings without sending. The text box is committed first: tapping Back while it re-renders can make a
 *  test click land twice (Back() twice = Home). Waits for Settings, never for a fixed time. */
export async function leave(app: HubApp) {
  const f = fb(app);
  await f.idea.blur().catch(() => {});
  await app.settle();
  await app.tap('Back');
  await expect(f.settings).toBeVisible();
  await app.settle();
}

/** Tap the follow-up switch once the knob has stopped sliding (a tap mid-animation is ignored, as for a person tapping
 *  twice within ~0.3 s), then wait for the new state. */
export async function toggleFollow(app: HubApp) {
  const f = fb(app);
  const knob = f.follow.locator('.appmagic-toggleSwitch-handle');
  // Knob position + every painted colour inside the switch: equal on two readings 150 ms apart = animation finished.
  const still = async () => {
    let last = '';
    await expect.poll(async () => {
      const b = await knob.boundingBox();
      const paint = await f.follow.evaluate(el => [el, ...el.querySelectorAll('*')].map(x => getComputedStyle(x).backgroundColor).join(','));
      const now = `${b?.x}|${paint}`; const same = now === last; last = now; return same;
    }, { intervals: [150], timeout: 10_000 }).toBe(true);
  };
  await still();
  const before = await f.follow.getAttribute('aria-checked');
  await f.follow.click();
  await expect(f.follow).toHaveAttribute('aria-checked', before === 'true' ? 'false' : 'true');
  await still();
}

/** Tap a face on its caption. At Small text size the face image covers the button's centre (the image forwards taps,
 *  so a person can tap either); the caption is always uncovered. */
export async function pickFace(app: HubApp, name: string) {
  const btn = fb(app).face(name);
  const b = await btn.boundingBox();
  if (!b) throw new Error(`Face "${name}" is not on screen`);
  await btn.click({ position: { x: b.width / 2, y: b.height - 10 } });
}

/** Wait until no Notify banner from an earlier step is showing, so a new banner can't be confused with it. */
export async function noBanner(app: HubApp) {
  await expect.poll(() => app.notifications(), { timeout: 30_000 }).not.toMatch(/Thanks for your feedback|Couldn.t send/);
}
export async function bannerShows(app: HubApp, text: string) {
  await expect.poll(() => app.notifications(), { timeout: 30_000 }).toContain(text);
}

/** Captions of the faces that are highlighted (the highlight shape behind the face is shown). */
export const selectedFaces = (app: HubApp) => app.frame.evaluate(() =>
  [...document.querySelectorAll('[data-control-name="galHubRatingScale"] [role=listitem]')].filter(li => {
    const h = li.querySelector('[data-control-name="conHubRatingHighlight"]') as HTMLElement | null;
    return !!h && h.offsetParent !== null && h.getBoundingClientRect().width > 0;
  }).map(li => (li.querySelector('[data-control-name="btnHubRatingChoice"]') as HTMLElement)?.innerText.trim()));

/** Faces a screen reader would hear as selected: aria-pressed / aria-selected / ", selected" name / the list item's "Selected." text. */
export const announcedSelected = (app: HubApp) => app.frame.evaluate(() =>
  [...document.querySelectorAll('[data-control-name="galHubRatingScale"] [role=listitem]')].filter(li => {
    const b = li.querySelector('button');
    return /\bSelected\b/i.test((li as HTMLElement).innerText) || li.getAttribute('aria-selected') === 'true'
      || b?.getAttribute('aria-pressed') === 'true' || /, selected$/i.test(b?.getAttribute('aria-label') ?? '');
  }).map(li => (li.querySelector('[data-control-name="btnHubRatingChoice"]') as HTMLElement)?.innerText.trim()));

/** Holds or fails the CNT_Feedbacks create request (Power Apps sends it inside a Dataverse $batch POST). */
export async function interceptSave(app: HubApp, mode: 'hold' | 'fail') {
  let release!: () => void;
  const gate = new Promise<void>(r => (release = r));
  const state = { saves: 0, release: () => release() };
  const isSave = (r: Route) => r.request().method() === 'POST' && /POST\s+\S*cnt_feedbacks/i.test(r.request().postData() ?? '');
  const handler = async (route: Route) => {
    if (!isSave(route)) return route.continue();
    state.saves++;
    if (mode === 'fail') return route.abort('internetdisconnected');
    await gate;
    return route.continue();
  };
  await app.page.route(/\/api\/data\/v[\d.]+\/\$batch/, handler);
  return { state, stop: () => app.page.unroute(/\/api\/data\/v[\d.]+\/\$batch/, handler) };
}

// ---- In-frame measurement (self-contained: runs inside the Power Apps frame) -----------------------------

export type FbMeasure = ReturnType<typeof measureFeedback>;

/** Everything the US-02 design and readability checks read, in one pass. `primary` = the theme's Primary hex. */
export const measureFeedback = (primary: string) => {
  const parse = (c: string) => { const m = (c.match(/[\d.]+/g) ?? ['0', '0', '0', '0']).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const hex = (c: string) => { const p = parse(c); return '#' + [p.r, p.g, p.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase(); };
  const opaque = (c: string) => parse(c).a >= 0.99;
  const lum = (h: string) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const n = parseInt(h.slice(1), 16); return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
  const ratio = (a: string, b: string) => { const x = lum(a), y = lum(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
  const vis = (e: Element | null) => !!e && (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().width > 0;
  const q = (sel: string, root: ParentNode = document) => root.querySelector(sel) as HTMLElement | null;
  const ctrl = (name: string) => q(`[data-control-name="${name}"]`);
  const screen = ctrl('scrFeedback')!;
  // Background behind an element: first opaque background among the element and its ancestors (auto-layout containers).
  const bgUp = (e: HTMLElement | null): string => { for (let x = e; x; x = x.parentElement) { const c = getComputedStyle(x).backgroundColor; if (opaque(c)) return hex(c); } return '#FFFFFF'; };
  const fill = (name: string) => { const w = ctrl(name); const b = w && (q('.appmagic-borderfill-container', w) ?? w); return b; };
  const font = (e: HTMLElement | null) => e ? { px: parseFloat(getComputedStyle(e).fontSize), weight: Number(getComputedStyle(e).fontWeight), color: hex(getComputedStyle(e).color) } : null;
  const box = (e: HTMLElement | null) => { const r = e!.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };

  // Send
  const sendFill = fill('btnFbSend')!; const sendText = q('[data-control-name="btnFbSend"] .appmagic-button')!;
  const sendBtn = q('[data-control-name="btnFbSend"] button') as HTMLButtonElement;
  const send = { bg: hex(getComputedStyle(sendFill).backgroundColor), ...font(sendText)!, ...box(sendFill), radius: parseFloat(getComputedStyle(sendFill).borderTopLeftRadius),
    disabled: sendBtn.disabled, label: sendBtn.innerText.trim() };

  // Faces
  const faces = [...document.querySelectorAll('[data-control-name="galHubRatingScale"] [role=listitem]')].map(li => {
    const btnWrap = q('[data-control-name="btnHubRatingChoice"]', li)!; const cap = (q('.appmagic-button-label', btnWrap) ?? q('.appmagic-button', btnWrap))!;
    const hl = q('[data-control-name="conHubRatingHighlight"]', li); const hlOn = vis(hl);
    const hlFill = hlOn ? [hl!, ...hl!.querySelectorAll('*')].map(x => x as HTMLElement).find(x => opaque(getComputedStyle(x).backgroundColor)) ?? null : null;
    const hlBorderEl = hlOn ? [hl!, ...hl!.querySelectorAll('*')].map(x => x as HTMLElement).find(x => parseFloat(getComputedStyle(x).borderTopWidth) > 0) ?? null : null;
    const ownFill = q('.appmagic-borderfill-container', btnWrap)!; const ocs = getComputedStyle(ownFill);
    const bg = hlFill ? hex(getComputedStyle(hlFill).backgroundColor) : bgUp(li as HTMLElement);
    const f = font(cap)!; const capBox = cap.getBoundingClientRect();
    return { caption: cap.innerText.trim(), highlighted: hlOn, hlBg: hlFill ? hex(getComputedStyle(hlFill).backgroundColor) : null,
      hlBorder: hlBorderEl ? `${parseFloat(getComputedStyle(hlBorderEl).borderTopWidth)}px ${hex(getComputedStyle(hlBorderEl).borderTopColor)}` : null,
      ownBg: opaque(ocs.backgroundColor) ? hex(ocs.backgroundColor) : 'none', ownBorder: parseFloat(ocs.borderTopWidth),
      ...f, bg, contrast: ratio(f.color, bg), ...box(btnWrap),
      clipped: cap.scrollWidth > Math.ceil(capBox.width) + 1 || cap.scrollHeight > Math.ceil(capBox.height) + 1 || /…$/.test(cap.innerText.trim()) };
  });

  // Text box
  const ideaFill = fill('txtFbIdea')!; const ta = q('[data-control-name="txtFbIdea"] textarea') as HTMLTextAreaElement; const ics = getComputedStyle(ideaFill);
  const idea = { bg: hex(ics.backgroundColor), border: `${parseFloat(ics.borderTopWidth)}px ${hex(ics.borderTopColor)}`, borderColor: hex(ics.borderTopColor),
    radius: parseFloat(ics.borderTopLeftRadius), ...box(ideaFill), ...font(ta)!, value: ta.value, placeholder: ta.placeholder, maxLength: ta.maxLength,
    placeholderColor: hex(getComputedStyle(ta, '::placeholder').color), outside: bgUp(ideaFill.parentElement) };

  // Switch: track = largest opaque descendant; handle = smallest roundish opaque descendant
  const sw = q('[data-control-name="tglFbFollow"] [role=switch]')!;
  const painted = [sw, ...sw.querySelectorAll('*')].map(x => x as HTMLElement).filter(x => vis(x) && opaque(getComputedStyle(x).backgroundColor))
    .map(x => ({ c: hex(getComputedStyle(x).backgroundColor), a: x.getBoundingClientRect().width * x.getBoundingClientRect().height }))
    .sort((a, b) => b.a - a.a);
  const swCard = ctrl('conFbFollow')!; const cardFill = [swCard, ...swCard.querySelectorAll(':scope > *, :scope > * > *')].map(x => x as HTMLElement).find(x => opaque(getComputedStyle(x).backgroundColor));
  const cardBorderEl = [swCard, ...swCard.querySelectorAll(':scope > *, :scope > * > *')].map(x => x as HTMLElement).find(x => parseFloat(getComputedStyle(x).borderTopWidth) > 0);
  const cardBg = cardFill ? hex(getComputedStyle(cardFill).backgroundColor) : bgUp(swCard);
  const swRect = sw.getBoundingClientRect(); const swCtrl = ctrl('tglFbFollow')!.getBoundingClientRect();
  const toggle = { checked: sw.getAttribute('aria-checked') === 'true', track: painted[0]?.c ?? null, handle: painted.length > 1 ? painted[painted.length - 1].c : null,
    trackContrast: painted[0] ? ratio(painted[0].c, cardBg) : 0, w: Math.round(swRect.width), h: Math.round(swRect.height),
    ctrlW: Math.round(swCtrl.width), ctrlH: Math.round(swCtrl.height) };
  const card = { bg: cardBg, border: cardBorderEl ? hex(getComputedStyle(cardBorderEl).borderTopColor) : null };

  // Texts: labels + HTML question labels (and their red asterisk)
  const html = (name: string) => { const w = ctrl(name)!; const b = q('b', w) ?? w; const viewer = (q('.appmagic-htmlviewer', w) ?? w);
    const star = q('span', w); const bg = bgUp(w); const f = font(b)!;
    return { text: b.innerText.trim(), ...f, bg, contrast: ratio(f.color, bg), starColor: star ? hex(getComputedStyle(star).color) : null,
      starContrast: star ? ratio(hex(getComputedStyle(star).color), bg) : null,
      clipped: viewer.scrollHeight > viewer.clientHeight + 1 || viewer.scrollWidth > viewer.clientWidth + 1 }; };
  const label = (name: string) => { const e = q(`[data-control-name="${name}"] .appmagic-label-text`); return e ? { text: e.innerText.trim(), ...font(e)! } : null; };
  const texts = { header: label('lblHubHeaderTitle'), q1: html('htmFbRateLbl'), q2: html('htmFbIdeaLbl'), followTitle: label('lblFbFollow'), followHelp: label('lblFbFollowSub') };

  // Buttons filled with the screen's Primary colour (only the primary action should be)
  const primaryFilled = (p: string) => [...screen.querySelectorAll('button')].filter(b => { const wrap = b.closest('[data-control-name]'); const f = wrap && q('.appmagic-borderfill-container', wrap);
    return !!f && vis(b) && opaque(getComputedStyle(f).backgroundColor) && hex(getComputedStyle(f).backgroundColor) === p; })
    .map(b => b.closest('[data-control-name]')!.getAttribute('data-control-name'));

  // Tap targets and names
  const buttons = [...screen.querySelectorAll('button')].filter(vis).map(b => ({ name: (b.getAttribute('aria-label') || (b as HTMLElement).innerText || '').trim(), ...box(b as HTMLElement),
    control: b.closest('[data-control-name]')?.getAttribute('data-control-name') }));

  const sendRect = sendFill.getBoundingClientRect(); const scr = screen.getBoundingClientRect();
  return { screenBg: hex(getComputedStyle(screen).backgroundColor), send, faces, idea, toggle, card, texts, primaryFilled: primaryFilled(primary),
    buttons, switchBox: box(sw), ideaBox: box(ideaFill),
    sendInView: sendRect.top >= scr.top - 1 && sendRect.bottom <= Math.min(scr.bottom, innerHeight) + 1 && sendRect.height > 0,
    fit: { canvas: [(q('.app-canvas') ?? screen).offsetWidth, (q('.app-canvas') ?? screen).offsetHeight], window: [innerWidth, innerHeight] } };
};

export const measure = (app: HubApp, primary: string) => app.frame.evaluate(measureFeedback, primary);

/** Scroll Send into view (inside the screen's scrolling body). */
export const scrollSendIntoView = (app: HubApp) => app.frame.evaluate(() =>
  (document.querySelector('[data-control-name="btnFbSend"]') as HTMLElement)?.scrollIntoView({ block: 'end' }));
