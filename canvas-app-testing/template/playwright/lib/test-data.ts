import { Dataverse } from './dataverse';

/** Name prefix for rows this run creates: TEST-<story>-<runId>-  (e.g. TEST-US02-1764755000-F01).
 *  Clean up only rows starting with this run's prefix, so two people testing the same story never delete each other's rows. */
export const testPrefix = (story: string) => `TEST-${story}-${process.env.TEST_RUN_ID ?? 'manual'}-`;
/** True for a value created by THIS run in ANY story (TEST-<story>-<runId>-…). restore() should delete leftovers with this
 *  (e.g. every row of a table whose name column starts with 'TEST-' and fromThisRun(name)), so adding a story needs no
 *  teardown change and a crash in any story is still cleaned up. */
export const fromThisRun = (v: string | null | undefined) => !!v && v.startsWith('TEST-')
  && [process.env.TEST_RUN_ID ?? 'manual', ...(process.env.TEST_PRIOR_RUN_IDS ?? '').split(',').filter(Boolean)].some(id => v.includes(`-${id}-`));
// (TEST_PRIOR_RUN_IDS: runs that stopped before their teardown – their rows are cleaned up by this run. global-setup.ts)

/** Read-back check for a restore step: throws (so the step shows FAILED and the snapshot is kept) when a field differs. */
export function verifySame(now: Record<string, unknown>, before: Record<string, unknown>, fields: string[]) {
  const diff = fields.filter(k => (now?.[k] ?? null) !== (before?.[k] ?? null));
  if (diff.length) throw new Error(`verify failed: ${diff.map(k => `${k}=${now?.[k]} (want ${before?.[k]})`).join(', ')}`);
  return `restored and verified (${fields.length} field(s))`;
}

// APP-SPECIFIC: the Dataverse data the tests change, and how to put it back.
// snapshot() runs once before the first test; restore() runs once after the last (global-teardown.ts).
// Records the tests create should use a TEST- prefix; list them in the test's evidence.actual().
// Example (see examples/contoso-hub): read the signed-in user's settings rows; restore() PATCHes them back.

export async function snapshot(dv: Dataverse): Promise<unknown> {
  return {};   // TODO: return what the tests will change, e.g. await dv.get(`<table>?$filter=…`)
}

export async function restore(dv: Dataverse, snap: any): Promise<string> {
  void dv; void snap;
  // TODO: one step per thing to put back, so one failing step doesn't stop the others. Read each restored row back and
  // compare (verifySame) – a step that only PATCHes can report "done" while the data is still wrong. e.g.
  //   ['settings', async () => { for (const r of snap.rows) await dv.patch(`<table>(${r.id})`, {...});
  //                              return verifySame(await dv.get(`<table>(${snap.rows[0].id})`), snap.rows[0], ['<col>']); }],
  //   ['TEST- rows', async () => { /* delete rows where fromThisRun(<tag column>) */ }],
  // Anything a probe's or a test's seed() changes on an EXISTING row must be in snapshot()/restore() too: a run stopped by
  // a time limit skips the test's finally, and only the snapshot gets that row back.
  return eachStep([]);
}

/** Runs each restore step on its own: a failing step is reported ("<name>: FAILED – …") and the next one still runs. */
export async function eachStep(steps: [string, () => Promise<string | void>][]): Promise<string> {
  const out: string[] = [];
  for (const [name, run] of steps) {
    try { out.push(`${name}: ${(await run()) || 'done'}`); }
    catch (e) { out.push(`${name}: FAILED – ${String(e).slice(0, 200)}`); }
  }
  return out.length ? out.join('; ') : 'Nothing to restore';
}

/** Who the run is signed in as (shown in the Excel summary). */
export async function runUser(dv: Dataverse) {
  const who = await dv.get('WhoAmI');
  const u = await dv.get(`systemusers(${who.UserId})?$select=internalemailaddress`);
  return u.internalemailaddress as string;
}
