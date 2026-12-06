// The build server (DESIGN.md §6.1 to §6.3), over HTTP/2 with the mkcert certificate, serving a build taken
// in by m1 intake: the header set on every kind of answer, the Brotli choice, ranges, the /m1-kit/ routes,
// the posts (404, 400, 409, 413, 415, repeats, loads, gzip), restarts mid-run and the request log.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { brotliDecompressSync, gzipSync } from 'node:zlib';
import { defaults, fromRepo } from '../../lib/paths.mjs';
import { byteBudget, MAX_POST_BYTES, POST_GAP_MS, POST_INFLIGHT_BYTES, POSTS_INDEX, startBuildServer, STREAMS, streamFile } from '../../server/build-server.mjs';
import { MAX_STREAMS } from '../../server/serve-common.mjs';
import { CONTENT_TYPES, OCTET } from '../../server/headers.mjs';
import { intake } from '../../server/intake.mjs';
import { ALWAYS_HEADERS, ensureCerts, h1request, h2request, noise, PORT, readNdjson, scratch, tlsTrust, waitFor, wordy, writeKitData, writeTree } from './helpers.mjs';
import http2 from 'node:http2';

const APP = wordy(200_000);
const NOISE = noise(50_000);
const INDEX = '<!doctype html><title>test build</title>\n' + '<p>a test build for the server tests</p>\n'.repeat(40);

let tmp;
let server;
let origin;
let kit;
const heard = [];

function always(h, type) {
  for (const [k, v] of Object.entries(ALWAYS_HEADERS)) assert.equal(h[k], v, `${k} on this answer`);
  for (const k of Object.keys(h)) assert.ok(!k.startsWith('content-security-policy'), `no CSP header (${k})`);
  if (type) assert.equal(h['content-type'], type);
}

async function start(extra = {}) {
  const s = await startBuildServer({
    name: 'T',
    staged: join(tmp.dir, 'staged'),
    port: PORT.build,
    kitDataPath: kit.path,
    probePath: join(tmp.dir, 'probe.js'),
    log: join(tmp.dir, 'server.ndjson'),
    ...extra,
  });
  s.onPost((...a) => heard.push(a));
  return s;
}

before(async () => {
  tmp = scratch('build-server');
  await ensureCerts();
  const typed = {};
  for (const ext of Object.keys(CONTENT_TYPES)) typed[`types/x.${ext}`] = `x.${ext}\n`;
  writeTree(join(tmp.dir, 'src', 'game'), {
    'index.html': INDEX,
    'app.js': APP,
    'data.bin': NOISE,
    'empty.txt': '',
    'odd.xyz': 'odd\n',
    'sub/index.html': '<!doctype html><p>the sub folder</p>\n',
    'a b/c%d.txt': 'a name that needs escaping\n',
    ...typed,
  });
  await intake({ src: join(tmp.dir, 'src', 'game'), dest: join(tmp.dir, 'staged') });
  kit = await writeKitData(tmp.dir);
  writeFileSync(join(tmp.dir, 'probe.js'), '/* a stand-in for kit/harness/probe.js */\n');
  server = await start();
  origin = server.origin;
});

after(async () => {
  await server?.close();
  tmp?.remove();
});

describe('serving the build', () => {
  test('the origin is https://localhost:<port>, over HTTP/2, on loopback only', async () => {
    assert.equal(origin, `https://localhost:${PORT.build}`);
    for (const h of server.hosts) assert.ok(h === '127.0.0.1' || h === '::1', h);
    const r = await h2request(origin, '/');
    assert.equal(r.alpn, 'h2');
    assert.equal(r.status, 200);
  });

  test('/ is /index.html, and a folder is its index.html', async () => {
    const r = await h2request(origin, '/');
    always(r.headers, 'text/html; charset=utf-8');
    const s = await h2request(origin, '/sub/');
    assert.equal(s.body.toString(), '<!doctype html><p>the sub folder</p>\n');
  });

  test('a stored .br is sent when the request accepts br and has no Range', async () => {
    const r = await h2request(origin, '/app.js', { headers: { 'accept-encoding': 'gzip, deflate, br, zstd' } });
    always(r.headers, 'text/javascript; charset=utf-8');
    assert.equal(r.headers['content-encoding'], 'br');
    assert.equal(Number(r.headers['content-length']), r.body.length);
    assert.ok(r.body.length < APP.length / 4, `${r.body.length} bytes`);
    assert.equal(brotliDecompressSync(r.body).toString(), APP);
    assert.equal(r.headers['accept-ranges'], undefined);
  });

  test('identity, with accept-ranges, when br is not accepted', async () => {
    const r = await h2request(origin, '/app.js', { headers: { 'accept-encoding': 'gzip, deflate' } });
    always(r.headers);
    assert.equal(r.headers['content-encoding'], undefined);
    assert.equal(r.headers['accept-ranges'], 'bytes');
    assert.equal(r.body.toString(), APP);
  });

  test('identity for a file whose Brotli form was not smaller', async () => {
    const r = await h2request(origin, '/data.bin', { headers: { 'accept-encoding': 'br' } });
    always(r.headers, 'application/octet-stream');
    assert.equal(r.headers['content-encoding'], undefined);
    assert.deepEqual(r.body, NOISE);
    const e = await h2request(origin, '/empty.txt', { headers: { 'accept-encoding': 'br' } });
    assert.equal(e.status, 200);
    assert.equal(e.headers['content-encoding'], undefined);
    assert.equal(e.body.length, 0);
  });

  test('a single range gets 206 as identity, even when br is accepted', async () => {
    const r = await h2request(origin, '/app.js', { headers: { 'accept-encoding': 'br', range: 'bytes=10-29' } });
    always(r.headers);
    assert.equal(r.status, 206);
    assert.equal(r.headers['content-encoding'], undefined);
    assert.equal(r.headers['content-range'], `bytes 10-29/${APP.length}`);
    assert.equal(r.body.toString(), APP.slice(10, 30));
    const s = await h2request(origin, '/data.bin', { headers: { range: 'bytes=-5' } });
    assert.equal(s.status, 206);
    assert.deepEqual(s.body, NOISE.subarray(NOISE.length - 5));
  });

  test('416 past the end; several ranges or an If-Range get the whole file', async () => {
    const r = await h2request(origin, '/data.bin', { headers: { range: `bytes=${NOISE.length}-` } });
    always(r.headers);
    assert.equal(r.status, 416);
    assert.equal(r.headers['content-range'], `bytes */${NOISE.length}`);
    const m = await h2request(origin, '/data.bin', { headers: { range: 'bytes=0-1,5-6' } });
    assert.equal(m.status, 200);
    assert.equal(m.body.length, NOISE.length);
    const i = await h2request(origin, '/data.bin', { headers: { range: 'bytes=0-1', 'if-range': '"x"' } });
    assert.equal(i.status, 200);
  });

  test('HEAD sends the headers and no body', async () => {
    const r = await h2request(origin, '/app.js', { method: 'HEAD', headers: { 'accept-encoding': 'br' } });
    always(r.headers);
    assert.equal(r.headers['content-encoding'], 'br');
    assert.equal(r.body.length, 0);
  });

  test('a content type for every extension, and octet-stream for others', async () => {
    for (const [ext, type] of Object.entries(CONTENT_TYPES)) {
      const r = await h2request(origin, `/types/x.${ext}`);
      assert.equal(r.headers['content-type'], type, ext);
    }
    assert.equal((await h2request(origin, '/odd.xyz')).headers['content-type'], OCTET);
  });

  test('an escaped name is found; a path that could mean two things is refused', async () => {
    assert.equal((await h2request(origin, '/a%20b/c%25d.txt')).status, 200);
    for (const p of ['/%2e%2e%2fintake.json', '/sub%2findex.html', '/a%5cb', '/%00']) {
      const r = await h2request(origin, p);
      assert.equal(r.status, 400, p);
      always(r.headers);
    }
    // The URL parser itself takes "%2e%2e" as "..", so this one asks for /intake.json, which isn't served.
    assert.equal((await h2request(origin, '/sub/%2e%2e/%2e%2e/intake.json')).status, 404);
  });

  test('only the files the intake listed: not intake.json, not the Brotli files', async () => {
    for (const p of ['/intake.json', '/files/index.html', '/app.js.br', '/br/app.js.br', '/nope.html']) {
      const r = await h2request(origin, p);
      assert.equal(r.status, 404, p);
      always(r.headers, 'text/plain; charset=utf-8');
    }
  });

  test('405 for other methods; 403 for a service worker script', async () => {
    const r = await h2request(origin, '/index.html', { method: 'POST', body: 'x' });
    assert.equal(r.status, 405);
    always(r.headers);
    const sw = await h2request(origin, '/app.js', { headers: { 'service-worker': 'script' } });
    assert.equal(sw.status, 403);
    always(sw.headers);
  });

  test('HTTP/1.1 for tools, with the same headers', async () => {
    const r = await h1request(origin, '/app.js', { headers: { 'accept-encoding': 'br' } });
    assert.equal(r.httpVersion, '1.1');
    assert.equal(r.status, 200);
    always(r.headers);
    assert.equal(r.headers['content-encoding'], 'br');
  });
});

describe('the harness paths under /m1-kit/', () => {
  test('probe.js, kit-data.json, roost-core.mjs and the route files', async () => {
    const p = await h2request(origin, '/m1-kit/probe.js');
    always(p.headers, 'text/javascript; charset=utf-8');
    assert.equal(p.body.toString(), '/* a stand-in for kit/harness/probe.js */\n');
    const k = await h2request(origin, '/m1-kit/kit-data.json', { headers: { 'accept-encoding': 'br' } });
    always(k.headers, 'application/json');
    assert.equal(k.headers['content-encoding'], 'br');
    assert.deepEqual(JSON.parse(brotliDecompressSync(k.body)), kit.data);
    const rc = await h2request(origin, '/m1-kit/roost-core.mjs');
    assert.equal(rc.status, 200);
    assert.equal(rc.headers['content-type'], 'text/javascript; charset=utf-8');
    assert.deepEqual(rc.body, readFileSync(join(defaults().roostCore, 'roost-core.mjs')));
    assert.ok(Object.keys(kit.data.route_files).length > 0);
    for (const [id, rel] of Object.entries(kit.data.route_files)) {
      const r = await h2request(origin, `/m1-kit/routes/${id}.json`);
      assert.equal(r.status, 200, id);
      always(r.headers, 'application/json');
      assert.deepEqual(r.body, readFileSync(fromRepo(rel)), id);
    }
  });

  test('a file kit data names that does not exist yet is a 404, and listed as missing', async () => {
    const missing = server.kitMissing.map((m) => m.path);
    const there = existsSync(fromRepo(kit.data.bot_file));
    assert.equal(missing.includes('/m1-kit/bot.json'), !there);
    assert.equal((await h2request(origin, '/m1-kit/bot.json')).status, there ? 200 : 404);
  });

  test('any other /m1-kit/ path is a 404, and /m1-kit/ is never the build', async () => {
    for (const p of ['/m1-kit', '/m1-kit/', '/m1-kit/nope', '/m1-kit/pages/article.html', '/m1-kit/routes/nope.json', '/m1-kit/api/nope']) {
      const r = await h2request(origin, p);
      assert.equal(r.status, 404, p);
      always(r.headers);
    }
  });

  test('the golden job: every golden case without answers, or the job set for the run', async () => {
    const r = await h2request(origin, '/m1-kit/golden-job');
    always(r.headers, 'application/json');
    const job = JSON.parse(r.body);
    const files = readdirSync(join(defaults().roostCore, 'golden')).filter((n) => n.endsWith('.json'));
    assert.equal(job.format, 'm1-golden-job/1');
    assert.equal(job.cases.length, files.length);
    for (const c of job.cases) {
      assert.deepEqual(Object.keys(c).sort(), ['create', 'name', 'steps']);
      for (const s of c.steps) assert.deepEqual(Object.keys(s).sort(), ['args', 'call']);
    }
    const mine = { format: 'm1-golden-job/1', id: 'one', cases: [job.cases[0]] };
    server.setGoldenJob('run-golden', mine);
    assert.deepEqual(JSON.parse((await h2request(origin, '/m1-kit/golden-job?run=run-golden')).body), mine);
    assert.deepEqual(JSON.parse((await h2request(origin, '/m1-kit/golden-job?run=other')).body), job);
    assert.throws(() => server.setGoldenJob('run-golden', { cases: [] }), TypeError);
  });
});

function post(q, lines, { enc = 'identity', headers = {}, raw = null } = {}) {
  const text = raw ?? lines.map((l) => JSON.stringify(l)).join('\n') + '\n';
  const body = enc === 'gzip' ? gzipSync(text) : Buffer.from(text);
  const h = { 'content-type': 'application/x-ndjson', ...headers };
  if (enc !== 'identity') h['content-encoding'] = enc;
  return h2request(origin, `/m1-kit/api/post?${new URLSearchParams(q)}`, { method: 'POST', headers: h, body });
}

describe('posts', () => {
  let runDir;
  const probe = (f) => join(runDir, 'probe', f);
  before(() => {
    runDir = join(tmp.dir, 'runs', 'T', 'run-1');
    const r = server.registerRun({ id: 'run-1', dir: runDir });
    assert.deepEqual(r.next, {});
  });

  test('a post for a run that is not registered gets 404', async () => {
    const r = await post({ run: 'nobody', load: 1, stream: 'env', seq: 0 }, [{ a: 1 }]);
    assert.equal(r.status, 404);
    always(r.headers);
  });

  test('an unknown stream (captions too, gone with kit 1.0.0), or a bad run, load or seq, gets 400', async () => {
    for (const q of [
      { run: 'run-1', load: 1, stream: 'nope', seq: 0 },
      { run: 'run-1', load: 1, stream: 'captions', seq: 0 },
      { run: 'run-1', load: 1, seq: 0 },
      { run: '../x', load: 1, stream: 'env', seq: 0 },
      { run: 'run-1', load: 0, stream: 'env', seq: 0 },
      { run: 'run-1', load: 1, stream: 'env', seq: -1 },
      { run: 'run-1', load: 1, stream: 'env' },
    ]) {
      const r = await post(q, [{ a: 1 }]);
      assert.equal(r.status, 400, JSON.stringify(q));
      always(r.headers);
    }
  });

  test('the first post is saved in <stream>.ndjson, and posts.ndjson indexes it', async () => {
    const r = await post({ run: 'run-1', load: 1, stream: 'env', seq: 0 }, [{ ua: 'test', load: 1 }]);
    assert.equal(r.status, 200);
    always(r.headers, 'application/json');
    assert.deepEqual(JSON.parse(r.body), { ok: true, load: 1, seq: 0, lines: 1 });
    assert.deepEqual(readNdjson(probe('env.ndjson')), [{ ua: 'test', load: 1 }]);
    const idx = readNdjson(probe(POSTS_INDEX));
    assert.equal(idx.length, 1);
    assert.equal(idx[0].stream, 'env');
    assert.equal(idx[0].seq, 0);
    assert.equal(idx[0].load, 1);
    assert.deepEqual(heard.at(-1), ['run-1', 'env', [{ ua: 'test', load: 1 }], { load: 1, seq: 0 }]);
  });

  test('a retry of the last post gets 200 and is not saved twice; other lines under that seq get 409', async () => {
    const r = await post({ run: 'run-1', load: 1, stream: 'env', seq: 0 }, [{ ua: 'test', load: 1 }]);
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.body).repeat, true);
    assert.equal(readNdjson(probe('env.ndjson')).length, 1);
    const g = await post({ run: 'run-1', load: 1, stream: 'env', seq: 0 }, [{ ua: 'test', load: 1 }], { enc: 'gzip' });
    assert.equal(g.status, 200, 'the same lines gzip-compressed are the same post');
    const d = await post({ run: 'run-1', load: 1, stream: 'env', seq: 0 }, [{ ua: 'other' }]);
    assert.equal(d.status, 409);
    always(d.headers);
  });

  test('a wrong seq gets 409 and says which is next', async () => {
    for (const seq of [2, 5]) {
      const r = await post({ run: 'run-1', load: 1, stream: 'frames', seq }, [[1, 2, 3]]);
      assert.equal(r.status, 409);
      assert.equal(JSON.parse(r.body).expected, 1);
    }
  });

  test('a gzip body is saved as its lines', async () => {
    const lines = Array.from({ length: 500 }, (_, i) => [i, i * 16.7, i * 16.7 + 1]);
    const r = await post({ run: 'run-1', load: 1, stream: 'frames', seq: 1 }, lines, { enc: 'gzip' });
    assert.equal(r.status, 200);
    assert.deepEqual(readNdjson(probe('frames.ndjson')), lines);
    assert.equal(readNdjson(probe(POSTS_INDEX)).at(-1).enc, 'gzip');
  });

  test('a later load of the page goes to <stream>.load<k>.ndjson, with seq from 0', async () => {
    const r = await post({ run: 'run-1', load: 2, stream: 'env', seq: 0 }, [{ load: 2 }]);
    assert.equal(r.status, 200);
    assert.equal(streamFile('env', 2), 'env.load2.ndjson');
    assert.deepEqual(readNdjson(probe('env.load2.ndjson')), [{ load: 2 }]);
    assert.equal((await post({ run: 'run-1', load: 1, stream: 'log', seq: 2 }, [{ msg: 'load 1 again' }])).status, 200);
    assert.deepEqual(server.runs().find((x) => x.id === 'run-1').next, { 1: 3, 2: 1 });
  });

  test('a body that is not JSON lines, not UTF-8, or in another encoding is refused', async () => {
    assert.equal((await post({ run: 'run-1', load: 2, stream: 'log', seq: 1 }, null, { raw: '{"a":1}\nnot json\n' })).status, 400);
    const bad = await h2request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=1', { method: 'POST', body: Buffer.from([0xff, 0xfe, 0x0a]) });
    assert.equal(bad.status, 400);
    const br = await post({ run: 'run-1', load: 2, stream: 'log', seq: 1 }, [{ a: 1 }], { headers: { 'content-encoding': 'br' } });
    assert.equal(br.status, 415);
    const gz = await h2request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=1', { method: 'POST', headers: { 'content-encoding': 'gzip' }, body: Buffer.from('not gzip') });
    assert.equal(gz.status, 400);
    assert.equal(readNdjson(probe('log.load2.ndjson')).length, 0, 'nothing refused was saved');
  });

  test('413 for a body over 64 MB: declared, sent, or once unzipped', async () => {
    const declared = await h1request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=1', {
      method: 'POST',
      headers: { 'content-length': String(MAX_POST_BYTES + 1) },
      hold: true,
    });
    assert.equal(declared.status, 413);
    always(declared.headers);
    const sent = await h2request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=1', { method: 'POST', body: Buffer.alloc(MAX_POST_BYTES + 1, 0x20) });
    assert.equal(sent.status, 413);
    const bomb = gzipSync(Buffer.alloc(MAX_POST_BYTES + 1, 0x20));
    assert.ok(bomb.length < 1e6);
    const unzipped = await h2request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=1', { method: 'POST', headers: { 'content-encoding': 'gzip' }, body: bomb });
    assert.equal(unzipped.status, 413);
  });

  test('a post from another site is refused; GET on the post path gets 405', async () => {
    const r = await post({ run: 'run-1', load: 2, stream: 'log', seq: 1 }, [{ a: 1 }], { headers: { 'sec-fetch-site': 'cross-site' } });
    assert.equal(r.status, 403);
    const same = await post({ run: 'run-1', load: 2, stream: 'log', seq: 1 }, [{ a: 1 }], { headers: { 'sec-fetch-site': 'same-origin' } });
    assert.equal(same.status, 200);
    const g = await h2request(origin, '/m1-kit/api/post?run=run-1&load=2&stream=log&seq=2');
    assert.equal(g.status, 405);
    always(g.headers);
  });

  test('every stream §5.9 names is taken', async () => {
    let seq = 2;
    for (const stream of STREAMS.filter((s) => s !== 'end')) {
      const r = await post({ run: 'run-1', load: 2, stream, seq: seq++ }, [{ stream }]);
      assert.equal(r.status, 200, stream);
    }
  });

  test('a server restarted mid-run picks each load up where its posts left off', async () => {
    const was = server.runs().find((x) => x.id === 'run-1').next;
    await server.close();
    appendFileSync(probe(POSTS_INDEX), '{"load":1,"seq":'); // a line cut short by a crash
    server = await start();
    const r = server.registerRun({ id: 'run-1', dir: runDir });
    assert.deepEqual(r.next, was);
    assert.equal((await post({ run: 'run-1', load: 1, stream: 'log', seq: 2 }, [{ msg: 'old seq' }])).status, 409);
    assert.equal((await post({ run: 'run-1', load: 1, stream: 'log', seq: 3 }, [{ msg: 'after restart' }])).status, 200);
    assert.deepEqual(readNdjson(probe('log.ndjson')).at(-1), { msg: 'after restart' });
    assert.throws(() => server.registerRun({ id: 'run-1', dir: join(tmp.dir, 'elsewhere') }), /already registered/);
    // The cut line didn't swallow the post after it: a second restart still knows seq 3.
    await server.close();
    server = await start();
    assert.deepEqual(server.registerRun({ id: 'run-1', dir: runDir }).next, { ...was, 1: 4 });
  });

  test('the end stream ends the run', async () => {
    const next = server.runs().find((x) => x.id === 'run-1').next[2];
    assert.equal((await post({ run: 'run-1', load: 2, stream: 'end', seq: next }, [{ ok: true }])).status, 200);
    assert.equal(server.runs().find((x) => x.id === 'run-1').ended, true);
  });
});

describe('posts that reach the server out of order (integration, 2026-11-03)', () => {
  test('a post that overtook the one before it waits for it and is taken in order; a late copy of a taken post gets 200', async () => {
    const runDir = join(tmp.dir, 'runs', 'T', 'run-gap');
    server.registerRun({ id: 'run-gap', dir: runDir });
    const q = (stream, seq) => ({ run: 'run-gap', load: 1, stream, seq });
    assert.equal((await post(q('env', 0), [{ ua: 'gap' }])).status, 200);
    // the pagehide posts go out at once (§5.7): a small seq 2 reaches the lock before a big seq 1
    const ahead = post(q('inputs', 2), [{ input: 'two' }]);
    await new Promise((r) => setTimeout(r, 300));
    const behind = await post(q('state', 1), Array.from({ length: 200 }, (_, i) => ({ frame: i, s: 'one' })));
    assert.equal(behind.status, 200, behind.body);
    const a = await ahead;
    assert.equal(a.status, 200, a.body);
    assert.deepEqual(readNdjson(join(runDir, 'probe', POSTS_INDEX)).map((x) => [x.seq, x.stream]), [[0, 'env'], [1, 'state'], [2, 'inputs']]);
    // a late copy of seq 1 with its own lines gets 200 and isn't saved again; other lines under it get 409
    const late = await post(q('state', 1), Array.from({ length: 200 }, (_, i) => ({ frame: i, s: 'one' })));
    assert.equal(late.status, 200);
    assert.equal(JSON.parse(late.body).repeat, true);
    assert.equal((await post(q('state', 1), [{ s: 'other' }])).status, 409);
    assert.equal(readNdjson(join(runDir, 'probe', 'state.ndjson')).length, 200);
    // a gap that never fills: 409 once the wait is over, naming the seq that was due
    const t0 = Date.now();
    const lost = await post(q('log', 9), [{ msg: 'nine' }]);
    assert.equal(lost.status, 409);
    assert.equal(JSON.parse(lost.body).expected, 3);
    assert.ok(Date.now() - t0 >= POST_GAP_MS - 100, `it waited for the posts before it (${Date.now() - t0} ms)`);
  });
});

describe('the request log', () => {
  test('server.ndjson has a line for each request, with h2 and the run', async () => {
    const runDir = join(tmp.dir, 'runs', 'T', 'run-log');
    server.registerRun({ id: 'run-log', dir: runDir });
    await h2request(origin, '/app.js?m1-run=run-log', { headers: { 'accept-encoding': 'br' } });
    await h1request(origin, '/index.html?m1-run=run-log');
    const mine = await waitFor(() => {
      const l = readNdjson(join(runDir, 'server.ndjson'));
      return l.length >= 2 ? l : null;
    }, { what: "the run's server.ndjson" });
    assert.equal(mine[0].proto, 'h2');
    assert.equal(mine[0].path, '/app.js');
    assert.equal(mine[0].enc, 'br');
    assert.equal(mine[0].run, 'run-log');
    assert.equal(mine[1].proto, 'http/1.1');
    const all = readNdjson(join(tmp.dir, 'server.ndjson'));
    assert.ok(all.some((l) => l.kind === 'start' && l.files > 0));
    assert.ok(all.filter((l) => l.path).every((l) => typeof l.status === 'number' && typeof l.ms === 'number'));
  });
});

describe("the post budget: what a page can make the server hold (review finding, 2026-11-05)", () => {
  test('byteBudget takes what fits and gives it back', () => {
    const b = byteBudget(10);
    assert.equal(b.take(6), true);
    assert.equal(b.take(5), false);
    assert.equal(b.used, 6);
    b.give(6);
    assert.equal(b.take(10), true);
    b.give(100);
    assert.equal(b.used, 0);
    assert.equal(POST_INFLIGHT_BYTES, 4 * MAX_POST_BYTES);
  });

  test(`a connection may open ${MAX_STREAMS} streams at once, not 1000`, async () => {
    const session = http2.connect(origin, tlsTrust());
    try {
      const settings = await new Promise((resolve, reject) => {
        session.once('remoteSettings', resolve);
        session.once('error', reject);
      });
      assert.equal(settings.maxConcurrentStreams, MAX_STREAMS);
      assert.equal(MAX_STREAMS, 100);
    } finally {
      session.close();
    }
  });

  test('a post over the budget gets 503 with retry-after, plain or once unzipped; the budget comes back after it', async () => {
    const s = await startBuildServer({ name: 'T2', staged: join(tmp.dir, 'staged'), port: PORT.build2, kitDataPath: kit.path, probePath: join(tmp.dir, 'probe.js'), postInflightBytes: 1e6 });
    try {
      const dir = join(tmp.dir, 'runs', 'T2', 'run-b');
      s.registerRun({ id: 'run-b', dir });
      const at = (q, body, headers = {}) => h2request(s.origin, `/m1-kit/api/post?${new URLSearchParams(q)}`, { method: 'POST', headers: { 'content-type': 'application/x-ndjson', ...headers }, body });
      const lines = (bytes) => Buffer.from(`${JSON.stringify({ pad: 'x'.repeat(bytes) })}\n`);
      const big = await at({ run: 'run-b', load: 1, stream: 'log', seq: 0 }, lines(1.5e6));
      assert.equal(big.status, 503);
      assert.equal(big.headers['retry-after'], '1');
      assert.match(big.body.toString(), /holds 1000000 bytes of posts at most/);
      // 300 KB zipped to a few KB, 1.5 MB once unzipped
      const zipped = await at({ run: 'run-b', load: 1, stream: 'log', seq: 0 }, gzipSync(lines(1.5e6)), { 'content-encoding': 'gzip' });
      assert.equal(zipped.status, 503);
      assert.equal(existsSync(join(dir, 'probe', 'log.ndjson')), false, 'nothing refused was saved');
      // each refused post gave its bytes back: posts that fit are taken, one after another
      for (let seq = 0; seq < 3; seq++) assert.equal((await at({ run: 'run-b', load: 1, stream: 'log', seq }, lines(6e5))).status, 200, `seq ${seq}`);
      assert.equal((await at({ run: 'run-b', load: 1, stream: 'log', seq: 3 }, gzipSync(lines(4e5)), { 'content-encoding': 'gzip' })).status, 200);
      assert.equal(readNdjson(join(dir, 'probe', 'log.ndjson')).length, 4);
    } finally {
      await s.close();
    }
  });
});

describe('starting', () => {
  test('a port already in use fails the start', async () => {
    await assert.rejects(start({ log: null }), /could not listen/);
  });

  test('a folder with no intake.json is served only with plain: true, as identity', async () => {
    await assert.rejects(startBuildServer({ staged: join(tmp.dir, 'src', 'game'), port: PORT.build2, kitDataPath: kit.path }), /no intake\.json/);
    const s = await startBuildServer({ staged: join(tmp.dir, 'src', 'game'), port: PORT.build2, kitDataPath: kit.path, plain: true });
    try {
      const r = await h2request(s.origin, '/app.js', { headers: { 'accept-encoding': 'br' } });
      assert.equal(r.status, 200);
      assert.equal(r.headers['content-encoding'], undefined);
      always(r.headers);
    } finally {
      await s.close();
    }
  });
});
