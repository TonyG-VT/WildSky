// The capture's sound (kit/harness/DESIGN.md §7.6; capture_routes.recording; audio.wind.mix, gap 52): the
// harness mixes R7's and R8's sound itself, from the kit's own sound files (kit-data sound_files and lines),
// placed by video frame, so it stays in step with the stepped frames whatever the build plays. The build runs
// muted (sound=mute).
//
// - A sound starts at the first video frame whose state().frame equals its event's frame (frames.ndjson joined
//   with the probe's state lines by n). Video frame k starts at sample k × (48000 / capture_fps).
// - Lines: line-start plays the variant it names (counting from 1 in lines.json's order); line-pause stops it
//   and line-resume plays on from where it stopped; a line still sounding at its line-end stops there. A new
//   line-start of a line still sounding stops the old one.
// - chirp → chirp.<gearling id>; chime → chime.count.<n, two digits>; bell → bell.ten; help-offer →
//   chime.tassel.offer. Each plays to its end.
// - The wind beds loop throughout: amb.wind.meadow at its delivered level; amb.wind.edge at a gain from the
//   player's distance across the ground to the polyline through kit-data.edge_points (1 within
//   wind_edge_near_m, 0 beyond wind_edge_far_m, a smoothstep between); amb.wind.gusts at a gain from
//   state().wind.strength (0 at wind_gust_from or less, rising in a straight line to 1 at 1). Each gain is
//   ramped across its frame's samples, from the frame before's.
// - Every sound plays at its delivered level apart from those gains. The sum is clamped to [-1, 1], and
//   ffmpeg muxes it into the video as AAC at 256 kb/s (-c:v copy).
import { readFileSync, existsSync, writeFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from './defaults.mjs';
import { num } from './kit.mjs';
import { run } from './proc.mjs';
import { fromRepo } from '../lib/paths.mjs';
import { cut } from '../lib/util.mjs';

export const RATE = 48000;
export const CHANNELS = 2;

function readNdjson(path) {
  if (!existsSync(path)) return [];
  const out = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { out.push(JSON.parse(line)); } catch { /* a torn line */ }
  }
  return out;
}

// Decodes a sound file to 48 kHz stereo float32 samples (interleaved).
export async function decode(path) {
  const r = await run(TOOLS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-i', path, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', String(CHANNELS), '-ar', String(RATE), 'pipe:1'], { timeout_ms: 300_000, binary: true });
  if (r.code !== 0) throw new Error(`ffmpeg couldn't decode ${path}: ${cut(r.stderr, 300)}`);
  const buf = r.stdoutBuffer;
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.length / 4));
}

// The polyline distance across the ground (x, z) from p to the polyline through pts.
export function edgeDistance(p, pts) {
  if (!Array.isArray(pts) || pts.length === 0 || !p) return Infinity;
  const px = p[0], pz = p[2];
  if (pts.length === 1) return Math.hypot(px - pts[0][0], pz - pts[0][2]);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const ax = pts[i - 1][0], az = pts[i - 1][2], bx = pts[i][0], bz = pts[i][2];
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz;
    let t = len2 > 0 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    best = Math.min(best, Math.hypot(px - (ax + t * dx), pz - (az + t * dz)));
  }
  return best;
}

export function edgeGain(d, near, far) {
  if (!Number.isFinite(d)) return 0;
  if (d <= near) return 1;
  if (d >= far) return 0;
  const t = (far - d) / (far - near);
  return t * t * (3 - 2 * t);
}

export function gustGain(strength, from) {
  if (typeof strength !== 'number' || !Number.isFinite(strength) || strength <= from) return 0;
  if (strength >= 1) return 1;
  return (strength - from) / (1 - from);
}

// The plan of a mix, from a capture's records: the video frames (in order) with their state, and the placed
// sounds. Pure: the test checks it against a plan made by hand.
//   frames: frames.ndjson rows (video frames only), states: the probe's state lines, events: its events
// Returns { frames: [{ k, n, frame, pos, wind }], sounds: [{ id, file, start_k, parts: [[k0, k1|null]] }],
//           beds: { meadow, edge: [gain per k], gusts: [gain per k] }, missing: [...] }
export function planMix(kit, { frames, states, events }) {
  const near = num(kit, 'wind_edge_near_m'), far = num(kit, 'wind_edge_far_m'), from = num(kit, 'wind_gust_from');
  const byN = new Map(states.map((s) => [s.n, s.s]));
  const video = frames.filter((f) => Number.isInteger(f.video_frame)).sort((a, b) => a.video_frame - b.video_frame);
  const vf = video.map((f, k) => {
    const s = byN.get(f.n) || null;
    return { k, n: f.n, frame: s && typeof s.frame === 'number' ? s.frame : null, pos: s?.player?.position ?? null, wind: s?.wind?.strength ?? null };
  });
  // the first video frame whose state().frame equals the event's frame (or, failing that, the first after it)
  const kOf = (frame) => {
    let after = null;
    for (const f of vf) {
      if (f.frame === frame) return f.k;
      if (after === null && f.frame !== null && f.frame > frame) after = f.k;
    }
    return after;
  };
  const sf = kit.sound_files || {};
  const missing = [];
  const fileOf = (id) => {
    const rel = sf[id];
    if (!rel) { missing.push(id); return null; }
    return rel;
  };
  const sounds = [];
  const openLines = new Map();
  const sorted = events.filter((e) => e && typeof e.type === 'string' && typeof e.frame === 'number').map((e, i) => ({ e, i })).sort((a, b) => a.e.frame - b.e.frame || a.i - b.i).map((x) => x.e);
  for (const e of sorted) {
    const k = kOf(e.frame);
    if (k === null) continue;
    switch (e.type) {
      case 'line-start': {
        const prev = openLines.get(e.line);
        if (prev) closeLine(prev, k);
        const v = kit.lines?.[e.line]?.variants?.[(e.variant ?? 1) - 1];
        if (!v || !v.file) { missing.push(`${e.line}#${e.variant}`); break; }
        const s = { id: e.line, variant: e.variant ?? 1, file: v.file, start_k: k, parts: [[k, null]], kind: 'line' };
        sounds.push(s);
        openLines.set(e.line, s);
        break;
      }
      case 'line-pause': {
        const s = openLines.get(e.line);
        if (s) { const last = s.parts[s.parts.length - 1]; if (last[1] === null) last[1] = k; }
        break;
      }
      case 'line-resume': {
        const s = openLines.get(e.line);
        if (s) { const last = s.parts[s.parts.length - 1]; if (last[1] !== null) s.parts.push([k, null]); }
        break;
      }
      case 'line-end': {
        const s = openLines.get(e.line);
        if (s) { closeLine(s, k); openLines.delete(e.line); }
        break;
      }
      case 'chirp': case 'chime': case 'bell': case 'help-offer': {
        const id = e.type === 'chirp' ? `chirp.${e.gearling}` : e.type === 'chime' ? `chime.count.${String(e.n).padStart(2, '0')}` : e.type === 'bell' ? 'bell.ten' : 'chime.tassel.offer';
        const file = fileOf(id);
        if (file) sounds.push({ id, file, start_k: k, parts: [[k, null]], kind: 'once' });
        break;
      }
      default: break;
    }
  }
  function closeLine(s, k) {
    const last = s.parts[s.parts.length - 1];
    if (last[1] === null) last[1] = k;
  }
  const pts = kit.edge_points || [];
  const beds = {
    meadow: fileOf('amb.wind.meadow'),
    edgeFile: fileOf('amb.wind.edge'),
    gustsFile: fileOf('amb.wind.gusts'),
    edge: vf.map((f) => edgeGain(f.pos ? edgeDistance(f.pos, pts) : Infinity, near, far)),
    gusts: vf.map((f) => gustGain(f.wind, from)),
  };
  return { frames: vf, sounds, beds, missing: [...new Set(missing)], samplesPerFrame: RATE / num(kit, 'capture_fps') };
}

// Adds src into dst (interleaved stereo) from dst sample frame `at`, reading src from sample frame `from`, for
// `count` sample frames (or to src's end), with gain g (a number, or a function of the dst sample frame).
function addInto(dst, src, at, from, count, g = 1) {
  const dstFrames = dst.length / CHANNELS, srcFrames = src.length / CHANNELS;
  const n = Math.min(count ?? Infinity, srcFrames - from, dstFrames - at);
  for (let i = 0; i < n; i++) {
    const gain = typeof g === 'function' ? g(at + i) : g;
    if (gain === 0) continue;
    const d = (at + i) * CHANNELS, s = (from + i) * CHANNELS;
    dst[d] += src[s] * gain;
    dst[d + 1] += src[s + 1] * gain;
  }
  return Math.max(0, n);
}

function loopInto(dst, src, g) {
  const dstFrames = dst.length / CHANNELS, srcFrames = src.length / CHANNELS;
  if (!srcFrames) return;
  for (let at = 0; at < dstFrames; at += srcFrames) addInto(dst, src, at, 0, srcFrames, g);
}

// A per-sample gain ramped across each frame from the frame before's gain to this frame's.
export function rampGain(gains, spf) {
  return (sampleFrame) => {
    const k = Math.floor(sampleFrame / spf);
    const g1 = gains[Math.min(k, gains.length - 1)] ?? 0;
    const g0 = k > 0 ? gains[Math.min(k - 1, gains.length - 1)] ?? 0 : g1;
    const f = (sampleFrame - k * spf) / spf;
    return g0 + (g1 - g0) * f;
  };
}

// Mixes a plan into interleaved stereo float32 samples. load(file) resolves the decoded samples of a
// repo-relative (or absolute) file.
export async function mixPlan(plan, load) {
  const spf = plan.samplesPerFrame;
  const total = plan.frames.length * spf;
  const out = new Float32Array(total * CHANNELS);
  const cache = new Map();
  const get = async (file) => {
    if (!cache.has(file)) cache.set(file, await load(file));
    return cache.get(file);
  };
  if (plan.beds.meadow) loopInto(out, await get(plan.beds.meadow), 1);
  if (plan.beds.edgeFile) loopInto(out, await get(plan.beds.edgeFile), rampGain(plan.beds.edge, spf));
  if (plan.beds.gustsFile) loopInto(out, await get(plan.beds.gustsFile), rampGain(plan.beds.gusts, spf));
  for (const s of plan.sounds) {
    const src = await get(s.file);
    let offset = 0;
    for (const [k0, k1] of s.parts) {
      const at = k0 * spf;
      const count = k1 === null ? Infinity : (k1 - k0) * spf;
      offset += addInto(out, src, at, offset, count, 1);
    }
  }
  for (let i = 0; i < out.length; i++) {
    if (out[i] > 1) out[i] = 1;
    else if (out[i] < -1) out[i] = -1;
  }
  return out;
}

export const resolveSound = (file) => (file.startsWith('/') ? file : fromRepo(file));

// Mixes a capture run's sound and muxes it into capture/<route>.mp4. Returns a summary for run.json.
export async function mixCapture({ kit, dir, route, mp4 }) {
  const frames = readNdjson(join(dir, 'capture', 'frames.ndjson'));
  const states = readNdjson(join(dir, 'probe', 'state.ndjson'));
  const events = readNdjson(join(dir, 'probe', 'events.ndjson'));
  const plan = planMix(kit, { frames, states, events });
  const absent = [];
  const load = async (file) => {
    const p = resolveSound(file);
    if (!existsSync(p)) { absent.push(file); return new Float32Array(0); }
    return decode(p);
  };
  const pcm = await mixPlan(plan, load);
  const raw = join(dir, 'capture', `${route}.mix.f32`);
  writeFileSync(raw, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  const tmp = join(dir, 'capture', `${route}.with-sound.mp4`);
  const r = await run(TOOLS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', mp4, '-f', 'f32le', '-ar', String(RATE), '-ac', String(CHANNELS), '-i', raw,
    '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', tmp], { timeout_ms: 900_000 });
  rmSync(raw, { force: true });
  if (r.code !== 0) throw new Error(`ffmpeg mux failed: ${cut(r.stderr, 400)}`);
  renameSync(tmp, mp4);
  writeFileSync(join(dir, 'capture', `${route}.mix.json`), JSON.stringify({
    format: 'm1-mix/1', route, frames: plan.frames.length, samples_per_frame: plan.samplesPerFrame, rate: RATE,
    sounds: plan.sounds.map((s) => ({ id: s.id, variant: s.variant ?? null, file: s.file, parts: s.parts })),
    missing: plan.missing, absent: [...new Set(absent)],
    beds: { meadow: plan.beds.meadow, edge: plan.beds.edgeFile, gusts: plan.beds.gustsFile },
  }, null, 1) + '\n');
  return { sounds: plan.sounds.length, missing: plan.missing, absent: [...new Set(absent)], frames: plan.frames.length };
}
