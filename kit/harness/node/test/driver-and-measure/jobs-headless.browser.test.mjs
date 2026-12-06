// The headless jobs end to end (kit/harness/DESIGN.md §5.7, §7.6, §7.7, §7.9, §9.3), through `m1 run` as the
// lead runs it, on the mock build served by the real build server with the real probe: a capture route, the check
// runs that need the driver (G6's GPU-process crash, a stepped sequence), R10-bakery's check run with the
// check runs' frame-rate rule, and golden in the three browsers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { scratch, kitFiles, mockBuild, commonFlags, m1, runsOf, readJson, readNdjson, ensureCerts, PORT } from './helpers.mjs';
import { pngSize } from '../../driver/capture.mjs';

const s = scratch('headless');
let flags = null, staged = null, kit = null;

test.before(async () => {
  await ensureCerts();
  const k = await kitFiles(s.dir);
  kit = k.kit;
  flags = commonFlags(s.dir, k);
  staged = await mockBuild();
});
test.after(() => s.remove());

const build = () => ['--build', 'mock', '--staged', staged, '--port', String(PORT.a)];
const runsFor = (job, seq) => runsOf(s.dir, 'mock').filter((r) => r.json.job === job && (!seq || r.json.sequence === seq));
const okRun = (r) => {
  assert.equal(r.json.result, 'ok', `${r.json.id}: ${r.json.why}`);
  assert.equal(r.json.test, true);
};
const still = () => [kit.window.w * kit.window.dpr, kit.window.h * kit.window.dpr];

test('capture R1-vista: a 1920 x 1080 video of every stepped frame, stills at 3200 x 1800, crops, no sound', async () => {
  const res = await m1(['run', 'capture', ...build(), ...flags, '--sequence', 'R1-vista']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const [r] = runsFor('capture', 'R1-vista');
  okRun(r);
  const url = new URL(r.json.url);
  assert.equal(url.searchParams.get('sound'), 'mute');
  assert.equal(url.searchParams.get('captions'), null, 'no captions switch (1.0.0 has no captions)');
  assert.equal(url.searchParams.get('m1-mode'), 'capture');
  const c = readJson(join(r.dir, 'capture.json'));
  assert.equal(c.format, 'm1-capture/1');
  assert.equal(c.sound, 'none');
  assert.equal('captions' in c, false);
  const frames = kit.routes['R1-vista'].seconds * kit.n.capture_fps;
  assert.equal(c.video.frames, frames, 'one video frame per stepped frame');
  assert.deepEqual(c.video.probe, { width: 1920, height: 1080, frames, fps: `${kit.n.capture_fps}/1`, codec: 'h264', pix_fmt: 'yuv420p', audio: null });
  const rows = readNdjson(join(r.dir, 'capture', 'frames.ndjson'));
  assert.deepEqual(rows.filter((x) => x.video_frame !== null).map((x) => x.video_frame), Array.from({ length: frames }, (_, i) => i));
  const stills = readdirSync(join(r.dir, 'capture', 'stills'));
  assert.ok(stills.length >= 1 && stills.length === c.stills);
  for (const f of stills) assert.deepEqual(pngSize(readFileSync(join(r.dir, 'capture', 'stills', f))), still(), f);
  assert.deepEqual(rows.filter((x) => x.still).map((x) => x.still.file.replace('stills/', '')).sort(), [...stills].sort());
  const crops = existsSync(join(r.dir, 'capture', 'crops')) ? readdirSync(join(r.dir, 'capture', 'crops')) : [];
  assert.equal(crops.length, c.crops);
  for (const f of crops) assert.ok(pngSize(readFileSync(join(r.dir, 'capture', 'crops', f))), f);
});

test('check g6-loss-follow: Chrome\'s GPU process crashed through CDP with G6\'s switches, a screenshot when live; WebKit loses its device itself', async () => {
  const res = await m1(['run', 'check', ...build(), ...flags, '--sequence', 'g6-loss-follow']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsFor('check', 'g6-loss-follow');
  assert.deepEqual(runs.map((r) => r.json.browser.name).sort(), ['chrome', 'webkit']);
  for (const r of runs) okRun(r);
  const chrome = runs.find((r) => r.json.browser.name === 'chrome');
  assert.equal(chrome.json.harness_run.crashable, true);
  const loss = readJson(join(chrome.dir, 'loss.json'));
  assert.equal(loss.format, 'm1-loss/1');
  assert.equal(loss.ok, true, loss.why);
  const index = readNdjson(join(chrome.dir, 'screens', 'index.ndjson'));
  const live = index.find((x) => x.file === 'screens/g6-live.png');
  assert.ok(live, 'the live screenshot');
  assert.deepEqual(pngSize(readFileSync(join(chrome.dir, live.file))), still());
  const webkit = runs.find((r) => r.json.browser.name === 'webkit');
  assert.equal(existsSync(join(webkit.dir, 'loss.json')), false);
});

test('check g10-jump: a stepped check sequence sends the driver no frames, so its run has no capture', async () => {
  const res = await m1(['run', 'check', ...build(), ...flags, '--sequence', 'g10-jump']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const [r] = runsFor('check', 'g10-jump');
  okRun(r);
  assert.equal(existsSync(join(r.dir, 'capture')), false);
  assert.equal(r.json.capture, undefined);
  const [end] = readNdjson(join(r.dir, 'probe', 'end.ndjson'));
  assert.ok(Array.isArray(end.summary.jumps) && end.summary.jumps.length > 0, 'the jumps K26 reads');
});

test('check R10-bakery: the walk into the bakery and out, to its end, at 60 Hz, with the frame-rate count over the run (§7.9)', async () => {
  const res = await m1(['run', 'check', ...build(), ...flags, '--sequence', 'R10-bakery']);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const [r] = runsFor('check', 'R10-bakery');
  okRun(r);
  const url = new URL(r.json.url);
  assert.equal(url.searchParams.get('m1-mode'), 'check');
  assert.equal(url.searchParams.get('m1-hz'), '60', 'a headless check run expects 60 frames a second');
  const [end] = readNdjson(join(r.dir, 'probe', 'end.ndjson'));
  const rc = end.summary.raf_check;
  assert.equal(rc.expect_hz, 60);
  assert.ok(rc.from_ms !== null && rc.to_ms > rc.from_ms && rc.callbacks > 0, JSON.stringify(rc));
  const log = readNdjson(join(r.dir, 'probe', 'log.ndjson'));
  const walks = log.filter((l) => l.msg?.kind === 'puppet-walk');
  assert.deepEqual(walks.map((l) => [l.level, l.msg.settled]), [['probe', 'arrived']], JSON.stringify(walks));
  assert.equal(log.some((l) => l.msg?.kind === 'walk-not-settled'), false);
  // with the test's relaxed idle limit (100%) a slow stretch is never void: it stands, with its note
  const slow = log.filter((l) => l.msg?.kind === 'raf-slow');
  assert.equal(slow.length, rc.slow.length);
  if (slow.length) {
    assert.equal(r.json.raf_slow.void, false);
    assert.ok(r.json.notes.some((n) => /^raf-slow: .*counts against the build/.test(n)), JSON.stringify(r.json.notes));
  } else assert.equal(r.json.raf_slow, undefined);
});

test('golden: the golden route in Chrome, WebKit and Firefox, each posting the build\'s answers', async () => {
  const res = await m1(['run', 'golden', ...build(), ...flags]);
  assert.equal(res.code, 0, res.out.slice(-3000));
  const runs = runsFor('golden', 'golden');
  assert.deepEqual(runs.map((r) => r.json.browser.name).sort(), ['chrome', 'firefox', 'webkit']);
  for (const r of runs) {
    okRun(r);
    assert.ok(readNdjson(join(r.dir, 'probe', 'golden.ndjson')).length > 0, `${r.json.browser.name} posted golden answers`);
    if (!existsSync(join(import.meta.dirname, '..', '..', '..', 'pages', 'replay.html'))) assert.ok(r.json.notes.some((n) => /replay\.html is not built yet/.test(n)));
  }
});
