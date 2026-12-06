// The driver's pure parts (kit/harness/DESIGN.md §14, driver-and-measure): the sequence table against the
// probe's registry, the parsers (pmset, ps, lsof, the authorization right), the GPU numbers and the frame
// cross-check, the trace filters, rotation, the pause's tree walk, the other-work watch and the check runs'
// frame-rate rule, the memory picks, Safari's helpers and the command line's flags.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SEQUENCES, sequence, sequencesFor, soundMixed, routeNumber, LOCK_KIND } from '../../driver/sequences.mjs';
import { parsePmset, parsePmsetBatt, parsePs, treeOf, otherWorkWatch, mainDisplay, playwrightWebkitMine, rafSlowVerdict } from '../../driver/conditions.mjs';
import { parsePsStat, walkTree } from '../../driver/pause.mjs';
import { percentile, median, crossCheck, perFrame, busyWithin, taskTimeWithin, perFrameIokit, phaseWindows, probeFrameTimes, probeFrames, perFrameGpuProc, watchGpuProc, parseGpuIntervals, parseRight, rightIsSilent, summary } from '../../driver/gpu.mjs';
import { presentedFrames, defaultKeep, alignment, gpuProcessTasks } from '../../driver/trace.mjs';
import { rotated, planRounds, planSteps, browsersOf, versionChanges } from '../../driver/rotate.mjs';
import { pickByBurst, pickByCpu, summarize } from '../../driver/memory.mjs';
import { parseLsof, webkitType, bracket, tabFromBurst, roundOf, resultOf } from '../../driver/safari.mjs';
import { runOptions, rotateOptions, safariOptions, portRange, exitCode, finalRuns } from '../../driver/cli.mjs';
import { videoArgs, pngSize } from '../../driver/capture.mjs';
import { edgeDistance, edgeGain, gustGain, rampGain } from '../../driver/mix.mjs';
import { buildUrl, readEnd, readRafSlow } from '../../driver/run.mjs';
import { NODE_DIR, scratch } from './helpers.mjs';

test('the sequence table matches the probe registry: every id, its mode, its device and whether it is stepped', async () => {
  const reg = await import('../../../probe/src/sequences.ts');
  for (const s of SEQUENCES) {
    const d = reg.findSequence(s.id);
    assert.ok(d, `${s.id} is in the probe registry`);
    assert.ok(d.modes.includes(s.mode), `${s.id}: mode ${s.mode} is one of ${d.modes}`);
    assert.equal(d.device ?? null, s.device, `${s.id}: device`);
    assert.equal(Boolean(d.stepped), s.stepped, `${s.id}: stepped`);
  }
  for (const id of reg.SEQUENCE_IDS) assert.ok(SEQUENCES.some((s) => s.id === id), `${id} has an entry in the driver's table`);
  // capture routes come from kit data, with their tiers
  const kit = { routes: { 'R1-vista': { tiers: ['top'] }, 'R7-playthrough': { tiers: ['top'] }, 'R9-busiest': { tiers: ['top', 'lowest'] }, 'R10-bakery': { tiers: ['top'] } } };
  assert.deepEqual(sequence(kit, 'R9-busiest', 'capture').tiers, ['top', 'lowest']);
  assert.equal(sequence(kit, 'R1-vista').job, 'capture');
  assert.equal(sequence(kit, 'R7-playthrough').job, 'check', 'R7 without a job is the check run');
  assert.equal(sequence(kit, 'R10-bakery').job, 'check', 'R10 without a job is the check run (G10\'s camera share and K18)');
  assert.equal(sequence(kit, 'R10-bakery', 'capture').job, 'capture');
  assert.deepEqual(sequencesFor(kit, 'capture').map((s) => s.id), ['R1-vista', 'R7-playthrough', 'R9-busiest', 'R10-bakery']);
  assert.deepEqual(sequencesFor(kit, 'check').filter((s) => s.route).map((s) => s.id), ['R7-playthrough', 'R9-busiest', 'R10-bakery']);
  // cut with kit 1.0.0: R8-help, G12's three runs and G15's close moments (M2, M5)
  for (const id of ['R8-help', 'g12-ladder', 'g12-merge', 'g12-decline', 'g15-close']) assert.equal(SEQUENCES.some((s) => s.id === id), false, id);
  assert.deepEqual(sequence(kit, 'g1-roof-barrel-grass').tiers, ['top', 'lowest']);
  assert.deepEqual(sequence(kit, 'g6-loss-follow').browsers, ['chrome', 'webkit']);
  // R7 and R10 get the mixed sound (capture_routes.recording); route numbers go past 9
  assert.deepEqual(['R1-vista', 'R6-lowest', 'R7-playthrough', 'R9-busiest', 'R10-bakery'].map(soundMixed), [false, false, true, false, true]);
  assert.deepEqual(['R1-vista', 'R10-bakery', 'g10-jump', 'R0-x'].map(routeNumber), [1, 10, null, null]);
  assert.equal(LOCK_KIND.warm, 'measured');
  assert.equal(LOCK_KIND.capture, 'capture');
  assert.equal(LOCK_KIND.check, 'check');
});

test('the build URL of §7.1', () => {
  const u = new URL(buildUrl('https://localhost:9442', { page: 'index.html', route: 'R1-vista', tier: 'top', runIdValue: 'X', mode: 'capture', sound: 'mute' }));
  assert.equal(u.pathname, '/index.html');
  assert.deepEqual(Object.fromEntries(u.searchParams), { route: 'R1-vista', tier: 'top', seed: '1', 'm1-run': 'X', 'm1-mode': 'capture', sound: 'mute' });
  // no captions switch with kit 1.0.0 (M4)
  const c = new URL(buildUrl('https://localhost:9442', { route: 'R10-bakery', tier: 'top', runIdValue: 'Y', mode: 'check', hz: 60, captions: 'hide' }));
  assert.deepEqual(Object.fromEntries(c.searchParams), { route: 'R10-bakery', tier: 'top', seed: '1', 'm1-run': 'Y', 'm1-mode': 'check', 'm1-hz': '60' });
});

test('pmset, ps and lsof parsers', () => {
  assert.deepEqual(parsePmsetBatt("Now drawing from 'AC Power'\n -InternalBattery-0 (id=1)\t100%; charged; 0:00 remaining present: true\n").ac, true);
  assert.equal(parsePmsetBatt("Now drawing from 'Battery Power'\n").ac, false);
  const pm = parsePmset('System-wide power settings:\nCurrently in use:\n standby              1\n lowpowermode         0\n powermode            2\n sleep                1 (sleep prevented by x)\n displaysleep         0\n');
  assert.deepEqual(pm, { lowpowermode: 0, powermode: 2, low_power: false, sleep: 1, displaysleep: 0 });
  assert.equal(parsePmset(' powermode            1\n').low_power, true);
  assert.equal(parsePmset(' lowpowermode         1\n').low_power, true);
  const ps = parsePs('    1     0   0.0 /sbin/launchd\n  412     1  12.5 /Applications/Some App.app/Contents/MacOS/Some App\n');
  assert.deepEqual(ps, [{ pid: 1, ppid: 0, cpu: 0, comm: '/sbin/launchd' }, { pid: 412, ppid: 1, cpu: 12.5, comm: '/Applications/Some App.app/Contents/MacOS/Some App' }]);
  assert.deepEqual(parsePsStat('  77   70 T+   node\n  78   77 S    Google Chrome\n'), [{ pid: 77, ppid: 70, stat: 'T+', comm: 'node' }, { pid: 78, ppid: 77, stat: 'S', comm: 'Google Chrome' }]);
  const ls = parseLsof('COMMAND   PID USER   FD   TYPE DEVICE SIZE/OFF NODE NAME\nnode    123 me   23u  IPv4 0xabc      0t0  TCP 127.0.0.1:9442 (LISTEN)\nBlender  77 me   10u  IPv6 0xdef      0t0  TCP [::1]:9876 (LISTEN)\nfoo     12 me   1u  IPv4 0x1 0t0 TCP *:5000 (LISTEN)\n');
  assert.deepEqual(ls.map((l) => [l.command, l.pid, l.port]), [['node', 123, 9442], ['Blender', 77, 9876], ['foo', 12, 5000]]);
  const disp = { SPDisplaysDataType: [{ spdisplays_ndrvs: [{ _name: 'Side', spdisplays_main: 'spdisplays_no' }, { _name: 'Main', spdisplays_main: 'spdisplays_yes', _spdisplays_resolution: '1512 x 982 @ 120.00Hz', _spdisplays_pixels: '3024 x 1964' }] }] };
  assert.equal(mainDisplay(disp).name, 'Main');
});

test('the authorization right decides the GPU method without recording', () => {
  const plist = '<?xml version="1.0"?><plist version="1.0"><dict><key>authenticate-user</key><true/><key>class</key><string>user</string><key>group</key><string>admin</string><key>shared</key><false/><key>timeout</key><integer>36000</integer></dict></plist>';
  const r = parseRight(plist);
  assert.deepEqual([r.class, r.group, r['authenticate-user'], r.shared, r.timeout], ['user', 'admin', true, false, 36000]);
  assert.equal(rightIsSilent(r), false);
  assert.equal(rightIsSilent(parseRight('<dict><key>rule</key><string>allow</string></dict>')), true);
  assert.equal(rightIsSilent({ class: 'user', 'authenticate-user': false }), true);
});

test('nearest-rank percentiles, the cross-check and GPU time per frame', () => {
  const v = Array.from({ length: 100 }, (_, i) => i + 1);
  assert.equal(percentile(v, 95), 95);
  assert.equal(percentile(v, 50), 50);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(percentile([], 50), null);
  const frames = (n, dt, t0 = 0) => Array.from({ length: n }, (_, i) => t0 + i * dt);
  const a = crossCheck(frames(1000, 16.666), frames(1005, 16.666));
  assert.equal(a.count_ok, true);
  assert.equal(a.p95_ok, true);
  assert.equal(a.pass, true);
  const b = crossCheck(frames(1000, 16.666), frames(1100, 16.666));
  assert.equal(b.count_ok, false, '10% apart fails');
  const c = crossCheck(frames(1000, 16.666), frames(1000, 18));
  assert.equal(c.p95_ok, false, '1.33 ms apart at p95 fails');
  assert.equal(busyWithin([[1, 3], [2, 4], [6, 7]], 0, 10), 4);
  assert.equal(taskTimeWithin([[1, 3], [2, 4], [6, 7]], 0, 10), 5);
  assert.equal(busyWithin([[0, 10]], 2, 5), 3);
  assert.deepEqual(perFrame([0, 10, 20], [[1, 3], [5, 6], [9, 12]]), [4, 2]);
  assert.deepEqual(perFrame([0, 10, 20], [[1, 3], [2, 6]], { union: true }), [5, 0]);
  assert.deepEqual(perFrameIokit([0, 10, 20], [{ wall_ms: 1005, device: 50 }, { wall_ms: 1015, device: 100 }], 1000), [5, 10]);
  assert.deepEqual(summary([1, 2, 3, 4], 'chrome-trace'), { median: 2, p95: 4, n: 4, method: 'chrome-trace' });
  const w = phaseWindows([{ t: 1, name: 'R9-busiest#1', edge: 'start' }, { t: 5, name: 'R9-last15#1', edge: 'start' }, { t: 9, name: 'R9-busiest#1', edge: 'end' }, { t: 9.5, name: 'R9-last15#1', edge: 'end' }]);
  assert.deepEqual(w.get('R9-busiest#1'), [1, 9]);
  assert.deepEqual(w.get('R9-last15#1'), [5, 9.5]);
  // the drawn frames' distinct rAF timestamps (review findings, 2026-11-05): a second drawn() at a timestamp already
  // drawn at, or one outside rAF, is no frame of its own; a phase with no rAF time at all falls back to call times
  assert.deepEqual(probeFrameTimes([[1, 2, 3], [2, null, 4], [3, 10, 11], 'junk'], 2, 5), [2]);
  assert.deepEqual(probeFrames([[1, 2, 2.1], [2, 2, 2.2], [3, null, 3], [4, 3, 3.1], [5, 4, 4.2]], 0, 10), { times: [2, 3, 4], by: 'raf' });
  assert.deepEqual(probeFrames([[1, null, 2], [2, null, 3], [3, null, 4]], 0, 10), { times: [2, 3, 4], by: 'call' });
  assert.deepEqual(probeFrames([], 0, 10), { times: [], by: 'none' });
  // gpu-process-time: the GPU process's rise between two samples, shared by the drawn frames between them; a
  // sample interval with no frame carries its rise to the next interval's frames
  const g = perFrameGpuProc([5, 15, 25, 35, 45, 55], [{ wall_ms: 1000, ns: 0 }, { wall_ms: 1020, ns: 4e6 }, { wall_ms: 1040, ns: 12e6 }, { wall_ms: 1060, ns: 24e6 }], 1000);
  assert.deepEqual(g.values, [2, 4, 6]);
  assert.equal(g.mean, 4);
  const carried = perFrameGpuProc([30], [{ wall_ms: 1000, ns: 0 }, { wall_ms: 1020, ns: 3e6 }, { wall_ms: 1040, ns: 5e6 }], 1000);
  assert.deepEqual(carried.values, [5], 'the frameless interval carried into the next frame');
  assert.deepEqual(perFrameGpuProc([1, 2], [{ wall_ms: 1000, ns: 0 }], 1000), { values: [], mean: null });
});

test('gpu-process-time: the watch reads gpuproc.py lines, and says when no sample came', async () => {
  const fakeChild = (lines) => (cmd, args, onLine) => {
    assert.match(args.join(' '), /gpuproc\.py watch --hz 20 --pid 77$/);
    for (const l of lines) onLine(l);
    return { stop: async () => {}, stderr: () => '' };
  };
  const w = await watchGpuProc(77, { hz: 20, wait_ms: 50, ndjsonChild: fakeChild([{ clients: 3, class: 'AGXDeviceUserClient' }, { t: 1000.5, ns: { 77: 10 } }, { t: 1050.5, ns: { 77: 25 } }]) });
  assert.equal(w.clients, 3);
  assert.deepEqual(w.samples, [{ wall_ms: 1000.5, ns: 10 }, { wall_ms: 1050.5, ns: 25 }]);
  assert.equal(w.error, null);
  const none = await watchGpuProc(77, { hz: 20, wait_ms: 50, ndjsonChild: fakeChild([{ clients: 0, class: 'AGXDeviceUserClient' }]) });
  assert.match(none.error, /gave no sample within 50 ms/);
});

test('xctrace export rows are read by column name, through id and ref (unverified on this Mac: no recording)', () => {
  const xml = `<?xml version="1.0"?><trace-query-result><node><schema name="metal-gpu-intervals"><col><mnemonic>start</mnemonic></col></schema>
<row><start-time id="1" fmt="00:00.001">1000000</start-time><duration id="2" fmt="2 ms">2000000</duration><process id="3" fmt="Google Chrome Helper (GPU) (412)"><pid id="4" fmt="412">412</pid></process></row>
<row><start-time id="5" fmt="00:00.010">10000000</start-time><duration ref="2"/><process ref="3"/></row>
<row><duration id="6" fmt="1 ms">1000000</duration><start-time id="7">20000000</start-time><process id="8" fmt="WindowServer (300)"/></row>
</node></trace-query-result>`;
  assert.deepEqual(parseGpuIntervals(xml), [
    { start_ns: 1000000, dur_ns: 2000000, pid: 412 },
    { start_ns: 10000000, dur_ns: 2000000, pid: 412 },
    { start_ns: 20000000, dur_ns: 1000000, pid: 300 },
  ]);
});

test('trace frames: one per frame even when a reporter is forked, and only the build renderer\'s', () => {
  const pr = (pid, ts, seq, state, extra = {}) => ({ name: 'PipelineReporter', ph: 'b', pid, ts, args: { frame_reporter: { state, frame_sequence: seq, layer_tree_host_id: 1, frame_source: 1, ...extra } } });
  const events = [
    { name: 'm1:driver-sync:1:1:start', cat: 'blink.user_timing', ph: 'I', pid: 7, ts: 1_000_000 },
    pr(7, 1_016_000, 1, 'STATE_PRESENTED_ALL'), pr(7, 1_016_000, 1, 'STATE_PRESENTED_PARTIAL', { frame_type: 'FORKED' }),
    pr(7, 1_032_000, 2, 'STATE_PRESENTED_ALL'), pr(7, 1_048_000, 3, 'STATE_DROPPED'),
    pr(9, 1_016_000, 1, 'STATE_PRESENTED_ALL'),
    { name: 'process_name', ph: 'M', pid: 5, args: { name: 'GPU Process' } },
    { name: 'thread_name', ph: 'M', pid: 5, tid: 11, args: { name: 'CrGpuMain' } },
    { name: 'thread_name', ph: 'M', pid: 5, tid: 12, args: { name: 'Chrome_ChildIOThread' } },
    { name: 'ThreadControllerImpl::RunTask', ph: 'X', pid: 5, tid: 11, ts: 1_020_000, dur: 2000 },
    { name: 'ThreadControllerImpl::RunTask', ph: 'X', pid: 5, tid: 12, ts: 1_020_000, dur: 2000 },
  ];
  const trace = { events, sync: { start: { name: 'm1:driver-sync:1:1:start', page_ms: 100 }, end: { page_ms: 200 } } };
  const align = alignment(trace);
  assert.equal(align.renderer_pid, 7);
  assert.deepEqual(presentedFrames(trace, align), [116, 132]);
  assert.deepEqual(gpuProcessTasks(trace, align).map(([s, e, t]) => [s, e, t]), [[120, 122, 'CrGpuMain']], 'the IO thread is left out');
  const gpu = new Set([5]);
  assert.equal(defaultKeep('{"ph":"M","name":"thread_name"}', gpu), true);
  assert.equal(defaultKeep('{"name":"PipelineReporter","ph":"e"}', gpu), false);
  assert.equal(defaultKeep('{"name":"ThreadControllerImpl::RunTask","ph":"X","pid":5}', gpu), true);
  assert.equal(defaultKeep('{"name":"ThreadControllerImpl::RunTask","ph":"X","pid":6}', gpu), false);
  assert.equal(defaultKeep('{"name":"ThreadControllerImpl::RunTask","ph":"X","pid":6}', new Set()), true, 'every process\'s tasks until the GPU process is known');
  assert.equal(defaultKeep('{"name":"Paint","ph":"X"}', gpu), false);
});

test('rotation: A B C, then B C A, then C A B, across jobs; reruns join the stretch', () => {
  assert.deepEqual(rotated(['A', 'B', 'C'], 0), ['A', 'B', 'C']);
  assert.deepEqual(rotated(['A', 'B', 'C'], 4), ['B', 'C', 'A']);
  const rounds = planRounds({ names: ['A', 'B', 'C'], jobs: ['download', 'warm', 'gpu'], reps: 3 });
  assert.deepEqual(rounds.map((r) => [r.job, r.rep ?? null, r.order.join('')]), [
    ['download', 1, 'ABC'], ['download', 2, 'BCA'], ['download', 3, 'CAB'], ['warm', null, 'ABC'], ['gpu', null, 'BCA'],
  ]);
  const reruns = [{ build: 'B', job: 'warm', rerun_of: 'X' }];
  const withRe = planRounds({ names: ['A', 'B', 'C'], jobs: ['warm', 'gpu'], reps: 3, reruns });
  assert.deepEqual(withRe.map((r) => [r.job, r.rerun, r.order.join('')]), [['warm', false, 'ABC'], ['gpu', false, 'BCA'], ['warm', true, 'B']]);
  const steps = planSteps(withRe, reruns);
  assert.equal(steps.length, 7);
  assert.equal(steps[6].rerun_of, 'X');
  assert.equal(steps[6].key, 'rerun:warm:B:X', 'a rerun\'s key stays the same whatever else joins');
  assert.deepEqual(steps.slice(0, 3).map((x) => x.key), ['1:warm:A', '1:warm:B', '1:warm:C']);
  assert.equal(new Set(steps.map((s) => s.key)).size, steps.length, 'step keys are unique');
});

test('rotation: a browser that changes version during the stretch is named (measurement.browsers)', () => {
  const run = (name, version) => ({ run: { json: { browser: { name, version } } } });
  assert.deepEqual(browsersOf([run('chrome', '156.0.8078.80'), run('chrome', '156.0.8078.80'), run('webkit', null)]), ['chrome 156.0.8078.80']);
  const steps = [
    { status: 'ok', browsers: ['chrome 156.0.8078.80'] },
    { status: 'void', browsers: ['chrome 157.0.1.2'] }, // a void step is done again, so its version doesn't count
    { status: 'error', browsers: ['chrome 156.0.8078.80'] },
  ];
  assert.deepEqual(versionChanges(steps), []);
  steps.push({ status: 'ok', browsers: ['chrome 156.0.8078.95'] });
  assert.deepEqual(versionChanges(steps), [{ browser: 'chrome', versions: ['chrome 156.0.8078.80', 'chrome 156.0.8078.95'] }]);
  // Playwright's Chromium, the fallback, is another version of Chrome
  assert.deepEqual(versionChanges([{ status: 'ok', browsers: ['chrome 156.0.8078.80'] }, { status: 'ok', browsers: ['chromium 149.0.7795.2'] }]),
    [{ browser: 'chrome', versions: ['chrome 156.0.8078.80', 'chromium 149.0.7795.2'] }]);
});

test('the pause walks parents before children, follows responsibility, and never stops itself', () => {
  const procs = [
    { pid: 10, ppid: 1, stat: 'S', comm: 'agent' },
    { pid: 11, ppid: 10, stat: 'S', comm: 'shell' },
    { pid: 12, ppid: 11, stat: 'S', comm: 'Chrome' },
    { pid: 13, ppid: 12, stat: 'S', comm: 'Chrome Helper' },
    { pid: 20, ppid: 1, stat: 'S', comm: 'WebContent' },
    { pid: 21, ppid: 20, stat: 'S', comm: 'child of WebContent' },
    { pid: 30, ppid: 1, stat: 'S', comm: 'unrelated' },
  ];
  const resp = new Map([[20, 12], [30, 30]]);
  const order = walkTree(procs, [10], resp, new Set([11]));
  assert.deepEqual(order.map((p) => p.pid), [10], 'a protected pid cuts its subtree, and what its subtree is responsible for');
  const all = walkTree(procs, [10], resp);
  assert.deepEqual(all.map((p) => p.pid), [10, 11, 12, 13, 20, 21]);
  assert.equal(all.find((p) => p.pid === 20).via, 'responsible');
  for (const p of all) {
    const parentAt = all.findIndex((q) => q.pid === p.ppid);
    if (parentAt >= 0) assert.ok(parentAt < all.indexOf(p), `${p.pid} comes after its parent`);
  }
  assert.deepEqual([...treeOf(procs.map(({ pid, ppid }) => ({ pid, ppid })), 10, resp)].sort(), [10, 11, 12, 13, 20, 21]);
});

test('the other-work watch counts what is not the run\'s, and alsoMine adds to the run', async () => {
  const n = (await import('node:os')).cpus().length;
  const procs = [
    { pid: process.pid, ppid: 1, cpu: 50, comm: 'node' },
    { pid: 900001, ppid: process.pid, cpu: 100, comm: 'Chrome' },
    { pid: 900002, ppid: 1, cpu: 30 * n, comm: 'Blender' },
    { pid: 900003, ppid: 1, cpu: 10 * n, comm: '/System/Library/WindowServer' },
    { pid: 900004, ppid: 1, cpu: 2 * n, comm: 'Safari WebContent' },
  ];
  const w = otherWorkWatch({ every_ms: 5, limit_pct: 5, list: async () => procs, respMap: async () => new Map(), alsoMine: () => [900004] });
  w.start();
  await new Promise((r) => setTimeout(r, 40));
  const s = await w.stop();
  assert.ok(s.samples >= 1);
  assert.equal(s.mean_pct, 30, 'Blender only: WindowServer works for the run\'s window, Safari is the run\'s');
  assert.equal(s.over, true);
  assert.equal(s.top[0].comm, 'Blender');
  // each sample with the wall time it was taken, for the check runs' frame-rate rule
  assert.equal(s.series.length, s.samples);
  assert.ok(s.series.every(([at, pct]) => Math.abs(at - Date.now()) < 60_000 && pct === 30), JSON.stringify(s.series));
  assert.equal(s.every_ms, 5);
});

test('the check runs\' frame-rate rule: a slow stretch voids the run only while other work shows (addendum, 2026-11-06)', async () => {
  const t0 = 1_800_000_000_000;
  const stretch = { from_ms: 5000, to_ms: 6600, ms: 1600, wall_from: t0 + 5000, wall_to: t0 + 6600, min_hz: 20, open: false, expect_hz: 60, floor_hz: 58.2 };
  const during = (series) => ({ samples: series.length, every_ms: 10_000, limit_pct: 5, series });
  assert.equal(rafSlowVerdict([], during([[t0, 50]])), null, 'no stretch, no verdict');
  // other work at or over the idle limit within one sampling interval of the stretch: void, to run again
  const v = rafSlowVerdict([stretch], during([[t0 - 20_000, 0.5], [t0 + 12_000, 7.5], [t0 + 40_000, 90]]));
  assert.equal(v.void, true);
  assert.deepEqual(v.busy, [[t0 + 12_000, 7.5]]);
  assert.match(v.why, /^raf-slow: .*58\.2 a second.*1600 ms.*7\.5% of the machine \(limit 5%\)/);
  // a busy sample far from the stretch, or none over the limit: on an idle Mac the slow rate counts against the build
  for (const series of [[[t0 - 30_000, 40], [t0 + 1000, 1.2], [t0 + 11_000, 4.99]], []]) {
    const c = rafSlowVerdict([stretch], during(series));
    assert.equal(c.void, false, JSON.stringify(series));
    assert.equal(c.stretches, 1);
    assert.equal(c.longest_ms, 1600);
    assert.match(c.why, /counts against the build/);
  }
  // a watch that never ran gives no limit: the run stands
  assert.equal(rafSlowVerdict([stretch], null).void, false);
});

test('readRafSlow reads the probe\'s raf-slow lines from every page load, in load order', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const tmp = scratch('raf-slow');
  try {
    const dir = tmp.dir;
    mkdirSync(join(dir, 'probe'), { recursive: true });
    const line = (msg) => JSON.stringify({ t: 1, level: 'probe', msg });
    writeFileSync(join(dir, 'probe', 'log.ndjson'), [line({ kind: 'setup', name: 'at-roost' }), line({ kind: 'raf-slow', ms: 1500, wall_from: 1, wall_to: 2 }), '{torn'].join('\n') + '\n');
    writeFileSync(join(dir, 'probe', 'log.load2.ndjson'), [JSON.stringify({ t: 2, level: 'error', msg: { kind: 'raf-slow' } }), line({ kind: 'raf-slow', ms: 2500, wall_from: 3, wall_to: 4, open: true })].join('\n') + '\n');
    assert.deepEqual((await readRafSlow(dir)).map((x) => [x.load, x.ms]), [[1, 1500], [2, 2500]]);
    assert.deepEqual(await readRafSlow(join(dir, 'nowhere')), []);
  } finally {
    tmp.remove();
  }
});

test('the other-work watch counts Playwright\'s WebKit services as the run\'s own, not another program\'s', async () => {
  const n = (await import('node:os')).cpus().length;
  const wk = (x) => `/Users/x/Library/Caches/ms-playwright/webkit-2370/WebKit.framework/XPCServices/com.apple.WebKit.${x}.xpc/Contents/MacOS/com.apple.WebKit.${x}`;
  const agent = 900100; // the app at the top of the driver's chain, which the XPC services name
  const procs = [
    { pid: process.pid, ppid: 1, cpu: 10, comm: 'node' },
    { pid: 900101, ppid: 1, cpu: 40 * n, comm: wk('WebContent') }, // the run's tab, mapped to the agent
    { pid: 900102, ppid: 1, cpu: 5 * n, comm: wk('GPU') }, // started since the map was read: not mapped yet
    { pid: 900103, ppid: 1, cpu: 7 * n, comm: wk('WebContent') }, // another program's Playwright WebKit
    { pid: 900104, ppid: 1, cpu: 3 * n, comm: '/System/Library/Frameworks/WebKit.framework/Versions/A/XPCServices/com.apple.WebKit.WebContent.xpc/Contents/MacOS/com.apple.WebKit.WebContent' },
  ];
  const resp = new Map([[process.pid, agent], [900101, agent], [900103, 900999], [900104, 900998]]);
  assert.deepEqual(playwrightWebkitMine()(procs, resp), [900101, 900102]);
  const w = otherWorkWatch({ every_ms: 5, limit_pct: 5, list: async () => procs, respMap: async () => resp, alsoMine: playwrightWebkitMine() });
  w.start();
  await new Promise((r) => setTimeout(r, 40));
  const s = await w.stop();
  assert.equal(s.mean_pct, 10, 'the other program\'s WebKit (7) and the system WebKit (3) only');
  assert.equal(s.over, true);
});

test('memory: the tab by the burst, by CPU, and the summary', () => {
  const before = new Map([[1, 0], [2, 0], [3, 0]]);
  assert.equal(pickByBurst(before, new Map([[1, 1.5e9], [2, 0.1e9], [3, 0]]), 1500).pid, 1);
  assert.equal(pickByBurst(before, new Map([[1, 0.2e9], [2, 0.1e9]]), 1500).pid, null, 'under a third of the burst');
  assert.equal(pickByBurst(before, new Map([[1, 1.0e9], [2, 0.9e9]]), 1500).pid, null, 'two alike');
  const r1 = { procs: [{ pid: 1, type: 'renderer', cpu_ns: 0, footprint: 10, lifetime_max: 10 }, { pid: 2, type: 'renderer', cpu_ns: 0 }, { pid: 9, type: 'gpu', role: 'gpu', footprint: 100, lifetime_max: 120 }] };
  const r2 = { procs: [{ pid: 1, type: 'renderer', cpu_ns: 5e9, footprint: 30, lifetime_max: 40 }, { pid: 2, type: 'renderer', cpu_ns: 1e9 }, { pid: 9, type: 'gpu', role: 'gpu', footprint: 90, lifetime_max: 150 }] };
  assert.equal(pickByCpu(r1.procs, r2.procs), 1);
  // the peak is the highest footprint sampled from the soak's start to the resident round (review finding,
  // 2026-11-05), not the process's lifetime maximum, which counts the load and the burst before the soak
  const r0 = { t: 500, procs: [{ pid: 1, type: 'renderer', footprint: 50, lifetime_max: 50 }, { pid: 9, type: 'gpu', role: 'gpu', footprint: 200, lifetime_max: 200 }] };
  const a = { ...r1, t: 1000 };
  const b = { ...r2, t: 2000 };
  const c = { t: 3000, procs: [{ pid: 1, type: 'renderer', footprint: 70 }, { pid: 9, type: 'gpu', role: 'gpu', footprint: 300 }] };
  assert.deepEqual(summarize([r0, a, b, c], { tabPid: 1, residentRound: b, windowStart: 800 }), { tab: { pid: 1, resident: 30, peak: 30 }, gpu: { pid: 9, resident: 90, peak: 100 }, peak_window: 'soak start to resident round', peak_rounds: 2 });
  assert.deepEqual(summarize([r0, a, b], { tabPid: 1 }), { tab: { pid: 1, resident: 30, peak: 50 }, gpu: { pid: 9, resident: 90, peak: 200 }, peak_window: 'first round to last round', peak_rounds: 3 });
});

test('Safari: process types, the burst over the watch samples, rounds and results', () => {
  assert.equal(webkitType('com.apple.WebKit.WebContent'), 'WebContent');
  assert.equal(webkitType('com.apple.WebKit.WebContent.Dev'), 'WebContent');
  assert.equal(webkitType('com.apple.WebKit.GPU.Developmen'), 'WebKit.GPU');
  assert.equal(webkitType('com.apple.WebKit.Networking'), null);
  const h = [
    { t: 1000, procs: { 5: [0, 1e6, 1e6, 'com.apple.WebKit.WebContent'], 6: [0, 2e6, 2e6, 'com.apple.WebKit.WebContent'], 7: [0, 5e8, 5e8, 'com.apple.WebKit.GPU'] } },
    { t: 1250, procs: { 5: [1e8, 1e6, 1e6, 'com.apple.WebKit.WebContent'], 6: [0, 2e6, 2e6, 'com.apple.WebKit.WebContent'] } },
    { t: 3000, procs: { 5: [1.6e9, 3e6, 4e6, 'com.apple.WebKit.WebContent'], 6: [5e7, 2e6, 2e6, 'com.apple.WebKit.WebContent'], 7: [1e8, 6e8, 7e8, 'com.apple.WebKit.GPU'] } },
  ];
  assert.deepEqual([bracket(h, 1100, 2900).before.t, bracket(h, 1100, 2900).after.t], [1000, 3000]);
  assert.equal(tabFromBurst(h, 1100, 2600).pid, 5);
  assert.equal(tabFromBurst(h, 500, 2600).pid, null, 'no sample before the burst');
  const round = roundOf(h[2], { tabPid: 5, phase: 'soak' });
  assert.deepEqual(round.procs.map((p) => [p.pid, p.role]), [[5, 'tab'], [6, 'renderer'], [7, 'gpu']]);
  assert.deepEqual(resultOf({ ok: true }), { result: 'ok', why: null });
  assert.equal(resultOf({ void: 'window' }).result, 'void');
  assert.equal(resultOf({ ok: false, error: 'x' }).result, 'error');
  assert.equal(resultOf(null).result, 'error');
});

test('the wind beds\' gains and their ramp (audio.wind.mix, gap 52)', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} is ${b}`);
  const square = [[0, 0, 0], [10, 0, 0], [10, 0, 10]];
  near(edgeDistance([5, 0, 3], square), 3);
  near(edgeDistance([12, 0, 5], square), 2);
  assert.equal(edgeDistance([1, 0, 1], []), Infinity);
  near(edgeGain(4, 5, 25), 1);
  near(edgeGain(30, 5, 25), 0);
  near(edgeGain(15, 5, 25), 0.5);
  near(edgeGain(10, 5, 25), 0.84375);
  near(gustGain(0.3, 0.3), 0);
  near(gustGain(0.65, 0.3), 0.5);
  near(gustGain(1.2, 0.3), 1);
  assert.equal(gustGain(undefined, 0.3), 0);
  const g = rampGain([0, 1, 1], 800);
  near(g(0), 0);
  near(g(800), 0);
  near(g(1200), 0.5);
  near(g(1600), 1);
  near(g(5000), 1);
});

test('capture helpers: the encoder\'s switches and PNG sizes', () => {
  const a = videoArgs({ fps: 60, crf: 14, out: 'x.mp4' });
  for (const want of ['image2pipe', 'png', 'libx264', 'yuv420p', '+faststart', '-an']) assert.ok(a.includes(want), want);
  assert.equal(a[a.indexOf('-crf') + 1], '14');
  assert.equal(a[a.indexOf('-framerate') + 1], '60');
  const png = Buffer.alloc(24);
  png.writeUInt32BE(0x89504e47, 0);
  png.writeUInt32BE(1920, 16);
  png.writeUInt32BE(1080, 20);
  assert.deepEqual(pngSize(png), [1920, 1080]);
  assert.equal(pngSize(Buffer.from('nope')), null);
});

test('the command line: flags, wrong usage and exit codes', () => {
  const staged = NODE_DIR;
  const base = ['--build', 'A', '--staged', staged, '--port', '9442'];
  const ok = runOptions(['check', ...base, '--sequence', 'g10-falls', '--browser', 'webkit', '--idle-cpu', '7.5']);
  assert.equal(ok.job, 'check');
  assert.equal(ok.o.build.port, 9442);
  assert.equal(ok.o.idle.cpu_pct, 7.5);
  assert.equal(ok.opts.browser, 'webkit');
  const bad = (argv, re) => assert.throws(() => runOptions(argv), (e) => e.name === 'UsageError' && re.test(e.message));
  bad(['nope', ...base], /no job/);
  bad([], /which job/);
  // the Chrome jobs take --browser chrome, or chromium for the harness's own tests (integration, 2026-11-03)
  bad(['warm', ...base, '--browser', 'webkit'], /m1 run warm runs in Chrome/);
  assert.equal(runOptions(['warm', ...base, '--browser', 'chromium']).opts.browser, 'chromium');
  assert.equal(runOptions(['gpu', ...base, '--browser', 'chromium']).opts.browser, 'chromium');
  bad(['download', ...base, '--browser', 'firefox'], /m1 run download runs in Chrome/);
  bad(['check', ...base, '--browser', 'safari'], /must be one of/);
  bad(['warm', ...base, '--speed', 'fast'], /isn't a flag of m1 run warm/);
  bad(['check', '--staged', staged, '--port', '9442'], /--build is required/);
  bad(['check', ...base.slice(0, 4), '--port', 'x'], /port number/);
  bad(['check', ...base, '--tier', 'middle'], /must be one of/);
  bad(['check', ...base, '--page', '../x.html'], /inside the build/);
  bad(['check', ...base, '--nope'], /Unknown option/);
  assert.deepEqual(portRange('9442-9445'), [9442, 9443, 9444, 9445]);
  assert.throws(() => portRange('9445-9442'), /comes before/);
  const rot = rotateOptions(['--builds', `A=${staged},B=${staged}`, '--ports', '9442-9443', '--jobs', 'warm,gpu']);
  assert.deepEqual(rot.builds.map((b) => [b.name, b.port]), [['A', 9442], ['B', 9443]]);
  assert.throws(() => rotateOptions(['--builds', `A=${staged},B=${staged}`, '--ports', '9442']), /1 port for 2 builds/);
  assert.throws(() => rotateOptions(['--builds', `A=${staged}`, '--ports', '9442', '--jobs', 'capture']), /measured jobs/);
  const saf = safariOptions(['--builds', `A=${staged},B=${staged}`, '--ports', '9442-9443', '--sequence', 'warm-measure', '--safari-60fps', 'on', '--team-ports', '9446-9447,9450']);
  assert.deepEqual(saf.teamPorts, [9446, 9447, 9450]);
  assert.equal(saf.safari60, true);
  assert.throws(() => safariOptions(['--build', 'A', '--staged', staged, '--port', '9442', '--builds', `A=${staged}`, '--sequence', 'x']), /either/);
  assert.throws(() => safariOptions(['--build', 'A', '--staged', staged, '--port', '9442']), /--sequence is required/);
  const run = (id, result, retry_of = null) => ({ id, run: { json: { result, retry_of } } });
  assert.deepEqual(finalRuns([run('a', 'void'), run('b', 'ok', 'a')]).map((r) => r.id), ['b']);
  assert.equal(exitCode({ runs: [run('a', 'void'), run('b', 'ok', 'a')], void: false }), 0);
  assert.equal(exitCode({ runs: [run('a', 'error')], void: false }), 1);
  assert.equal(exitCode({ runs: [run('a', 'void')], void: true }), 3);
});

test('bytes before a mark: finished requests by their total, loading ones by their chunks, shared out when Chrome gives none', async () => {
  const { chunkBytes, networkLog, bytesBefore, bytesOfPaths, clockMap } = await import('../../driver/network.mjs');
  // Chrome over HTTP/2: every dataReceived has encodedDataLength 0; the total comes with loadingFinished
  const shared = chunkBytes({ encoded: 1000, chunks: [[1, 0, 300], [2, 0, 300], [3, 0, 400]] });
  assert.deepEqual(shared, { bytes: [300, 300, 400], how: 'shared' });
  assert.deepEqual(chunkBytes({ encoded: 10, chunks: [[1, 0, 1], [2, 0, 1], [3, 0, 1]] }).bytes.reduce((a, b) => a + b, 0), 10, 'rounding keeps the total');
  assert.deepEqual(chunkBytes({ encoded: null, chunks: [[1, 0, 300], [2, 0, 200]] }), { bytes: [300, 200], how: 'decoded' });
  assert.deepEqual(chunkBytes({ encoded: 900, chunks: [[1, 400, 500], [2, 450, 500]] }), { bytes: [400, 450], how: 'encoded' });
  // no total yet (still loading at the mark, or aborted): a Brotli answer's chunks are its decoded bytes, so they are
  // scaled by the file's br share from intake.json; an identity answer's body is its bytes (review finding, 2026-11-05)
  assert.deepEqual(chunkBytes({ encoded: null, enc: 'br', chunks: [[1, 0, 3000], [2, 0, 1000]] }, { brShare: 0.25 }), { bytes: [750, 250], how: 'scaled' });
  assert.deepEqual(chunkBytes({ encoded: null, enc: 'identity', chunks: [[1, 0, 300], [2, 0, 200]] }), { bytes: [300, 200], how: 'body' });
  assert.deepEqual(chunkBytes({ encoded: null, enc: 'br', chunks: [[1, 0, 300]] }), { bytes: [300], how: 'decoded' }, 'no br share known');
  const nav = { id: 'n', url: 'https://localhost:9442/index.html', method: 'GET', type: 'Document', from: 'page', t_start: 100, wall_start: 1_700_000_000, status: 200, chunks: [[100.010, 0, 500]], t_end: 100.020, encoded: 600, failed: null, cached: false, redirects: 0 };
  const big = { id: 'b', url: 'https://localhost:9442/big.bin', method: 'GET', type: 'Fetch', from: 'page', t_start: 100.030, wall_start: null, status: 200, chunks: [[100.100, 0, 1000], [100.200, 0, 1000], [100.300, 0, 2000]], t_end: 100.310, encoded: 4100, failed: null, cached: false, redirects: 0 };
  const kitReq = { id: 'k', url: 'https://localhost:9442/m1-kit/probe.js', method: 'GET', type: 'Script', from: 'page', t_start: 100.005, wall_start: null, status: 200, chunks: [[100.008, 0, 50]], t_end: 100.009, encoded: 60, failed: null, cached: false, redirects: 0 };
  const timeOrigin = 1_700_000_000_000 - 5; // the navigation started 5 ms after the time origin
  assert.ok(Math.abs(clockMap([nav, big], timeOrigin)(100.1) - 105) < 1e-6, 'CDP seconds to page ms');
  const log = networkLog([nav, big, kitReq], { timeOrigin, origin: 'https://localhost:9442' });
  assert.deepEqual(log.map((x) => [x.path, x.harness, x.chunk_bytes, x.received_bytes]), [['/index.html', false, 'shared', 600], ['/big.bin', false, 'shared', 4100], ['/m1-kit/probe.js', true, 'shared', 60]]);
  assert.deepEqual(log[1].chunks, [[105, 1025], [205, 1025], [305, 2050]]);
  assert.equal(log[0].from_cache, false);
  assert.equal(bytesBefore(log, 30), 600, 'the page, finished; the harness\'s request left out');
  assert.equal(bytesBefore(log, 210), 600 + 1025 + 1025, 'the big file half loaded');
  assert.equal(bytesBefore(log, 400), 600 + 4100);
  assert.deepEqual(bytesOfPaths(log, ['big.bin', '/missing.wasm']), { bytes: 4100, missing: ['/missing.wasm'] });
  // a /m1-kit/ file the build asks for itself is kit_borrowed; the probe's own (by its URL or its stack) is the harness's
  const req = (id, path, initiator) => ({ id, url: `https://localhost:9442${path}`, method: 'GET', type: 'Script', from: 'page', t_start: 100.4, wall_start: null, status: 200, chunks: [], t_end: 100.5, encoded: 10, failed: null, cached: false, redirects: 0, initiator });
  const kitLog = networkLog([nav,
    req('c1', '/m1-kit/roost-core.mjs', { type: 'script', url: 'https://localhost:9442/main.js', stack: [] }),
    req('c2', '/m1-kit/kit-data.json', { type: 'script', url: null, stack: ['https://localhost:9442/m1-kit/probe.js'] }),
    req('c3', '/m1-kit/kit-data.json', { type: 'script', url: null, stack: ['https://localhost:9442/main.js'] }),
  ], { timeOrigin, origin: 'https://localhost:9442' });
  assert.deepEqual(kitLog.slice(1).map((x) => [x.path, x.harness, x.kit_borrowed ?? false]), [['/m1-kit/roost-core.mjs', false, true], ['/m1-kit/kit-data.json', true, false], ['/m1-kit/kit-data.json', false, true]]);
  // a WebSocket to the build's own origin compares as its https twin
  const ws = networkLog([{ ...req('w', '/socket', null), url: 'wss://localhost:9442/socket', type: 'WebSocket' }], { timeOrigin, origin: 'https://localhost:9442' });
  assert.deepEqual([ws[0].origin, ws[0].same_origin], ['https://localhost:9442', true]);
});

test('readEnd: the end line of the last page load that posted one (end.ndjson, then end.load<k>.ndjson)', async () => {
  const { mkdirSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const tmp = scratch('readend');
  const dir = tmp.dir;
  try {
    assert.equal(await readEnd(dir), null, 'no probe folder');
    mkdirSync(join(dir, 'probe'));
    assert.equal(await readEnd(dir), null, 'no end yet');
    writeFileSync(join(dir, 'probe', 'end.ndjson'), `${JSON.stringify({ ok: true, load: 1 })}\n`);
    assert.deepEqual(await readEnd(dir), { ok: true, load: 1 });
    // the page reloaded twice and the probe ended in its third load (load 2 posted nothing)
    writeFileSync(join(dir, 'probe', 'end.load3.ndjson'), `${JSON.stringify({ ok: true, load: 3, n: 1 })}\n${JSON.stringify({ ok: true, load: 3, n: 2 })}\n`);
    writeFileSync(join(dir, 'probe', 'end.load10.ndjson'), '');
    assert.deepEqual(await readEnd(dir), { ok: true, load: 3, n: 2 }, 'the highest load with a line, its last line');
  } finally {
    tmp.remove();
  }
});

test("gpu job: files() waits for a phase end still closing its trace, so a slow Tracing.end isn't lost (integration, 2026-11-03)", async () => {
  const { mkdirSync, writeFileSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { gpuHooks } = await import('../../driver/jobs/gpu.mjs');
  const tmp = scratch('gpu-ending');
  try {
    mkdirSync(join(tmp.dir, 'probe'));
    const phases = [['R9-busiest#1', 'start', 1000], ['R9-last15#1', 'start', 2000], ['R9-busiest#1', 'end', 3000], ['R9-last15#1', 'end', 3000]];
    writeFileSync(join(tmp.dir, 'probe', 'phases.ndjson'), phases.map(([name, edge, t]) => JSON.stringify({ t, name, edge })).join('\n') + '\n');
    const times = Array.from({ length: 121 }, (_, i) => 1000 + i * (2000 / 120));
    writeFileSync(join(tmp.dir, 'probe', 'frames.ndjson'), times.map((t, i) => JSON.stringify([i + 1, t, t])).join('\n') + '\n');
    // the phase's end handler is still in Tracing.end when the run ends: its trace lands 300 ms later
    const p = { name: 'R9-busiest#1', tracer: null, error: null };
    p.ending = new Promise((done) => setTimeout(() => {
      p.trace_file = 'trace-R9-busiest-1.json.gz';
      p.frames = times;
      p.tasks = times.slice(0, -1).map((t) => [t + 1, t + 2]);
      p.window = [1000, 3000];
      done();
    }, 300));
    const r = { dir: tmp.dir, id: 'gpu-ending', spec: { tier: 'top' }, files: {}, notes: [], gpu: { method: 'chrome-trace', phases: { 'R9-busiest#1': p } } };
    await gpuHooks({ method: 'chrome-trace' }).files(r);
    const g = JSON.parse(readFileSync(join(tmp.dir, 'gpu.json'), 'utf8'));
    assert.equal(g.traces['R9-busiest#1'].trace_file, 'trace-R9-busiest-1.json.gz');
    assert.equal(g.traces['R9-busiest#1'].cross_check.pass, true, JSON.stringify(g.traces['R9-busiest#1'].cross_check));
    assert.equal(g.phases['R9-busiest#1'].n > 0, true, JSON.stringify(g.phases));
    assert.equal(g.cross_check.pass, true);
    assert.equal(g.traces['R9-busiest#1'].cross_check.coverage, 1);
    assert.equal(r.voidWhy, undefined);
  } finally {
    tmp.remove();
  }
});

test('gpu job: a trace that missed part of its phase, or a phase with no trace, voids the run (integration, 2026-11-05)', async () => {
  const { mkdirSync, writeFileSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { gpuHooks } = await import('../../driver/jobs/gpu.mjs');
  const tmp = scratch('gpu-uncovered');
  try {
    mkdirSync(join(tmp.dir, 'probe'));
    const phases = [['R7-playthrough#1', 'start', 100], ['R7-playthrough#1', 'end', 900], ['R9-busiest#1', 'start', 1000], ['R9-last15#1', 'start', 2000], ['R9-busiest#1', 'end', 3000], ['R9-last15#1', 'end', 3000]];
    writeFileSync(join(tmp.dir, 'probe', 'phases.ndjson'), phases.map(([name, edge, t]) => JSON.stringify({ t, name, edge })).join('\n') + '\n');
    const times = Array.from({ length: 121 }, (_, i) => 1000 + i * (2000 / 120));
    const early = Array.from({ length: 49 }, (_, i) => 100 + i * (800 / 48));
    writeFileSync(join(tmp.dir, 'probe', 'frames.ndjson'), [...early, ...times].map((t, i) => JSON.stringify([i + 1, t, t])).join('\n') + '\n');
    // R9-busiest#1's trace started 1000 ms into its 2000 ms phase (an earlier Tracing.end outlasting the gap, as
    // installed Chrome's R9-busiest#2 did under load); R7-playthrough#1's trace never started
    const late = times.filter((t) => t >= 2000);
    const p = { name: 'R9-busiest#1', tracer: null, error: null, trace_file: 'trace-R9-busiest-1.json.gz', frames: late, tasks: late.slice(0, -1).map((t) => [t + 1, t + 2]), window: [2000, 3000] };
    const q = { name: 'R7-playthrough#1', tracer: null, error: 'trace: Tracing has already been started' };
    const r = { dir: tmp.dir, id: 'gpu-uncovered', spec: { tier: 'top' }, files: {}, notes: [], gpu: { method: 'chrome-trace', phases: { 'R7-playthrough#1': q, 'R9-busiest#1': p } } };
    await gpuHooks({ method: 'chrome-trace' }).files(r);
    const g = JSON.parse(readFileSync(join(tmp.dir, 'gpu.json'), 'utf8'));
    const c = g.traces['R9-busiest#1'].cross_check;
    // the frames inside the traced window agree, so only the coverage fails
    assert.equal(c.count_ok, true, JSON.stringify(c));
    assert.equal(c.phase_frames, 121);
    assert.equal(c.coverage, 0.504);
    assert.equal(c.pass, false);
    assert.equal(g.cross_check.pass, false);
    assert.equal(g.cross_check.uncovered.length, 2, JSON.stringify(g.cross_check));
    assert.match(r.voidWhy, /^trace: R7-playthrough#1 has no trace \(trace: Tracing has already been started\); R9-busiest#1's trace saw 61 of the phase's 121 frames \(50\.4%, traced from 1000 ms after its start\)$/);
  } finally {
    tmp.remove();
  }
});

test("gpu job: chrome-trace's GPU time is split at the build's drawn frames, and the trace's frames only cross-check them (review findings, 2026-11-05)", async () => {
  const { mkdirSync, writeFileSync, readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { gpuHooks } = await import('../../driver/jobs/gpu.mjs');
  const tmp = scratch('gpu-split');
  try {
    mkdirSync(join(tmp.dir, 'probe'));
    const phases = [['R9-busiest#1', 'start', 1000], ['R9-last15#1', 'start', 2000], ['R9-busiest#1', 'end', 3000], ['R9-last15#1', 'end', 3000]];
    writeFileSync(join(tmp.dir, 'probe', 'phases.ndjson'), phases.map(([name, edge, t]) => JSON.stringify({ t, name, edge })).join('\n') + '\n');
    // 121 drawn frames over the phase, each frame's GPU-process work 2 ms
    const drawn = Array.from({ length: 121 }, (_, i) => 1000 + i * (2000 / 120));
    writeFileSync(join(tmp.dir, 'probe', 'frames.ndjson'), drawn.map((t, i) => JSON.stringify([i + 1, t, t + 0.3])).join('\n') + '\n');
    const tasks = drawn.slice(0, -1).map((t) => [t + 1, t + 3]);
    const run = async (traceFrames) => {
      const p = { name: 'R9-busiest#1', tracer: null, error: null, trace_file: 'trace-R9-busiest-1.json.gz', frames: traceFrames, tasks, window: [999, 3001] };
      const r = { dir: tmp.dir, id: 'gpu-split', spec: { tier: 'top' }, files: {}, notes: [], gpu: { method: 'chrome-trace', phases: { 'R9-busiest#1': p } } };
      await gpuHooks({ method: 'chrome-trace' }).files(r);
      return { r, g: JSON.parse(readFileSync(join(tmp.dir, 'gpu.json'), 'utf8')) };
    };
    // the compositor presenting twice for every frame the build drew (a CSS animation over the canvas)
    const twice = drawn.flatMap((t) => [t, t + 2000 / 240]).filter((t) => t <= 3000);
    for (const [label, tf] of [['twice the drawn frames', twice], ['no trace frames', []], ['2 trace frames', [1500, 2500]]]) {
      const { r, g } = await run(tf);
      const busy = g.phases['R9-busiest#1'];
      assert.equal(busy.median, 2, `${label}: 2 ms per drawn frame (${JSON.stringify(busy)})`);
      assert.equal(busy.n, 120, label);
      assert.equal(busy.frames_by, 'raf', label);
      assert.equal(busy.cross_check.pass, false, label);
      assert.equal(g.cross_check.pass, false, label);
      assert.deepEqual(g.cross_check.failed.map((f) => [f.phase, f.trace_frames, f.probe_frames]), [['R9-busiest#1', tf.length, 121]], label);
      // the build causes a failed cross-check, so the run isn't void (§7.9)
      assert.equal(r.voidWhy, undefined, label);
      assert.equal(g.phases['R9-last15#1'].median, 2, label);
    }
  } finally {
    tmp.remove();
  }
});

test("gpu job: a traced phase's start waits for an earlier phase's trace still closing, since Chrome runs one trace at a time (integration, 2026-11-03)", async () => {
  const { gpuHooks } = await import('../../driver/jobs/gpu.mjs');
  let closed = false;
  const earlier = { name: 'R9-busiest#2', tracer: null, error: null };
  earlier.ending = new Promise((done) => setTimeout(() => {
    closed = true;
    done();
  }, 300));
  // no browser here: the new trace can't start, and its error is recorded on the phase
  const r = { dir: null, id: 'gpu-start', spec: { tier: 'top' }, files: {}, notes: [], handle: { context: null }, page: null, gpu: { method: 'chrome-trace', phases: { 'R9-busiest#2': earlier } } };
  const t0 = Date.now();
  const answer = await gpuHooks({ method: 'chrome-trace' }).onPhase(r, { name: 'R9-busiest#3', edge: 'start' });
  assert.deepEqual(answer, { ok: true });
  assert.equal(closed, true, 'the start answered before the earlier trace closed');
  assert.ok(Date.now() - t0 >= 250, `answered after ${Date.now() - t0} ms`);
  assert.ok(r.gpu.phases['R9-busiest#3'], 'the new phase is recorded');
  assert.match(String(r.gpu.phases['R9-busiest#3'].error), /^trace: /);
});
