// The capture's sound mix (kit/harness/DESIGN.md §7.6; capture_routes.recording; audio.wind.mix, gap 52),
// checked against a mix made by hand here, sample by sample, from sound files made for the test (the kit's own
// sound files are placeholders that don't exist yet): steady levels and a ramp, so every placement, offset,
// gain and ramp shows in the numbers. The numbers (capture_fps, the edge and gust limits) come from kit data
// made from the repo's YAML; the sound files, lines and edge are the test's own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { planMix, mixPlan, mixCapture, decode, RATE } from '../../driver/mix.mjs';
import { scratch, kitFiles, FFMPEG, FFPROBE } from './helpers.mjs';

const s = scratch('mix');
test.after(() => s.remove());

// sound files: name → [expression of t (seconds), length in seconds]
const SOURCES = {
  meadow: ['0.1', 1],
  edge: ['0.2', 0.5],
  gusts: ['0.05', 0.7],
  ramp: ['0.1*t', 2],
  low: ['-0.3', 0.5],
  chime: ['0.25', 0.3],
  bell: ['0.9', 0.2],
  deep: ['-1.2', 0.1],
};
const level = { meadow: () => 0.1, edge: () => 0.2, gusts: () => 0.05, ramp: (j) => (0.1 * j) / RATE, low: () => -0.3, chime: () => 0.25, bell: () => 0.9, deep: () => -1.2 };
const lengthOf = (name) => Math.round(SOURCES[name][1] * RATE);

const file = (name) => join(s.dir, 'sounds', `${name}.wav`);
function makeSounds() {
  mkdirSync(join(s.dir, 'sounds'), { recursive: true });
  for (const [name, [expr, d]] of Object.entries(SOURCES)) {
    execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc=exprs=${expr}|${expr}:s=${RATE}:d=${d}`, '-c:a', 'pcm_f32le', file(name)]);
  }
}

// The test's kit: the repo's numbers, the test's sounds, lines and edge.
async function testKit() {
  const { kit } = await kitFiles(s.dir);
  return {
    ...structuredClone(kit),
    sound_files: { 'amb.wind.meadow': file('meadow'), 'amb.wind.edge': file('edge'), 'amb.wind.gusts': file('gusts'), 'chime.count.03': file('chime'), 'bell.ten': file('bell'), 'chirp.gearling.02': file('deep') },
    lines: { 'line.a': { variants: [{ file: file('low') }, { file: file('ramp') }] }, 'line.d': { variants: [{ file: file('low') }] }, 'line.c': { variants: [{ file: file('low') }] } },
    edge_points: [[0, 0, 0], [100, 0, 0]],
  };
}

const K = 120; // video frames: two seconds at 60 frames a second
const zOf = (k) => (k < 40 ? 3 : k < 80 ? 15 : 40);
const windOf = (k) => (k < 60 ? 0.2 : k < 90 ? 0.65 : 1);
const gameFrame = (k) => 1000 + 2 * k;

function records() {
  const frames = [], states = [];
  for (let k = 0; k < K; k++) {
    const n = 100 + 3 * k;
    frames.push({ route: 'R7-playthrough', n, piece_ms: k * 17, video_frame: k, still: null });
    if (k % 25 === 0) frames.push({ route: 'R7-playthrough', n: n + 1, piece_ms: k * 17 + 1, video_frame: null, still: `still-${k}.png` });
    states.push({ n, t: k, s: { frame: gameFrame(k), player: { position: [50, 0, zOf(k)] }, wind: { strength: windOf(k) } } });
  }
  const events = [
    { type: 'line-end', line: 'line.a', frame: gameFrame(100) },
    { type: 'line-start', line: 'line.a', variant: 2, frame: gameFrame(10) },
    { type: 'line-pause', line: 'line.a', frame: gameFrame(30) },
    { type: 'line-resume', line: 'line.a', frame: gameFrame(50) },
    { type: 'chime', n: 3, frame: gameFrame(20) + 1 }, // between video frames: the first after it, k 21
    { type: 'bell', frame: gameFrame(60) },
    { type: 'chirp', gearling: 'gearling.02', frame: gameFrame(90) },
    { type: 'chirp', gearling: 'gearling.07', frame: gameFrame(5) }, // no file: missing
    { type: 'line-start', line: 'line.d', frame: gameFrame(70) },
    { type: 'line-start', line: 'line.d', frame: gameFrame(80) }, // a new start stops the old one
    { type: 'line-start', line: 'line.c', variant: 5, frame: gameFrame(12) }, // no such variant: missing
    { type: 'line-pause', line: 'line.b', frame: gameFrame(15) }, // never started: nothing
    { type: 'help-offer', frame: gameFrame(K + 50) }, // after the last video frame: nothing
    { type: 'roost-core-call', frame: gameFrame(3) }, // not a sound
  ];
  return { frames, states, events };
}

// The mix by hand: every sample of every source, as the design says.
function handMix(kit) {
  const spf = RATE / kit.n.capture_fps;
  const total = K * spf;
  const out = new Float64Array(total);
  const near = kit.n.wind_edge_near_m, far = kit.n.wind_edge_far_m, from = kit.n.wind_gust_from;
  const smooth = (d) => (d <= near ? 1 : d >= far ? 0 : ((t) => t * t * (3 - 2 * t))((far - d) / (far - near)));
  const edgeG = Array.from({ length: K }, (_, k) => smooth(zOf(k)));
  const gustG = Array.from({ length: K }, (_, k) => (windOf(k) <= from ? 0 : windOf(k) >= 1 ? 1 : (windOf(k) - from) / (1 - from)));
  const ramp = (G, i) => {
    const k = Math.floor(i / spf);
    const g1 = G[k], g0 = k > 0 ? G[k - 1] : g1;
    return g0 + (g1 - g0) * ((i - k * spf) / spf);
  };
  for (let i = 0; i < total; i++) {
    out[i] += level.meadow(i % lengthOf('meadow'));
    out[i] += level.edge(i % lengthOf('edge')) * ramp(edgeG, i);
    out[i] += level.gusts(i % lengthOf('gusts')) * ramp(gustG, i);
  }
  const place = (name, atFrame, fromSample, count) => {
    const at = atFrame * spf;
    const n = Math.min(count, lengthOf(name) - fromSample, total - at);
    for (let j = 0; j < n; j++) out[at + j] += level[name](fromSample + j);
  };
  place('ramp', 10, 0, 20 * spf); // line.a until its pause
  place('ramp', 50, 20 * spf, 50 * spf); // and on from where it stopped, until its end
  place('chime', 21, 0, Infinity);
  place('bell', 60, 0, Infinity);
  place('deep', 90, 0, Infinity);
  place('low', 70, 0, 10 * spf); // line.d, stopped by its second start
  place('low', 80, 0, Infinity);
  return { samples: out.map((v) => Math.max(-1, Math.min(1, v))), spf, edgeG, gustG };
}

let KIT = null;
test.before(async () => {
  makeSounds();
  KIT = await testKit();
});

test('the plan: sounds placed by video frame, the line paused and resumed, beds\' gains, missing sounds named', () => {
  const plan = planMix(KIT, records());
  const hand = handMix(KIT);
  assert.equal(plan.samplesPerFrame, hand.spf);
  assert.equal(plan.frames.length, K, 'video frames only');
  assert.deepEqual(plan.frames.slice(0, 2).map((f) => [f.k, f.frame]), [[0, 1000], [1, 1002]]);
  const byId = (id) => plan.sounds.filter((x) => x.id === id);
  assert.deepEqual(byId('line.a').map((x) => [x.variant, x.file, x.parts]), [[2, file('ramp'), [[10, 30], [50, 100]]]]);
  assert.deepEqual(byId('chime.count.03').map((x) => x.parts), [[[21, null]]]);
  assert.deepEqual(byId('line.d').map((x) => x.parts), [[[70, 80]], [[80, null]]]);
  assert.deepEqual(byId('chirp.gearling.02').map((x) => x.start_k), [90]);
  assert.equal(byId('chime.tassel.offer').length, 0, 'an event after the last video frame places nothing');
  assert.deepEqual(plan.missing.sort(), ['chirp.gearling.07', 'line.c#5']);
  for (let k = 0; k < K; k++) {
    assert.ok(Math.abs(plan.beds.edge[k] - hand.edgeG[k]) < 1e-12, `edge gain at ${k}`);
    assert.ok(Math.abs(plan.beds.gusts[k] - hand.gustG[k]) < 1e-12, `gust gain at ${k}`);
  }
});

test('the mix equals the hand mix, sample by sample, clamped to [-1, 1]', async () => {
  const plan = planMix(KIT, records());
  const pcm = await mixPlan(plan, decode);
  const hand = handMix(KIT);
  assert.equal(pcm.length, hand.samples.length * 2, 'stereo, as long as the video');
  let worst = 0, at = -1, clampedHigh = 0, clampedLow = 0;
  for (let i = 0; i < hand.samples.length; i++) {
    for (const c of [0, 1]) {
      const d = Math.abs(pcm[2 * i + c] - hand.samples[i]);
      if (d > worst) { worst = d; at = i; }
    }
    if (pcm[2 * i] === 1) clampedHigh++;
    if (pcm[2 * i] === -1) clampedLow++;
  }
  assert.ok(worst < 1e-5, `largest difference ${worst} at sample ${at}`);
  assert.ok(clampedHigh > 0 && clampedLow > 0, `clamped above (${clampedHigh}) and below (${clampedLow})`);
});

test('mixCapture muxes the mix into the video as AAC at 256 kb/s without touching the video', async () => {
  const dir = join(s.dir, 'run');
  mkdirSync(join(dir, 'capture'), { recursive: true });
  mkdirSync(join(dir, 'probe'), { recursive: true });
  const { frames, states, events } = records();
  const nd = (rows) => rows.map((r) => JSON.stringify(r)).join('\n') + '\n';
  writeFileSync(join(dir, 'capture', 'frames.ndjson'), nd(frames));
  writeFileSync(join(dir, 'probe', 'state.ndjson'), nd(states));
  writeFileSync(join(dir, 'probe', 'events.ndjson'), nd(events));
  const mp4 = join(dir, 'capture', 'R7-playthrough.mp4');
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=1920x1080:rate=${KIT.n.capture_fps}`, '-frames:v', String(K), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-an', mp4]);
  const videoMd5 = () => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', mp4, '-map', '0:v:0', '-c', 'copy', '-f', 'md5', '-']).toString().trim();
  const before = videoMd5();
  const res = await mixCapture({ kit: KIT, dir, route: 'R7-playthrough', mp4 });
  assert.deepEqual([res.frames, res.sounds], [K, 6], "line.a, the chime, the bell, the chirp and line.d twice");
  assert.deepEqual(res.absent, []);
  assert.equal(videoMd5(), before, 'the video stream is copied unchanged');
  const probe = JSON.parse(execFileSync(FFPROBE, ['-v', 'error', '-count_frames', '-show_streams', '-show_format', '-of', 'json', mp4]).toString());
  const v = probe.streams.find((x) => x.codec_type === 'video');
  const a = probe.streams.find((x) => x.codec_type === 'audio');
  assert.deepEqual([v.codec_name, v.width, v.height, Number(v.nb_read_frames)], ['h264', 1920, 1080, K]);
  assert.deepEqual([a.codec_name, Number(a.sample_rate), a.channels], ['aac', RATE, 2]);
  assert.ok(Math.abs(Number(a.duration) - K / KIT.n.capture_fps) < 0.05, `audio lasts ${a.duration} s`);
  const kbps = Number(a.bit_rate) / 1000;
  assert.ok(kbps > 150 && kbps < 300, `audio at ${kbps} kb/s`);
  const mix = JSON.parse(readFileSync(join(dir, 'capture', 'R7-playthrough.mix.json'), 'utf8'));
  assert.equal(mix.format, 'm1-mix/1');
  assert.deepEqual(mix.missing.sort(), ['chirp.gearling.07', 'line.c#5']);
  assert.deepEqual(readdirSync(join(dir, 'capture')).sort(), ['R7-playthrough.mix.json', 'R7-playthrough.mp4', 'frames.ndjson'], 'no raw mix or half-made video left behind');
  // the sound in the video is the mix. AAC is lossy, so the level of each frame's samples is compared, not each
  // sample, and frames at full scale (where the mix is clamped, which AAC rounds off) only have to stay loud.
  const back = await decode(mp4);
  const hand = handMix(KIT);
  const spf = hand.spf;
  const clamped = new Set();
  for (let k = 0; k < K; k++) for (let i = k * spf; i < (k + 1) * spf; i++) if (Math.abs(hand.samples[i]) === 1) { clamped.add(k - 1).add(k).add(k + 1); break; }
  assert.ok(clamped.size > 0);
  let worst = 0, worstK = -1;
  for (let k = 2; k < K - 2; k++) {
    let got = 0, want = 0;
    for (let i = k * spf; i < (k + 1) * spf; i++) { got += back[2 * i]; want += hand.samples[i]; }
    got /= spf; want /= spf;
    if (clamped.has(k)) { assert.ok(Math.abs(got) > 0.85 * Math.abs(want) || Math.abs(want) < 0.5, `frame ${k} stays loud (${got.toFixed(3)} for ${want.toFixed(3)})`); continue; }
    if (Math.abs(got - want) > worst) { worst = Math.abs(got - want); worstK = k; }
  }
  assert.ok(worst < 0.03, `frame levels within 0.03 of the mix (worst ${worst.toFixed(4)} at frame ${worstK})`);
  assert.equal(existsSync(join(dir, 'capture', 'R7-playthrough.with-sound.mp4')), false);
});
