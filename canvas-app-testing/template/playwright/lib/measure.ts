// Functions that run inside the Power Apps frame (passed to frame.evaluate). Keep them self-contained.

export type TextInfo = {
  key: string; control: string; text: string; px: number; bold: boolean;
  color: string; bg: string; contrast: number; clipped: boolean;
};

/** Visible label texts on the current screen, with font size, colours, contrast and clipping. */
// Root: a control name (screen, pop-up, gallery) or a CSS selector ('body', '[role=listbox]') for overlays drawn outside the
// screen's control tree, e.g. an open library dropdown's options.
export const readTexts = (screenControl: string): TextInfo[] => {
  const parse = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const hex = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const over = (top: any, under: any) => ({ r: top.r * top.a + under.r * (1 - top.a), g: top.g * top.a + under.g * (1 - top.a), b: top.b * top.a + under.b * (1 - top.a), a: 1 });
  const lum = (c: any) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const root = document.querySelector(/^[\[.#]|^body$/.test(screenControl) ? screenControl : `[data-control-name="${screenControl}"]`);
  if (!root) return [];
  // Everything that can paint behind text: opaque/translucent backgrounds and images, in document (paint) order.
  // Power Apps draws shapes as siblings of labels (manual layout), so parents alone aren't enough.
  const painters = [root, ...root.querySelectorAll('*')].map(e => {
    const el = e as HTMLElement;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || getComputedStyle(el).visibility === 'hidden') return null;
    const isImg = el.tagName === 'IMG' || getComputedStyle(el).backgroundImage !== 'none';
    const c = parse(getComputedStyle(el).backgroundColor);
    return (c.a > 0 || isImg) ? { el, r, c, isImg } : null;
  }).filter(Boolean) as { el: HTMLElement; r: DOMRect; c: any; isImg: boolean }[];
  const bgOf = (label: HTMLElement) => {
    const lr = label.getBoundingClientRect(); const x = lr.left + lr.width / 2, y = lr.top + lr.height / 2;
    const under = painters.filter(p => p.r.left <= x && x <= p.r.right && p.r.top <= y && y <= p.r.bottom
      && !label.contains(p.el)
      && (p.el.contains(label) || (p.el.compareDocumentPosition(label) & Node.DOCUMENT_POSITION_FOLLOWING)));
    let start = under.length - 1;                       // topmost painter under the label
    while (start > 0 && under[start].c.a < 1 && !under[start].isImg) start--;   // find the first opaque layer
    if (under[start]?.isImg) return null;               // text over an image: contrast can't be measured
    // Base layer = the screen fill (scrolled content outside the screen's box still sits on it), not white.
    const screenFill = parse(getComputedStyle(root).backgroundColor);
    let bg = screenFill.a >= 1 ? screenFill : { r: 255, g: 255, b: 255, a: 1 };
    for (let i = Math.max(start, 0); i < under.length; i++) if (!under[i].isImg) bg = over(under[i].c, bg);
    return bg;
  };
  const seen: Record<string, number> = {};
  return [...root.querySelectorAll('.appmagic-label-text')].filter(e => {
    const el = e as HTMLElement; const r = el.getBoundingClientRect();
    return el.offsetParent !== null && r.width > 0 && r.height > 0 && el.innerText.trim() !== '' && getComputedStyle(el).visibility !== 'hidden';
  }).map(e => {
    const el = e as HTMLElement; const cs = getComputedStyle(el);
    const ctrl = el.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?';
    const text = el.innerText.trim().replace(/\s+/g, ' ').slice(0, 60);
    const base = `${ctrl}|${text}`; seen[base] = (seen[base] ?? 0) + 1;
    let fg = parse(cs.color); const fgAlpha = fg.a; const bg = bgOf(el) ?? { r: NaN, g: NaN, b: NaN, a: 1 };
    if (fg.a < 1 && !isNaN(bg.r)) fg = over(fg, bg);
    const l1 = lum(fg), l2 = lum(bg);
    const box = el.closest('.appmagic-label') as HTMLElement | null;
    const clipped = text.endsWith('…') || (!!box && (el.scrollHeight > box.clientHeight + 1 || el.scrollWidth > box.clientWidth + 1));
    return {
      key: `${base}|${seen[base]}`, control: ctrl, text, px: parseFloat(cs.fontSize), bold: Number(cs.fontWeight) >= 600,
      color: hex(fg), bg: isNaN(bg.r) ? 'image' : hex(bg),
      contrast: isNaN(bg.r) ? 99 : Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100, clipped, fgAlpha,
    };
  }).filter(t => t.fgAlpha > 0).map(({ fgAlpha, ...t }) => t); // fully transparent text = invisible hit buttons
};

/** Screen fill and every opaque background used inside the screen. */
export const readColours = (screenControl: string) => {
  const hex = (c: string) => { const m = c.match(/[\d.]+/g)!.map(Number); return { hex: '#' + m.slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase(), a: m.length > 3 ? m[3] : 1 }; };
  const root = document.querySelector(/^[\[.#]|^body$/.test(screenControl) ? screenControl : `[data-control-name="${screenControl}"]`) as HTMLElement | null;
  if (!root) return { screenBg: '', backgrounds: [] as { control: string; hex: string }[] };
  const backgrounds: { control: string; hex: string }[] = [];
  for (const e of root.querySelectorAll('*')) {
    const el = e as HTMLElement; const r = el.getBoundingClientRect();
    if (el.offsetParent === null || r.width < 2 || r.height < 2) continue;
    const c = hex(getComputedStyle(el).backgroundColor);
    if (c.a >= 1) backgrounds.push({ control: el.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?', hex: c.hex });
  }
  return { screenBg: hex(getComputedStyle(root).backgroundColor).hex, backgrounds };
};

/** Does the app canvas fill the browser window? `canvas` = layout size; `drawn` = size on screen. They differ when the app
 *  uses "Scale to fit" (a fixed design size scaled by CSS: `scaled` true) – judge fit and targets on `drawn` then. */
export const readFit = () => {
  const c = document.querySelector('.app-canvas') as HTMLElement | null;
  const r = c?.getBoundingClientRect();
  return { canvas: c ? [c.offsetWidth, c.offsetHeight] : [0, 0], drawn: r ? [Math.round(r.width), Math.round(r.height)] : [0, 0],
    window: [innerWidth, innerHeight], scaled: !!c && !!r && Math.abs(r.width - c.offsetWidth) > 2 };
};

/** Size of the named buttons that are visible on the current screen. */
export const readTargets = (names: string[]) => {
  const out: { name: string; w: number; h: number }[] = [];
  for (const b of document.querySelectorAll('button')) {
    const name = (b.getAttribute('aria-label') || (b as HTMLElement).innerText || '').replace(/, selected$/, '').trim();
    const r = b.getBoundingClientRect();
    if (names.includes(name) && (b as HTMLElement).offsetParent !== null && r.width > 0) out.push({ name, w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
};

/** A cheap fingerprint of what's rendered, used to wait until the screen stops changing. */
export const renderFingerprint = () => {
  const labels = [...document.querySelectorAll('.appmagic-label-text')].filter(e => (e as HTMLElement).offsetParent !== null);
  return `${labels.length}|${labels.map(e => (e as HTMLElement).innerText.length).reduce((a, b) => a + b, 0)}|${document.body.scrollHeight}`;
};

export type ControlsInfo = ReturnType<typeof readControls>;

/** Everything a form/design/readability check needs from ONE screen, in one pass (complements readTexts, which covers
 *  labels only): buttons (fill, caption, radius, disabled), HTML text (incl. coloured spans such as a red asterisk),
 *  text inputs (fill, border, radius, text + placeholder colour, max length), toggles (track/knob colour, checked, drawn
 *  and control size), every contrast (text 4.5/3:1, borders and toggle tracks 3:1 – WCAG 1.4.11), clipping, and the
 *  buttons filled with `primary`. Backgrounds = what is painted under the element (sibling shapes such as a selection
 *  highlight count), over the screen fill. Call: `frame.evaluate(readControls, ['scrX', primaryHex])` (primary '' = skip that list). */
export const readControls = ([screenControl, primary]: [string, string]) => {
  const parse = (c: string) => { const m = (c.match(/[\d.]+/g) ?? ['0', '0', '0', '0']).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 }; };
  const hexOf = (c: { r: number; g: number; b: number }) => '#' + [c.r, c.g, c.b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();
  const over = (t: any, u: any) => ({ r: t.r * t.a + u.r * (1 - t.a), g: t.g * t.a + u.g * (1 - t.a), b: t.b * t.a + u.b * (1 - t.a), a: 1 });
  const lumH = (h: string) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const n = parseInt(h.slice(1), 16); return 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
  const ratio = (a: string, b: string) => { if (!/^#/.test(a) || !/^#/.test(b)) return 99; const x = lumH(a), y = lumH(b); return Math.round(((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)) * 100) / 100; };
  const vis = (e: Element | null) => !!e && (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
  const root = document.querySelector(/^[\[.#]|^body$/.test(screenControl) ? screenControl : `[data-control-name="${screenControl}"]`) as HTMLElement | null;
  if (!root) return null;
  const name = (e: Element) => e.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?';
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; };
  const fillOf = (wrap: Element) => (wrap.querySelector('.appmagic-borderfill-container') ?? wrap) as HTMLElement;
  const opaqueHex = (c: string) => parse(c).a >= 0.99 ? hexOf(parse(c)) : null;
  // Painted background under the centre of `el`, ignoring `el` itself and its descendants (same idea as readTexts).
  const painters = [root, ...root.querySelectorAll('*')].map(e => { const el = e as HTMLElement; const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1 || !vis(el) && el !== root) return null;
    const c = parse(getComputedStyle(el).backgroundColor); const img = el.tagName === 'IMG' || getComputedStyle(el).backgroundImage !== 'none';
    return (c.a > 0 || img) ? { el, r, c, img } : null; }).filter(Boolean) as { el: HTMLElement; r: DOMRect; c: any; img: boolean }[];
  const bgUnder = (el: Element, ignore: Element = el) => {
    const lr = el.getBoundingClientRect(); const x = lr.left + lr.width / 2, y = lr.top + lr.height / 2;
    const under = painters.filter(p => p.r.left <= x && x <= p.r.right && p.r.top <= y && y <= p.r.bottom && !ignore.contains(p.el) && !p.img
      && (p.el.contains(ignore) || (p.el.compareDocumentPosition(ignore) & Node.DOCUMENT_POSITION_FOLLOWING)));
    let i = under.length - 1; while (i > 0 && under[i].c.a < 1) i--;
    const sf = parse(getComputedStyle(root).backgroundColor); let bg = sf.a >= 1 ? sf : { r: 255, g: 255, b: 255, a: 1 };
    for (let k = Math.max(i, 0); k < under.length; k++) bg = over(under[k].c, bg);
    return hexOf(bg);
  };
  const font = (e: HTMLElement) => { const cs = getComputedStyle(e); const c = parse(cs.color); return { px: parseFloat(cs.fontSize), weight: Number(cs.fontWeight), color: hexOf(c), alpha: c.a }; };
  const large = (px: number, w: number) => px >= 24 || (w >= 600 && px >= 18.67);
  const clippedEl = (e: HTMLElement) => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1 || /…$/.test(e.innerText.trim());

  // Buttons (classic Button, icon/image buttons). Transparent captions (invisible hit areas) are skipped for contrast.
  // <button>s, library controls drawn as div[role=button] (e.g. a dropdown field) and list options (role=option, e.g. an open
  // dropdown's items); a role=button/option inside a <button> is skipped.
  const buttons = [...root.querySelectorAll<HTMLElement>('button, [role=button], [role=option]')].filter(b => b.tagName === 'BUTTON' || !b.closest('button')).filter(vis).map(b => {
    const wrap = (b.closest('[data-control-name]') ?? b) as HTMLElement; const fill = fillOf(wrap); const fcs = getComputedStyle(fill);   // overlays (e.g. a dropdown's options) may have no control ancestor
    const cap = (wrap.querySelector('.appmagic-button-label') ?? wrap.querySelector('.appmagic-button') ?? b) as HTMLElement;
    const f = font(cap); const own = opaqueHex(fcs.backgroundColor); const bg = own ?? bgUnder(fill, wrap);
    const srOnly = b.classList.contains('appmagic-image-button');   // Image control's button: its text is the accessible name only, never drawn
    // A caption covered by another control (e.g. a full-screen scrim's label behind a pop-up sheet) is never seen.
    const cr = cap.getBoundingClientRect(); const top = document.elementFromPoint(cr.left + cr.width / 2, cr.top + cr.height / 2);
    const covered = !!top && !wrap.contains(top);
    return { control: name(b), name: (b.getAttribute('aria-label') || b.innerText || '').trim(), ...box(b), disabled: (b as HTMLButtonElement).disabled === true || b.getAttribute('aria-disabled') === 'true',
      fill: own, border: parseFloat(fcs.borderTopWidth) > 0 ? `${parseFloat(fcs.borderTopWidth)}px ${opaqueHex(fcs.borderTopColor) ?? 'transparent'}` : null,
      radius: parseFloat(fcs.borderTopLeftRadius), caption: cap.innerText.trim(), ...f, bg, visibleText: !srOnly && !covered && f.alpha > 0 && cap.innerText.trim() !== '',
      contrast: ratio(f.color, bg), large: large(f.px, f.weight), clipped: cap !== b && clippedEl(cap) };
  });

  // HTML text: every element that directly holds text, so a coloured <span> (e.g. a required asterisk) is measured too.
  // Only text the user can see now is judged: its centre must be inside the window and not covered by another control or scrolled out
  // of its container. Measure a long or scrolling form again after scrolling each part into view.
  const seen = (e: HTMLElement, wrap: Element) => { const r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top && wrap.contains(top); };
  const html = [...root.querySelectorAll('.appmagic-htmlviewer')].filter(vis).filter(v => seen(v as HTMLElement, v.closest('[data-control-name]') ?? v)).flatMap(v => {
    const viewer = v as HTMLElement;
    const holders = [viewer, ...viewer.querySelectorAll('*')].map(x => x as HTMLElement)
      .filter(x => [...x.childNodes].some(n => n.nodeType === 3 && n.textContent!.trim()));
    return holders.map(h => { const f = font(h); const bg = bgUnder(viewer, viewer.closest('[data-control-name]') ?? viewer);
      return { control: name(viewer), text: [...h.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent!.trim()).join(' ').slice(0, 60),
        ...f, bg, contrast: ratio(f.color, bg), large: large(f.px, f.weight), clipped: clippedEl(viewer) }; });
  });

  // Text inputs and text areas.
  const inputs = [...root.querySelectorAll('textarea, input[type="text"], input:not([type])')].filter(vis).map(e => {
    const el = e as HTMLInputElement; const wrap = el.closest('[data-control-name]') ?? el; const fill = fillOf(wrap); const fcs = getComputedStyle(fill);
    const f = font(el); const own = opaqueHex(fcs.backgroundColor); const field = own ?? bgUnder(fill, wrap);
    const outside = bgUnder(wrap, wrap); const borderColor = opaqueHex(fcs.borderTopColor) ?? field;
    const ph = parse(getComputedStyle(el, '::placeholder').color);
    const fieldRgb = { r: parseInt(field.slice(1, 3), 16), g: parseInt(field.slice(3, 5), 16), b: parseInt(field.slice(5, 7), 16), a: 1 };
    const phHex = hexOf(ph.a < 1 ? over(ph, fieldRgb) : ph);
    return { control: name(el), name: el.getAttribute('aria-label') ?? '', ...box(fill), fill: own, border: `${parseFloat(fcs.borderTopWidth)}px ${borderColor}`,
      radius: parseFloat(fcs.borderTopLeftRadius), ...f, value: el.value, maxLength: el.maxLength, placeholder: el.placeholder,
      textContrast: ratio(f.color, field), placeholderColor: phHex, placeholderContrast: el.placeholder ? ratio(phHex, field) : 99,
      borderContrast: Math.min(ratio(borderColor, field), ratio(borderColor, outside)), outside };
  });

  // Toggles: track = largest painted part, knob = smallest; contrast of the track against what's behind the control.
  const toggles = [...root.querySelectorAll('[role=switch], [role=checkbox]')].filter(vis).map(e => {
    const sw = e as HTMLElement; const wrap = sw.closest('[data-control-name]') ?? sw;
    const parts = [sw, ...sw.querySelectorAll('*')].map(x => x as HTMLElement).filter(x => vis(x) && parse(getComputedStyle(x).backgroundColor).a >= 0.99)
      .map(x => ({ c: hexOf(parse(getComputedStyle(x).backgroundColor)), a: x.getBoundingClientRect().width * x.getBoundingClientRect().height })).sort((a, b) => b.a - a.a);
    const behind = bgUnder(wrap, wrap);
    const track = parts[0]?.c ?? null;
    return { control: name(sw), name: sw.getAttribute('aria-label') ?? '', role: sw.getAttribute('role'), checked: sw.getAttribute('aria-checked') === 'true',
      ...box(sw), controlBox: box(wrap), track, knob: parts.length > 1 ? parts[parts.length - 1].c : null, behind,
      trackContrast: track ? ratio(track, behind) : 0 };
  });

  const primaryFilled = primary ? buttons.filter(b => b.fill === primary.toUpperCase()).map(b => b.control) : [];
  const c = document.querySelector('.app-canvas') as HTMLElement | null;
  return { screenBg: hexOf(parse(getComputedStyle(root).backgroundColor)), buttons, html, inputs, toggles, primaryFilled,
    fit: { canvas: c ? [c.offsetWidth, c.offsetHeight] : [0, 0], drawn: c ? [Math.round(c.getBoundingClientRect().width), Math.round(c.getBoundingClientRect().height)] : [0, 0], window: [innerWidth, innerHeight], scaled: !!c && Math.abs(c.getBoundingClientRect().width - c.offsetWidth) > 2 } };
};

/** Judge a readControls() result against WCAG AA: text 4.5:1 (3:1 large), placeholder 4.5:1, borders and toggle
 *  tracks 3:1; disabled buttons are exempt (listed separately). Returns readable problem lines. */
export const judgeControls = (m: NonNullable<ControlsInfo>) => {
  const low: string[] = []; const exempt: string[] = [];
  for (const b of m.buttons.filter(b => b.visibleText)) {
    const need = b.large ? 3 : 4.5;
    if (b.contrast < need) (b.disabled ? exempt : low).push(`button "${b.caption}" ${b.color} on ${b.bg} = ${b.contrast}:1${b.disabled ? ' (disabled, exempt)' : ''}`);
  }
  for (const h of m.html) if (h.contrast < (h.large ? 3 : 4.5)) low.push(`text "${h.text}" ${h.color} on ${h.bg} = ${h.contrast}:1`);
  for (const i of m.inputs) {
    if (i.value && i.textContrast < 4.5) low.push(`input "${i.name}" text ${i.color} on field = ${i.textContrast}:1`);
    if (i.placeholder && !i.value && i.placeholderContrast < 4.5) low.push(`input "${i.name}" hint "${i.placeholder}" ${i.placeholderColor} = ${i.placeholderContrast}:1`);
    if (i.borderContrast < 3) low.push(`input "${i.name}" border ${i.border} = ${i.borderContrast}:1 (needs 3:1)`);
  }
  for (const t of m.toggles) if (t.trackContrast < 3) low.push(`${t.role} "${t.name}" ${t.checked ? 'On' : 'Off'} track ${t.track} on ${t.behind} = ${t.trackContrast}:1 (needs 3:1)`);
  const clipped = [...m.buttons.filter(b => b.clipped && b.visibleText).map(b => `button "${b.caption}"`), ...new Set(m.html.filter(h => h.clipped).map(h => `text in ${h.control}`))];
  return { low, exempt, clipped };
};

/** Layout problems a person sees but no single control reports (QACHK-MANUAL-BOUNDS, QACHK-PRIMARY-ACTION-REACHABILITY):
 *  - `overlaps`: two visible texts drawn over each other (> 4 px both ways) – e.g. a long title running into a badge;
 *  - `outside`: a visible text or button reaching past the app's right edge (cut off, or a sideways scrollbar);
 *  - `actions`: each named primary action – found, on screen after scrolling it into view, and what is drawn at its centre
 *    (another control covering it is listed with that control's name; a tap there may still work, see tapUncovered()).
 *  Call: `frame.evaluate(readLayout, ['scrX', ['Send', 'Save']])`. */
export const readLayout = ([screenControl, actions]: [string, string[]]) => {
  const root = (/^[\[.#]|^body$/.test(screenControl) ? document.querySelector(screenControl) : document.querySelector(`[data-control-name="${screenControl}"]`)) as HTMLElement | null;
  const canvas = (document.querySelector('.app-canvas') as HTMLElement | null)?.getBoundingClientRect();
  if (!root || !canvas) return null;
  const shown = (e: Element) => (e as HTMLElement).offsetParent !== null && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden';
  const owner = (e: Element) => e.closest('[data-control-name]')?.getAttribute('data-control-name') ?? '?';
  const texts = [...root.querySelectorAll('.appmagic-label-text')].filter(e => shown(e) && (e as HTMLElement).innerText.trim())
    .map(e => { const r = e.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(e);
      const t = range.getBoundingClientRect();   // the text itself, not the label box
      return { name: owner(e), text: (e as HTMLElement).innerText.trim().slice(0, 40), r: t.width ? t : r, el: e }; });
  // Texts in different scroll layers (a list scrolling under a fixed header / bottom nav) pass under each other by design: only
  // texts in the same layer can overlap. (A pilot list's rows under its bottom nav were reported as overlaps.)
  const layer = (e: Element) => { for (let p = e.parentElement; p && p !== root.parentElement; p = p.parentElement) if (p.matches('[data-control-part="gallery-item"]') || /auto|scroll/.test(getComputedStyle(p).overflowY)) return p; return root; };
  const overlaps: string[] = [];
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    if (layer(texts[i].el) !== layer(texts[j].el)) continue;
    const a = texts[i].r, b = texts[j].r;
    const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (w > 4 && h > 4 && texts[i].name !== texts[j].name) overlaps.push(`"${texts[i].text}" (${texts[i].name}) over "${texts[j].text}" (${texts[j].name})`);
  }
  const outside = [...texts.map(t => ({ name: t.name, r: t.r, el: t.el })), ...[...root.querySelectorAll('button')].filter(shown).map(b => ({ name: owner(b), r: b.getBoundingClientRect(), el: b as Element }))]
    // rows of a gallery (carousel slides) and items in a sideways-scrolling container are off-screen on purpose
    .filter(x => x.r.right > canvas.right + 2 && !x.el.closest('[data-control-part="gallery-item"], [role=listitem]') && !(() => { for (let p = x.el.parentElement; p && p !== root.parentElement; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true; return false; })())
    .map(x => `${x.name} ends ${Math.round(x.r.right - canvas.right)} px past the right edge`);
  const buttons = [...root.querySelectorAll('button, [role=button]')] as HTMLElement[];
  const actionsOut = actions.map(name => {
    const b = buttons.find(x => (x.getAttribute('aria-label') || x.innerText || '').replace(/, selected$/, '').trim() === name);
    if (!b) return { name, found: false, onScreen: false, coveredBy: '' };
    b.scrollIntoView({ block: 'nearest' });
    const r = b.getBoundingClientRect();
    const onScreen = shown(b) && r.top >= canvas.top - 1 && r.bottom <= canvas.bottom + 1 && r.left >= canvas.left - 1 && r.right <= canvas.right + 1;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const coveredBy = top && !b.contains(top) && !top.contains(b) ? owner(top) : '';
    return { name, found: true, onScreen, coveredBy: coveredBy === owner(b) ? '' : coveredBy };
  });
  return { overlaps, outside: [...new Set(outside)], actions: actionsOut };
};
