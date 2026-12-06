// The mock build's page, its start screen and its loading (kit/harness/DESIGN.md §11, §14): the page source
// against G9's CSP check, the page with no switches at all, its tone in Chrome and WebKit, load-check in
// Chrome and WebKit, the golden job, every switch the kit lists at once, and the faults that must fail G9,
// G11, G4's graphics path, G8 and the first-play walks, and the one that must send the marks check to the lead.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { before, test } from 'node:test';
import * as C from './checks.mjs';
import { E2E_PORT, fixtures, h2request, launch, MOCK_DIST, mockRun, newContext, ok, onPorts, pageWords, scratchDir, startMockServer, told } from './helpers.mjs';

let F;
before(async () => {
  F = await fixtures();
});

/** The fixture label and the start screen as the page shows them (start_screen; DESIGN.md §11). */
function screen(page) {
  return page.evaluate(() => {
    const rect = (el) => {
      const r = el.getBoundingClientRect();
      return [r.x, r.y, r.width, r.height];
    };
    const label = document.getElementById('fixture-label');
    const start = document.getElementById('start');
    const tri = document.getElementById('start-tri');
    const canvas = document.getElementById('view');
    return {
      label: { hidden: label.hidden, rect: rect(label), words: getComputedStyle(label, '::before').content, text: label.textContent },
      start: { hidden: start.hidden, rect: rect(start), bg: getComputedStyle(start).backgroundColor, radius: getComputedStyle(start).borderTopLeftRadius, tri: getComputedStyle(tri).borderLeftColor },
      canvas: { visibility: getComputedStyle(canvas).visibility },
      body: getComputedStyle(document.body).backgroundColor,
      title: document.title,
    };
  });
}

/** Records the longest time between two rAF callbacks from now on, as window.__worstGap (ms). */
function watchGaps() {
  window.__worstGap = 0;
  let last = null;
  const tick = (t) => {
    if (last !== null) window.__worstGap = Math.max(window.__worstGap, t - last);
    last = t;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

test('the page source passes the CSP check and says it is a test fixture; the csp-wide copy fails the check', async () => {
  const s = scratchDir('csp');
  await fixtures();
  const { server } = await startMockServer(s.dir, { port: E2E_PORT });
  try {
    const page = await h2request(server.origin, '/');
    assert.equal(page.status, 200);
    const html = page.body.toString('utf8');
    const good = C.g9Csp(html, F.reportText);
    assert.ok(good.pass, told(good));
    assert.match(html, /<!--[\s\S]*TEST FIXTURE ONLY[\s\S]*not an example of good work[\s\S]*-->/);
    // the probe is the first script, right after the CSP meta tag (and the charset)
    const head = /<head>([\s\S]*?)<\/head>/.exec(html)[1];
    assert.match(head.trim(), /^<meta http-equiv="Content-Security-Policy"[^>]*>\s*<meta charset="utf-8" \/>\s*<script src="\/m1-kit\/probe.js"><\/script>/);
    const css = readFileSync(join(MOCK_DIST, 'mock.css'), 'utf8');
    assert.match(css, /#fixture-label::before\s*{\s*content: "test fixture: the harness's mock build, not an example of good work";/);
    const wide = await h2request(server.origin, '/csp-wide/');
    assert.equal(wide.status, 200);
    const bad = C.g9Csp(wide.body.toString('utf8'), F.reportText);
    assert.equal(bad.pass, false, told(bad));
    assert.ok(bad.fails.some((f) => /connect-src allows \*/.test(f)), told(bad));
  } finally {
    await server.close();
  }
  s.remove();
});

test('with no switches at all the page shows the start screen and its label, any key starts it, and the keys walk', async () => {
  const s = scratchDir('no-switches');
  await fixtures();
  const { server } = await startMockServer(s.dir, { port: E2E_PORT });
  const browser = await launch('chrome');
  try {
    const context = await newContext(browser, server);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`${server.origin}/`);
    await page.waitForFunction(() => window.__m1 && window.__m1.state().frame >= 3, null, { timeout: 30_000 });
    const sc = await screen(page);
    assert.equal(sc.title, F.kit.title);
    assert.equal(sc.body, 'rgb(125, 147, 168)', 'the plain background is #7d93a8');
    assert.equal(sc.canvas.visibility, 'visible');
    // the label: in the top-left corner, its words, and none of them in the page's text
    assert.equal(sc.label.hidden, false);
    assert.ok(sc.label.rect[0] <= 16 && sc.label.rect[1] <= 16 && sc.label.rect[2] > 100, JSON.stringify(sc.label));
    assert.match(sc.label.words, /test fixture: the harness's mock build, not an example of good work/);
    assert.equal(sc.label.text, '');
    // the start control: a white circle 160 CSS px across in the middle, a #333333 triangle
    assert.equal(sc.start.hidden, false);
    const [x, y, w, h] = sc.start.rect;
    assert.ok(Math.abs(w - 160) < 0.5 && Math.abs(h - 160) < 0.5, JSON.stringify(sc.start));
    assert.ok(Math.abs(x + w / 2 - 800) < 1 && Math.abs(y + h / 2 - 450) < 1, JSON.stringify(sc.start));
    assert.equal(sc.start.bg, 'rgb(255, 255, 255)');
    assert.equal(sc.start.radius, '50%');
    assert.equal(sc.start.tri, 'rgb(51, 51, 51)');
    const s0 = await page.evaluate(() => window.__m1.state());
    assert.equal(s0.started, false);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.m1Sound), 'off', 'no sound before the start');
    // any key starts it, and the sound with it (start_screen): the optional generated tone (DESIGN.md §11),
    // which never holds up a frame (a fresh Chrome's first AudioContext blocked the page for 270 ms)
    await page.evaluate(watchGaps);
    await page.keyboard.press('KeyX');
    await page.waitForFunction(() => window.__m1.state().started === true, null, { timeout: 5000 });
    assert.equal((await screen(page)).start.hidden, true);
    await page.waitForFunction(() => document.documentElement.dataset.m1Sound === 'played', null, { timeout: 5000 });
    await page.waitForTimeout(500);
    const worst = await page.evaluate(() => window.__worstGap);
    assert.ok(worst < 100, `the start and its tone held up a frame: ${worst.toFixed(1)} ms between rAF callbacks`);
    const a = await page.evaluate(() => window.__m1.state().player.position);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(800);
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(100);
    const b = await page.evaluate(() => window.__m1.state().player.position);
    const moved = Math.hypot(b[0] - a[0], b[2] - a[2]);
    assert.ok(moved > 0.5, `W held 0.8 s moved the player ${moved.toFixed(3)} m`);
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
  s.remove();
});

test('in WebKit a key starts the tone too without holding up a frame, and ?sound=mute plays none', async () => {
  const s = scratchDir('tone-webkit');
  await fixtures();
  const { server } = await startMockServer(s.dir, { port: E2E_PORT });
  const browser = await launch('webkit');
  try {
    for (const [query, before, after] of [
      ['', 'off', 'played'],
      ['?sound=mute', 'muted', 'muted'],
    ]) {
      const context = await newContext(browser, server);
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(`${server.origin}/${query}`);
      await page.waitForFunction(() => window.__m1 && window.__m1.state().frame >= 3, null, { timeout: 30_000 });
      assert.equal(await page.evaluate(() => document.documentElement.dataset.m1Sound), before, `${query || 'no switches'}: before the start`);
      await page.evaluate(watchGaps);
      await page.keyboard.press('KeyX');
      await page.waitForFunction(() => window.__m1.state().started === true, null, { timeout: 5000 });
      if (after === 'played') await page.waitForFunction(() => document.documentElement.dataset.m1Sound === 'played', null, { timeout: 5000 });
      await page.waitForTimeout(1000);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.m1Sound), after, `${query || 'no switches'}: after the start`);
      const worst = await page.evaluate(() => window.__worstGap);
      assert.ok(worst < 100, `${query || 'no switches'}: the start held up a frame: ${worst.toFixed(1)} ms between rAF callbacks`);
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
  s.remove();
});

test('load-check passes in Chrome and WebKit, the golden job passes G8 in Chrome, WebKit and Firefox, and every switch the kit lists still plays', async () => {
  const words = async (page) => ({ words: await pageWords(page), screen: await screen(page) });
  const [chrome, webkit, golden, every, goldenWebkit, goldenFirefox] = await onPorts([
    (port) => mockRun('load-check', { port, during: words }),
    (port) => mockRun('load-check', { port, browser: 'webkit', during: words }),
    (port) => mockRun('golden', { port }),
    (port) => mockRun('load-check', { port, query: { tier: 'lowest', sound: 'mute', seed: 7 }, label: 'load-check-switches', during: (page) => page.evaluate(() => document.documentElement.dataset.m1Sound) }),
    // the golden page must start and answer in Chrome, Safari and Firefox (test_hook.switches[?route=golden])
    (port) => mockRun('golden', { port, browser: 'webkit', label: 'golden-webkit' }),
    (port) => mockRun('golden', { port, browser: 'firefox', label: 'golden-firefox' }),
  ]);
  for (const [r, browser] of [
    [ok(chrome), 'chrome'],
    [ok(webkit), 'safari'],
  ]) {
    for (const c of [C.runEnded(r.run), C.firstPlay(r.run, F.kit), C.marks(r.run), C.g4Path(r.run, F.reportText, browser), C.g9Network(r.run, { blocked: r.blocked, consoleLines: r.console }), C.g11(r.extra.words, F.kit, F.engineNames), C.renderSize(r.run, F.kit), C.g14Frames(r.run, F.kit, F.scene, F.g14), C.g15(r.run, F.kit, F.scene).visPoints]) {
      assert.ok(c.pass, told(c, r));
    }
    assert.deepEqual(r.errors, [], r.said());
    // the label shows in the corner while the probe runs
    assert.equal(r.extra.screen.label.hidden, false);
    assert.match(r.extra.screen.label.words, /test fixture/);
  }
  for (const g of [ok(golden), ok(goldenWebkit), ok(goldenFirefox)]) {
    assert.ok(C.runEnded(g.run).pass, told(C.runEnded(g.run), g));
    const g8 = C.g8Golden(g.run.golden.at(-1), F.goldenDir);
    assert.ok(g8.pass, told(g8, g));
  }
  ok(every);
  for (const c of [C.runEnded(every.run), C.firstPlay(every.run, F.kit), C.renderSize(every.run, F.kit)]) assert.ok(c.pass, told(c, every));
  assert.equal(every.extra, 'muted', '?sound=mute plays no sound');
  const tiers = new Set(every.run.state.filter((x) => x.s).map((x) => x.s.tier));
  assert.deepEqual([...tiers], ['lowest']);
  const sizes = C.renderSize(every.run, F.kit).info.sizes;
  assert.deepEqual(sizes, [`${F.kit.n.render_low_w}x${F.kit.n.render_low_h}`]);
  for (const r of [chrome, webkit, golden, every, goldenWebkit, goldenFirefox]) r.remove();
});

test('brand fails G11, outside fails G9, no-webgpu fails the graphics path, bad-golden fails G8; ?m1-gpu=webgl2 draws through WebGL2', async () => {
  const words = async (page) => ({ words: await pageWords(page) });
  const [brand, outside, noWebgpu, badGolden, webgl2] = await onPorts([
    (port) => mockRun('load-check', { port, query: { 'm1-fault': 'brand' }, during: words, label: 'brand' }),
    (port) => mockRun('load-check', { port, query: { 'm1-fault': 'outside' }, label: 'outside' }),
    (port) => mockRun('load-check', { port, query: { 'm1-fault': 'no-webgpu' }, label: 'no-webgpu' }),
    (port) => mockRun('golden', { port, query: { 'm1-fault': 'bad-golden' }, label: 'bad-golden' }),
    (port) => mockRun('load-check', { port, query: { 'm1-gpu': 'webgl2' }, label: 'webgl2' }),
  ]);
  ok(brand);
  const g11 = C.g11(brand.extra.words, F.kit, F.engineNames);
  assert.equal(g11.pass, false, told(g11, brand));
  assert.ok(g11.fails.some((f) => /PlayCanvas/.test(f)), told(g11, brand));
  ok(outside);
  const g9 = C.g9Network(outside.run, { blocked: outside.blocked, consoleLines: outside.console });
  assert.equal(g9.pass, false, told(g9, outside));
  ok(noWebgpu);
  const path = C.g4Path(noWebgpu.run, F.reportText, 'chrome');
  assert.equal(path.pass, false, told(path, noWebgpu));
  assert.equal(path.info.path, 'webgl2');
  ok(badGolden);
  const g8 = C.g8Golden(badGolden.run.golden.at(-1), F.goldenDir);
  assert.equal(g8.pass, false, told(g8, badGolden));
  assert.equal(g8.fails.length, 1, told(g8, badGolden));
  ok(webgl2);
  for (const c of [C.runEnded(webgl2.run), C.firstPlay(webgl2.run, F.kit)]) assert.ok(c.pass, told(c, webgl2));
  assert.equal(C.g4Path(webgl2.run, F.reportText, 'chrome').info.path, 'webgl2');
  // every other check still passes on the fault runs: each fault fails only its own
  for (const r of [brand, outside, noWebgpu]) assert.ok(C.firstPlay(r.run, F.kit).pass, told(C.firstPlay(r.run, F.kit), r));
  for (const r of [brand, outside, noWebgpu, badGolden, webgl2]) r.remove();
});

test('frozen-start fails the first-play walks; backdate-marks sends the marks check to the lead; each passes the other', async () => {
  const [frozen, backdated] = await onPorts([
    (port) => mockRun('load-check', { port, query: { 'm1-fault': 'frozen-start' }, label: 'frozen-start' }),
    (port) => mockRun('load-check', { port, query: { 'm1-fault': 'backdate-marks' }, label: 'backdate-marks' }),
  ]);
  ok(frozen);
  assert.ok(C.runEnded(frozen.run).pass, told(C.runEnded(frozen.run), frozen));
  const fp = C.firstPlay(frozen.run, F.kit);
  assert.equal(fp.pass, false, told(fp, frozen));
  assert.equal(fp.info.first_play.walks[0], 'blocked', told(fp, frozen));
  assert.ok(fp.fails.some((f) => /the back-off walk settled as blocked, not arrived/.test(f)), told(fp, frozen));
  // the ready flags at the mark are all true: only the walks show the player never moved
  assert.ok(Object.values(fp.info.first_play.ready_at_mark).every((v) => v === true), told(fp, frozen));
  assert.ok(C.marks(frozen.run).pass, told(C.marks(frozen.run), frozen));
  ok(backdated);
  assert.ok(C.runEnded(backdated.run).pass, told(C.runEnded(backdated.run), backdated));
  assert.ok(C.firstPlay(backdated.run, F.kit).pass, told(C.firstPlay(backdated.run, F.kit), backdated));
  const m = C.marks(backdated.run);
  assert.equal(m.pass, false, told(m, backdated));
  const e = m.info.marks['m1:first-play'];
  // stamped 500 ms early, or at 0 when the page is younger than that (a mark's startTime can't be negative)
  assert.ok(e.early_ms > 0 && Math.abs(e.made_ms - e.start_ms - Math.min(500, e.made_ms)) < 1, told(m, backdated));
  assert.equal(typeof e.start_option, 'number', told(m, backdated));
  assert.ok(m.fails.some((f) => /^m1:first-play's startTime is .* ms before performance\.mark was called for it/.test(f)), told(m, backdated));
  assert.equal(m.info.marks['m1:first-interactive-frame'].early_ms, 0, told(m, backdated));
  for (const r of [frozen, backdated]) r.remove();
});
