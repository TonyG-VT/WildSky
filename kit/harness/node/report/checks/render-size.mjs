// The render size (kit/m1-roost.yaml quality_tiers.render_size; kit/harness/DESIGN.md §9.5): in every frame of
// every check run, state().render_size is at least render_top_w × render_top_h at the top tier and exactly
// render_low_w × render_low_h at the lowest, and it never changes during a run. It feeds no checklist item, so
// it may end as needs-lead.

import { check, guard, judged, kn, missingEvidence } from '../run-tools.mjs';

export const name = 'render-size';
export const feedsItem = false;
export const states = true;
export const wants = (r) => r.job === 'check';

export async function perRun(run, ctx) {
  return {
    checks: guard('render size', run, () => {
      const tw = kn(ctx, 'render_top_w');
      const th = kn(ctx, 'render_top_h');
      const lw = kn(ctx, 'render_low_w');
      const lh = kn(ctx, 'render_low_h');
      const fails = [];
      const sizes = new Map();
      let missing = 0;
      for (const x of run.state) {
        const r = x.s.render_size;
        if (!Array.isArray(r) || r.length !== 2 || !r.every((v) => typeof v === 'number')) {
          missing++;
          continue;
        }
        const [w, h] = r;
        const k = `${w}x${h}`;
        if (!sizes.has(k)) sizes.set(k, x.s.frame);
        const tier = x.s.tier ?? run.tier;
        if (tier === 'top' && (w < tw || h < th) && fails.length < 12) fails.push(`frame ${x.s.frame}: ${w} × ${h} at the top tier`);
        if (tier === 'lowest' && (w !== lw || h !== lh) && fails.length < 12) fails.push(`frame ${x.s.frame}: ${w} × ${h} at the lowest tier`);
      }
      if (missing) fails.push(`${missing} frame(s) report no render_size`);
      if (sizes.size > 1) fails.push(`the render size changed during the run: ${[...sizes].map(([k, f]) => `${k} from frame ${f}`).join(', ')}`);
      return judged('render size', run, fails, { sizes: [...sizes.keys()], tier: run.tier }, { top: [tw, th], lowest: [lw, lh] });
    }),
  };
}

export function judge(ctx, per) {
  const runs = ctx.chosen.filter((r) => wants(r));
  const checks = [];
  if (!runs.length) checks.push(missingEvidence('render size', 'no check runs'));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.sequence} ${r.browser} ${r.tier}: ${c.id}` });
  return { checks };
}

export { check };
