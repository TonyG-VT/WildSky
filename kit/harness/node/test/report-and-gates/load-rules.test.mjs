// The first-play check's walks, the marks' own times and G9's policy and network rules, on made-up runs and page
// sources (kit/harness/DESIGN.md §9.3, gaps 17, 42, 63 and 64; review findings, 2026-11-05). Every number comes
// from kit data made from the repo's YAML or from report/gap-numbers.json.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { walkFails } from '../../report/gates/first-play.mjs';
import { markTimes } from '../../report/gates/marks.mjs';
import { cspFails } from '../../report/gates/G9.mjs';
import { gapNumbers } from '../../report/kit.mjs';
import { runReport } from '../../report/report.mjs';
import { BUILD, endLine, kitData, readJson, scratch, writeKit, writeRun } from './fixtures.mjs';

const TEAM = 'build:\n  graphics_api:\n    chrome: WebGPU\n    safari: WebGPU\n';
const ORIGIN = 'https://localhost:9440';

let tmp;
before(() => {
  tmp = scratch('load-rules');
});
after(() => tmp?.remove());

async function setup(name) {
  const root = join(tmp.dir, name);
  const kit = await writeKit(root);
  const team = join(root, 'm1-report.yaml');
  writeFileSync(team, TEAM);
  const out = join(root, 'out');
  const report = () => runReport({ build: BUILD, runDirs: [join(root, 'runs', BUILD)], teamReport: team, allowTest: true, out, kitData: kit.path, judging: null, log: () => {} });
  const checkOf = (file, id) => readJson(join(out, file)).checks.find((c) => c.id === id) ?? null;
  return { runs: join(root, 'runs'), kit, out, report, checkOf };
}

// ---- the first-play check's walks (test_hook.marks[m1:first-play].check; gap 17) -----------------------------

/** A first-play record that passes: the back-off arrived at its spot, and the walk at the post was stopped there. */
const goodWalks = (over = {}) => ({ walks: ['arrived', 'blocked'], from: [-2, 0, 15], back_off_m: 0.05, start_m: 3, min_m: 0.4, end_m: 0.42, ...over });

describe("the first-play check's walks", () => {
  let n;
  before(async () => {
    const kit = await kitData();
    n = { post_min_m: kit.n.post_min_m, puppet_tol_m: kit.n.puppet_tol_m, post_reach_m: gapNumbers().post_reach_m };
  });

  test('a back-off that arrived and a walk at the post that was stopped short of its middle pass, blocked or timed out', () => {
    assert.deepEqual(walkFails(goodWalks(), n), []);
    assert.deepEqual(walkFails(goodWalks({ walks: ['arrived', 'timed-out'] }), n), []);
  });

  test('a player that never moves fails, though its ready flags would pass', () => {
    const fails = walkFails(goodWalks({ walks: ['blocked', 'blocked'], back_off_m: 2.6, start_m: 3, min_m: 3, end_m: 3 }), n);
    assert.ok(fails.some((f) => /the back-off walk settled as blocked, not arrived/.test(f)), fails.join('; '));
    assert.ok(fails.some((f) => new RegExp(`came within 2\\.6 m of its spot, over puppet_tol_m ${n.puppet_tol_m}`).test(f)), fails.join('; '));
    assert.ok(fails.some((f) => new RegExp(`no closer than 3 m to its middle, over post_reach_m ${n.post_reach_m}`).test(f)), fails.join('; '));
  });

  test('stopping short of post_reach_m, passing through the post, or a back-off that missed its spot each fail', () => {
    assert.match(walkFails(goodWalks({ min_m: n.post_reach_m + 0.05 }), n).join('; '), /the player didn't reach the post/);
    const through = walkFails(goodWalks({ walks: ['arrived', 'arrived'], min_m: 0.1 }), n).join('; ');
    assert.match(through, /passed through the post/);
    assert.match(through, new RegExp(`within 0\\.1 m of its middle, under post_min_m ${n.post_min_m}`));
    assert.match(walkFails(goodWalks({ back_off_m: n.puppet_tol_m + 0.1 }), n).join('; '), /over puppet_tol_m/);
    assert.match(walkFails(goodWalks({ walks: ['arrived'] }), n).join('; '), /recorded 1 of the two walks/);
  });
});

// ---- the marks' own times (gap 63) ----------------------------------------------------------------------------

/** A run's summary marks: m1:first-interactive-frame at 900 ms, m1:first-play at fp, made at fpMade (given startTime fpOption). */
function marksRun({ fp = 1600, fpMade = 1600, fpOption = null, press = 1500, seenBy = 'observer' } = {}) {
  return {
    summary: {
      marks: { 'm1:first-interactive-frame': 900, 'm1:first-play': fp },
      marks_made: { 'm1:first-interactive-frame': { made_ms: 900.1, start_option: null }, 'm1:first-play': { made_ms: fpMade, start_option: fpOption } },
      marks_seen: { 'm1:first-interactive-frame': { seen_ms: 901, by: seenBy }, 'm1:first-play': { seen_ms: fpMade + 1, by: seenBy } },
      window: { raf_hz: 60 },
    },
    inputs: [{ action: 'start', t: press, load: 1 }],
    endLine: { load: 1 },
  };
}

describe("the marks' own times", () => {
  const ctx = { g: gapNumbers() };

  test('marks made when they are stamped, after the start press, pass', () => {
    assert.deepEqual(markTimes(marksRun(), ctx).reasons, []);
    // a build may stamp a mark with its frame's rAF timestamp: up to one frame early
    assert.deepEqual(markTimes(marksRun({ fp: 1590, fpMade: 1600 }), ctx).reasons, []);
  });

  test('a mark stamped 500 ms before it was made needs the lead, naming both times', () => {
    const t = markTimes(marksRun({ fp: 1100, fpMade: 1600, fpOption: 1100 }), ctx);
    assert.equal(t.marks['m1:first-play'].early_ms, Math.round((500 - 1000 / 60) * 1000) / 1000);
    assert.match(t.reasons[0], /^m1:first-play's startTime is 1100 ms, 500 ms before performance\.mark was called for it at 1600 ms \(more than one frame, 16\.667 ms; it was given startTime 1100\)/);
    assert.ok(t.reasons.some((r) => /m1:first-play \(1100 ms\) comes before the probe's start press \(1500 ms\)/.test(r)), t.reasons.join('; '));
  });

  test('a mark the probe saw but no performance.mark made is judged by when it was seen, with the way it was seen allowed for', () => {
    const run = marksRun();
    delete run.summary.marks_made['m1:first-play'];
    run.summary.marks_seen['m1:first-play'] = { seen_ms: 1600 + 200, by: 'poll' };
    const t = markTimes(run, ctx);
    assert.match(t.reasons[0], /m1:first-play was seen \(poll at 1800 ms\) but not made through performance\.mark/);
    assert.equal(t.reasons.length, 1, 'seen 200 ms late by the 250 ms poll is within its slack');
    run.summary.marks_seen['m1:first-play'] = { seen_ms: 1600 + 400, by: 'poll' };
    assert.match(markTimes(run, ctx).reasons[1], /400 ms before the probe saw it at 2000 ms/);
  });

  test('in a download run the first-play check sends a backdated mark to the lead, and passes honest marks', async () => {
    const s = await setup('marks');
    const downloadRun = (speed, m) =>
      writeRun(s.runs, { job: 'download', sequence: 'download', speed, rep: 1, kit: s.kit, mode: 'download' }, {
        'download.json': { format: 'm1-download/1', speed, rep: 1, ttfp_s: 1.6, marks_ms: { first_interactive_frame: 900, first_play: m.summary.marks['m1:first-play'] }, bytes: { first_interactive_frame: 300000, first_play: 301000, engine_runtime: 120000, total: 305000 }, first_play_check: { ...goodWalks(), mark_ms: m.summary.marks['m1:first-play'], ready_at_mark: { walking: true, collisions: true, framing: true, lines: true, sounds: true } } },
        'probe/inputs.ndjson': m.inputs.map(({ load, ...x }) => x),
        'probe/end.ndjson': [endLine({ sequence: 'download', mode: 'download', load: 1, ...m.summary })],
      });
    downloadRun('fast', marksRun());
    downloadRun('slow', marksRun({ fp: 1100, fpMade: 1600, fpOption: 1100 }));
    await s.report();
    const ready = s.checkOf('first-play.json', 'download fast #1: ready and post');
    assert.equal(ready.result, 'pass', ready.why);
    assert.equal(s.checkOf('first-play.json', 'download fast #1: marks').result, 'pass');
    const late = s.checkOf('first-play.json', 'download slow #1: marks');
    assert.equal(late.result, 'needs-lead');
    assert.match(late.why, /the marks' times need the lead \(test_hook\.marks; DESIGN\.md gap 63\): m1:first-play's startTime is 1100 ms, 500 ms before performance\.mark was called/);
    assert.equal(s.checkOf('first-play.json', 'download slow #1: ready and post').result, 'pass');
  });
});

// ---- G9: the policy as the browser reads it, and the network --------------------------------------------------

const head = (csp, extra = '') => `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" ${extra}content="${csp}"><title>Aetherwild M1</title>`;
const page = (csp, extra = '') => `<!doctype html><html><head>${head(csp, extra)}</head><body></body></html>`;
const SPEC = "default-src 'self' blob: data:";

describe("G9's policy check, read as the browser reads the page", () => {
  const none = { build: {} };
  const wasm = { build: { csp_exceptions: ['wasm-unsafe-eval'] } };
  const inline = { build: { csp_exceptions: ['unsafe-inline'] } };

  test("default-src's three sources in any order and case, the team's named keywords, and directives that name no site pass", () => {
    const pass = [
      [page(SPEC), none],
      [page("default-src data: blob: 'self'"), none],
      [page("default-src 'SELF' BLOB: DATA:"), none],
      [page(`${SPEC} 'wasm-unsafe-eval'`), wasm],
      [page(`${SPEC}; script-src 'self' blob: data: 'wasm-unsafe-eval'`), wasm],
      [page(`${SPEC}; script-src 'self' 'unsafe-inline'`), inline],
      [page(`${SPEC}; require-trusted-types-for 'script'; trusted-types default; webrtc 'block'`), none],
      [page(`${SPEC}; base-uri 'none'; form-action 'self'; object-src 'none'; report-uri /csp`), none],
      // character references, an implied head and a head with no end tag read as the browser reads them
      [page("default-src &#x27;self&#x27; blob: data:"), none],
      [page("default-src &#039;self&#039; blob: data:"), none],
      [`<!doctype html><html>${head(SPEC)}<body></body></html>`, none],
      [`<!doctype html><html><head>${head(SPEC)}<body></body></html>`, none],
    ];
    for (const [html, team] of pass) assert.deepEqual(cspFails(html, team).fails, [], html);
  });

  test('a wider policy, an unnamed keyword, a decoy attribute, a policy the browser reads differently, and hash sources fail', () => {
    const fail = [
      [page(`${SPEC}; connect-src *`), /connect-src allows \*/],
      [page(`${SPEC}; script-src 'self' 'unsafe-eval'`, `data-content="${SPEC}" `), /script-src allows 'unsafe-eval', which the team report doesn't name/],
      [page('default-src *', `data-content="${SPEC}" `), /default-src is \*, not 'self' blob: data:/],
      // a single-quoted content attribute ends at the policy's first quote, as the browser reads it
      [`<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content='${SPEC}'><title>t</title></head><body></body></html>`, /default-src is , not/],
      // hash and nonce sources still fail (the spec names no exception for them: DESIGN.md gap 42)
      [page(`${SPEC}; script-src 'self' 'sha256-AAAA'`), /script-src allows 'sha256-AAAA'/],
      // default-src is judged as the spec's set, so a narrower one fails too (gap 42)
      [page("default-src 'self'; img-src 'self' blob: data:"), /default-src is 'self', not 'self' blob: data:/],
      [page(`${SPEC}; frame-ancestors https://other.example`), /frame-ancestors names another site: https:\/\/other\.example/],
    ];
    for (const [html, want] of fail) assert.match(cspFails(html, { build: {} }).fails.join('; '), want, html);
  });
});

describe("G9's network check: every refused connection is the build's unless it is Chrome's own", () => {
  /** A load-check run in Chrome on ORIGIN with a passing page, its network log, proxy log and console. */
  function loadCheck(s, { network = [], proxy = [] } = {}) {
    return writeRun(s.runs, { job: 'load-check', sequence: 'load-check', kit: s.kit, mode: 'check', extra: { url: `${ORIGIN}/index.html` } }, {
      'page.html': page(SPEC),
      'network.ndjson': [{ id: '1', url: `${ORIGIN}/index.html`, path: '/index.html', origin: ORIGIN, same_origin: true, type: 'Document' }, ...network],
      'proxy.ndjson': proxy,
      'console.ndjson': [],
      'probe/end.ndjson': [endLine({ sequence: 'load-check', mode: 'check' })],
    });
  }
  const refused = (target, method = 'CONNECT') => ({ t: '2026-11-05T06:00:00.000Z', method, target, allowed: false });

  test("Chrome's own background hosts pass, Chromium's plain-HTTP update request included", async () => {
    const s = await setup('g9-own');
    loadCheck(s, { proxy: [refused('update.googleapis.com:443'), refused('http://update.googleapis.com/service/update2/json?cup2key=1', 'POST'), refused('www.google.com:443')] });
    await s.report();
    const c = s.checkOf('gates/G9-network.json', 'load-check chrome: network');
    assert.equal(c.result, 'pass', c.why);
    assert.deepEqual(c.values.browser_own_denied, ['update.googleapis.com:443', 'update.googleapis.com:80', 'www.google.com:443']);
    assert.equal(s.checkOf('gates/G9-network.json', 'load-check chrome: csp').result, 'pass');
  });

  test('a refused connection to any other host fails, though no request reached the DevTools log', async () => {
    const s = await setup('g9-theirs');
    loadCheck(s, { proxy: [refused('fonts.example.com:443')] });
    await s.report();
    const c = s.checkOf('gates/G9-network.json', 'load-check chrome: network');
    assert.equal(c.result, 'fail');
    assert.match(c.why.join('; '), /1 connection\(s\) the guard proxy refused that aren't Chrome's own \(driver\/defaults\.mjs CHROME_OWN_HOSTS\), first fonts\.example\.com:443/);
  });

  test("one of Chrome's own hosts that the page asked for is the build's", async () => {
    const s = await setup('g9-asked');
    loadCheck(s, { network: [{ id: '2', url: 'https://www.google.com/x.js', path: '/x.js', origin: 'https://www.google.com', same_origin: false, type: 'Script' }], proxy: [refused('www.google.com:443')] });
    await s.report();
    const c = s.checkOf('gates/G9-network.json', 'load-check chrome: network');
    assert.equal(c.result, 'fail');
    assert.match(c.why.join('; '), /1 request\(s\) to other origins, first https:\/\/www\.google\.com\/x\.js/);
    assert.match(c.why.join('; '), /1 connection\(s\) the guard proxy refused that aren't Chrome's own .*first www\.google\.com:443/);
  });

  test("a /m1-kit/ file the build loads itself needs the lead (gap 64)", async () => {
    const s = await setup('g9-borrowed');
    loadCheck(s, { network: [{ id: '3', url: `${ORIGIN}/m1-kit/roost-core.mjs`, path: '/m1-kit/roost-core.mjs', origin: ORIGIN, same_origin: true, type: 'Script', kit_borrowed: true }] });
    await s.report();
    const c = s.checkOf('gates/G9-network.json', 'load-check chrome: harness files');
    assert.equal(c.result, 'needs-lead');
    assert.deepEqual(c.values.kit_borrowed, ['/m1-kit/roost-core.mjs']);
    assert.match(c.why, /bundle your own copy/);
    assert.equal(s.checkOf('gates/G9-network.json', 'load-check chrome: network').result, 'pass');
  });
});
