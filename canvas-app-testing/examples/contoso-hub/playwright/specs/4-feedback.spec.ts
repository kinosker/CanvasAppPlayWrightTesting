import { test, expect } from '../lib/fixtures';
import { title } from '../lib/cases';
import { config, feedback, fbTokens, fbSizes, textScale, Theme } from '../lib/config';
import { choice } from '../lib/dataverse';
import { fb, openFresh, leave, toggleFollow, pickFace, noBanner, bannerShows, selectedFaces, interceptSave, measure } from '../lib/feedback';
import { testPrefix } from '../lib/test-data';
const P = testPrefix('US02');   // this run's prefix for rows the tests create

// US-02 Suggest Feedback – unit, functional and design checks (Play mode, 390×844).
// Every test opens the form fresh from Settings. Records the tests save start with testPrefix('US02') (TEST-US02-<runId>-) and are deleted
// after the run (lib/test-data.ts restore()); each saving test also clears its own prefix first, so a retry starts clean.

const theThanks = feedback.thanks;

test.describe('US-02 Suggest Feedback – form', () => {
  test(title('TC-FB-U-01'), async ({ app, evidence }) => {
    await app.setTheme('Light');
    await app.setTextSize('Default');
    const settings = fb(app).settings;
    for (const t of ['HELP & FEEDBACK', 'Suggest Feedback', 'Ideas to make Contoso Hub better'])
      await expect(settings.getByText(t, { exact: true }).first(), `Settings shows "${t}"`).toBeVisible();
    await evidence.shot('settings');
    await app.tap('Suggest Feedback');
    const f = fb(app);
    await expect(f.screen).toBeVisible();
    await app.settle();
    const header = await f.screen.locator('[data-control-name="lblHubHeaderTitle"]').innerText();
    for (const name of feedback.faces) await expect(f.face(name)).toBeVisible();
    await expect(app.frame.getByRole('list', { name: feedback.ratingList })).toBeVisible();
    await expect(f.idea).toBeVisible();
    await expect(f.idea).toHaveAttribute('placeholder', feedback.hint);
    await expect(f.follow).toBeVisible();
    await expect(f.send).toHaveText('Send');
    await evidence.shot('feedback');
    evidence.actual(`Settings: HELP & FEEDBACK › Suggest Feedback ("Ideas to make Contoso Hub better"). Feedback screen: header "${header.trim()}"; faces ${feedback.faces.join(', ')}; text box with hint "${feedback.hint}"; follow-up switch; Send`);
    expect(header.trim()).toBe('Suggest Feedback');
  });

  test(title('TC-FB-U-02'), async ({ app, evidence }) => {
    const f = fb(app);
    const seen: string[] = [];
    const record = async (step: string) => { const d = await f.send.isDisabled(); seen.push(`${step}: ${d ? 'disabled' : 'enabled'}`); return d; };
    await openFresh(app);
    const a = await record('(a) nothing');
    await pickFace(app, 'Great');
    const b = await record('(b) Great only');
    await leave(app);
    await app.tap('Suggest Feedback');
    await app.settle();
    await f.idea.fill(`${P}U02`);
    const c = await record('(c) text only');
    await leave(app);
    await app.tap('Suggest Feedback');
    await app.settle();
    await pickFace(app, 'Great');
    await f.idea.fill('   \n   \n  ');
    await app.settle();
    const d = await record('(d) Great + spaces/line breaks');
    await f.idea.fill(`${P}U02`);
    await expect(f.send).toBeEnabled();
    const e = await record('(e) Great + text');
    await evidence.shot('enabled');
    await f.idea.fill('');
    await expect(f.send).toBeDisabled();
    const g = await record('(f) text cleared');
    await evidence.shot('cleared');
    await leave(app);                                   // nothing is sent
    evidence.actual(`Send – ${seen.join('; ')}`);
    expect({ a, b, c, d, e, f: g }).toEqual({ a: true, b: true, c: true, d: true, e: false, f: true });
  });

  test(title('TC-FB-U-03'), async ({ app, evidence }) => {
    await openFresh(app);
    const f = fb(app);
    const log: string[] = [];
    const wrong: string[] = [];
    for (const name of feedback.faces) {
      await pickFace(app, name);
      await expect.poll(() => selectedFaces(app)).toEqual([name]);
      const m = (await measure(app, fbTokens.Light.Primary)).faces.find(x => x.caption === name)!;
      log.push(`${name}: highlighted ${JSON.stringify(await selectedFaces(app))}, fill ${m.hlBg}, border ${m.hlBorder}, caption ${m.color} ${m.weight}`);
      if (m.hlBg !== fbTokens.Light.PrimarySoft) wrong.push(`${name} highlight ${m.hlBg}`);
      if (!m.hlBorder?.endsWith(fbTokens.Light.Primary)) wrong.push(`${name} border ${m.hlBorder}`);
      if (m.color !== fbTokens.Light.PrimaryText || m.weight < 700) wrong.push(`${name} caption ${m.color} weight ${m.weight}`);
    }
    await evidence.shot();
    await leave(app);
    evidence.actual(log.join(' ; '));
    expect(wrong, wrong.join('\n')).toEqual([]);
  });

  test(title('TC-FB-U-04'), async ({ app, evidence }) => {
    await openFresh(app);
    const f = fb(app);
    const states = [await f.follow.getAttribute('aria-checked')];
    if (states[0] === 'true') {                        // starts On as expected: tap → Off, tap → On
      await toggleFollow(app);
      states.push(await f.follow.getAttribute('aria-checked'));
      await evidence.shot('off');
      await toggleFollow(app);
      states.push(await f.follow.getAttribute('aria-checked'));
      await evidence.shot('on');
    } else await evidence.shot('start');
    await leave(app);
    const word = (s: string | null) => (s === 'true' ? 'On' : 'Off');
    evidence.actual(`Switch "${feedback.followSwitch}": ${states.map(word).join(' → ')}`);
    expect(states).toEqual(['true', 'false', 'true']);
  });
});

test.describe('US-02 Suggest Feedback – sending', () => {
  test(title('TC-FB-F-01'), async ({ app, dv, evidence }) => {
    const text = `${P}F01 Make search faster`;
    await dv.deleteFeedback(`${P}F01`);
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Great');
    await f.idea.fill(text);
    await expect(f.follow).toHaveAttribute('aria-checked', 'true');
    await expect(f.send).toBeEnabled();
    await noBanner(app);
    await f.send.click();
    await bannerShows(app, theThanks);
    await expect(f.settings).toBeVisible();
    await evidence.shot();
    await app.settle();
    const rows = await dv.feedbackRows(`${P}F01`);
    const r = rows[0];
    evidence.actual(`Banner "${await app.notifications()}"; on Settings; ${rows.length} row(s)` + (r ? `: ${r.cnt_newcolumn}, rating ${r.cnt_rating}, follow-up ${r.cnt_followup ? 'Yes' : 'No'}, app "${r.appName}", version ${r.cnt_appversion}, email ${r.cnt_cnt_useremail}, HTD ${r.cnt_htd}, cnt_appname "${r.cnt_appname ?? ''}" (agreed: may be empty), description "${r.cnt_description}"` : ''));
    expect(rows).toHaveLength(1);
    expect.soft(r.cnt_description).toBe(text);
    expect.soft(r.cnt_rating).toBe(choice.rating[4]);
    expect.soft(r.cnt_followup).toBe(true);
    expect.soft(r.appName).toBe(feedback.appName);
    expect.soft(r.cnt_appversion).toBe(feedback.appVersion);
    expect.soft(r.cnt_cnt_useremail).toBe(config.testUser);
    expect.soft(r.cnt_htd).toBe(choice.htd.Contoso);
    expect.soft(r.cnt_newcolumn).toMatch(/^FB-\d{6}-\d{6}$/);
  });

  test(title('TC-FB-F-02'), async ({ app, dv, evidence }) => {
    const prefix = `${P}F02`;
    await dv.deleteFeedback(prefix);
    const typed = (prefix + ' ' + 'x'.repeat(feedback.maxLength)).slice(0, feedback.maxLength + 1);   // 2,001 characters
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Not Great');
    await toggleFollow(app);
    await f.idea.fill(typed);
    await app.settle();
    const held = (await f.idea.inputValue()).length;
    await evidence.shot('filled');
    await noBanner(app);
    await f.send.click();
    await bannerShows(app, theThanks);
    await expect(f.settings).toBeVisible();
    const rows = await dv.feedbackRows(prefix);
    const r = rows[0];
    evidence.actual(`Typed ${typed.length} characters, the box held ${held}; ${rows.length} row(s)` + (r ? `: ${r.cnt_newcolumn}, rating ${r.cnt_rating}, follow-up ${r.cnt_followup ? 'Yes' : 'No'}, description length ${r.cnt_description.length}` : ''));
    expect(held).toBe(feedback.maxLength);
    expect(rows).toHaveLength(1);
    expect.soft(r.cnt_rating).toBe(choice.rating[1]);
    expect.soft(r.cnt_followup).toBe(false);
    expect.soft(r.cnt_description).toBe(typed.slice(0, feedback.maxLength));
  });

  test(title('TC-FB-F-03'), async ({ app, dv, evidence }) => {
    const prefix = `${P}F03`;
    await dv.deleteFeedback(prefix);
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Love It!');
    await f.idea.fill(`  ${prefix} trim me  `);
    await expect(f.send).toBeEnabled();
    await noBanner(app);
    const net = await interceptSave(app, 'hold');
    try {
      await f.send.click();
      await expect.poll(() => net.state.saves, { message: 'the save request was sent' }).toBe(1);
      await expect(f.send).toHaveText('Sending…');
      await expect(f.send).toBeDisabled();
      await evidence.shot('sending');
      await f.send.click({ force: true }).catch(() => {});   // second tap while saving
      await f.send.dispatchEvent('click').catch(() => {});
      net.state.release();
      await bannerShows(app, theThanks);
      await expect(f.settings).toBeVisible();
      await app.settle();
    } finally {
      net.state.release();
      await net.stop();
    }
    const rows = await dv.feedbackRows(prefix);
    evidence.actual(`While saving: label "Sending…", disabled; save requests sent: ${net.state.saves}; rows: ${rows.length}` + (rows[0] ? ` (${rows[0].cnt_newcolumn}, rating ${rows[0].cnt_rating}, description "${rows[0].cnt_description}")` : ''));
    expect(net.state.saves).toBe(1);
    expect(rows).toHaveLength(1);
    expect.soft(rows[0].cnt_rating).toBe(choice.rating[5]);
    expect.soft(rows[0].cnt_description).toBe(`${prefix} trim me`);
  });

  test(title('TC-FB-F-04'), async ({ app, dv, evidence }) => {
    const prefix = `${P}F04`;
    await dv.deleteFeedback(prefix);
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Okay');
    await f.idea.fill(prefix);
    await toggleFollow(app);
    await noBanner(app);
    await f.send.click();
    await bannerShows(app, theThanks);
    await expect(f.settings).toBeVisible();
    await evidence.shot('settings');
    await app.tap('Suggest Feedback');
    await expect(f.screen).toBeVisible();
    await app.settle();
    const state = { faces: await selectedFaces(app), text: await f.idea.inputValue(), hint: await f.idea.getAttribute('placeholder'),
      follow: await f.follow.getAttribute('aria-checked'), sendDisabled: await f.send.isDisabled() };
    await evidence.shot('reopened');
    await leave(app);
    const rows = await dv.feedbackRows(prefix);
    evidence.actual(`Returned to Settings after Send (${rows.length} row saved: ${rows[0]?.cnt_newcolumn ?? '–'}). Reopened form: faces highlighted ${JSON.stringify(state.faces)}, text "${state.text}", hint "${state.hint}", switch ${state.follow === 'true' ? 'On' : 'Off'}, Send ${state.sendDisabled ? 'disabled' : 'enabled'}`);
    expect(state).toEqual({ faces: [], text: '', hint: feedback.hint, follow: 'true', sendDisabled: true });
  });

  test(title('TC-FB-F-05'), async ({ app, dv, evidence }) => {
    const prefix = `${P}F05`;
    await dv.deleteFeedback(prefix);
    const anchor = await dv.anyFeedback();
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Good');
    await f.idea.fill(`${prefix} not sent`);
    await toggleFollow(app);
    await leave(app);
    await expect(f.settings).toBeVisible();
    await app.settle();
    const rows = await dv.feedbackRows(prefix);
    await app.tap('Suggest Feedback');
    await expect(f.screen).toBeVisible();
    await app.settle();
    const state = { faces: await selectedFaces(app), text: await f.idea.inputValue(), follow: await f.follow.getAttribute('aria-checked'), sendDisabled: await f.send.isDisabled() };
    await evidence.shot('reopened');
    await leave(app);
    evidence.actual(`Back went to Settings; feedback table query works (${anchor} row sampled); rows starting "${prefix}": ${rows.length}; reopened form: faces ${JSON.stringify(state.faces)}, text "${state.text}", switch ${state.follow === 'true' ? 'On' : 'Off'}, Send ${state.sendDisabled ? 'disabled' : 'enabled'}`);
    expect(anchor, 'anchor: the feedback table returns rows').toBeGreaterThan(0);
    expect(rows).toHaveLength(0);
    expect(state).toEqual({ faces: [], text: '', follow: 'true', sendDisabled: true });
  });

  test(title('TC-FB-F-06'), async ({ app, dv, evidence }) => {
    const prefix = `${P}F06`;
    await dv.deleteFeedback(prefix);
    await openFresh(app);
    const f = fb(app);
    await pickFace(app, 'Great');
    await f.idea.fill(`${prefix} offline`);
    await noBanner(app);
    const net = await interceptSave(app, 'fail');
    let banner = '';
    try {
      await f.send.click();
      await expect.poll(() => net.state.saves, { timeout: 30_000 }).toBeGreaterThan(0).catch(() => {});
      if (net.state.saves === 0) {
        await evidence.shot();
        test.skip(true, 'BLOCKED – the save request could not be intercepted, so a failed save could not be simulated');
      }
      await expect.poll(() => app.notifications(), { timeout: 45_000 }).toContain(feedback.error).catch(() => {});
      banner = await app.notifications();
      await evidence.shot();
    } finally {
      await net.stop();
    }
    await app.settle();
    const state = { onFeedback: await f.screen.isVisible(), faces: await selectedFaces(app), text: await f.idea.inputValue().catch(() => ''),
      label: (await f.send.innerText().catch(() => '')).trim(), enabled: await f.send.isEnabled().catch(() => false) };
    const rows = await dv.feedbackRows(prefix);
    if (state.onFeedback) await leave(app);
    evidence.actual(`Save request failed on purpose (${net.state.saves} attempt(s)). Banner: "${banner}". Still on Feedback: ${state.onFeedback}; faces ${JSON.stringify(state.faces)}; text "${state.text}"; button "${state.label}" ${state.enabled ? 'enabled' : 'disabled'}; rows saved: ${rows.length}`);
    expect(banner).toContain(feedback.error);
    expect(banner).not.toContain(theThanks);
    expect(state).toEqual({ onFeedback: true, faces: ['Great'], text: `${prefix} offline`, label: 'Send', enabled: true });
    expect(rows).toHaveLength(0);
  });
});

test.describe('US-02 Suggest Feedback – Contoso design system', () => {
  test(title('TC-FB-D-01'), async ({ app, evidence }) => {
    const wrong: string[] = [];
    const notes: string[] = [];
    const check = (what: string, got: unknown, want: unknown) => { if (got !== want) wrong.push(`${what}: ${got} (want ${want})`); };
    for (const theme of ['Light', 'Dark'] as Theme[]) {
      const t = fbTokens[theme];
      await openFresh(app, theme, 'Default');
      const f = fb(app);
      const empty = await measure(app, t.Primary);
      check(`${theme} screen`, empty.screenBg, t.Bg);
      check(`${theme} Send disabled fill`, empty.send.bg, t.DisabledBg);
      check(`${theme} Send disabled text`, empty.send.color, t.DisabledText);
      for (const x of empty.faces) {
        check(`${theme} ${x.caption} unselected caption`, x.color, t.TextMuted);
        check(`${theme} ${x.caption} unselected fill`, x.highlighted ? x.hlBg : x.ownBg, 'none');
        check(`${theme} ${x.caption} unselected border`, x.highlighted ? x.hlBorder : x.ownBorder, 0);
      }
      check(`${theme} text box fill`, empty.idea.bg, t.Surface);
      check(`${theme} text box border`, empty.idea.border, `1px ${t.FieldBorder}`);
      check(`${theme} switch On`, empty.toggle.track, t.Primary);
      check(`${theme} follow-up card`, empty.card.bg, t.Surface);
      check(`${theme} follow-up card border`, empty.card.border, t.Border);
      await evidence.shot(`${theme.toLowerCase()}-empty`);

      await pickFace(app, 'Great');
      await f.idea.fill(`${P}D01 colours`);
      await f.idea.focus();
      await app.settle();
      const filled = await measure(app, t.Primary);
      const great = filled.faces.find(x => x.caption === 'Great')!;
      check(`${theme} Send fill`, filled.send.bg, t.Primary);
      check(`${theme} Send text`, filled.send.color, t.OnPrimary);
      check(`${theme} selected fill`, great.hlBg, t.PrimarySoft);
      check(`${theme} selected border`, great.hlBorder?.split(' ')[1], t.Primary);
      check(`${theme} selected caption`, great.color, t.PrimaryText);
      check(`${theme} selected caption bold`, great.weight >= 700, true);
      check(`${theme} text box focused border`, filled.idea.border, `2px ${t.Primary}`);
      check(`${theme} Primary-filled buttons`, filled.primaryFilled.join(','), 'btnFbSend');
      await evidence.shot(`${theme.toLowerCase()}-filled`);

      await toggleFollow(app);
      const off = await measure(app, t.Primary);
      check(`${theme} switch Off`, off.toggle.track, t.DisabledBg);
      notes.push(`${theme}: Send ${empty.send.bg}/${empty.send.color} → ${filled.send.bg}/${filled.send.color}; selected ${great.hlBg} + ${great.hlBorder}, caption ${great.color}; text box ${filled.idea.bg}, ${empty.idea.border} → focused ${filled.idea.border}; switch ${empty.toggle.track} / ${off.toggle.track}; card ${empty.card.bg} + ${empty.card.border}; screen ${empty.screenBg}; Primary buttons: ${filled.primaryFilled.join(',')}`);
      await leave(app);
    }
    evidence.actual((wrong.length ? `${wrong.length} mismatch(es): ${wrong.join(' ; ')} || ` : 'All token colours match. ') + notes.join(' || '));
    expect(wrong, wrong.join('\n')).toEqual([]);
  });

  test(title('TC-FB-D-02'), async ({ app, evidence }) => {
    const wrong: string[] = [];
    const near = (what: string, got: number | undefined, want: number, tol = 0.6) => { if (got === undefined || Math.abs(got - want) > tol) wrong.push(`${what}: ${got} (want ${want})`); };
    await openFresh(app, 'Light', 'Default');
    const d = await measure(app, fbTokens.Light.Primary);
    near('header title px', d.texts.header?.px, fbSizes.headerTitle);
    if ((d.texts.header?.weight ?? 0) < 700) wrong.push(`header title weight ${d.texts.header?.weight}`);
    near('rating question px', d.texts.q1.px, fbSizes.question);
    near('idea question px', d.texts.q2.px, fbSizes.question);
    if (d.texts.q1.weight < 700) wrong.push(`question weight ${d.texts.q1.weight}`);
    near('switch title px', d.texts.followTitle?.px, fbSizes.followTitle);
    if ((d.texts.followTitle?.weight ?? 0) !== 600) wrong.push(`switch title weight ${d.texts.followTitle?.weight} (want 600)`);
    near('switch helper px', d.texts.followHelp?.px, fbSizes.followHelp);
    for (const x of d.faces) near(`${x.caption} caption px`, x.px, fbSizes.faceCaption);
    near('Send px', d.send.px, fbSizes.send);
    if (d.send.weight < 700) wrong.push(`Send weight ${d.send.weight}`);
    near('Send height', d.send.h, fbSizes.sendHeight, 1);
    near('Send radius', d.send.radius, fbSizes.sendRadius, 0.5);
    near('text box radius', d.idea.radius, fbSizes.boxRadius, 0.5);
    near('text box height', d.ideaBox.h, fbSizes.boxHeight, 1.5);
    near('typed text px (Default)', d.idea.px, fbSizes.input);
    near('switch width', d.toggle.ctrlW, fbSizes.switchW, 1);
    near('switch height', d.toggle.ctrlH, fbSizes.switchH, 1);
    await evidence.shot('default');
    await leave(app);

    await openFresh(app, 'Light', 'Large');
    const l = await measure(app, fbTokens.Light.Primary);
    near('rating question px (Large)', l.texts.q1.px, fbSizes.question * textScale.Large);
    near('idea question px (Large)', l.texts.q2.px, fbSizes.question * textScale.Large);
    near('typed text px (Large, never scaled)', l.idea.px, fbSizes.input);
    await evidence.shot('large');
    await leave(app);
    await app.setTextSize('Default');
    evidence.actual((wrong.length ? `${wrong.length} mismatch(es): ${wrong.join(' ; ')} || ` : 'All sizes match. ') +
      `Default: header ${d.texts.header?.px} px/${d.texts.header?.weight}; questions ${d.texts.q1.px}/${d.texts.q2.px} px; switch title ${d.texts.followTitle?.px} px/${d.texts.followTitle?.weight}, helper ${d.texts.followHelp?.px} px; captions ${[...new Set(d.faces.map(x => x.px))].join('/')} px; Send ${d.send.px} px/${d.send.weight}, ${d.send.h} px tall, radius ${d.send.radius}; text box radius ${d.idea.radius}, ${d.ideaBox.h} px tall, text ${d.idea.px} px; switch ${d.toggle.ctrlW}×${d.toggle.ctrlH} (drawn ${d.toggle.w}×${d.toggle.h}). Large: questions ${l.texts.q1.px}/${l.texts.q2.px} px; text ${l.idea.px} px`);
    expect(wrong, wrong.join('\n')).toEqual([]);
  });
});
