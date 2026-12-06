// The probe unit's browser tests (kit/harness/DESIGN.md §14, probe): probe.js on the fake page in
// kit/harness/test/probe/page/ (a fake window.__m1 over a kinematic stand-in of the placeholder world, with
// the real roost-core), served by the server unit's real build server, in Chrome (channel 'chrome', a fresh
// temporary profile), Playwright's WebKit and Playwright's Firefox, all headless. Kit data comes from the
// repo's YAML with one count shortened for speed (n.g10_inputs = 4). M1_TEST_BROWSERS=chrome,webkit picks
// browsers.
//
// The fake page records what reaches it (?fake-record=1: every input event dispatched to the elements an
// input can go to; window.__fake.keys: each keydown with the frame it came in and the frame of the last
// state() call), so the probe's synthetic sequences can be set beside the trusted ones Playwright's mouse,
// keyboard and touchscreen make on the same page.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HARNESS_DIR } from '../../lib/paths.mjs';
import { launch, newContext, pollFor, readNdjson, runPage, said, scratchDir, startProbeServer } from './helpers.mjs';

const consts = await import(pathToFileURL(join(HARNESS_DIR, 'probe', 'src', 'consts.ts')).href);
const BROWSERS = (process.env.M1_TEST_BROWSERS ?? 'chrome,webkit,firefox').split(',').map((s) => s.trim()).filter(Boolean);
const G10_INPUTS = 4;
// the graphics path each engine takes on this Mac: Playwright's Firefox has WebGPU blocklisted ("WebGPU is
// disabled by blocklist"), so the fake falls back to WebGL2 there
const NATIVE_PATH = { chrome: 'webgpu', webkit: 'webgpu', firefox: 'webgl2' };
// the pixel ratio each engine gives a context made with deviceScaleFactor 2: Playwright's Firefox ignores it here
const NATIVE_DPR = { chrome: 2, webkit: 2, firefox: 1 };

let tmp;
let server;
let kit;
before(async () => {
  tmp = scratchDir('browser');
  const started = await startProbeServer(tmp.dir, { patch: (k) => (k.n.g10_inputs = G10_INPUTS) });
  server = started.server;
  kit = started.kit;
});
after(async () => {
  await server?.close();
  tmp?.remove();
});

/** The types of the events dispatched to one element, trusted or not, in order. */
const onTarget = (dom, target, trusted) => dom.filter((e) => e.target === target && e.trusted === trusted).map((e) => e.type);
const lastPath = (run) => run.lines('graphics').filter((l) => l.kind === 'path').map((l) => l.path).pop() ?? null;
const ready = (page) => page.waitForFunction(() => window.__m1 && window.__m1.state().ready.assets === true, null, { timeout: 30_000 });
const postsOf = (run) => readNdjson(join(run.dir, 'probe', 'posts.ndjson'));

for (const name of BROWSERS) {
  describe(name, () => {
    let browser;
    const trusted = {};
    before(async () => {
      browser = await launch(name);
    });
    after(async () => {
      await browser?.close();
    });

    test('without a route the probe is inert: nothing wrapped, nothing fetched or posted, drawn() only counts', async () => {
      const context = await newContext(browser, server);
      try {
        const page = await context.newPage();
        const asked = [];
        page.on('request', (r) => asked.push(new URL(r.url()).pathname));
        await page.goto(`${server.origin}/?fake-record=1`);
        await ready(page);
        await page.waitForTimeout(300);
        const r = await page.evaluate(async () => {
          const p = window.__m1probe;
          const native = (f) => typeof f === 'function' && /\[native code\]/.test(Function.prototype.toString.call(f));
          const before = p.count;
          const n = 200_000;
          const t0 = performance.now();
          for (let i = 0; i < n; i++) p.drawn();
          const perCallMs = (performance.now() - t0) / n;
          let golden = 'resolved';
          try {
            await p.golden();
          } catch {
            golden = 'rejected';
          }
          return {
            version: p.version,
            frozen: Object.isFrozen(p),
            counted: p.count - before,
            framesBefore: before,
            perCallMs,
            golden,
            native: {
              raf: native(window.requestAnimationFrame),
              getContext: native(HTMLCanvasElement.prototype.getContext),
              getGamepads: native(navigator.getGamepads),
              fetch: native(window.fetch),
            },
          };
        });
        assert.equal(r.version, consts.PROBE_VERSION);
        assert.equal(r.frozen, true);
        assert.ok(r.framesBefore > 0, 'the page called drawn() each frame');
        assert.ok(r.counted >= 200_000, JSON.stringify(r));
        assert.ok(r.perCallMs < 0.002, `drawn() took ${r.perCallMs} ms a call`);
        assert.equal(r.golden, 'rejected');
        assert.deepEqual(r.native, { raf: true, getContext: true, getGamepads: true, fetch: true });
        const probeAsked = asked.filter((p) => p.startsWith('/m1-kit/') && !['/m1-kit/probe.js', '/m1-kit/kit-data.json', '/m1-kit/roost-core.mjs'].includes(p));
        assert.deepEqual(probeAsked, [], 'the inert probe fetched or posted nothing');

        // the trusted sequences, for the tests below: Playwright's mouse and keyboard on this inert page
        await page.evaluate(() => (window.__fake.dom.length = 0));
        await page.mouse.click(200, 200); // the canvas, which stays under the point when the piece starts
        await page.waitForTimeout(200);
        for (const code of ['KeyW', 'KeyS', 'Space', 'KeyE']) {
          await page.keyboard.down(code);
          await page.waitForTimeout(100);
          await page.keyboard.up(code);
          await page.waitForTimeout(100);
        }
        const dom = await page.evaluate(() => window.__fake.dom.splice(0));
        trusted.click = onTarget(dom, 'view', true);
        trusted.keys = {};
        for (const code of ['KeyW', 'KeyS', 'Space', 'KeyE']) trusted.keys[code] = dom.filter((e) => e.trusted && e.code === code).map((e) => `${e.type}@${e.target}`);
      } finally {
        await context.close();
      }
      assert.equal(trusted.click.at(-1), 'click', JSON.stringify(trusted.click));
    });

    test("Playwright's touchscreen on an inert page (the trusted taps for the tap test)", async () => {
      const context = await newContext(browser, server, { hasTouch: true });
      try {
        const page = await context.newPage();
        await page.goto(`${server.origin}/?fake-record=1&m1-input=touch`);
        await ready(page);
        await page.evaluate(() => (window.__fake.dom.length = 0));
        await page.touchscreen.tap(200, 200); // the canvas: the piece starts, the canvas stays
        await page.waitForTimeout(800);
        await page.evaluate(() => window.__m1.state()); // shows the touch bar
        const [x, y] = await page.evaluate(() => {
          const r = document.getElementById('btn-jump').getBoundingClientRect();
          return [r.x + r.width / 2, r.y + r.height / 2];
        });
        await page.touchscreen.tap(x, y); // another element
        await page.waitForTimeout(800);
        await page.touchscreen.tap(x + 20, y); // the same element again, after a double-tap's time
        await page.waitForTimeout(300);
        const dom = await page.evaluate(() => window.__fake.dom.splice(0));
        const jump = onTarget(dom, 'btn-jump', true);
        const cut = jump.indexOf('click') + 1;
        trusted.tap = { first: onTarget(dom, 'view', true), next: jump.slice(0, cut), again: jump.slice(cut) };
      } finally {
        await context.close();
      }
      assert.ok(trusted.tap.first.includes('touchstart'), JSON.stringify(trusted.tap));
    });

    test('a hook at another version ends the run as hook, with why: version', async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'builder-check', 'fake-hook': 'old' }, { label: `${name}-old-hook`, ms: 60_000 });
        assert.ok(run.end, said(run));
        assert.equal(run.end.ok, false);
        assert.equal(run.end.error, 'hook');
        assert.equal(run.end.void, null);
        assert.deepEqual(run.end.summary.error_detail, { why: 'version', got: '0.0.0-old', want: kit.hook_version });
        await run.done();
      } finally {
        await context.close();
      }
    });

    test(`builder-check: the hook conforms, and the graphics path is ${NATIVE_PATH[name]}`, async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'builder-check' }, { label: `${name}-builder`, ms: 120_000 });
        assert.ok(run.end?.ok, said(run));
        const bc = run.end.summary.builder_check;
        assert.equal(bc.hook.ok, true, JSON.stringify(bc.hook));
        assert.equal(bc.hook.version, kit.hook_version);
        assert.deepEqual(bc.hook.state, { missing: [], wrong_type: [], unparsed: [] });
        assert.ok(bc.frames.n > 30, JSON.stringify(bc.frames));
        assert.equal(lastPath(run), NATIVE_PATH[name]);
        const env = run.lines('env')[0];
        assert.equal(env.probe, consts.PROBE_VERSION);
        assert.equal(env.hook_version, kit.hook_version);
        // the pixel ratio the probe recorded is the page's own: Playwright's Firefox keeps 1 whatever the context asks
        assert.deepEqual([env.inner, env.dpr], [[kit.window.w, kit.window.h], NATIVE_DPR[name]]);
        assert.deepEqual(postsOf(run)[0].stream, 'env');
        assert.equal(postsOf(run).at(-1).stream, 'end');
        await run.done();
      } finally {
        await context.close();
      }
    });

    test('?m1-gpu=webgl2: the graphics path is webgl2', async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'builder-check', 'm1-gpu': 'webgl2' }, { label: `${name}-webgl2`, ms: 120_000 });
        assert.ok(run.end?.ok, said(run));
        assert.equal(lastPath(run), 'webgl2');
        await run.done();
      } finally {
        await context.close();
      }
    });

    test("load-check's start click matches Playwright's mouse click, by type and order", async () => {
      assert.ok(trusted.click, 'the inert test recorded the trusted click');
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'load-check', 'fake-record': 1 }, { label: `${name}-click`, ms: 120_000, keepOpen: true });
        assert.ok(run.end?.ok, said(run));
        const dom = await run.page.evaluate(() => window.__fake.dom);
        assert.deepEqual(onTarget(dom, 'start', false), trusted.click);
        const down = dom.find((e) => !e.trusted && e.type === 'pointerdown');
        assert.deepEqual([down.pointerType, down.pointerId, down.isPrimary, down.button, down.buttons, down.pressure], ['mouse', 1, true, 0, 1, 0.5]);
        assert.ok(run.end.summary.first_play, JSON.stringify(run.end.summary));
        // nothing was posted before m1:first-play (download and load-check), then env went first
        assert.equal(postsOf(run)[0].stream, 'env');
        await run.done();
      } finally {
        await context.close();
      }
    });

    test("g10-response: each press goes out after its frame's state read and before the next drawn frame; keys match Playwright's keyboard", async () => {
      assert.ok(trusted.keys, 'the inert test recorded the trusted keys');
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'g10-response', 'fake-record': 1 }, { label: `${name}-g10`, ms: 180_000, keepOpen: true });
        assert.ok(run.end?.ok, said(run));
        const keys = await run.page.evaluate(() => window.__fake.keys);
        const dom = await run.page.evaluate(() => window.__fake.dom);
        const presses = run.lines('inputs').filter((l) => l.detail && l.detail.g10);
        assert.equal(presses.length, 3 * G10_INPUTS);
        assert.equal(run.end.summary.g10.presses, 3 * G10_INPUTS);
        assert.equal(keys.length, presses.length, JSON.stringify(keys));
        presses.forEach((p, i) => {
          const k = keys[i];
          assert.equal(k.code, p.detail.code, `press ${i}`);
          // the frame's state() was read before the keydown, and no frame was drawn between them
          assert.equal(k.state_frame, k.frame, `press ${i}: ${JSON.stringify(k)}`);
          assert.equal(k.frame, p.detail.frame, `press ${i}: ${JSON.stringify([k, p])}`);
          assert.equal(typeof p.after_frame, 'number');
          assert.equal(p.detail.moving, undefined, `press ${i} waited out the 2 s for rest`);
        });
        assert.deepEqual([...new Set(presses.map((p) => p.action))], ['move_forward', 'move_back', 'jump', 'call_tassel']);
        for (const code of ['KeyW', 'KeyS', 'Space', 'KeyE']) {
          const mine = dom.filter((e) => !e.trusted && e.code === code).map((e) => `${e.type}@${e.target}`);
          const want = trusted.keys[code];
          assert.ok(mine.length > 0 && mine.length % want.length === 0, `${code}: ${JSON.stringify(mine)}`);
          for (let i = 0; i < mine.length; i += want.length) assert.deepEqual(mine.slice(i, i + want.length), want, code);
        }
        const down = dom.find((e) => !e.trusted && e.type === 'keydown' && e.code === 'KeyW');
        assert.deepEqual([down.key, down.keyCode, down.which, down.location, down.repeat], ['w', 87, 87, 0, false]);
        await run.done();
      } finally {
        await context.close();
      }
    });

    test("g2-targets: taps match Playwright's touchscreen, by type and order, and every target is answered", async () => {
      assert.ok(trusted.tap, 'the trusted taps were recorded');
      const context = await newContext(browser, server, { hasTouch: true });
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'g2-targets', 'fake-record': 1 }, { label: `${name}-taps`, ms: 180_000, keepOpen: true });
        assert.ok(run.end?.ok, said(run));
        const dom = await run.page.evaluate(() => window.__fake.dom);
        // the first tap, with no mouse anywhere yet; then, as the next tap lands elsewhere, the mouse leaves
        assert.deepEqual(onTarget(dom, 'start', false), trusted.tap.first, 'the first tap');
        assert.deepEqual(trusted.tap.first.slice(-2), ['mouseout', 'mouseleave']);
        const jump = onTarget(dom, 'btn-jump', false);
        const cut = jump.indexOf('click') + 1;
        assert.deepEqual(jump.slice(0, cut), trusted.tap.next, 'a tap on another element');
        // Chrome adds a dblclick when two taps on one element come close together; the probe sends none
        const again = trusted.tap.again.filter((t) => t !== 'dblclick');
        assert.deepEqual(jump.slice(cut, cut + again.length), again, 'a tap on the same element');
        const down = dom.find((e) => !e.trusted && e.type === 'pointerdown');
        assert.deepEqual([down.pointerType, down.pointerId, down.width, down.height, down.pressure], ['touch', 2, 20, 20, 0.5]);
        const ts = dom.find((e) => !e.trusted && e.type === 'touchstart');
        assert.equal(ts.touches, 1);
        const g2 = run.end.summary.g2_targets;
        for (const t of g2.taps) assert.ok(t.sent && t.answered, JSON.stringify(t));
        assert.deepEqual(Object.keys(g2.sizes).sort(), [...kit.inputs.touch].sort());
        for (const [does, [w, h]] of Object.entries(g2.sizes)) assert.ok(w >= g2.min_px && h >= g2.min_px, `${does} ${w} × ${h}`);
        await run.done();
      } finally {
        await context.close();
      }
    });

    test('g2-pad: the fake sees the stand-in gamepad; leaving the page mid-run sends the pagehide post', async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'g2-pad', 'fake-record': 1 }, { label: `${name}-pad`, ms: 1000, keepOpen: true });
        const reached = await pollFor(() => run.lines('events').find((e) => e.type === 'reach-roost'), 120_000);
        assert.ok(reached, `the bot walked to the roost with the pad: ${said(run)}`);
        assert.ok(run.lines('events').some((e) => e.type === 'start'), 'start, by the pad');
        const seen = await run.page.evaluate(() => {
          const pads = navigator.getGamepads();
          return { id: pads[0] && pads[0].id, same: pads[0] === navigator.getGamepads()[0], others: [pads[1], pads[2], pads[3]], connected: window.__fake.dom.filter((e) => e.type === 'gamepadconnected').map((e) => e.gamepad) };
        });
        assert.deepEqual(seen, { id: consts.PAD_ID, same: true, others: [null, null, null], connected: [consts.PAD_ID] });
        const inputs = run.lines('inputs');
        assert.ok(inputs.some((l) => l.device === 'pad' && l.action === 'start' && l.detail.button === consts.PAD_START), JSON.stringify(inputs.slice(0, 3)));
        assert.ok(inputs.some((l) => l.action === 'move' && Array.isArray(l.detail.stick)));
        // leave the page while the run goes on, for another page of the same origin: Playwright's Firefox loses
        // the pagehide post when the page goes to about:blank (DESIGN.md, Changes during build, probe unit)
        await run.page.goto(`${server.origin}/m1-kit/kit-data.json`);
        const hidden = await pollFor(() => run.lines('log').find((l) => l.level === 'pagehide'), 15_000);
        assert.ok(hidden, `a pagehide log line: ${JSON.stringify(postsOf(run).slice(-5))}`);
        await new Promise((r) => setTimeout(r, 1500));
        const unload = postsOf(run).filter((p) => p.enc === 'identity');
        assert.ok(unload.some((p) => p.stream === 'log'), `the pagehide post goes uncompressed: ${JSON.stringify(postsOf(run).slice(-5))}`);
        // every post the page made was taken: none of the pagehide posts overtook another and was refused
        const answered = readNdjson(join(run.dir, 'server.ndjson')).filter((e) => e.path === '/m1-kit/api/post');
        assert.deepEqual(answered.filter((e) => e.status !== 200), [], 'no post was refused');
        assert.equal(run.lines('end').length, 0, 'no end line: the run was cut');
        await run.done();
      } finally {
        await context.close();
      }
    });

    test('g6-loss-follow with ?m1-recover=reload: the run carries on across the reload', async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'g6-loss-follow', 'm1-recover': 'reload' }, { label: `${name}-g6-reload`, ms: 180_000 });
        assert.ok(run.end?.ok, said(run));
        assert.equal(run.end.summary.load, 2);
        assert.equal(run.end.summary.loss.way, 'reload', JSON.stringify(run.end.summary.loss));
        assert.equal(run.end.summary.loss.moment, 'follow');
        assert.ok(run.end.summary.loss.seconds > 0);
        assert.equal(run.end.summary.reload.url_same, true);
        const loads = [...new Set(postsOf(run).map((p) => p.load))];
        assert.deepEqual(loads, [1, 2]);
        assert.ok(existsSync(join(run.dir, 'probe', 'env.load2.ndjson')));
        assert.ok(run.lines('events').some((e) => e.type === 'device-lost'), 'load 1 posted the loss');
        assert.ok(run.lines('events', 2).some((e) => e.type === 'device-restored'), 'load 2 posted the recovery');
        await run.done();
      } finally {
        await context.close();
      }
    });

    test('R10-bakery in check mode: setup at-roost, the walk through puppet.walk, the run ending once the walk settles, and the frame-rate count over the run', async () => {
      const context = await newContext(browser, server);
      try {
        const run = await runPage(context, server, tmp.dir, { route: 'R10-bakery', 'm1-mode': 'check', 'm1-hz': 60 }, { label: `${name}-r10`, ms: 240_000 });
        assert.ok(run.end?.ok, said(run));
        const log = run.lines('log');
        assert.deepEqual(log.filter((l) => l.msg?.kind === 'setup').map((l) => l.msg.name), ['at-roost'], said(run));
        const walks = log.filter((l) => l.msg?.kind === 'puppet-walk');
        // the fake's bakery is a solid block with no door, so on it the walk settles blocked at the bakery's wall;
        // the walk in through the door and back out is the mock build's (test/e2e/sequences.test.mjs)
        assert.equal(walks.length, 1, said(run));
        assert.equal(walks[0].level, 'probe', JSON.stringify(walks[0]));
        assert.ok(['arrived', 'blocked'].includes(walks[0].msg.settled), JSON.stringify(walks[0]));
        assert.equal(log.some((l) => l.msg?.kind === 'walk-not-settled'), false);
        // the check runs' frame-rate rule (§5.4): counted from the first interactive frame to the end of the load
        assert.equal(run.end.summary.mode, 'check');
        const rc = run.end.summary.raf_check;
        assert.equal(rc.expect_hz, 60);
        assert.equal(rc.floor_hz, 58.2);
        assert.deepEqual([rc.window_ms, rc.slow_ms], [consts.RAF_CHECK_WINDOW_MS, consts.RAF_CHECK_SLOW_MS]);
        assert.ok(rc.from_ms >= run.end.summary.marks['m1:first-interactive-frame'] - 1, JSON.stringify([rc.from_ms, run.end.summary.marks]));
        assert.ok(rc.to_ms > walks[0].t && rc.to_ms - walks[0].t < 10_000, `the run ended once the walk settled: ${JSON.stringify([rc.to_ms, walks[0].t])}`);
        assert.ok(rc.callbacks > 0, JSON.stringify(rc));
        // each slow stretch is logged as it closes and kept in the summary; on a busy Mac there may be some
        const slow = log.filter((l) => l.msg?.kind === 'raf-slow').map((l) => l.msg);
        assert.equal(slow.length, rc.slow.length, JSON.stringify(rc));
        assert.ok(rc.slow_count >= rc.slow.length);
        slow.forEach((x, i) => {
          assert.deepEqual([x.from_ms, x.to_ms, x.open], [rc.slow[i].from_ms, rc.slow[i].to_ms, rc.slow[i].open]);
          assert.ok(x.ms > rc.slow_ms && x.min_hz < rc.floor_hz && x.wall_to > x.wall_from, JSON.stringify(x));
          assert.deepEqual([x.expect_hz, x.floor_hz], [60, 58.2]);
        });
        await run.done();
      } finally {
        await context.close();
      }
    });

    test('pages/window.html: OK in the kit window at the rate it measures; NOT YET in another size', async () => {
      const read = (page) => page.evaluate(() => Object.fromEntries(['verdict', 'size', 'size-ok', 'dpr', 'dpr-ok', 'hz', 'hz-ok', 'note'].map((id) => [id, document.getElementById(id).textContent])));
      const open = async (context, hz) => {
        const page = await context.newPage();
        await page.goto(`${server.origin}/m1-kit/pages/window.html${hz ? `?m1-hz=${hz}` : ''}`);
        await page.waitForFunction(() => /a second/.test(document.getElementById('hz').textContent) && /want/.test(document.getElementById('size-want').textContent), null, { timeout: 15_000 });
        return page;
      };
      const right = await newContext(browser, server);
      const wrong = await newContext(browser, server, { viewport: { width: 1280, height: 720 } });
      try {
        // first at the default m1-hz (120), to learn the rate this headless browser runs at
        const p1 = await open(right);
        const first = await read(p1);
        // Playwright's Firefox keeps a pixel ratio of 1 whatever the context's deviceScaleFactor, and the
        // page must then say so
        const dpr = await p1.evaluate(() => window.devicePixelRatio);
        const dprRight = dpr === kit.window.dpr;
        assert.equal(first['size-ok'], 'OK', JSON.stringify(first));
        assert.equal(first.dpr, String(dpr));
        assert.equal(first['dpr-ok'], dprRight ? 'OK' : 'not yet', JSON.stringify(first));
        const hz = Math.round(parseFloat(first.hz));
        assert.ok(hz > 0, JSON.stringify(first));
        // then at the rate it measured: every row OK where the pixel ratio is right
        const p2 = await open(right, hz);
        await p2.waitForFunction(() => document.getElementById('hz-ok').textContent === 'OK', null, { timeout: 15_000 });
        const ok = await read(p2);
        assert.equal(ok.verdict, dprRight ? 'OK' : 'NOT YET', JSON.stringify(ok));
        const p3 = await open(wrong, hz);
        const no = await read(p3);
        assert.equal(no['size-ok'], 'not yet', JSON.stringify(no));
        assert.equal(no.verdict, 'NOT YET', JSON.stringify(no));
        assert.match(no.size, /1280 × 720/);
      } finally {
        await right.close();
        await wrong.close();
      }
    });
  });
}

describe('chrome only', { skip: !BROWSERS.includes('chrome') }, () => {
  let browser;
  before(async () => {
    browser = await launch('chrome');
  });
  after(async () => {
    await browser?.close();
  });

  test('R7-playthrough in check mode: the bot plays the whole piece to done, with the frame-rate count over the run', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'R7-playthrough', 'm1-mode': 'check', 'm1-hz': 60 }, { label: 'chrome-r7', ms: 600_000 });
      assert.ok(run.end?.ok, said(run));
      const types = new Set(run.lines('events').map((e) => e.type));
      // R7 starts from setup('start'), "as just after the start control", so no start event is asked of it
      for (const t of ['reach-roost', 'framing-start', 'framing-end', 'ask-way', 'follow', 'going-home', 'perch', 'tally', 'chime', 'bell', 'cheer', 'done']) assert.ok(types.has(t), t);
      assert.equal(run.lines('events').filter((e) => e.type === 'perch').length, kit.ids.gearlings.length - kit.ids.groups.home.length);
      const rc = run.end.summary.raf_check;
      assert.equal(rc.expect_hz, 60);
      assert.ok(rc.from_ms !== null && rc.to_ms > rc.from_ms && rc.callbacks > 0, JSON.stringify(rc));
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('R10-bakery as a capture run: stepped from setup at-roost until the walk settles, with no frame-rate count', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'R10-bakery' }, { label: 'chrome-r10-capture', ms: 600_000 });
      assert.ok(run.end?.ok, said(run));
      assert.equal(run.end.summary.mode, 'capture', JSON.stringify(run.end.summary));
      const log = run.lines('log');
      assert.deepEqual(log.filter((l) => l.msg?.kind === 'setup').map((l) => l.msg.name), ['at-roost'], said(run));
      const walks = log.filter((l) => l.msg?.kind === 'puppet-walk');
      assert.equal(walks.length, 1, said(run));
      assert.ok(['arrived', 'blocked'].includes(walks[0].msg.settled), JSON.stringify(walks[0]));
      assert.equal(log.some((l) => l.msg?.kind === 'walk-not-settled'), false);
      assert.equal(run.end.summary.raf_check, undefined, 'the frame-rate count is for check runs');
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('a wall across the way: the bot gives up with bot-stuck and says where (the route-fault rule)', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'R7-playthrough', 'm1-mode': 'check', 'fake-block': 'start' }, { label: 'chrome-stuck', ms: 300_000 });
      assert.ok(run.end, said(run));
      assert.equal(run.end.ok, false);
      assert.equal(run.end.error, 'bot-stuck', said(run));
      const info = run.end.summary.error_detail;
      assert.equal(info.sequence, 'R7-playthrough');
      assert.equal(info.tries, 3);
      assert.equal(typeof info.plan, 'string');
      assert.equal(typeof info.leg, 'string');
      assert.ok(Array.isArray(info.point) && Array.isArray(info.position), JSON.stringify(info));
      assert.ok(info.position[2] > 7, `stopped in front of the wall: ${JSON.stringify(info)}`);
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('a measured run in a window of the wrong size is void: window-size', async () => {
    const context = await newContext(browser, server, { viewport: { width: 1280, height: 720 } });
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'warm-measure' }, { label: 'chrome-window', ms: 120_000 });
      assert.ok(run.end, said(run));
      assert.equal(run.end.ok, false);
      assert.equal(run.end.void, 'window-size');
      assert.equal(run.end.error, null);
      assert.deepEqual(run.end.summary.void_detail, { inner: [1280, 720], want: [1600, 900] });
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('golden: the page runs the job through roost-core and the result is posted', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'golden' }, { label: 'chrome-golden', ms: 120_000 });
      assert.ok(run.end?.ok, said(run));
      const [result] = run.lines('golden');
      assert.ok(result && Array.isArray(result.cases) && result.cases.length > 0, JSON.stringify(result).slice(0, 300));
      assert.equal(run.end.summary.golden.cases, result.cases.length);
      assert.equal(run.end.summary.window, undefined, 'no window check');
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('g6-loss-follow inside the page: the loss and its recovery', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'g6-loss-follow' }, { label: 'chrome-g6', ms: 180_000 });
      assert.ok(run.end?.ok, said(run));
      assert.equal(run.end.summary.loss.way, 'in-page', JSON.stringify(run.end.summary.loss));
      assert.equal(run.end.summary.load, 1);
      const types = run.lines('events').map((e) => e.type);
      assert.ok(types.indexOf('device-lost') >= 0 && types.indexOf('device-restored') > types.indexOf('device-lost'), JSON.stringify(types));
      assert.ok(run.lines('loss').length > 0);
      await run.done();
    } finally {
      await context.close();
    }
  });

  test('a reload that no device loss asked for ends the run as page-reloaded', async () => {
    const context = await newContext(browser, server);
    try {
      const run = await runPage(context, server, tmp.dir, { route: 'g2-keys', 'fake-reload': 1 }, { label: 'chrome-reloaded', ms: 120_000 });
      assert.ok(run.end, said(run));
      assert.equal(run.end.error, 'page-reloaded');
      assert.equal(run.end.summary.load, 2);
      await run.done();
    } finally {
      await context.close();
    }
  });
});
