// Data probe – READ-ONLY look at Dataverse reference data while designing tests (lookup tables, hierarchies, who owns
// what, existing records the tests must leave alone). Expected values that come from data (dropdown options, counts)
// should be read at run time with lib/dataverse.ts; use this to SEE the data before writing the plan.
// Copy to specs/9-probe.spec.ts, set the query, run `npm run test:probe`, delete the file when done.
//   PowerShell: $env:QUERY='hub_orgunits?$select=hub_name,hub_level,_hub_parent_value&$orderby=hub_sortorder'; npm run test:probe
//   bash/zsh:   QUERY='hub_orgunits?$select=…' npm run test:probe
// Prints one line per row with formatted values (choice labels, lookup names) next to the raw ones. GET only – never writes.
// Titles start with TC-X-, which the Excel reporter ignores.
import { test } from '../lib/fixtures';

const QUERY = process.env.QUERY ?? 'WhoAmI';   // entity set + OData options, e.g. 'systemusers?$select=fullname&$top=10'
const MAX_ROWS = Number(process.env.MAX_ROWS ?? 50);

test('TC-X-01 data probe', async ({ dv }) => {
  const r = await dv.get(QUERY);
  const rows: Record<string, unknown>[] = Array.isArray(r?.value) ? r.value : [r];
  console.log(`\n== ${QUERY}: ${rows.length} row(s)${rows.length > MAX_ROWS ? `, first ${MAX_ROWS}` : ''}`);
  for (const row of rows.slice(0, MAX_ROWS)) {
    const cells = Object.entries(row).filter(([k]) => !k.startsWith('@odata') && !k.includes('@')).map(([k, v]) => {
      const label = row[`${k}@OData.Community.Display.V1.FormattedValue`];
      return `${k}=${JSON.stringify(v)}${label !== undefined && label !== v ? ` (${label})` : ''}`;
    });
    console.log('  ' + cells.join(' | '));
  }
});
