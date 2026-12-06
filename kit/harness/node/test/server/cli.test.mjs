// The server unit's commands through bin/m1.mjs (DESIGN.md §12): exit codes 0 done, 1 error, 2 wrong
// usage; m1 kit-data and its --check, m1 certs, m1 intake, and m1 serve run until stopped.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { copyFileSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defaults, NODE_DIR, REPO_DIR } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { kitDataText } from '../../kitdata/cli.mjs';
import { h2request, PORT, readNdjson, scratch, waitFor, wordy, writeTree } from './helpers.mjs';

const M1 = join(NODE_DIR, 'bin', 'm1.mjs');
let tmp;
before(() => (tmp = scratch('cli')));
after(() => tmp.remove());

function m1(args, { cwd = REPO_DIR } = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [M1, ...args], { cwd, timeout: 120_000 }, (err, stdout, stderr) => {
      resolve({ code: err ? err.code : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

test('help, no command, an unknown command and a command with a flag missing', async () => {
  const h = await m1(['help']);
  assert.equal(h.code, 0);
  // every unit is built now (2026-11-03): help lists every command of §12, and none is "not built yet"
  for (const c of ['kit-data', 'certs', 'intake', 'serve', 'run', 'rotate', 'safari', 'gpu-method', 'analyze', 'golden-job', 'report', 'letters', 'verdict', 'answer']) {
    assert.match(h.stdout, new RegExp(`m1 ${c}\\b`));
  }
  assert.doesNotMatch(h.stdout, /not built yet/);
  assert.equal((await m1([])).code, 2);
  const u = await m1(['nope']);
  assert.equal(u.code, 2);
  assert.match(u.stderr, /no command "nope"/);
  const p = await m1(['run', 'warm']);
  assert.equal(p.code, 2);
  assert.match(p.stderr, /m1 run: --build is required/);
});

test('m1 kit-data --check passes on the repo, and fails on a pattern that no longer matches', async () => {
  const ok = await m1(['kit-data', '--check']);
  assert.equal(ok.code, 0, ok.stderr);
  assert.match(ok.stdout, /kit-data --check: no failures/);
  assert.match(ok.stdout, /PLACEHOLDER/);
  const yaml = readFileSync(defaults().yaml, 'utf8').replace('Chime 1 starts 0.5 seconds after', 'Chime 1 begins 0.5 seconds after');
  writeFileSync(join(tmp.dir, 'm1-roost.yaml'), yaml);
  // the scoring sheet is read from beside the YAML, as kit/m1-scoring.yaml is beside kit/m1-roost.yaml
  copyFileSync(join(dirname(defaults().yaml), 'm1-scoring.yaml'), join(tmp.dir, 'm1-scoring.yaml'));
  const bad = await m1(['kit-data', '--check', '--yaml', join(tmp.dir, 'm1-roost.yaml')]);
  assert.equal(bad.code, 1);
  assert.match(bad.stderr, /error: audio\.counting_chimes\.timing\.what: .*matches 0 times/);
  assert.doesNotMatch(bad.stderr, /m1-scoring\.yaml/);
  assert.match(bad.stderr, /the check fails/);
  assert.equal((await m1(['kit-data', '--check', '--bogus'])).code, 2);
  const strict = await m1(['kit-data', '--check', '--no-placeholder']);
  assert.equal(strict.code, 1);
});

test('m1 kit-data --out writes the kit data', async () => {
  const out = join(tmp.dir, 'kit-data.json');
  const r = await m1(['kit-data', '--out', out]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /wrote .*kit-data\.json \(\d+ bytes, sha256 [0-9a-f]{64}\)/);
  assert.equal(readFileSync(out, 'utf8'), kitDataText((await generateKitData()).data));
});

test('m1 certs makes the certificate in H/certs, with the key readable only by its owner', async () => {
  const r = await m1(['certs']);
  assert.equal(r.code, 0, r.stderr);
  const d = defaults();
  assert.match(r.stdout, new RegExp(`certificate: ${d.certDir}/localhost\\.pem`));
  assert.equal(statSync(join(d.certDir, 'localhost-key.pem')).mode & 0o777, 0o600);
  assert.equal(statSync(d.certDir).mode & 0o777, 0o700);
});

test('m1 intake: wrong usage, a refusal and a build taken in', async () => {
  assert.equal((await m1(['intake'])).code, 2);
  writeTree(join(tmp.dir, 'bad'), { 'index.html': 'x', 'm1-kit/x.js': 'x' });
  const refused = await m1(['intake', '--root', tmp.dir, '--rel', 'bad', '--dest', join(tmp.dir, 'bad-staged')]);
  assert.equal(refused.code, 1);
  assert.match(refused.stderr, /intake refused: the build has a top-level m1-kit/);
  writeTree(join(tmp.dir, 'game'), { 'index.html': wordy(20_000), 'app.js': wordy(50_000) });
  const r = await m1(['intake', '--root', tmp.dir, '--rel', 'game', '--dest', join(tmp.dir, 'staged')]);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /took in 2 files from .*: \d+ bytes on disk, \d+ served \(2 with a smaller Brotli form\)/);
});

test('m1 serve runs the build origin, the tabs and the proxy until it is stopped', async () => {
  assert.equal((await m1(['serve'])).code, 2);
  const kd = join(tmp.dir, 'serve-kit-data.json');
  writeFileSync(kd, kitDataText((await generateKitData()).data));
  const staged = join(tmp.dir, 'serve-staged');
  writeTree(join(tmp.dir, 'serve-game'), { 'index.html': wordy(5000) });
  assert.equal((await m1(['intake', '--root', tmp.dir, '--rel', 'serve-game', '--dest', staged])).code, 0);
  const logs = join(tmp.dir, 'serve-logs');
  const runs = join(tmp.dir, 'runs');
  const child = spawn(process.execPath, [
    M1, 'serve', '--staged', staged, '--port', String(PORT.build), '--name', 'C', '--tabs-port', String(PORT.tabs),
    '--proxy-port', String(PORT.proxy), '--kit-data', kd, '--logs', logs, '--run', 'cli-run', '--runs', runs,
  ], { cwd: REPO_DIR, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  child.stdout.on('data', (d) => (out += d));
  child.stderr.on('data', (d) => (out += d));
  const exited = new Promise((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  try {
    await waitFor(() => out.includes('serving; Ctrl-C stops it'), { ms: 20_000, what: 'm1 serve to start' });
    assert.match(out, new RegExp(`build C: https://localhost:${PORT.build}/ \\(1 files from `));
    assert.match(out, new RegExp(`tabs: +https://127\\.0\\.0\\.1:${PORT.tabs}/article\\.html`));
    assert.match(out, new RegExp(`proxy: +http://127\\.0\\.0\\.1:${PORT.proxy} \\(allows localhost:${PORT.build}, 127\\.0\\.0\\.1:${PORT.tabs}\\)`));
    const page = await h2request(`https://localhost:${PORT.build}`, '/', { headers: { 'accept-encoding': 'br' } });
    assert.equal(page.status, 200);
    assert.equal(page.headers['content-encoding'], 'br');
    const tab = await h2request(`https://127.0.0.1:${PORT.tabs}`, '/gallery.html');
    assert.equal(tab.status, 200);
    const posted = await h2request(`https://localhost:${PORT.build}`, '/m1-kit/api/post?run=cli-run&load=1&stream=env&seq=0', {
      method: 'POST',
      headers: { 'content-encoding': 'gzip' },
      body: gzipSync('{"ua":"cli test"}\n'),
    });
    assert.equal(posted.status, 200);
    assert.deepEqual(readNdjson(join(runs, 'C', 'cli-run', 'probe', 'env.ndjson')), [{ ua: 'cli test' }]);
  } finally {
    child.kill('SIGINT');
  }
  assert.deepEqual(await exited, { code: 0, signal: null });
  assert.match(out, /stopping/);
  const server = readNdjson(join(logs, 'server.ndjson'));
  assert.ok(server.some((l) => l.path === '/' && l.proto === 'h2' && l.enc === 'br'));
  assert.ok(readNdjson(join(logs, 'tabs.ndjson')).some((l) => l.path === '/gallery.html'));
  assert.ok(readNdjson(join(logs, 'proxy.ndjson')).some((l) => l.kind === 'start'));
});
