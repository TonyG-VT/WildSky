// Made-up run folders for the report-and-gates unit's tests (kit/harness/DESIGN.md §8, §14). Each helper writes
// one run folder the way the driver and the probe do (run.json, kit-data.json, conditions.json, probe/<stream>.ndjson
// and the driver's own files), with only the lines the part under test reads. Scratch folders go under
// H/scratch/report-and-gates-tests, never in the repo. Every number comes from kit data made from the repo's YAML
// at test time, so the tests follow the spec's numbers.

import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { kitDataText } from '../../kitdata/cli.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { defaults } from '../../lib/paths.mjs';

export const BUILD = 'synth';

export function scratch(name) {
  const base = join(defaults().home, 'scratch', 'report-and-gates-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

let kitCache = null;
/** Kit data for the repo's YAML (placeholder assets), made once per test file. */
export async function kitData() {
  if (!kitCache) {
    const r = await generateKitData();
    if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
    kitCache = r.data;
  }
  return structuredClone(kitCache);
}

/** Writes kit data into dir/kit-data.json; gives { path, data, sha }. */
export async function writeKit(dir, mutate = null) {
  const data = await kitData();
  if (mutate) mutate(data);
  const path = join(dir, 'kit-data.json');
  mkdirSync(dir, { recursive: true });
  const text = kitDataText(data);
  writeFileSync(path, text);
  return { path, data, sha: sha256(text) };
}

function writeAny(path, content) {
  mkdirSync(dirname(path), { recursive: true });
  if (Array.isArray(content)) writeFileSync(path, content.map((l) => JSON.stringify(l)).join('\n') + (content.length ? '\n' : ''));
  else if (typeof content === 'string' || Buffer.isBuffer(content)) writeFileSync(path, content);
  else writeFileSync(path, `${JSON.stringify(content, null, 1)}\n`);
}

let clock = 0;
/** A run id and start time that sort in the order the runs were written. */
function nextStart() {
  clock += 1;
  const d = new Date(Date.UTC(2026, 10, 3, 6, 0, 0) + clock * 60000);
  return { iso: d.toISOString(), stamp: d.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z') };
}

/**
 * One run folder under root/<build>/<id>. meta: { job, sequence, browser, tier, input, speed, rep, rerun_of,
 * replay_of, job_file, result, why, test, build, kit: { data, sha } (its served copy and the original's sha),
 * kitServed (kit data to serve instead, e.g. with test overrides) }. files: { relative path: lines[] | object |
 * string }. Gives { dir, id }.
 */
export function writeRun(root, meta, files = {}) {
  const st = nextStart();
  const build = meta.build ?? BUILD;
  const browser = meta.browser ?? 'chrome';
  const tier = meta.tier ?? 'top';
  const id = meta.id ?? `${st.stamp}-${meta.job}-${meta.sequence}-${browser}-${tier}${meta.input ? `-${meta.input}` : ''}${meta.speed ? `-${meta.speed}${meta.rep ?? ''}` : ''}`;
  const dir = join(root, build, id);
  mkdirSync(join(dir, 'probe'), { recursive: true });
  const runJson = {
    format: 'm1-run/1',
    id,
    build: { name: build, staged: meta.staged ?? null },
    job: meta.job,
    sequence: meta.sequence,
    browser: { name: browser, version: meta.browserVersion ?? (browser === 'chrome' ? '156.0.8078.80' : '26.0'), ...(browser === 'chrome' || browser === 'chromium' ? { sandbox: meta.sandbox === undefined ? { chrome: true, harness_sandboxed: false } : meta.sandbox } : {}) },
    tier,
    input: meta.input ?? null,
    mode: meta.mode ?? null,
    speed: meta.speed ?? null,
    rep: meta.rep ?? null,
    rerun_of: meta.rerun_of ?? null,
    replay_of: meta.replay_of ?? null,
    job_file: meta.job_file ?? null,
    test: meta.test ?? true,
    started: st.iso,
    result: meta.result ?? 'ok',
    why: meta.why ?? null,
    kit_data_sha256: meta.kit?.sha ?? null,
    ...(meta.extra ?? {}),
  };
  writeAny(join(dir, 'run.json'), runJson);
  if (meta.kit) writeAny(join(dir, 'kit-data.json'), kitDataText(meta.kitServed ?? meta.kit.data));
  for (const [rel, content] of Object.entries(files)) writeAny(join(dir, rel), content);
  return { dir, id };
}

export const endLine = (summary = {}, extra = {}) => ({ ok: true, void: null, error: null, summary, ...extra });

/** conditions.json with the short forms the report reads (Driver-and-measure item 7). */
export function conditions(over = {}) {
  return {
    taken: '2026-11-03T06:00:00.000Z',
    date: '2026-11-03T06:00:00.000Z',
    power: { source: 'AC Power', ac: true },
    energy: { powermode: 0, low_power: false },
    low_power_mode: false,
    main_display: { name: 'Test display', resolution: '3840 x 2160 @ 60.00Hz' },
    browser: { name: 'chrome', version: '156.0.8078.80' },
    idle: { cpu: 2.5, gpu: 1, waited_s: 10 },
    tabs_open: true,
    safari_60fps: null,
    ...over,
  };
}

/**
 * The frames and phases of a warm run: a soak, then for each repetition k an R7-playthrough#k phase with the given
 * frame intervals and an R9-busiest#k phase whose last part is R9-last15#k. Gives { frames, phases }.
 */
export function warmStreams(reps, { soakMs = 2000, soakInterval = 16.667 } = {}) {
  const frames = [];
  const phases = [];
  let n = 0;
  let t = 1000;
  const frame = () => {
    n += 1;
    frames.push([n, Math.round(t * 1000) / 1000, Math.round((t + 0.5) * 1000) / 1000]);
  };
  const run = (intervals) => {
    for (const d of intervals) {
      t += d;
      frame();
    }
  };
  frame();
  phases.push({ t, name: 'soak', edge: 'start' });
  run(Array(Math.ceil(soakMs / soakInterval)).fill(soakInterval));
  phases.push({ t, name: 'soak', edge: 'end' });
  reps.forEach((r, i) => {
    const k = i + 1;
    t += 5;
    phases.push({ t, name: `R7-playthrough#${k}`, edge: 'start' });
    run(r.r7);
    phases.push({ t, name: `R7-playthrough#${k}`, edge: 'end' });
    t += 5;
    phases.push({ t, name: `R9-busiest#${k}`, edge: 'start' });
    run(r.r9);
    phases.push({ t, name: `R9-last15#${k}`, edge: 'start' });
    run(r.r9last ?? r.r9);
    phases.push({ t, name: `R9-busiest#${k}`, edge: 'end' });
    phases.push({ t, name: `R9-last15#${k}`, edge: 'end' });
  });
  return { frames, phases };
}

/** A list of n frame intervals: `slow` of them at slowMs, the rest at fastMs, the slow ones spread through. */
export function intervals(n, { fastMs = 16.667, slow = 0, slowMs = 25 } = {}) {
  const out = Array(n).fill(fastMs);
  for (let i = 0; i < slow; i++) out[Math.floor(((i + 0.5) * n) / slow)] = slowMs;
  return out;
}

/**
 * A warm run (job warm, sequence warm-measure) with its frames, graphics path, memory and conditions (and events,
 * and kit data served instead, if given). rows(frames, phases) may rewrite the frames stream's [n, raf, call] rows
 * first (a second drawn() at a timestamp, one outside rAF).
 */
export function warmRun(root, kit, { browser = 'chrome', reps, path = 'webgpu', rerun_of = null, memory = { tab: [150e6, 160e6], gpu: [700e6, 760e6] }, soakMs = 2000, events = null, served = null, rows = null } = {}) {
  const made = warmStreams(reps, { soakMs });
  const phases = made.phases;
  const frames = rows ? rows(made.frames, phases) : made.frames;
  return writeRun(
    root,
    { job: 'warm', sequence: 'warm-measure', browser, kit, rerun_of, mode: 'measure', ...(served ? { kitServed: served } : {}) },
    {
      'probe/frames.ndjson': frames,
      'probe/phases.ndjson': phases,
      ...(events ? { 'probe/events.ndjson': events } : {}),
      'probe/graphics.ndjson': [{ kind: 'path', path, t: 900 }],
      'probe/env.ndjson': [{ inner: [kit.data.window.w, kit.data.window.h], dpr: kit.data.window.dpr, load: 1, nav_type: 'navigate' }],
      'probe/end.ndjson': [endLine({ sequence: 'warm-measure', mode: 'measure', load: 1 })],
      'conditions.json': conditions({ browser: { name: browser, version: browser === 'safari' ? '26.0' : '156.0.8078.80' } }),
      'memory.json': { format: 'm1-memory/1', tab: { pid: 1, resident: memory.tab[0], peak: memory.tab[1] }, gpu: { pid: 2, resident: memory.gpu[0], peak: memory.gpu[1] } },
    },
  );
}

/** A gpu run for a tier: one R9-busiest#k phase per median given, and its frame cross-check (gpu.json cross_check). */
export function gpuRun(root, kit, { tier = 'top', medians, rerun_of = null, cross = { pass: true } } = {}) {
  const phases = {};
  medians.forEach((m, i) => {
    phases[`R9-busiest#${i + 1}`] = { tier, median: m, p95: Math.round(m * 1.3 * 1000) / 1000, n: 2700, method: 'chrome-trace', traced_in: 'chrome' };
  });
  return writeRun(
    root,
    { job: 'gpu', sequence: tier === 'lowest' ? 'gpu-r9-lowest' : 'gpu-r9', tier, kit, rerun_of, mode: 'measure' },
    {
      'gpu.json': { format: 'm1-gpu/1', tier, method: 'chrome-trace', phases, cross_check: cross },
      'probe/end.ndjson': [endLine({ sequence: 'gpu-r9', mode: 'measure' })],
      'conditions.json': conditions(),
    },
  );
}

/** A download run at a speed with its time to first play and byte counts. */
export function downloadRun(root, kit, { speed = 'fast', rep = 1, ttfp, bytes = 300000, rerun_of = null } = {}) {
  return writeRun(
    root,
    { job: 'download', sequence: 'download', speed, rep, kit, rerun_of, mode: 'download' },
    {
      'download.json': {
        format: 'm1-download/1',
        speed,
        rep,
        ttfp_s: ttfp,
        marks_ms: { first_interactive_frame: ttfp * 600, first_play: ttfp * 1000 },
        bytes: { first_interactive_frame: bytes, first_play: bytes + 1000, engine_runtime: 120000, total: bytes + 5000 },
        first_play_check: null,
      },
      'probe/end.ndjson': [endLine({ sequence: 'download', mode: 'download' })],
      'conditions.json': conditions(),
    },
  );
}

/** A closed box's triangles, outward wound (as the stand-in build's world.json gives them): a flat list of 108 numbers. */
export function boxTris(lo, hi) {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [3, 6, 2], [3, 7, 6], [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]];
  return f.flatMap(([a, b, c]) => [...v[a], ...v[b], ...v[c]]);
}

/**
 * A made-up world in the stand-in build's format (m1-mock-world/1): the ground, and the placeholder
 * kit/routes/g14.json's two solids by node, set into the ground so feet at y 0 that walk into one are inside it
 * (a point on a surface counts as outside). extra: more solids.
 */
export function madeUpWorld(extra = []) {
  return {
    format: 'm1-mock-world/1',
    about: 'a made-up world for the report-and-gates tests',
    solids: [
      { id: 'haven-ground', node: 'haven-ground.collision', role: 'ground', tris: boxTris([-50, -2, -50], [50, 0, 50]) },
      { id: 'collision-post', node: 'collision-post.collision', role: 'solid', tris: boxTris([-2.3, -0.5, 11.7], [-1.7, 1.5, 12.3]) },
      { id: 'wall', node: 'wall.collision', role: 'solid', tris: boxTris([-31, -0.5, 0], [-30, 3, 8]) },
      ...extra,
    ],
    gearling_box: { lo: [-0.12, 0, -0.12], hi: [0.12, 0.3, 0.12] },
    shapes: { player: { r: 0.25, h: 1.25, base: 'feet' }, tassel: { r: 0.07, h: 0.14, base: 'centre' }, rafi: { r: 0.25, h: 1.1, base: 'feet' } },
  };
}

/** State lines: { n, t, s } for each frame, s from fn(i) with frame i + 1. */
export function stateLines(count, fn, { start = 1 } = {}) {
  const out = [];
  for (let i = 0; i < count; i++) {
    const frame = start + i;
    out.push({ n: frame, t: frame * 16.667, s: { frame, ...fn(i, frame) } });
  }
  return out;
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}
