import { Dataverse } from './dataverse';

/** Name prefix for rows this run creates: TEST-<story>-<runId>-  (e.g. TEST-US02-1764755000-F01).
 *  Clean up only rows starting with this run's prefix, so two people testing the same story never delete each other's rows.
 *  A function (not a constant): the run ID is set by global-setup, after this file may already be loaded. */
export const testPrefix = (story: string) => `TEST-${story}-${process.env.TEST_RUN_ID ?? 'manual'}-`;

// APP-SPECIFIC: the Dataverse data the tests change, and how to put it back.
// snapshot() runs once before the first test; restore() runs once after the last (global-teardown.ts).
// Records the tests create start with testPrefix(<story>); list them in the test's evidence.actual().

/** Feedback rows created by the US-02 tests in this run start with this (cnt_description). */
export const feedbackPrefix = () => testPrefix('US02');

/** Contoso Hub: the signed-in user's theme / text-size rows (CNT_UserSettings). */
export async function snapshot(dv: Dataverse) {
  return dv.mySettings();
}

export async function restore(dv: Dataverse, snap: Awaited<ReturnType<typeof snapshot>>) {
  for (const r of snap.rows) await dv.patch(`cnt_usersettings(${r.cnt_usersettingid})`, { cnt_theme: r.cnt_theme, cnt_textsize: r.cnt_textsize });
  // Delete the feedback rows this run created – only rows with this run's prefix, never anyone else's.
  const created = await dv.feedbackRows(feedbackPrefix());
  for (const r of created) await dv.call('DELETE', `cnt_feedbacks(${r.cnt_feedbackid})`);
  return `Restored ${snap.rows.length} settings row(s) for ${snap.email}; deleted ${created.length} test feedback row(s) (prefix ${feedbackPrefix()})` +
    (created.length ? `: ${created.map(r => `${r.cnt_newcolumn} "${r.cnt_description.slice(0, 40)}"`).join(', ')}` : '');
}

/** Who the run is signed in as (shown in the Excel summary). */
export async function runUser(dv: Dataverse) {
  const who = await dv.get('WhoAmI');
  const u = await dv.get(`systemusers(${who.UserId})?$select=internalemailaddress`);
  return u.internalemailaddress as string;
}
