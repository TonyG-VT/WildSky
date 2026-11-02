// What G4 and G5 share: the shares of warm frames under G4's two limits (medians over every repetition, with
// the 5% rule), the probe's WebGPU proof, the frame-trace cross-check and the team report's graphics API.

import { round } from '../util.mjs';
import { FAIL, LEAD, PASS, entry, gapNumber, matching, missingText, ok } from './common.mjs';

export const WARM = 'warm-measure';
export const BROWSERS = ['chrome', 'safari'];

/** Whether the spec's G4 wording still asks for WebGPU in both browsers (read at run time). */
export function requiresWebGPU(ctx) {
  const g = ctx.spec.gates.find((x) => x.number === 4);
  return g ? /draws through WebGPU in both/i.test(g.check) : null;
}

/** The WebGPU record the probe posted (§5.9 env.webgpu): the latest env line, or the end summary. */
export function webgpuOf(run) {
  const w = run.metrics?.values?.webgpu ?? null;
  return w;
}

export function sharesCheck(ctx, gateP, browser, phase, measures) {
  const nn = ctx.kit.n;
  const keys = [`under_${nn.g4_17_ms}`, `under_${nn.g4_20_ms}`];
  const limits = [nn.g4_17_share, nn.g4_20_share];
  const m = measures.shares?.[browser]?.[phase];
  const cid = `${gateP}/shares-${browser}`;
  if (!m || !m[keys[0]] || !m[keys[0]].values.length) {
    return entry(cid, LEAD, { missing: missingText(`${WARM} in ${browser} at the top tier with the phase ${phase}`, measures.warmNear?.[browser] ?? []) });
  }
  const values = {};
  let pass = true;
  let due = false;
  keys.forEach((k, i) => {
    const mm = m[k];
    values[k] = { median: mm.median, runs: mm.values.map((v) => round(v, 6)), spread_last: round(mm.spreadLast, 4) };
    if (mm.due) due = true;
    if (!(mm.median >= limits[i])) pass = false;
  });
  if (due) return entry(cid, LEAD, { values, threshold: Object.fromEntries(keys.map((k, i) => [k, limits[i]])), detail: { why: 'a rerun is due under the 5% rule (reruns.json); the median isn’t final' } });
  return entry(cid, pass ? PASS : FAIL, { values, threshold: Object.fromEntries(keys.map((k, i) => [k, `median at least ${limits[i]}`])) });
}

export function webgpuChecks(ctx, gateP, runs) {
  const out = [];
  const need = requiresWebGPU(ctx);
  for (const browser of BROWSERS) {
    const cid = `${gateP}/webgpu-${browser}`;
    const warm = matching(runs, { sequence: WARM, browser, tier: 'top' }).filter(ok);
    if (!warm.length) {
      out.push(entry(cid, LEAD, { missing: missingText(`${WARM} in ${browser} at the top tier`, matching(runs, { sequence: WARM, browser })) }));
      continue;
    }
    const recs = warm.map((r) => ({ run: r.id, webgpu: webgpuOf(r) }));
    const proven = recs.every((x) => x.webgpu && x.webgpu.device && x.webgpu.configured);
    if (need === null || need === false) {
      out.push(entry(cid, LEAD, { values: recs, detail: { why: "the spec's G4 no longer says the build draws through WebGPU in both browsers, so the harness doesn't know which graphics path to require" } }));
    } else {
      out.push(entry(cid, proven ? PASS : FAIL, { values: recs, threshold: 'the page asked for a WebGPU device and set up its canvas for WebGPU' }));
    }
  }
  return out;
}

/** The graphics API the team report names for Chrome and Safari, read from its build field (report.fields[build]). */
export function reportApis(teamReport) {
  const build = teamReport?.build;
  const out = { chrome: null, safari: null, readable: false };
  if (build == null) return out;
  const api = (s) => (typeof s === 'string' ? (/webgpu/i.test(s) && !/webgl/i.test(s) ? 'WebGPU' : /webgl/i.test(s) && !/webgpu/i.test(s) ? 'WebGL' : null) : null);
  const visit = (node, depth) => {
    if (depth > 4 || node == null) return;
    if (typeof node === 'string') {
      const a = api(node);
      if (a) {
        out.chrome ??= a;
        out.safari ??= a;
      }
      return;
    }
    if (Array.isArray(node)) return node.forEach((x) => visit(x, depth + 1));
    if (typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) {
        const key = k.toLowerCase();
        if (key.includes('chrome') && typeof v === 'string') out.chrome = api(v) ?? out.chrome;
        else if (key.includes('safari') && typeof v === 'string') out.safari = api(v) ?? out.safari;
        else if (/graphics|api/.test(key)) visit(v, depth + 1);
      }
    }
  };
  if (typeof build === 'object' && !Array.isArray(build)) {
    for (const [k, v] of Object.entries(build)) if (/graphics|api/i.test(k)) visit(v, 0);
  } else {
    visit(build, 0);
  }
  out.readable = out.chrome !== null && out.safari !== null;
  return out;
}

export function reportNamesWebGPU(ctx, gateP) {
  const cid = `${gateP}/report-webgpu`;
  if (!ctx.teamReport) return entry(cid, LEAD, { missing: 'no team report (m1-report.yaml) was given' });
  const apis = reportApis(ctx.teamReport);
  if (!apis.readable) return entry(cid, LEAD, { values: apis, detail: { why: "the team report's build field doesn't name the graphics API for both Chrome and Safari in a way the harness can read" } });
  const need = requiresWebGPU(ctx);
  if (!need) return entry(cid, LEAD, { values: apis, detail: { why: "the spec's G4 no longer asks for WebGPU in both browsers" } });
  const okBoth = apis.chrome === 'WebGPU' && apis.safari === 'WebGPU';
  return entry(cid, okBoth ? PASS : FAIL, { values: { chrome: apis.chrome, safari: apis.safari }, threshold: 'WebGPU in Chrome and in Safari' });
}

/** The gpu job's frame-trace cross-check (gap 29), for the phases it traced. */
export function crossCheck(ctx, gateP, runs, phaseBaseName) {
  const cid = `${gateP}/trace-cross-check`;
  const share = gapNumber(ctx, 'trace_frames_share');
  const p95ms = gapNumber(ctx, 'trace_p95_ms');
  const gpu = matching(runs, { job: 'gpu', browser: 'chrome' }).filter(ok);
  const rows = [];
  for (const r of gpu) {
    for (const c of r.metrics?.values?.trace_cross_check ?? []) if (String(c.phase).replace(/#\d+$/, '') === phaseBaseName) rows.push({ run: r.id, ...c });
  }
  if (!rows.length) return entry(cid, LEAD, { missing: `no frame-trace cross-check of ${phaseBaseName} from a Chrome gpu run (gpu.json cross_check)` });
  const bad = rows.filter((c) => !(Math.abs(c.trace_n - c.probe_n) <= share * Math.max(c.probe_n, 1) && Math.abs(c.trace_p95 - c.probe_p95) <= p95ms));
  return entry(cid, bad.length ? LEAD : PASS, { values: rows, threshold: { frames_within_share: share, p95_within_ms: p95ms }, detail: bad.length ? { why: "the browser's frame trace and the probe disagree, so the probe's frame times are in doubt" } : null });
}
