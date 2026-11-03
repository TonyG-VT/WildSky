// m1 run golden (kit/harness/DESIGN.md §7.7; test_hook.switches[?route=golden]; gates, G8): the build loaded
// with ?route=golden in Chrome, WebKit and Firefox (or --browser), with the job --job-file names set for the
// run through the build server (setGoldenJob; without it the server hands out every golden case). The probe
// hands the job to the build and posts its answers (stream golden).
//
// Then, where report-and-gates has made it, /m1-kit/pages/replay.html?m1-run=<id> runs the same job through
// roost-core itself in the same browser, as a run of its own (sequence replay) that ends with an end post, as
// the probe's do. Until that page exists the golden run's notes say it was left out.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaults } from '../../lib/paths.mjs';
import { withRetries } from './session.mjs';

export function readJob(path) {
  if (!path) return null;
  const job = JSON.parse(readFileSync(path, 'utf8'));
  if (!job || job.format !== 'm1-golden-job/1' || !Array.isArray(job.cases)) throw new Error(`${path} isn't an m1-golden-job/1 job`);
  return job;
}

export async function goldenJob(env, o) {
  const job = readJob(o.jobFile);
  const replayPage = join(o.pagesDir ?? defaults().pages, 'replay.html');
  const all = [];
  let anyVoid = false;
  for (const browser of o.browser ? [o.browser] : ['chrome', 'webkit', 'firefox']) {
    const res = await withRetries(env, {
      job: 'golden', seq: 'golden', tier: o.tier ?? 'top', browser, noMemory: true, round: o.round ?? null,
      extra: { golden_job: job ? job.id ?? null : 'every golden case (the server\'s default)', job_file: o.jobFile ?? null },
      hooks: {
        beforeGoto(r) { if (job) env.server.setGoldenJob(r.id, job); },
        files(r) { if (!existsSync(replayPage)) r.notes.push('replay.html is not built yet (report-and-gates), so the replay run was left out'); },
      },
    });
    all.push(...res.runs);
    if (res.void) anyVoid = true;
    if (existsSync(replayPage)) {
      const rep = await withRetries(env, {
        job: 'golden', seq: 'replay', tier: o.tier ?? 'top', browser, noMemory: true, round: o.round ?? null,
        extra: { replay_of: res.last.id },
        urlFor: (r) => `${r.origin}/m1-kit/pages/replay.html?m1-run=${encodeURIComponent(r.id)}`,
        hooks: { beforeGoto(r) { if (job) env.server.setGoldenJob(r.id, job); } },
      });
      all.push(...rep.runs);
      if (rep.void) anyVoid = true;
    }
  }
  return { runs: all, void: anyVoid };
}
