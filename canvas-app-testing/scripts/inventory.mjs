#!/usr/bin/env node
// App inventory and risk scan for a canvas app source folder (.pa.yaml, from sync_canvas or source control). Read-only.
//
//   node scripts/inventory.mjs <source folder>                    inventory + risk scan (markdown)
//   node scripts/inventory.mjs <source folder> --json out.json    also writes the inventory as JSON
//   node scripts/inventory.mjs <source folder> --screens scrA,scrB      only the risks on the story's screens (App-level kept)
//   node scripts/inventory.mjs <source folder> --check <test-cases.json>   only the name check (add --full for everything)
//        checks every control name and quoted button/field name in the cases against the inventory (exit 1 if any is unknown)
//
// Inventory: screens, controls (type, Text, AccessibleLabel, MaxLength, parent), navigation edges, data sources written,
// timers. Risk scan: formulas that often hide defects; each finding suggests a test case (references/test-design.md §3a).
// No dependencies: a small line-based reader for the .pa.yaml shape that sync_canvas writes.
import fs from 'fs';
import path from 'path';

const [src, ...rest] = process.argv.slice(2);
if (!src || !fs.existsSync(src)) { console.error('Usage: node scripts/inventory.mjs <source folder> [--json out.json] [--check test-cases.json]'); process.exit(2); }
const opt = (k) => { const i = rest.indexOf(k); return i >= 0 ? rest[i + 1] : undefined; };

const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name);
  if (e.isDirectory() && !/^(node_modules|\.git|_build)$/.test(e.name)) walk(p);
  else if (e.name.endsWith('.pa.yaml') && !e.name.startsWith('_')) files.push(p);
} })(src);

// ---- read: controls with their properties (multi-line |- values joined), and their parent / screen
const controls = [];   // { name, type, screen, parent, props, file }
const screens = [];
let app = null;
for (const file of files) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const stack = [];    // { indent, ctl }
  let section = '', screen = '', propsIndent = -1, cur = null, key = '', keyIndent = -1;
  const finishKey = () => { key = ''; keyIndent = -1; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const ind = line.length - line.trimStart().length;
    if (key && ind > keyIndent) { cur.props[key] += (cur.props[key] ? '\n' : '') + line.trim(); continue; }
    finishKey();
    let m;
    if (ind === 0 && (m = line.match(/^(\w+):\s*$/))) { section = m[1]; stack.length = 0; cur = null;
      if (section === 'App') { app = { name: 'App', type: 'App', screen: 'App', parent: '', props: {}, file }; cur = app; }
      continue; }
    if ((section === 'Screens' || section === 'ComponentDefinitions') && ind === 2 && (m = line.match(/^ {2}([\w']+):\s*$/))) {
      screen = m[1]; stack.length = 0;
      cur = { name: screen, type: section === 'Screens' ? 'Screen' : 'Component', screen, parent: '', props: {}, file };
      controls.push(cur); if (section === 'Screens') screens.push(screen);
      stack.push({ indent: ind, ctl: cur }); continue; }
    if ((m = line.match(/^(\s*)- ([\w']+):\s*$/))) {
      while (stack.length && stack[stack.length - 1].indent >= ind) stack.pop();
      cur = { name: m[2], type: '', screen, parent: stack[stack.length - 1]?.ctl.name ?? '', props: {}, file };
      controls.push(cur); stack.push({ indent: ind, ctl: cur }); propsIndent = -1; continue; }
    if (!cur) continue;
    if ((m = line.match(/^\s*Control:\s*(.+)$/))) { cur.type = m[1].trim(); continue; }
    if (/^\s*Properties:\s*$/.test(line)) { propsIndent = ind; continue; }
    if (propsIndent >= 0 && ind > propsIndent && (m = line.match(/^\s*([\w.]+):\s?(.*)$/))) {
      const v = m[2].trim();
      if (v === '|-' || v === '|' || v === '>-') { cur.props[m[1]] = ''; key = m[1]; keyIndent = ind; }
      else cur.props[m[1]] = v;
    }
  }
}
const all = app ? [app, ...controls] : controls;
// Names that are not data sources: named formulas / UDFs in App.Formulas, collections, variables.
const notSource = new Set();
if (app) for (const m of (app.props.Formulas ?? '').matchAll(/^\s*([A-Za-z]\w*)\s*(?:\([^)]*\))?\s*(?::\s*\w+)?\s*=/gm)) notSource.add(m[1]);
for (const c of all) for (const v of Object.values(c.props)) for (const m of v.matchAll(/\b(?:ClearCollect|Collect|Set|UpdateContext\(\{)\s*\(?\s*(\w+)/g)) notSource.add(m[1]);
const isSource = (n) => !!n && !/^'?(col|gbl|loc|var|Self|Parent|ThisItem|ThisRecord)/i.test(n) && !notSource.has(n.replace(/'/g, ''));
const WRITE = /\b(Patch|Remove|RemoveIf|UpdateIf)\(\s*('[^']+'|[A-Za-z]\w*)\s*,/g;
const f = (c, p) => (c.props[p] ?? '').replace(/^=/, '');
// A formula's leading // comment lines aren't its value; a quoted literal is shown without quotes, anything else as written.
const literal = (v) => { const s = v.split('\n').filter(l => !/^\s*=?\s*\/\//.test(l)).join('\n').replace(/^=/, '').trim(); return s.match(/^"([^"]*)"$/)?.[1] ?? s; };
const ancestors = (c) => { const out = []; let p = c.parent; while (p) { const x = controls.find(y => y.name === p && y.screen === c.screen); if (!x) break; out.push(x); p = x.parent; } return out; };

// ---- inventory
const navEdges = [];
const writes = new Set();
for (const c of all) for (const [k, v] of Object.entries(c.props)) {
  for (const m of v.matchAll(/Navigate\(\s*([\w']+)/g)) if (screens.includes(m[1])) navEdges.push(`${c.screen} → ${m[1]} (${c.name}.${k})`);
  for (const m of v.matchAll(WRITE)) if (isSource(m[2])) writes.add(`${m[2].replace(/'/g, '')} (${m[1]})`);
  if (/SubmitForm\(/.test(v)) writes.add('form (SubmitForm)');
}
const inv = {
  source: path.resolve(src), files: files.length, screens,
  controls: controls.filter(c => c.type && c.type !== 'Screen').map(c => ({ name: c.name, type: c.type, screen: c.screen,
    text: literal(f(c, 'Text')).slice(0, 80) || undefined, label: literal(f(c, 'AccessibleLabel')).slice(0, 80) || undefined,
    maxLength: f(c, 'MaxLength') || undefined })),
  navigation: [...new Set(navEdges)], writes: [...writes],
  timers: controls.filter(c => /Timer/i.test(c.type)).map(c => `${c.name} (${c.screen}): Duration ${f(c, 'Duration') || '?'}, Repeat ${f(c, 'Repeat') || 'false'}`),
  appOnError: !!(app && f(app, 'OnError').trim()),
};

// ---- risk scan (each finding: severity, where, formula excerpt ≤ 120 chars, suggested case)
const risks = [];
const add = (sev, rule, where, formula, test) => risks.push({ sev, rule, where, formula: formula.replace(/\s+/g, ' ').slice(0, 120), test });
const forms = controls.filter(c => /Form/.test(c.type));
// App.Formulas: judge each named formula / user-defined function on its own (one IfError elsewhere doesn't cover it).
const blocks = (k, v) => k === 'Formulas'
  ? v.split(/\n(?=[A-Za-z]\w*\s*(?:\([^)]*\))?\s*(?::\s*\w+)?\s*=)/).map(b => [`Formulas:${b.match(/^\w+/)?.[0] ?? '?'}`, b])
  : [[k, v]];
for (const c of all) for (const [k0, v0] of Object.entries(c.props)) for (const [k, v] of blocks(k0, v0)) {
  if (!/^On|^Formulas:/.test(k)) continue;
  const code = v.replace(/\/\/.*$/gm, '');
  const w = [...code.matchAll(WRITE)].find(m => isSource(m[2]));
  if (w && !/IfError\(|IsError\(|Errors\(/.test(code))
    add('High', 'save-without-error-handling', `${c.screen} › ${c.name}.${k}`, code.slice(w.index), 'Fail the write (interceptDataverseWrite fail / error500): the user sees an error, the form keeps its values, nothing is half-saved');
  // Two or more saves in one handler aren't one transaction: if a later one fails, the earlier ones stay saved (half-saved
  // record), even inside IfError. Found three times in one pilot app (submit, approve, withdraw).
  const saves = [...code.matchAll(WRITE)].filter(m => isSource(m[2]));
  const tables = [...new Set(saves.map(m => m[2].replace(/'/g, '')))];
  if (saves.length + (/SubmitForm\(/.test(code) ? 1 : 0) >= 2)
    add('High', 'multi-write-not-atomic', `${c.screen} › ${c.name}.${k}`, code.slice(saves[0]?.index ?? 0),
      `Fail the LAST write (interceptDataverseWrite error500 on ${tables[tables.length - 1] ?? 'the second table'}, method PATCH for updates): the user sees an error and the earlier write(s) to ${tables.slice(0, -1).join(', ') || 'the form'} are not left saved – read every table back`);
  const sf = code.match(/SubmitForm\(\s*(\w+)/);
  if (sf) { const form = forms.find(x => x.name === sf[1]); if (form && !f(form, 'OnFailure').trim())
    add('High', 'submitform-without-onfailure', `${c.screen} › ${sf[1]}`, code, 'Fail the save: an error is shown and the entered values stay'); }
  if (/OnChange/.test(k) && ancestors(c).some(a => /Gallery/i.test(a.type)))
    add('Medium', 'onchange-in-gallery', `${c.screen} › ${c.name}.${k}`, code, 'Scroll the gallery / change one row: OnChange runs once, only for that row');
}
for (const c of all) for (const [k, v] of Object.entries(c.props)) {
  if (!/^(Items|Default|Text|OnVisible|OnSelect)$/.test(k) && !/^On/.test(k)) continue;
  for (const m of v.matchAll(/\b(Filter|Search|LookUp|Sort|SortByColumns|CountIf|Sum)\(\s*('?[A-Za-z][\w ]*'?)\s*,([^)]*)/g)) {
    if (!isSource(m[2])) continue;
    // a function applied to a COLUMN can't be delegated; applied to a value (User(), a control, a variable) it's fine
    const onColumn = [...m[3].matchAll(/\b(Len|Left|Right|Mid|Lower|Upper|Trim|Text|Value|DateValue|Concatenate)\(\s*([^,()]+)/gi)]
      .some(x => /^[A-Za-z]/.test(x[2].trim()) && !/^(User|gbl|loc|var|Self|Parent|Today|Now)\b|\.(Text|Query|Value|Selected|SearchText)\b/i.test(x[2].trim()));
    if (m[1] === 'Search' || onColumn || /\bin\s+[\w']+\.\w+|\bexactin\b/i.test(m[3]))
      add('Medium', 'possibly-non-delegable', `${c.screen} › ${c.name}.${k}`, m[0], `Above-limit case: more rows than the data row limit (mockDataverseRead) – the right rows are still found`);
  }
}
for (const c of controls.filter(x => /Text input|TextInput/i.test(x.type))) {
  const ref = new RegExp(`\\b${c.name}\\.(Text|Value)\\b`);
  const used = all.find(o => /Gallery|DataTable/i.test(o.type) && ref.test(f(o, 'Items')));
  if (used && !/true/i.test(f(c, 'DelayOutput')))
    add('Low', 'search-without-delayoutput', `${c.screen} › ${c.name}`, `${used.name}.Items uses ${c.name}.Text`, 'Type a search term key by key: the list ends with the right rows (no flicker, no stale result)');
}
for (const s of screens) {
  const inputs = controls.filter(x => x.screen === s && /Text input|TextInput|Form|Dropdown|ComboBox/i.test(x.type));
  const leave = controls.filter(x => x.screen === s && /Back\(|Navigate\(/.test(f(x, 'OnSelect')) && !/Submit|Patch|Confirm|Unsaved|Discard/i.test(f(x, 'OnSelect')));
  const writesHere = controls.some(x => x.screen === s && Object.values(x.props).some(v => /SubmitForm\(/.test(v) || [...v.matchAll(WRITE)].some(m => isSource(m[2]))));
  if (writesHere && inputs.length && leave.length && !controls.some(x => x.screen === s && /unsaved|discard|leave without/i.test(`${x.name} ${f(x, 'Text')}`)))
    add('Low', 'leave-without-saving', `${s} › ${leave.map(x => x.name).slice(0, 3).join(', ')}`, f(leave[0], 'OnSelect'), 'Type, then leave: either a confirm is shown, or the story says losing the input is fine (ask)');
}
if (app && !inv.appOnError && inv.writes.length) add('Low', 'no-app-onerror', 'App.OnError', '(empty)', 'Force a failing call: the user sees a friendly message, and the error is logged if the app logs errors');
if (inv.timers.length) add('Info', 'time-driven', inv.timers.map(t => t.split(' ')[0]).join(', '), inv.timers.join('; '), 'Time-driven behaviour: anchor on the app\'s own read/tick indicator (canvas-playwright.md §6 "Time-driven behaviour")');
const screenOf = new Map(controls.filter(o => o.type && o.type !== 'Screen').map(o => [o.name, o.screen]));
for (const c of all) for (const [k, v] of Object.entries(c.props)) {
  if (c.screen === 'App') continue;
  for (const m of v.matchAll(/\b(\w+)\.(Text|Selected|Value|SelectedItems)\b/g)) {
    const s = screenOf.get(m[1]);
    if (s && s !== c.screen)
      add('Low', 'cross-screen-reference', `${c.screen} › ${c.name}.${k}`, `uses ${s} › ${m[1]}`, `Open ${c.screen} without visiting ${s} first (fresh app): the value is still right`);
  }
}

// ---- --check: are the names in the test cases real?
const check = opt('--check');
let unknown = [], soft = [];
if (check) {
  const cases = JSON.parse(fs.readFileSync(check, 'utf8')).cases ?? [];
  const names = new Set(controls.map(c => c.name));
  const visible = new Set(controls.flatMap(c => [literal(f(c, 'Text')), literal(f(c, 'AccessibleLabel'))]).filter(Boolean).map(s => s.toLowerCase()));
  const ctlRe = /\b(scr|btn|lbl|txt|gal|frm|cmb|drp|dd|tgl|con|ico|img|tmr|cmp|inp|rct|htm|chk|rdo|sld)[A-Z]\w*/g;
  for (const c of cases) {
    const text = [c.screen, c.preconditions, ...(c.steps ?? []), c.expected].join(' \n ');
    for (const m of text.matchAll(ctlRe)) if (!names.has(m[0])) unknown.push(`${c.id}: control "${m[0]}" is not in the source`);
    for (const m of text.matchAll(/\b(?:button|tap|textbox|field|toggle|tab)\s+"([^"]+)"/gi)) {
      const t = m[1].toLowerCase();
      if (![...visible].some(v => v === t || v.includes(t))) soft.push(`${c.id}: "${m[1]}" is not a literal Text/AccessibleLabel – fine if it's built from data (check it in discovery)`);
    }
  }
  unknown = [...new Set(unknown)]; soft = [...new Set(soft)];
}

// ---- output
const order = { High: 0, Medium: 1, Low: 2, Info: 3 };
risks.sort((a, b) => order[a.sev] - order[b.sev]);
// --screens scrA,scrB: only the risks on the screens the story touches (App-level findings are always kept).
const only = opt('--screens')?.split(',').map(s => s.trim()).filter(Boolean);
const uniq = [...new Map(risks.map(r => [`${r.rule}|${r.where}`, r])).values()]
  .filter(r => !only || /^App\b|^Formulas|^App\./.test(r.where) || only.some(s => r.where.startsWith(`${s} ›`) || r.where === s));
const types = {}; for (const c of inv.controls) types[c.type] = (types[c.type] ?? 0) + 1;
// --check prints only the name check (add --full for the inventory and the risk scan as well).
const showAll = !check || process.argv.includes('--full');
if (showAll) {
console.log(`# App inventory – ${path.basename(path.resolve(src))}\n`);
console.log(`${inv.files} files · ${screens.length} screens · ${inv.controls.length} controls (${Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([t, n]) => `${t} ${n}`).join(', ')})`);
console.log(`Screens: ${screens.join(', ')}`);
console.log(`Navigation: ${inv.navigation.length ? inv.navigation.slice(0, 15).join(' · ') + (inv.navigation.length > 15 ? ` (+${inv.navigation.length - 15})` : '') : 'none found'}`);
console.log(`Writes to: ${inv.writes.join(', ') || 'none'} · App.OnError: ${inv.appOnError ? 'set' : 'empty'} · Timers: ${inv.timers.length}`);
console.log(`\n## Risk scan (${uniq.length}${only ? ` on ${only.join(', ')} + app-level` : ''})\n`);
console.log('| Severity | Rule | Where | Formula | Suggested case |\n|---|---|---|---|---|');
for (const r of uniq) console.log(`| ${r.sev} | ${r.rule} | ${r.where} | \`${r.formula.replace(/\|/g, '/').replace(/`/g, "'")}\` | ${r.test} |`);
}
if (check) {
  console.log(`\n## Names in ${path.basename(check)}: ${unknown.length ? `${unknown.length} control name(s) not found` : 'all control names found'}`);
  unknown.forEach(u => console.log(`- ${u}`));
  if (soft.length) { console.log(`\nCheck in discovery (${soft.length}):`); soft.forEach(u => console.log(`- ${u}`)); }
}
const json = opt('--json');
if (json) { fs.writeFileSync(json, JSON.stringify({ ...inv, risks: uniq }, null, 2)); console.log(`\nInventory written to ${json}`); }
process.exit(check && unknown.length ? 1 : 0);
