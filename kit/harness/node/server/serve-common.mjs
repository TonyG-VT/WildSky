// What the build server and the tabs server share: HTTP/2 over TLS on loopback, and answering with a file
// or a buffer under the one header set (DESIGN.md §6.3).
import http2 from 'node:http2';
import { createReadStream } from 'node:fs';
import { brotliCompressSync, constants as Z } from 'node:zlib';
import { acceptsBrotli, baseHeaders, parseRange } from './headers.mjs';
import { sha256 } from '../lib/util.mjs';

// HTTP/2 over TLS with the mkcert certificate, with allowHTTP1 for tools (DESIGN.md §6.3). MAX_STREAMS: the
// concurrent streams a connection may open, RFC 9113 §6.5.2's recommended least (100), as a host would allow, so a
// build's parallel fetches load as they would there; it was 1000, which let one page hold 1000 post bodies at once
// (review finding, 2026-11-05; the build server's in-flight budget bounds the bodies themselves).
export const MAX_STREAMS = 100;
export function tlsOptions({ cert, key }) {
  return {
    cert,
    key,
    allowHTTP1: true,
    minVersion: 'TLSv1.2',
    maxSessionMemory: 256,
    settings: { maxConcurrentStreams: MAX_STREAMS, initialWindowSize: 4 * 1024 * 1024 },
  };
}

function listenOne(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen({ port, host, exclusive: true });
  });
}

// Binds each host on port, loopback only. A host that this Mac can't bind at all (::1 without IPv6) is
// skipped; a port already in use anywhere fails the whole start, so the harness never ends up talking to
// a server it didn't start.
export async function listenSecure({ port, hosts, options, handler, onError }) {
  const servers = [];
  const sessions = new Set();
  const sockets = new Set();
  const closeAll = async () => {
    for (const s of sessions) s.destroy();
    for (const s of sockets) s.destroy();
    await Promise.all(servers.map((srv) => new Promise((r) => srv.close(() => r()))));
  };
  for (const host of hosts) {
    const srv = http2.createSecureServer(options, handler);
    srv.on('session', (session) => {
      sessions.add(session);
      session.on('close', () => sessions.delete(session));
      session.on('error', () => {});
    });
    srv.on('secureConnection', (socket) => {
      sockets.add(socket);
      socket.on('close', () => sockets.delete(socket));
      socket.on('error', () => {});
    });
    srv.on('sessionError', (err) => onError?.(err));
    srv.on('tlsClientError', () => {});
    try {
      await listenOne(srv, port, host);
      servers.push(srv);
    } catch (err) {
      const skippable = host === '::1' && (err.code === 'EADDRNOTAVAIL' || err.code === 'EAFNOSUPPORT');
      if (skippable) continue;
      await closeAll();
      err.message = `could not listen on ${host}:${port}: ${err.message}`;
      throw err;
    }
  }
  if (servers.length === 0) throw new Error(`could not listen on port ${port}`);
  return { servers, hosts: servers.map((s) => s.address().address), close: closeAll };
}

// A harness file held in memory, with its Brotli form when that is smaller.
export function memEntry(body, type, source = null) {
  let br = null;
  const out = brotliCompressSync(body, {
    params: {
      [Z.BROTLI_PARAM_QUALITY]: 11,
      [Z.BROTLI_PARAM_LGWIN]: 24,
      [Z.BROTLI_PARAM_MODE]: Z.BROTLI_MODE_TEXT,
      [Z.BROTLI_PARAM_SIZE_HINT]: body.length,
    },
  });
  if (out.length < body.length) br = out;
  return { body, br, type, bytes: body.length, sha256: sha256(body), source };
}

function sendErrorRaw(req, res, status, message, extra = {}) {
  const body = Buffer.from(`${message}\n`, 'utf8');
  res.writeHead(status, { ...baseHeaders('text/plain; charset=utf-8'), 'content-length': body.length, ...extra });
  if (req.method === 'HEAD') res.end();
  else res.end(body);
  return { status, bytes: req.method === 'HEAD' ? 0 : body.length, enc: 'identity' };
}

function sendJsonRaw(req, res, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  res.writeHead(status, { ...baseHeaders('application/json'), 'content-length': body.length });
  if (req.method === 'HEAD') res.end();
  else res.end(body);
  return { status, bytes: req.method === 'HEAD' ? 0 : body.length, enc: 'identity' };
}

// Picks what to send: Brotli when a stored .br exists, the request accepts br and it has no Range header;
// otherwise identity, with accept-ranges and a single range answered with 206 (DESIGN.md §6.3).
function choose(req, size, hasBr) {
  const range = req.headers.range;
  if (range === undefined && hasBr && acceptsBrotli(req.headers['accept-encoding'])) return { kind: 'br' };
  // If-Range can never match: the server sends no validators, so a conditional range gets the whole file.
  const r = req.headers['if-range'] !== undefined ? null : parseRange(range, size);
  if (r && r.unsatisfiable) return { kind: '416' };
  if (r) return { kind: '206', start: r.start, end: r.end };
  return { kind: '200' };
}

function sendBufferRaw(req, res, entry) {
  const head = req.method === 'HEAD';
  const c = choose(req, entry.bytes, entry.br !== null);
  const h = baseHeaders(entry.type);
  if (c.kind === 'br') {
    res.writeHead(200, { ...h, 'content-encoding': 'br', 'content-length': entry.br.length });
    res.end(head ? undefined : entry.br);
    return { status: 200, bytes: head ? 0 : entry.br.length, enc: 'br' };
  }
  if (c.kind === '416') {
    res.writeHead(416, { ...h, 'accept-ranges': 'bytes', 'content-range': `bytes */${entry.bytes}`, 'content-length': 0 });
    res.end();
    return { status: 416, bytes: 0, enc: 'identity' };
  }
  if (c.kind === '206') {
    const part = entry.body.subarray(c.start, c.end + 1);
    res.writeHead(206, {
      ...h,
      'accept-ranges': 'bytes',
      'content-range': `bytes ${c.start}-${c.end}/${entry.bytes}`,
      'content-length': part.length,
    });
    res.end(head ? undefined : part);
    return { status: 206, bytes: head ? 0 : part.length, enc: 'identity', range: `${c.start}-${c.end}` };
  }
  res.writeHead(200, { ...h, 'accept-ranges': 'bytes', 'content-length': entry.bytes });
  res.end(head ? undefined : entry.body);
  return { status: 200, bytes: head ? 0 : entry.bytes, enc: 'identity' };
}

function streamFile(res, abs, start, end) {
  const rs = createReadStream(abs, { start, end });
  rs.on('error', () => res.destroy());
  res.on('close', () => rs.destroy());
  rs.pipe(res);
}

// entry: { abs, bytes, type, br: { abs, bytes } | null }
function sendFileRaw(req, res, entry) {
  const head = req.method === 'HEAD';
  const c = choose(req, entry.bytes, entry.br !== null);
  const h = baseHeaders(entry.type);
  if (c.kind === 'br') {
    res.writeHead(200, { ...h, 'content-encoding': 'br', 'content-length': entry.br.bytes });
    if (head || entry.br.bytes === 0) res.end();
    else streamFile(res, entry.br.abs, 0, entry.br.bytes - 1);
    return { status: 200, bytes: head ? 0 : entry.br.bytes, enc: 'br' };
  }
  if (c.kind === '416') {
    res.writeHead(416, { ...h, 'accept-ranges': 'bytes', 'content-range': `bytes */${entry.bytes}`, 'content-length': 0 });
    res.end();
    return { status: 416, bytes: 0, enc: 'identity' };
  }
  if (c.kind === '206') {
    const len = c.end - c.start + 1;
    res.writeHead(206, {
      ...h,
      'accept-ranges': 'bytes',
      'content-range': `bytes ${c.start}-${c.end}/${entry.bytes}`,
      'content-length': len,
    });
    if (head) res.end();
    else streamFile(res, entry.abs, c.start, c.end);
    return { status: 206, bytes: head ? 0 : len, enc: 'identity', range: `${c.start}-${c.end}` };
  }
  res.writeHead(200, { ...h, 'accept-ranges': 'bytes', 'content-length': entry.bytes });
  if (head || entry.bytes === 0) res.end();
  else streamFile(res, entry.abs, 0, entry.bytes - 1);
  return { status: 200, bytes: head ? 0 : entry.bytes, enc: 'identity' };
}

// Decodes a URL path into the file path it names. Throws on anything that could mean two things.
export function decodePath(pathname) {
  const segs = pathname.split('/').map((s) => decodeURIComponent(s));
  for (const s of segs) {
    if (s === '.' || s === '..' || s.includes('/') || s.includes('\\') || s.includes('\0')) {
      throw new URIError(`bad path segment ${JSON.stringify(s)}`);
    }
  }
  return segs.join('/');
}

// Each answer is stamped on the response (res.m1Info), so the request log reads what was sent even when an
// async handler hasn't returned yet.
function stamp(fn) {
  return (req, res, ...rest) => {
    const info = fn(req, res, ...rest);
    res.m1Info = info;
    return info;
  };
}
export const sendError = stamp(sendErrorRaw);
export const sendJson = stamp(sendJsonRaw);
export const sendBuffer = stamp(sendBufferRaw);
export const sendFile = stamp(sendFileRaw);
