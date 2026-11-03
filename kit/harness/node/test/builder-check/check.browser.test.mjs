// Real builder checks (DESIGN.md §10, §14): the watcher's command line, as the lead runs it, against copies
// of the mock build in stand-in team clones, with headless Google Chrome on the real GPU and a fresh profile.
// Hostile cases: links inside the build that lead out of it, and a page that reaches for other origins.
// Ports 9450 and 9451 (M1_TEST_PORT_BC); every scratch folder is under H/scratch/builder-check-tests/.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pngSize } from '../../driver/capture.mjs';
import { kitFile, makeClone, MOCK_DIST, PORT, readResult, request, runWatcher, scratch, watchArgs, writeRequest } from './helpers.mjs';

let tmp;
let kitPath;
before(async () => {
  tmp = scratch('check');
  kitPath = await kitFile(tmp.dir);
});
after(() => tmp.remove());

const CHECK_ID = /^\d{8}T\d{6}Z-[0-9a-f]{6}$/;
const counted = (list) => list.filter((e) => !e.browser_own);

function checkDirs(s) {
  return readdirSync(join(s, 'out', 'team-a')).filter((d) => CHECK_ID.test(d)).map((d) => join(s, 'out', 'team-a', d));
}

test('a real check of the mock build: the fixed checks, a setup and a route; links in the build are left out', async () => {
  const s = join(tmp.dir, 'real');
  mkdirSync(s, { recursive: true });
  const { clone, buildDir } = makeClone(s);
  writeFileSync(join(s, 'outside-secret.txt'), 'SECRET OUTSIDE THE BUILD');
  symlinkSync(join(s, 'outside-secret.txt'), join(buildDir, 'secret.txt'));
  symlinkSync('../..', join(buildDir, 'up'));
  writeRequest(clone, request({ id: 'real-1', setup: 'at-roost', route: 'R7-playthrough', seconds: 5 }));

  const run = await runWatcher(watchArgs(s, clone, kitPath, ['--keep-copies']), { timeout_ms: 600_000 });
  assert.equal(run.code, 0, `${run.stdout}\n${run.stderr}`);
  const r = readResult(clone, 'real-1');
  assert.ok(r, run.stdout);
  assert.equal(r.ok, true, JSON.stringify(r, null, 1));
  assert.equal(r.format, 'm1-builder-check-result/1');
  assert.equal(r.team, 'team-a');
  assert.equal(r.test, true, 'placeholder kit data makes this a test check');
  const c = r.checks;
  assert.equal(c.load.ok, true);
  assert.equal(c.load.status, 200);
  assert.ok(c.load.hook_ms >= 0);
  assert.equal(c.marks.ok, true);
  assert.ok(c.marks.first_interactive_frame_ms > 0 && c.marks.first_play_ms >= c.marks.first_interactive_frame_ms);
  assert.equal(c.hook.ok, true, JSON.stringify(c.hook));
  assert.deepEqual([c.hook.missing, c.hook.wrong_type], [[], []]);
  assert.ok(c.frames.n > 100 && c.frames.p50 > 0, JSON.stringify(c.frames));
  assert.deepEqual(c.setup, { name: 'at-roost', ok: true, screenshot: 'setup.png' });
  assert.equal(c.route.id, 'R7-playthrough');
  assert.equal(c.route.mode, 'check');
  assert.equal(c.route.ok, true, JSON.stringify(c.route));
  assert.equal(c.route.ended, 'seconds');
  assert.ok(c.route.events_total > 0);
  assert.deepEqual(c.other_origins, []);
  assert.deepEqual(counted(c.console_errors), []);
  assert.deepEqual(counted(c.failed_requests), []);
  assert.ok(['webgpu', 'webgl2'].includes(r.graphics_path), r.graphics_path);
  assert.match(r.browser.version, /^\d+\./);

  // the screenshots: 1600 x 900 CDP PNGs, sent beside result.json
  const out = join(clone, 'local', 'm1-check', 'results', 'real-1');
  assert.deepEqual(r.screenshots, ['screenshot.png', 'setup.png']);
  assert.deepEqual(readdirSync(out).sort(), ['result.json', 'screenshot.png', 'setup.png']);
  for (const f of r.screenshots) assert.deepEqual(pngSize(readFileSync(join(out, f))), [1600, 900], f);

  // the links were left out of the copy and named; nothing outside the build was served or read
  assert.deepEqual(Object.fromEntries(r.intake.refused.map((x) => [x.path, x.why])), { 'secret.txt': 'a symlink', up: 'a symlink' });
  assert.ok(!JSON.stringify(r).includes('SECRET'));
  const [dir] = checkDirs(s);
  assert.ok(existsSync(join(dir, 'staged', 'files', 'index.html')), '--keep-copies keeps the copy');
  assert.equal(existsSync(join(dir, 'staged', 'files', 'secret.txt')), false);
  assert.equal(existsSync(join(dir, 'staged', 'files', 'up')), false);

  // the request was taken aside under the check id, and the browser's profile is gone
  const m1 = join(clone, 'local', 'm1-check');
  assert.deepEqual(readdirSync(m1).filter((f) => f.startsWith('request.')), [`request.${dir.split('/').pop()}.taken`]);
  assert.deepEqual(readdirSync(join(s, 'profiles')), []);
  assert.ok(!existsSync(join(s, 'machine.lock')));
});

test('a page that reaches for other origins fails the check, and the guard proxy refuses every connection', async () => {
  const s = join(tmp.dir, 'outside');
  mkdirSync(s, { recursive: true });
  // the mock's csp-wide copy allows connect-src *, so nothing but the guard proxy stands in the way
  const { clone, buildDir } = makeClone(s, { from: join(MOCK_DIST, 'csp-wide') });
  writeFileSync(join(buildDir, 'outside.js'), [
    '// TEST FIXTURE: reaches for other origins; the builder check must catch each one.',
    `for (const url of ['https://outside.invalid/m1-test.json', 'https://127.0.0.1:${PORT.server}/index.html']) {`,
    "  fetch(url, { mode: 'no-cors', cache: 'no-store' }).catch(() => {});",
    '}',
    "try { new WebSocket('wss://outside.invalid/m1-test'); } catch (e) { /* refused */ }",
    '',
  ].join('\n'));
  const html = readFileSync(join(buildDir, 'index.html'), 'utf8');
  assert.ok(html.includes('</body>'));
  writeFileSync(join(buildDir, 'index.html'), html.replace('</body>', '  <script src="outside.js"></script>\n  </body>'));
  writeRequest(clone, request({ id: 'reach-out' }));

  const run = await runWatcher(watchArgs(s, clone, kitPath), { timeout_ms: 600_000 });
  assert.equal(run.code, 0, `${run.stdout}\n${run.stderr}`);
  const r = readResult(clone, 'reach-out');
  assert.equal(r.ok, false);
  const c = r.checks;
  assert.equal(c.load.ok, true, 'the fixed checks still ran');
  assert.equal(c.hook.ok, true);
  const origins = Object.fromEntries(c.other_origins.map((o) => [o.origin, o]));
  for (const o of ['https://outside.invalid', `https://127.0.0.1:${PORT.server}`, 'wss://outside.invalid']) {
    assert.ok(origins[o], `${o} in ${JSON.stringify(c.other_origins)}`);
    assert.equal(origins[o].reached, false, o);
  }
  const blocked = r.proxy_blocked.map((b) => b.target);
  assert.ok(blocked.includes('outside.invalid:443'), JSON.stringify(blocked));
  assert.ok(blocked.includes(`127.0.0.1:${PORT.server}`), JSON.stringify(blocked));
  assert.ok(counted(c.failed_requests).some((f) => f.url.startsWith('https://outside.invalid/')));
  assert.deepEqual(readdirSync(join(s, 'profiles')), []);
});

test('a page the build does not have fails the load check with its HTTP status', async () => {
  const s = join(tmp.dir, 'no-page');
  mkdirSync(s, { recursive: true });
  const { clone } = makeClone(s);
  writeRequest(clone, request({ id: 'no-page', page: 'missing.html' }));
  const run = await runWatcher(watchArgs(s, clone, kitPath), { timeout_ms: 300_000 });
  assert.equal(run.code, 0, `${run.stdout}\n${run.stderr}`);
  const r = readResult(clone, 'no-page');
  assert.equal(r.ok, false);
  assert.equal(r.checks.load.ok, false);
  assert.equal(r.checks.load.status, 404);
  assert.equal(r.checks.load.why, 'the page answered HTTP 404');
  assert.equal(r.checks.marks.ok, false);
  assert.equal(r.checks.hook.ok, false);
});
