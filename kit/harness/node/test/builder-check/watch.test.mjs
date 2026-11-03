// The watcher (DESIGN.md §10.1, §10.2) with a stand-in for the check itself, so its own rules are tested
// without a browser: a request is taken only once it has settled and the machine lock is free, a request
// waits untouched while the lock is held for Safari, refusals reach the team as results, and results go
// only into real folders inside the clone. The last tests run the real command line.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { createWatcher, newCheckId, parseOptions, requestSignature } from '../../../builder-check/watch.mjs';
import { kitFile, makeClone, PORT, readResult, request, runWatcher, scratch, watchArgs, writeRequest } from './helpers.mjs';

let tmp;
let kitPath;
before(async () => {
  tmp = scratch('watch');
  kitPath = await kitFile(tmp.dir);
});
after(() => tmp.remove());

let n = 0;
function setup() {
  const s = join(tmp.dir, `w${++n}`);
  mkdirSync(s, { recursive: true });
  const { clone } = makeClone(s);
  const o = parseOptions(['--clone', clone, '--team', 'team-a', '--port', String(PORT.server), '--proxy-port', String(PORT.proxy), '--poll-ms', '100', '--out', join(s, 'out'), '--kit-data', kitPath, '--profiles', join(s, 'profiles'), '--lock', join(s, 'machine.lock')]);
  const calls = [];
  // the stand-in check: records what it was given, writes a screenshot, and passes
  const runCheck = async (c) => {
    calls.push(c);
    mkdirSync(join(c.dir, 'out'), { recursive: true });
    const png = join(c.dir, 'out', 'screenshot.png');
    writeFileSync(png, 'not really a png');
    return {
      result: { format: 'm1-builder-check-result/1', id: c.request.id, check: c.check, team: c.team, started: 's', ended: 'e', ok: true, refused: null, error: null, checks: { load: { ok: true } }, screenshots: ['screenshot.png'], harness: 'h', kit: c.kit.hook_version },
      files: { 'screenshot.png': png, 'other.png': png },
    };
  };
  const said = [];
  const w = createWatcher(o, { runCheck, say: (line) => said.push(line) });
  return { s, clone, o, w, calls, said, m1: join(clone, 'local', 'm1-check') };
}
const watchLog = (o) => readFileSync(join(o.out, 'team-a', 'watch.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));

test('a request is taken only after it has sat unchanged for one poll, then checked and answered', async () => {
  const { clone, o, w, calls, m1 } = setup();
  assert.equal(await w.poll(), 'none');
  writeRequest(clone, request({ id: 'first', setup: 'at-roost' }));
  assert.equal(await w.poll(), 'waiting');
  assert.ok(existsSync(join(m1, 'request.json')), 'not taken on the first sight');
  writeRequest(clone, request({ id: 'first', setup: 'at-roost', seconds: 11 }));
  assert.equal(await w.poll(), 'waiting', 'it changed, so it settles again');
  assert.equal(await w.poll(), 'handled');
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.deepEqual(c.request, request({ id: 'first', setup: 'at-roost', seconds: 11 }));
  assert.equal(c.team, 'team-a');
  assert.equal(c.clone, clone);
  assert.equal(c.port, PORT.server);
  assert.equal(c.proxyPort, PORT.proxy);
  assert.ok(Math.abs(c.deadline - (Date.now() + 3_600_000)) < 60_000);
  assert.equal(c.dir, join(o.out, 'team-a', c.check));
  assert.ok(existsSync(c.kitDataPath));
  assert.match(c.check, /^\d{8}T\d{6}Z-[0-9a-f]{6}$/);
  const taken = readdirSync(m1).filter((f) => f.endsWith('.taken'));
  assert.deepEqual(taken, [`request.${c.check}.taken`]);
  assert.equal(existsSync(join(m1, 'request.json')), false);
  const r = readResult(clone, 'first');
  assert.equal(r.ok, true);
  assert.deepEqual(r.cut, []);
  assert.deepEqual(readdirSync(join(m1, 'results', 'first')).sort(), ['result.json', 'screenshot.png'], 'only the screenshots the result lists are sent');
  const record = JSON.parse(readFileSync(join(c.dir, 'check.json'), 'utf8'));
  assert.deepEqual(record.written, ['screenshot.png', 'result.json']);
  assert.equal(readFileSync(join(c.dir, 'request.taken'), 'utf8'), JSON.stringify(request({ id: 'first', setup: 'at-roost', seconds: 11 })));
  assert.equal(await w.poll(), 'none');
  assert.equal(w.failures, 0);
  assert.ok(!existsSync(o.lockFile), 'the machine lock is released after the check');
});

test('while the machine lock is held for the Safari reports, a request waits untouched', async () => {
  const { clone, o, w, calls, m1, said } = setup();
  writeFileSync(o.lockFile, JSON.stringify({ holder: 'm1 safari --builds (test)', kind: 'safari', since: new Date().toISOString(), pid: process.pid, host: hostname() }) + '\n');
  writeRequest(clone, request({ id: 'waits' }));
  const before = statSync(join(m1, 'request.json'), { bigint: true });
  for (let i = 0; i < 4; i++) assert.equal(await w.poll(), 'waiting');
  const now = statSync(join(m1, 'request.json'), { bigint: true });
  assert.equal(now.ino, before.ino);
  assert.equal(now.mtimeNs, before.mtimeNs);
  assert.deepEqual(readdirSync(m1), ['request.json'], 'nothing was taken, renamed or written');
  assert.equal(calls.length, 0);
  assert.equal(said.filter((l) => /waiting, untouched, while the machine lock is held by m1 safari/.test(l)).length, 1, 'said once, not at every poll');
  assert.equal(JSON.parse(readFileSync(o.lockFile, 'utf8')).kind, 'safari', 'the lock is left as it was');
  rmSync(o.lockFile);
  assert.equal(await w.poll(), 'handled');
  assert.equal(calls.length, 1);
  assert.equal(readResult(clone, 'waits').ok, true);
});

test('a request with extra or bad fields is refused with every reason, and nothing runs', async () => {
  const { clone, w, calls } = setup();
  writeRequest(clone, { ...request({ id: 'bad-one', tier: 'ultra', build_dir: '../team-b/build', seconds: 0 }), url: 'https://example.com/', run: 'open -a Safari' });
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  assert.equal(calls.length, 0);
  const r = readResult(clone, 'bad-one');
  assert.equal(r.ok, false);
  assert.equal(r.checks, null);
  const reasons = r.refused.join('\n');
  for (const re of [/unknown keys .*"url", "run"/, /build_dir must not contain \. or \.\./, /tier must be one of top, lowest/, /seconds must be a number from 1 to 120/]) assert.match(reasons, re);
  assert.deepEqual(r.screenshots, []);
  assert.equal(w.failures, 0, 'a refused request is an answer, not a failure');
});

test('a request with no readable id gets its refusal under the check id', async () => {
  const { clone, w, m1 } = setup();
  writeRequest(clone, '{"format": "m1-builder-check/1", "id": "../../x"');
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  const dirs = readdirSync(join(m1, 'results'));
  assert.equal(dirs.length, 1);
  assert.match(dirs[0], /^\d{8}T\d{6}Z-[0-9a-f]{6}$/);
  assert.match(readResult(clone, dirs[0]).refused[0], /not valid JSON/);
});

test('a request that is a link is refused without reading what it points to', async () => {
  const { s, clone, w, calls, m1 } = setup();
  const secret = join(s, 'secret.json');
  writeFileSync(secret, JSON.stringify(request({ id: 'secret-id' })));
  symlinkSync(secret, join(m1, 'request.json'));
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  assert.equal(calls.length, 0);
  const dirs = readdirSync(join(m1, 'results'));
  assert.equal(dirs.length, 1);
  const r = readResult(clone, dirs[0]);
  assert.deepEqual(r.refused, ['the request is a symlink, not a regular file (local/m1-check/request.json)']);
  assert.ok(!existsSync(join(m1, 'results', 'secret-id')));
  assert.equal(await w.poll(), 'none', 'the link was taken aside, so it is not refused again');
});

test('a linked m1-check folder is refused once, and not again while it stays the same', async () => {
  const { s, clone, w, calls } = setup();
  const elsewhere = join(s, 'elsewhere');
  mkdirSync(elsewhere);
  writeFileSync(join(elsewhere, 'request.json'), JSON.stringify(request({ id: 'via-link' })));
  rmSync(join(clone, 'local', 'm1-check'), { recursive: true });
  symlinkSync(elsewhere, join(clone, 'local', 'm1-check'));
  assert.match(requestSignature(clone), /^odd:1:/);
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  for (let i = 0; i < 3; i++) assert.equal(await w.poll(), 'waiting');
  assert.equal(calls.length, 0);
  assert.deepEqual(readdirSync(elsewhere), ['request.json'], 'nothing was taken or written through the link');
  assert.equal(w.failures, 1, 'its refusal could not be written either, since results would go through the same link');
});

test('a results folder that is a link: the results are refused there, nothing is written outside, and the lead keeps them', async () => {
  const { s, clone, w, calls, m1, said } = setup();
  const outside = join(s, 'outside');
  mkdirSync(outside);
  symlinkSync(outside, join(m1, 'results'));
  writeRequest(clone, request({ id: 'linked-results' }));
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  assert.equal(calls.length, 1, 'the check ran');
  assert.deepEqual(readdirSync(outside), []);
  assert.ok(lstatSync(join(m1, 'results')).isSymbolicLink(), 'the link was left as it was');
  const record = JSON.parse(readFileSync(join(calls[0].dir, 'check.json'), 'utf8'));
  assert.deepEqual(record.write_refused, { why: 'symlink, not a real folder', path: 'local/m1-check/results' });
  assert.ok(existsSync(join(calls[0].dir, 'send', 'result.json')), 'the results stay in the check folder for the lead');
  assert.ok(said.some((l) => /results NOT written into the clone: symlink, not a real folder/.test(l)));
  assert.equal(w.failures, 1);
});

test('a file in the results that is a link is replaced, and what it pointed to is untouched', async () => {
  const { s, clone, w, m1 } = setup();
  const victim = join(s, 'victim.txt');
  writeFileSync(victim, 'DO NOT CHANGE');
  mkdirSync(join(m1, 'results', 'swap'), { recursive: true });
  symlinkSync(victim, join(m1, 'results', 'swap', 'result.json'));
  symlinkSync(victim, join(m1, 'results', 'swap', 'screenshot.png'));
  writeRequest(clone, request({ id: 'swap' }));
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  assert.equal(readFileSync(victim, 'utf8'), 'DO NOT CHANGE');
  assert.ok(lstatSync(join(m1, 'results', 'swap', 'result.json')).isFile());
  assert.equal(readResult(clone, 'swap').ok, true);
});

test('kit data that cannot be read gives a result with a harness error', async () => {
  const s = join(tmp.dir, 'no-kit');
  mkdirSync(s, { recursive: true });
  const { clone } = makeClone(s);
  const o = parseOptions(['--clone', clone, '--team', 'team-a', '--port', String(PORT.server), '--proxy-port', String(PORT.proxy), '--out', join(s, 'out2'), '--lock', join(s, 'lock2')]);
  const w = createWatcher(o, { runCheck: async () => assert.fail('no check without kit data'), kitForCheck: async () => { throw new Error('no kit here'); }, say: () => {} });
  writeRequest(clone, request({ id: 'no-kit' }));
  await w.poll();
  assert.equal(await w.poll(), 'handled');
  const dirs = readdirSync(join(clone, 'local', 'm1-check', 'results'));
  const r = readResult(clone, dirs[0]);
  assert.equal(r.ok, false);
  assert.equal(r.error, 'harness error: kit data: no kit here');
  assert.equal(w.failures, 1);
});

test('the options: defaults, and wrong usage', () => {
  const o = parseOptions(['--clone', tmp.dir, '--team', 'team-a', '--port', '9450', '--proxy-port', '9451']);
  assert.equal(o.pollMs, 2000);
  assert.equal(o.checkMs, 3_600_000);
  assert.equal(o.pageMs, 900_000);
  assert.equal(o.minFreeBytes, 5e9);
  assert.equal(o.once, false);
  assert.equal(o.keepCopies, false);
  assert.match(o.out, /builder-check$/);
  assert.equal(parseOptions(['--clone', tmp.dir, '--team', 'b', '--port', '1', '--proxy-port', '2', '--min-free-gb', '0']).minFreeBytes, 0);
  for (const bad of [
    ['--team', 'team-a', '--port', '9450', '--proxy-port', '9451'],
    ['--clone', tmp.dir, '--team', '../team-b', '--port', '9450', '--proxy-port', '9451'],
    ['--clone', tmp.dir, '--team', 'team-a', '--port', '9450', '--proxy-port', '9450'],
    ['--clone', tmp.dir, '--team', 'team-a', '--port', '9450'],
    ['--clone', tmp.dir, '--team', 'team-a', '--port', '9450', '--proxy-port', '9451', '--poll-ms', '10'],
    ['--clone', tmp.dir, '--team', 'team-a', '--port', '9450', '--proxy-port', '9451', '--min-free-gb', '-1'],
    ['--clone', tmp.dir, '--team', 'team-a', '--port', '9450', '--proxy-port', '9451', '--surprise'],
  ]) assert.throws(() => parseOptions(bad), { name: 'UsageError' }, bad.join(' '));
  assert.match(newCheckId(new Date('2026-11-03T07:56:17.123Z')), /^20261103T075617Z-[0-9a-f]{6}$/);
});

test('the command line: wrong usage exits 2, a missing certificate 1, and --once stops after one answer', async () => {
  const s = join(tmp.dir, 'cli');
  mkdirSync(s, { recursive: true });
  const { clone } = makeClone(s);
  const usage = await runWatcher(['--clone', clone, '--team', 'team-a', '--port', '9450'], { timeout_ms: 30_000 });
  assert.equal(usage.code, 2);
  assert.match(usage.stderr, /usage: node kit\/harness\/builder-check\/watch\.mjs/);
  const noClone = await runWatcher(['--clone', join(s, 'nope'), '--team', 'team-a', '--port', '9450', '--proxy-port', '9451'], { timeout_ms: 30_000 });
  assert.equal(noClone.code, 2);
  mkdirSync(join(s, 'no-certs'));
  const noCerts = await runWatcher(['--clone', clone, '--team', 'team-a', '--port', '9450', '--proxy-port', '9451', '--certs', join(s, 'no-certs')], { timeout_ms: 30_000 });
  assert.equal(noCerts.code, 1);
  assert.match(noCerts.stderr, /certificate .* is missing/);
  writeRequest(clone, { ...request({ id: 'cli-refused' }), extra: true });
  const once = await runWatcher(watchArgs(s, clone, kitPath), { timeout_ms: 60_000 });
  assert.equal(once.code, 0, once.stderr);
  assert.match(once.stdout, /request cli-refused refused: unknown keys/);
  assert.match(once.stdout, /stopped \(1 handled\)/);
  assert.match(readResult(clone, 'cli-refused').refused[0], /unknown keys/);
  assert.equal(existsSync(join(s, 'profiles')) ? readdirSync(join(s, 'profiles')).length : 0, 0, 'no browser was started for a refused request');
  assert.ok(!existsSync(join(s, 'machine.lock')));
});
