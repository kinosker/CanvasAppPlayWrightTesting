import AxeBuilder from '@axe-core/playwright';
import type { CanvasApp } from './app';

// Automated accessibility scan (axe-core, WCAG 2.1 A/AA) of the app frame – finds what readControls() doesn't measure:
// missing accessible names, wrong roles and ARIA misuse. Each finding is tied to its owner: the app control it sits in
// (data-control-name), or PLAYER (Power Apps' own markup, which the app maker can't change).
// Judged: critical + serious findings on APP controls fail; everything else is listed. Rules may only be disabled with a
// reason and a tracked work item (AXE_DISABLED below).

export type AxeFinding = { id: string; impact: string; help: string; nodes: number; owners: string[]; player: boolean };

/** Rules switched off for this app: { ruleId: 'reason + work item' }. Keep empty unless agreed. */
export const AXE_DISABLED: Record<string, string> = {};

export async function axeScan(app: CanvasApp, root?: string): Promise<AxeFinding[]> {
  let b = new AxeBuilder({ page: app.page }).include('iframe[name="fullscreen-app-host"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']);
  if (Object.keys(AXE_DISABLED).length) b = b.disableRules(Object.keys(AXE_DISABLED));
  const r = await b.analyze();
  const out: AxeFinding[] = [];
  for (const v of r.violations) {
    const sels = v.nodes.map(n => String((n.target as unknown as string[]).at(-1)));
    const owners = await app.frame.evaluate(([list, scope]) => list.map(s => {
      try {
        const e = document.querySelector(s);
        if (!e) return '?';
        if (scope && !e.closest(/^[\[.#]|^body$/.test(scope) ? scope : `[data-control-name="${scope}"]`)) return 'OUTSIDE';
        return e.closest('[data-control-name]')?.getAttribute('data-control-name') ?? 'PLAYER';
      } catch { return '?'; }
    }), [sels, root ?? ''] as [string[], string]);
    const inScope = owners.filter(o => o !== 'OUTSIDE');
    if (!inScope.length) continue;
    out.push({ id: v.id, impact: String(v.impact), help: v.help, nodes: inScope.length, owners: [...new Set(inScope)], player: inScope.every(o => o === 'PLAYER') });
  }
  return out;
}

/** Split findings: `fail` = critical/serious on app controls; `info` = the rest (player markup, moderate/minor). */
export function judgeAxe(findings: AxeFinding[]) {
  const line = (f: AxeFinding) => `${f.impact} ${f.id} ×${f.nodes} on ${f.owners.slice(0, 5).join(', ')} – ${f.help}`;
  const isFail = (f: AxeFinding) => !f.player && (f.impact === 'critical' || f.impact === 'serious');
  return { fail: findings.filter(isFail).map(line), info: findings.filter(f => !isFail(f)).map(line) };
}
