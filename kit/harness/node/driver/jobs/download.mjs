// m1 run download (kit/harness/DESIGN.md §7.4; measurement.download, gap 28; test_hook.marks): for each speed,
// --reps runs (default: the kit's repeats), each a fresh launch with a fresh profile, the cache disabled and the
// network throttled on the page (whose throttle also holds its workers' requests: network.mjs) at bytes/s =
// bps / 8 and latency = rtt. The probe presses start at the first interactive frame with a click at the
// page's centre, waits for first play, then walks the first-play check (§5.7).
//
// download.json: { speed, throttle, rep, marks_ms: { first_interactive_frame, first_play }, ttfp_s,
//   bytes: { first_interactive_frame, first_play, engine_runtime, total }, engine_files, requests,
//   other_origins, workers, first_play_check, marks_made, marks_seen, at_seen } with bytes as network bytes
//   (encodedDataLength, headers included), /m1-kit/ requests left out. network.ndjson keeps every request with its
//   byte timeline. marks_made and marks_seen are the probe's record of when each m1: mark was made and seen, and
//   at_seen the time to first play and the bytes before each mark at the time the probe saw it, next to the
//   startTime ones, for the report's marks check (DESIGN.md §9.3 Marks, gap 63; review finding, 2026-11-05).
import { readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { speeds, num } from '../kit.mjs';
import { bytesBefore, bytesOfPaths, otherOrigins } from '../network.mjs';
import { withRetries } from './session.mjs';
import { cut } from '../../lib/util.mjs';

const FIF = 'm1:first-interactive-frame';
const FP = 'm1:first-play';

// The team report's engine_files (report.fields; gap 28: served paths), as a list of paths. The report is the
// staged build's m1-report.yaml unless --team-report names another.
export function engineFiles(reportPath) {
  if (!reportPath || !existsSync(reportPath)) return { paths: null, why: reportPath ? `no team report at ${reportPath}` : 'no team report' };
  let doc;
  try { doc = parseYaml(readFileSync(reportPath, 'utf8')); } catch (err) { return { paths: null, why: `team report unreadable: ${cut(err.message, 200)}` }; }
  const list = doc?.engine_files;
  if (!Array.isArray(list)) return { paths: null, why: 'the team report has no engine_files list' };
  const paths = list.map((x) => (typeof x === 'string' ? x : x && typeof x.path === 'string' ? x.path : null)).filter(Boolean);
  return { paths, why: null };
}

export function runtimeCode(paths) {
  return (paths || []).filter((p) => /\.(m?js|wasm)$/i.test(p));
}

export function teamReportPath(env) {
  if (env.o.teamReport) return env.o.teamReport;
  for (const p of [join(env.o.build.staged, 'files', 'm1-report.yaml'), join(env.o.build.staged, 'm1-report.yaml')]) if (existsSync(p)) return p;
  return null;
}

export function downloadSummary(r, { speed, rep, throttle, engine }) {
  const marks = r.end?.end?.summary?.marks ?? {};
  const fif = typeof marks[FIF] === 'number' ? marks[FIF] : null;
  const fp = typeof marks[FP] === 'number' ? marks[FP] : null;
  const seen = r.end?.end?.summary?.marks_seen ?? null;
  const seenAt = (name) => (seen && typeof seen[name]?.seen_ms === 'number' ? seen[name].seen_ms : null);
  const seenFif = seenAt(FIF);
  const seenFp = seenAt(FP);
  const log = r.netLog || [];
  const build = log.filter((x) => !x.harness);
  const code = engine.paths ? runtimeCode(engine.paths) : null;
  const eng = code ? bytesOfPaths(log, code) : null;
  const allowed = [r.origin];
  return {
    format: 'm1-download/1', run: r.id, speed, rep, throttle,
    marks_ms: { first_interactive_frame: fif, first_play: fp },
    ttfp_s: fp == null ? null : Math.round(fp) / 1000,
    bytes: {
      first_interactive_frame: fif == null ? null : bytesBefore(log, fif),
      first_play: fp == null ? null : bytesBefore(log, fp),
      engine_runtime: eng ? eng.bytes : null,
      total: build.reduce((s, x) => s + (x.cached ? 0 : (x.encoded_bytes ?? x.received_bytes ?? 0)), 0),
    },
    engine_files: { report: engine.report ?? null, listed: engine.paths, runtime_code: code, missing: eng ? eng.missing : null, why: engine.why },
    requests: { build: build.length, harness: log.length - build.length, failed: build.filter((x) => x.failed).length },
    other_origins: otherOrigins(log, allowed).map((x) => ({ url: x.url, status: x.status, failed: x.failed })),
    workers: r.netWorkers ?? [],
    first_play_check: r.end?.end?.summary?.first_play ?? null,
    marks_made: r.end?.end?.summary?.marks_made ?? null,
    marks_seen: seen ?? null,
    at_seen: {
      ttfp_s: seenFp == null ? null : Math.round(seenFp) / 1000,
      bytes: { first_interactive_frame: seenFif == null ? null : bytesBefore(log, seenFif), first_play: seenFp == null ? null : bytesBefore(log, seenFp) },
    },
  };
}

export async function downloadJob(env, o) {
  const all = [];
  const sp = speeds(env.kit);
  const which = o.speed ? [o.speed] : ['fast', 'slow'];
  const reps = o.reps ?? num(env.kit, 'repeats');
  // m1 rotate runs one repetition per round (o.rep, numbered as the round's repetition)
  const repList = o.rep ? [o.rep] : Array.from({ length: reps }, (_, i) => i + 1);
  const reportPath = teamReportPath(env);
  const engine = { ...engineFiles(reportPath), report: reportPath };
  let anyVoid = false;
  for (const speed of which) {
    if (!sp[speed]) throw new Error(`unknown speed ${speed}`);
    for (const rep of repList) {
      const res = await withRetries(env, {
        job: 'download', seq: 'download', tier: o.tier ?? 'top', browser: o.browser ?? 'chrome', throttle: sp[speed], noMemory: true, round: o.round ?? null, rerun_of: o.rerun_of ?? null,
        extra: { speed, rep },
        hooks: {
          files(r) {
            const d = downloadSummary(r, { speed, rep, throttle: sp[speed], engine });
            writeFileSync(join(r.dir, 'download.json'), JSON.stringify(d, null, 2) + '\n');
            r.files.download = 'download.json';
            r.download = d;
          },
        },
      });
      all.push(...res.runs);
      if (res.void) anyVoid = true;
    }
  }
  return { runs: all, void: anyVoid };
}
