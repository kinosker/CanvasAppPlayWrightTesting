// Read-only Dataverse lookups for test DESIGN (step 1), with the package's signed-in browser profile – no token, no app
// registration. GET only: it refuses anything else.
//   npm run dv -- "<entity set + OData query>" ["<query>" …]   e.g. npm run dv -- "cnt_requests?$select=cnt_name,statuscode&$top=5"
//   npm run dv -- --published                                when the app was last published (compare with the source's date)
//   npm run dv -- --metadata <table> [<column>]              columns, or one column's details: choices, max length, date
//                                                            behaviour, auto-number format, calculated/rollup (SourceType)
//   npm run dv -- --tables <text>                            custom tables whose display or logical name contains <text>
// Several lookups in one call share one browser start (~10–20 s each otherwise). Prints JSON (formatted values included).
// Uses .auth/profile (npm run setup + npm run login first), or another signed-in profile folder in PW_PROFILE.
// PowerShell: put each query in SINGLE quotes ('…$select=…'), or $select is read as a variable.
import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const app = JSON.parse(fs.readFileSync(path.join(here, 'app.config.json'), 'utf8'));
const profile = process.env.PW_PROFILE ?? path.join(here, '.auth', 'profile');
const args = process.argv.slice(2);
if (!args.length) { console.error('Usage: npm run dv -- "<query>" ["<query>" …] | --published | --metadata <table> [<column>] | --tables <text>'); process.exit(2); }

// Each job: { title, query, column? }
const jobs = [];
if (args[0] === '--published') jobs.push({ title: 'published', query: `canvasapps?$select=displayname,lastpublishtime,appversion&$filter=canvasappid eq ${app.appId}` });
else if (args[0] === '--tables') jobs.push({ title: 'tables', filter: (args[1] ?? '').toLowerCase(),
  query: `EntityDefinitions?$select=LogicalName,EntitySetName,DisplayCollectionName&$filter=IsCustomEntity eq true` });
else if (args[0] === '--metadata') {
  const [, table, column] = args;
  jobs.push(column
    ? { title: `${table}.${column}`, column: true, query: `EntityDefinitions(LogicalName='${table}')/Attributes(LogicalName='${column}')` }
    : { title: table, query: `EntityDefinitions(LogicalName='${table}')/Attributes?$select=LogicalName,AttributeType,RequiredLevel,IsCustomAttribute&$filter=IsCustomAttribute eq true` });
} else for (const q of args) jobs.push({ title: q, query: q });
if (jobs.some(j => /^\s*(POST|PATCH|PUT|DELETE)\b/i.test(j.query))) { console.error('Read-only: GET queries only.'); process.exit(2); }

// Facts about one column that change test design (§1 of app-source.md), read from its typed metadata.
const KEEP = ['LogicalName', 'AttributeType', 'RequiredLevel', 'MaxLength', 'DateTimeBehavior', 'Format', 'FormatName', 'AutoNumberFormat',
  'MinValue', 'MaxValue', 'Precision', 'SourceType', 'IsValidForCreate', 'IsValidForUpdate', 'DefaultFormValue'];
const TYPED = { Picklist: 'PicklistAttributeMetadata', Status: 'StatusAttributeMetadata', State: 'StateAttributeMetadata',
  String: 'StringAttributeMetadata', Memo: 'MemoAttributeMetadata', DateTime: 'DateTimeAttributeMetadata', Integer: 'IntegerAttributeMetadata',
  Decimal: 'DecimalAttributeMetadata', Double: 'DoubleAttributeMetadata', Money: 'MoneyAttributeMetadata', Boolean: 'BooleanAttributeMetadata' };
const flat = (v) => (v && typeof v === 'object' && 'Value' in v ? v.Value : v);

const ctx = await chromium.launchPersistentContext(profile, { headless: true });
try {
  const page = ctx.pages()[0] ?? await ctx.newPage();
  await page.goto(`${app.orgUrl}/main.aspx`, { waitUntil: 'commit' });
  const end = Date.now() + 90_000;
  while (!page.url().startsWith(app.orgUrl)) {
    if (Date.now() > end) throw new Error('Dataverse sign-in did not finish – run npm run login (or check PW_PROFILE)');
    await new Promise(r => setTimeout(r, 1000));   // poll interval
  }
  const get = (q) => page.evaluate(async (q) => {
    const r = await fetch(`/api/data/v9.2/${q}`, { headers: { Accept: 'application/json', Prefer: 'odata.include-annotations="OData.Community.Display.V1.FormattedValue"' } });
    return { status: r.status, body: await r.json().catch(() => null) };
  }, q);
  for (const job of jobs) {
    let r = await get(job.query);
    if (r.status < 400 && job.column) {
      const kind = TYPED[r.body?.AttributeType];
      const t = kind ? await get(`${job.query}/Microsoft.Dynamics.CRM.${kind}${/Picklist|Status|State|Boolean/.test(kind) ? '?$expand=OptionSet' : ''}`) : r;
      const b = t.status < 400 ? t.body : r.body;
      const out = Object.fromEntries(KEEP.filter(k => b?.[k] !== undefined && b?.[k] !== null && b?.[k] !== '').map(k => [k, flat(b[k])]));
      const opts = b?.OptionSet?.Options ?? [b?.OptionSet?.TrueOption, b?.OptionSet?.FalseOption].filter(Boolean);
      if (opts.length) out.choices = opts.map(x => `${x.Value} = ${x.Label?.UserLocalizedLabel?.Label}${x.State !== undefined ? ` (state ${x.State})` : ''}`);
      if (out.SourceType !== undefined) out.SourceType = `${out.SourceType} (${['simple', 'calculated', 'rollup'][out.SourceType] ?? '?'})`;
      r = { status: 200, body: out };
    }
    if (r.status < 400 && job.filter !== undefined) r.body = { value: r.body.value.filter(e =>
      `${e.LogicalName} ${e.DisplayCollectionName?.UserLocalizedLabel?.Label ?? ''}`.toLowerCase().includes(job.filter))
      .map(e => ({ display: e.DisplayCollectionName?.UserLocalizedLabel?.Label, logicalName: e.LogicalName, entitySet: e.EntitySetName })) };
    if (jobs.length > 1) console.log(`## ${job.title}`);
    if (r.status >= 400) { console.error(`HTTP ${r.status}: ${JSON.stringify(r.body?.error ?? r.body).slice(0, 400)}`); process.exitCode = 1; }
    else console.log(JSON.stringify(r.body?.value ?? r.body, null, 1));
  }
} finally { await ctx.close(); }
