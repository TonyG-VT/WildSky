// The guard proxy (DESIGN.md §6.5): an HTTP CONNECT proxy for every browser the harness launches. It
// tunnels only to the run's build origin and the tabs origin, matched exactly as host:port; everything
// else gets 403 and a line in proxy.ndjson, so a build's attempt to reach anything else shows (gates,
// G9-network). It never resolves a name: localhost goes to 127.0.0.1, and nothing else is allowed.
import http from 'node:http';
import net from 'node:net';
import { checkPort } from '../lib/ports.mjs';
import { cut, isoNow, ndjsonSink } from '../lib/util.mjs';

const LOOPBACK = { localhost: '127.0.0.1', '127.0.0.1': '127.0.0.1', '[::1]': '::1' };

function parseTarget(text) {
  const m = /^(\[[0-9a-fA-F:.]+\]|[A-Za-z0-9.-]+):(\d{1,5})$/.exec(String(text));
  if (!m) return null;
  return { host: m[1].toLowerCase(), port: Number(m[2]) };
}

export function normalizeAllow(allow) {
  const out = new Set();
  for (const a of allow) {
    const t = parseTarget(a);
    if (!t || !(t.host in LOOPBACK)) throw new RangeError(`the guard proxy only allows loopback host:port, not ${JSON.stringify(a)}`);
    out.add(`${t.host}:${t.port}`);
  }
  return out;
}

export async function startGuardProxy({ port, allow, log: logTarget, host = '127.0.0.1' }) {
  checkPort(port, 'port');
  const allowed = normalizeAllow(allow ?? []);
  const log = ndjsonSink(logTarget ?? null);
  const sockets = new Set();
  const track = (s) => {
    sockets.add(s);
    s.on('close', () => sockets.delete(s));
    s.on('error', () => {});
  };

  const server = http.createServer((req, res) => {
    // Plain proxied requests (http://… in absolute form) and direct requests: never allowed.
    log({ t: isoNow(), method: cut(String(req.method)), target: cut(String(req.url)), allowed: false, why: 'not a CONNECT' });
    res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8', connection: 'close' });
    res.end('blocked by the M1 guard proxy\n');
  });
  server.on('connection', track);

  server.on('connect', (req, client, head) => {
    track(client);
    const t = parseTarget(req.url);
    const key = t ? `${t.host}:${t.port}` : null;
    if (!t || !allowed.has(key)) {
      log({ t: isoNow(), method: 'CONNECT', target: cut(String(req.url)), allowed: false });
      client.end('HTTP/1.1 403 Forbidden\r\ncontent-type: text/plain; charset=utf-8\r\ncontent-length: 30\r\nconnection: close\r\n\r\nblocked by the M1 guard proxy\n');
      return;
    }
    const upstream = net.connect({ host: LOOPBACK[t.host], port: t.port });
    track(upstream);
    upstream.once('connect', () => {
      log({ t: isoNow(), method: 'CONNECT', target: key, allowed: true });
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head && head.length) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
    upstream.once('error', (err) => {
      log({ t: isoNow(), method: 'CONNECT', target: key, allowed: true, error: cut(err.code ?? String(err)) });
      if (client.writable) client.end('HTTP/1.1 502 Bad Gateway\r\nconnection: close\r\n\r\n');
    });
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => client.destroy());
  });

  server.on('upgrade', (req, socket) => {
    track(socket);
    log({ t: isoNow(), method: 'UPGRADE', target: cut(String(req.url)), allowed: false });
    socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n');
  });
  server.on('clientError', (err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host, exclusive: true }, () => {
      server.off('error', reject);
      resolve();
    });
  });
  log({ t: isoNow(), kind: 'start', listen: `${host}:${port}`, allow: [...allowed] });
  return {
    url: `http://${host}:${port}`,
    allow: [...allowed],
    async close() {
      for (const s of sockets) s.destroy();
      await new Promise((r) => server.close(() => r()));
      await log.close();
    },
  };
}
