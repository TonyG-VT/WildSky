// The guard proxy (DESIGN.md §6.5): CONNECT tunnels only to the host:port pairs it was given, matched
// exactly; everything else gets 403 and a line in proxy.ndjson. The upstream here is the test's own echo
// server on a test port; the denied targets are never connected to.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { join } from 'node:path';
import { normalizeAllow, startGuardProxy } from '../../server/proxy.mjs';
import { PORT, readNdjson, scratch, waitFor } from './helpers.mjs';

let tmp;
let upstream;
let proxy;
const logPath = () => join(tmp.dir, 'proxy.ndjson');
const upstreamSeen = [];

before(async () => {
  tmp = scratch('proxy');
  upstream = net.createServer((s) => {
    upstreamSeen.push(s.remoteAddress);
    s.on('error', () => {});
    s.on('data', (d) => s.write(Buffer.concat([Buffer.from('echo:'), d])));
  });
  await new Promise((resolve, reject) => {
    upstream.once('error', reject);
    upstream.listen({ port: PORT.upstream, host: '127.0.0.1', exclusive: true }, resolve);
  });
  proxy = await startGuardProxy({ port: PORT.proxy, allow: [`localhost:${PORT.upstream}`], log: logPath() });
});

after(async () => {
  await proxy?.close();
  await new Promise((r) => (upstream ? upstream.close(() => r()) : r()));
  tmp.remove();
});

// Sends raw text to the proxy. For a CONNECT that is answered 200, sends "ping" through the tunnel and
// waits for the echo.
function ask(text) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: '127.0.0.1', port: PORT.proxy });
    let buf = '';
    let open = false;
    const timer = setTimeout(() => {
      s.destroy();
      reject(new Error(`no answer to ${JSON.stringify(text.split('\r\n')[0])}`));
    }, 5000);
    s.on('error', reject);
    s.on('connect', () => s.write(text));
    s.on('data', (d) => {
      buf += d.toString('latin1');
      if (!open && buf.includes('\r\n\r\n') && / 200 /.test(buf.split('\r\n')[0])) {
        open = true;
        buf = buf.slice(buf.indexOf('\r\n\r\n') + 4);
        s.write('ping');
      }
      if (open && buf.includes('echo:ping')) {
        clearTimeout(timer);
        s.destroy();
        resolve({ status: 200, echoed: true });
      }
    });
    s.on('close', () => {
      clearTimeout(timer);
      if (!open) resolve({ status: Number(buf.split(' ')[1]), text: buf });
    });
  });
}

const connect = (target) => ask(`CONNECT ${target} HTTP/1.1\r\nhost: ${target}\r\n\r\n`);

test('an allowed host:port gets a tunnel', async () => {
  assert.deepEqual(await connect(`localhost:${PORT.upstream}`), { status: 200, echoed: true });
  assert.equal(upstreamSeen.length, 1);
  const lines = await waitFor(() => readNdjson(logPath()).filter((l) => l.allowed === true), { what: 'the allowed line' });
  assert.equal(lines[0].target, `localhost:${PORT.upstream}`);
});

test('anything else gets 403, a line in proxy.ndjson and no connection', async () => {
  const denied = [
    'example.invalid:443',
    `127.0.0.1:${PORT.upstream}`, // the same port under another name: matched exactly, so refused
    `[::1]:${PORT.upstream}`,
    `localhost:${PORT.build2}`,
    `LOCALHOST.:${PORT.upstream}`,
    'localhost',
    'nonsense',
  ];
  const before = upstreamSeen.length;
  for (const target of denied) {
    const r = await connect(target);
    assert.equal(r.status, 403, target);
    assert.match(r.text, /blocked by the M1 guard proxy/);
  }
  assert.equal(upstreamSeen.length, before, 'nothing denied reached the upstream');
  const log = await waitFor(() => {
    const l = readNdjson(logPath()).filter((x) => x.method === 'CONNECT' && x.allowed === false);
    return l.length >= denied.length ? l : null;
  }, { what: 'the denied lines' });
  assert.deepEqual(log.map((l) => l.target), denied);
});

test('a plain proxied request, an upgrade and a direct request all get 403', async () => {
  const get = await ask('GET http://example.invalid/ HTTP/1.1\r\nhost: example.invalid\r\n\r\n');
  assert.equal(get.status, 403);
  const direct = await ask('GET / HTTP/1.1\r\nhost: 127.0.0.1\r\n\r\n');
  assert.equal(direct.status, 403);
  const up = await ask('GET ws://example.invalid/ HTTP/1.1\r\nhost: example.invalid\r\nconnection: upgrade\r\nupgrade: websocket\r\n\r\n');
  assert.equal(up.status, 403);
  const log = await waitFor(() => {
    const l = readNdjson(logPath()).filter((x) => x.method !== 'CONNECT' && x.kind !== 'start');
    return l.length >= 3 ? l : null;
  }, { what: 'the other lines' });
  assert.ok(log.some((l) => l.why === 'not a CONNECT' && l.target === 'http://example.invalid/'));
  assert.ok(log.some((l) => l.method === 'UPGRADE'));
});

test('the allow list takes loopback host:port only', () => {
  assert.deepEqual([...normalizeAllow(['localhost:9442', '127.0.0.1:9441', '[::1]:9443', 'LocalHost:9444'])], ['localhost:9442', '127.0.0.1:9441', '[::1]:9443', 'localhost:9444']);
  for (const bad of ['example.com:443', '10.0.0.1:80', 'localhost', 'localhost:', '0.0.0.0:9442', 'localhost.:9442']) {
    assert.throws(() => normalizeAllow([bad]), RangeError, bad);
  }
});
