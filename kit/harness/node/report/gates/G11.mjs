// G11-no-branding (kit/m1-roost.yaml gates.list[G11-no-branding]; kit/harness/DESIGN.md §9.3, gap 47). Runs:
// load-check (its screencast, page.json) and the captures. The harness checks the screencast frames before the
// first interactive frame against start_background, the title and the page's text; the lead looks at every
// capture.

import { join } from 'node:path';
import { engineNames } from '../kit.mjs';
import { offColour, parseHex, readPng } from '../png.mjs';
import { LEAD, check, gn, guard, judged, missingEvidence } from '../run-tools.mjs';
import { pick } from '../select.mjs';
import { marksCheck } from './marks.mjs';

export const number = 11;
export const states = false;
export const wants = (r) => r.job === 'load-check';

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function perRun(run, ctx) {
  const checks = [];
  const fif = run.summary?.marks?.['m1:first-interactive-frame'] ?? null;
  checks.push(
    ...guard('start-screen', run, () => {
      const tol = gn(ctx, 'g11_colour_tol');
      const rgb = parseHex(ctx.kit.start_background);
      if (!rgb) return check('start-screen', run, LEAD, {}, null, `kit data's start_background ${JSON.stringify(ctx.kit.start_background)} isn't a colour`);
      if (typeof fif !== 'number') return judged('start-screen', run, ['the probe recorded no first interactive frame'], {});
      // frames from before the page's own time origin show the page before it, not the build
      const frames = run.screens.filter((s) => typeof s.page_ms === 'number' && s.page_ms >= 0 && s.page_ms < fif && typeof s.file === 'string');
      if (!run.screens.length) return judged('start-screen', run, ['the load-check run saved no screencast'], {});
      const fails = [];
      let looked = 0;
      for (const f of frames) {
        let img;
        try {
          img = readPng(join(run.dir, f.file));
        } catch (err) {
          fails.push(`${f.file}: ${String(err.message).slice(0, 200)}`);
          continue;
        }
        looked++;
        const r = offColour(img, rgb, tol);
        if (r.off) fails.push(`${f.file} (page ${f.page_ms} ms): ${r.off} of ${r.pixels} pixels aren't ${ctx.kit.start_background} within ${tol}, first at ${r.first.x}, ${r.first.y}: rgb(${r.first.rgb.join(', ')})`);
      }
      return judged('start-screen', run, fails, { frames: looked, first_interactive_frame_ms: fif }, { colour: ctx.kit.start_background, tolerance: tol });
    }),
  );
  // the marks' own times (marks.mjs, gap 63): a backdated m1:first-interactive-frame would shrink the window above
  // to nothing, and the check would pass with no frame looked at
  checks.push(
    ...guard('marks', run, () => {
      const inWindow = typeof fif === 'number' ? run.screens.filter((s) => typeof s.page_ms === 'number' && s.page_ms >= 0 && s.page_ms < fif && typeof s.file === 'string').length : null;
      return marksCheck('marks', run, ctx, { windowFrames: inWindow });
    }),
  );
  checks.push(
    ...guard('title-and-text', run, () => {
      const page = run.files.page;
      if (!page || page.__unreadable) return judged('title-and-text', run, ['the load-check run saved no page.json'], {});
      const fails = [];
      if (page.title !== ctx.kit.title) fails.push(`the title is ${JSON.stringify(String(page.title).slice(0, 200))}, not ${JSON.stringify(ctx.kit.title)}`);
      const text = [page.title, page.text, ...(Array.isArray(page.attrs) ? page.attrs : [])].map((x) => String(x ?? '')).join('\n');
      for (const name of engineNames()) {
        const re = new RegExp(`(^|[^A-Za-z0-9])${escape(name)}($|[^A-Za-z0-9])`, 'i');
        if (re.test(text)) fails.push(`the page names ${name}`);
      }
      return judged('title-and-text', run, fails, { title: String(page.title ?? '').slice(0, 200) }, { title: ctx.kit.title });
    }),
  );
  return { checks };
}

export function judge(ctx, per) {
  const checks = [];
  const lc = pick(ctx.chosen, { job: 'load-check' });
  if (!lc.length) checks.push(missingEvidence('load-check', 'no load-check run (m1 run load-check)'));
  for (const r of lc) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `load-check ${r.browser}: ${c.id}` });
  const captures = pick(ctx.chosen, { job: 'capture' });
  checks.push({
    id: 'captures',
    run: null,
    result: LEAD,
    values: { captures: captures.map((r) => r.id) },
    threshold: null,
    why: captures.length ? `the lead looks for an engine logo, splash, badge, watermark, loading bar or name in every capture (${captures.length} capture runs)` : 'no capture runs yet: the lead looks at every capture once they are made',
  });
  return { checks };
}
