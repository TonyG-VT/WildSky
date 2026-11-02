// G5-busiest-scene (kit/m1-roost.yaml gates.list; capture_routes R9-busiest; DESIGN.md §9.3).

import { inView, samplePoints } from '../../vis/visible.mjs';
import { phaseWindows } from '../frames.mjs';
import { BROWSERS, crossCheck, reportNamesWebGPU, sharesCheck, webgpuChecks } from './framerate.mjs';
import { FAIL, LEAD, PASS, entry, guarded, need, summarize } from './common.mjs';

export const id = 'G5-busiest-scene';
export const number = 5;
const P = 'G5';
export const PHASE = 'R9-last15';
const R9 = 'R9-busiest';

function capsulePoints(shape, p) {
  if (!shape) return [p];
  const base = shape.base === 'centre' ? p[1] - shape.h / 2 : p[1];
  return [0, 0.5, 1].map((f) => [p[0], base + shape.h * f, p[2]]);
}

/** In a check run of R9: every body and the player are on screen in each frame of the last 15 seconds. */
export function checkOnScreen(run, ctx) {
  if (!run.states?.length) return [entry(`${P}/on-screen`, LEAD, { missing: 'no state stream in this run' })];
  const w = phaseWindows(run.phases).find((x) => x.name === PHASE || x.name.startsWith(`${PHASE}#`));
  if (!w) return [entry(`${P}/on-screen`, LEAD, { missing: `no ${PHASE} phase in this run` })];
  const { scene } = ctx.getScene();
  const wanted = ['tassel', 'rafi', ...ctx.kit.ids.gearlings];
  const offscreen = new Map();
  let frames = 0;
  for (const l of run.states) {
    if (l.t < w.start || l.t > w.end) continue;
    frames += 1;
    const s = l.s;
    const bodies = new Map((s.bodies ?? []).map((b) => [b.id, b]));
    const check = (name, pts) => {
      if (!pts.length || !pts.some((p) => inView(s.camera, p))) offscreen.set(name, (offscreen.get(name) ?? 0) + 1);
    };
    for (const id of wanted) {
      const b = bodies.get(id);
      if (!b) {
        offscreen.set(`${id} (not reported)`, (offscreen.get(`${id} (not reported)`) ?? 0) + 1);
        continue;
      }
      let pts;
      if (id === 'tassel' || id === 'rafi') pts = capsulePoints(ctx.kit.shapes?.[id], b.position);
      else pts = scene ? samplePoints(scene, s, { gearling: id }) : [b.position];
      check(id, pts);
    }
    check('player', s.vis_points?.length ? s.vis_points : capsulePoints(ctx.kit.shapes?.player, s.player.position));
  }
  if (!frames) return [entry(`${P}/on-screen`, LEAD, { missing: `no state reads inside the ${PHASE} phase` })];
  return [
    entry(`${P}/on-screen`, offscreen.size ? FAIL : PASS, {
      values: { frames, off_screen_frames: Object.fromEntries(offscreen), gearling_points: scene ? 'collision bounds' : 'body positions (kit meshes missing)' },
      threshold: 'every body and the player on screen in every frame',
    }),
  ];
}

export function runChecks(run, ctx) {
  if (run.sequence === R9 && run.mode === 'check') return guarded(`${P}/on-screen`, () => checkOnScreen(run, ctx));
  return [];
}

export function gate(runs, ctx) {
  const checks = [];
  for (const browser of BROWSERS) checks.push(sharesCheck(ctx, P, browser, PHASE, ctx.measures));
  checks.push(...webgpuChecks(ctx, P, runs));
  checks.push(reportNamesWebGPU(ctx, P));
  checks.push(crossCheck(ctx, P, runs, R9));
  const got = need(runs, { sequence: R9, mode: 'check', tier: 'top' }, `${R9} in check mode at the top tier`, `${P}/runs`);
  if (got.missing) checks.push(got.missing);
  for (const r of got.runs) for (const [cid, c] of Object.entries(r.metrics?.checks ?? {})) if (cid.startsWith(`${P}/`)) checks.push({ id: cid, run: r.id, ...c });
  return summarize(checks);
}
