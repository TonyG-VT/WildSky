// The first-play check (BOC-62, for load-time points; kit/harness/DESIGN.md §9.3, gap 17). Runs: download (each
// speed, each repetition) and load-check. The harness checks the ready flags at the mark and the walks; "every
// needed file before the mark" and "never appears closer than 30 m to the camera" are the lead's, from the
// network logs and the load-check captures. gates.json records the result for each build; a build whose check
// fails gets 0 load-time points (kit/m1-scoring.yaml load_time).
//
// The walks (review finding, 2026-11-05): the back-off walk must arrive within puppet_tol_m of its spot, which
// proves the controller moved the player right after the mark and that the post walk starts post_from_m out; the
// walk at the post must not arrive (that would pass through the post), and must bring the player within post_reach_m
// of the post's middle (gap-numbers.json, gap 17) without coming within post_min_m. So a player that never moves
// fails. The marks' own times are checked too (marks.mjs, gap 63): a backdated mark needs the lead.

import { endProblem, guard, judged, kn, gn, missingEvidence, LEAD, check } from '../run-tools.mjs';
import { pick } from '../select.mjs';
import { marksCheck } from './marks.mjs';

export const name = 'first-play';
export const states = false;
export const wants = (r) => r.job === 'download' || r.job === 'load-check';

/** The build's own requests that ended after the first-play mark (page time), for the lead's look at the network log. */
function afterMark(run, markMs) {
  if (!Array.isArray(run.network) || typeof markMs !== 'number') return null;
  return run.network.filter((r) => r && !r.harness && typeof r.end_ms === 'number' && r.end_ms > markMs).map((r) => String(r.path ?? r.url ?? '').slice(0, 200));
}

/**
 * Why a first-play record fails the walks (empty when it passes): n is { post_min_m, puppet_tol_m, post_reach_m }.
 * The e2e checks use it too (test/e2e/checks.mjs).
 */
export function walkFails(fp, n) {
  const fails = [];
  const walks = Array.isArray(fp?.walks) ? fp.walks : [];
  if (walks.length < 2) fails.push(`the probe recorded ${walks.length} of the two walks`);
  if (walks.some((w) => w !== 'arrived' && w !== 'blocked' && w !== 'timed-out')) fails.push(`the walks settled as ${walks.join(', ')}`);
  if (walks[0] !== 'arrived') fails.push(`the back-off walk settled as ${walks[0] ?? 'nothing'}, not arrived: the player didn't walk right after the mark`);
  if (!(typeof fp?.back_off_m === 'number' && fp.back_off_m <= n.puppet_tol_m)) fails.push(`the back-off walk came within ${fp?.back_off_m ?? 'no'} m of its spot, over puppet_tol_m ${n.puppet_tol_m}, so the post walk didn't start ${fp?.from ? 'there' : 'from it'}`);
  if (walks[1] === 'arrived') fails.push('the walk at the post arrived at its middle: the player passed through the post');
  if (typeof fp?.min_m !== 'number') fails.push('the walk at the post recorded no distance to the post');
  else {
    if (fp.min_m < n.post_min_m) fails.push(`the walk at the post came within ${fp.min_m} m of its middle, under post_min_m ${n.post_min_m}`);
    if (fp.min_m > n.post_reach_m) fails.push(`the walk at the post came no closer than ${fp.min_m} m to its middle, over post_reach_m ${n.post_reach_m} (gap 17): the player didn't reach the post`);
  }
  return fails;
}

export async function perRun(run, ctx) {
  const fp = run.files.download?.first_play_check ?? run.summary?.first_play ?? null;
  const n = { post_min_m: kn(ctx, 'post_min_m'), puppet_tol_m: kn(ctx, 'puppet_tol_m'), post_reach_m: gn(ctx, 'post_reach_m') };
  const checks = guard('ready and post', run, () => {
    const fails = [];
    const p = endProblem(run);
    if (p) fails.push(p);
    if (!fp) fails.push('the probe recorded no first-play check (summary.first_play)');
    else {
      const ready = fp.ready_at_mark;
      if (!ready || typeof ready !== 'object') fails.push('no ready flags at the mark');
      else for (const [k, v] of Object.entries(ready)) if (v !== true) fails.push(`ready.${k} was ${JSON.stringify(v)} at the mark`);
      fails.push(...walkFails(fp, n));
    }
    return judged('ready and post', run, fails, { mark_ms: fp?.mark_ms ?? null, walks: fp?.walks ?? null, back_off_m: fp?.back_off_m ?? null, start_m: fp?.start_m ?? null, min_m: fp?.min_m ?? null, end_m: fp?.end_m ?? null, ready: fp?.ready_at_mark ?? null }, n);
  });
  checks.push(...guard('marks', run, () => marksCheck('marks', run, ctx)));
  return { checks, after_mark: afterMark(run, fp?.mark_ms ?? run.summary?.marks?.['m1:first-play']) };
}

export function judge(ctx, per) {
  const checks = [];
  const runs = pick(ctx.chosen, { job: ['download', 'load-check'] });
  for (const speed of ['fast', 'slow']) if (!pick(runs, { job: 'download', speed }).length) checks.push(missingEvidence(`download ${speed}`, `no download run at the ${speed} speed (m1 run download --speed ${speed})`));
  if (!pick(runs, { job: 'load-check' }).length) checks.push(missingEvidence('load-check', 'no load-check run (m1 run load-check)'));
  for (const r of runs) for (const c of per.get(r.id)?.checks ?? []) checks.push({ ...c, id: `${r.job}${r.speed ? ` ${r.speed}` : ''}${r.rep ? ` #${r.rep}` : ''}: ${c.id}` });
  const late = runs.map((r) => ({ run: r.id, after_mark: per.get(r.id)?.after_mark ?? null })).filter((x) => x.after_mark?.length);
  checks.push(check('needed files before the mark', null, LEAD, { fetched_after_mark: late.slice(0, 10) }, null, 'the lead checks from the network logs that every file the start needs came before m1:first-play (who_judges); the files each run fetched after the mark are listed'));
  checks.push(check('nothing closer than 30 m', null, LEAD, { load_check: pick(runs, { job: 'load-check' }).map((r) => r.id) }, null, 'the lead checks from the load-check captures and the network logs that nothing that arrives after the mark appears closer than 30 m to the camera (test_hook.marks, m1:first-play)'));
  return { checks };
}
