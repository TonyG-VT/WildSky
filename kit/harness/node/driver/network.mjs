// The network side of the download runs and every run's network log (kit/harness/DESIGN.md §7.4).
//
// - Throttling: Network.emulateNetworkConditions on the page, at bytes/s = bps / 8 and latency = rtt.
//   Chrome 156 answers "Not supported" for the same call on a dedicated worker, and the page's throttle
//   already covers the worker's requests (they share it; tested 2026-10-27), so the call goes to the page
//   only. Workers are still auto-attached, because a worker's own requests report only on its target.
// - Cache: disabled, on top of a fresh profile.
// - Every request is logged with its byte timeline, so the bytes received before any mark can be counted
//   afterwards: a request that finished by the mark counts its loadingFinished.encodedDataLength, one still
//   loading counts the dataReceived.encodedDataLength that arrived by the mark. /m1-kit/ requests are left
//   out of the counts (they are the harness's, not the build's).
//   Chrome 156 reports encodedDataLength 0 in every dataReceived over HTTP/2 (seen 2026-11-02 on every chunk
//   of the mock's download runs, and still on Chrome 158), which would count nothing for a request still loading
//   at a mark. So when a request's chunks carry no encoded bytes, its loadingFinished.encodedDataLength is shared
//   out over its chunks by their decoded bytes (dataLength). A request with no loadingFinished total (still loading
//   at the end, or failed) is counted from its chunks' decoded bytes: scaled by the file's Brotli share
//   (intake.json's br_bytes / bytes) when it was served as br, as they are when it was served as identity (the
//   decoded bytes are then the body's), and left decoded only when its encoding is unknown (review finding,
//   2026-11-05). network.ndjson says which with chunk_bytes: 'encoded', 'shared', 'scaled', 'body' or 'decoded'.
// - Times: CDP timestamps map to page time through the navigation request's wallTime and
//   performance.timeOrigin.
// - WebSockets (Network.webSocket*) are rows of type WebSocket, so a socket to another site, which the guard proxy
//   refuses, shows in the log too; ws: and wss: compare as http: and https: against the build's origin.
// - Who asked (review finding, 2026-11-05): each request keeps its CDP initiator (type, url and the script URLs on
//   its stack, its parents included; the first across redirects). A /m1-kit/ request is the harness's (harness:
//   true, left out of every count) only when the run's page is a harness page (/m1-kit/pages/), it is
//   /m1-kit/probe.js or POST /m1-kit/api/post, or the probe's own script asked for it; any other /m1-kit/ request is
//   the build's (kit_borrowed: true) and counts like its own files, and the report flags it.
import { createWriteStream } from 'node:fs';
import { cut } from '../lib/util.mjs';

export function throttleParams(speed) {
  if (!speed) return null;
  return { offline: false, latency: speed.rtt_ms, downloadThroughput: speed.down_bps / 8, uploadThroughput: speed.up_bps / 8 };
}

// Starts recording (and throttling) on a page. Call before navigating. Returns { cdp, stop(), requests() }.
// opts.throttle: { down_bps, up_bps, rtt_ms } or null; opts.cacheDisabled (default true).
export async function startNetwork(context, page, { throttle = null, cacheDisabled = true, log = () => {} } = {}) {
  const cdp = await context.newCDPSession(page);
  const reqs = new Map();      // requestId -> record
  const workerSessions = new Map();
  let msgId = 1;
  const rec = (id) => {
    let r = reqs.get(id);
    if (!r) { r = { id, url: null, method: null, type: null, from: 'page', t_start: null, wall_start: null, status: null, protocol: null, mime: null, enc: null, chunks: [], t_end: null, encoded: null, failed: null, cached: false, remote: null, redirects: 0, timing: null, initiator: null }; reqs.set(id, r); }
    return r;
  };
  const on = (from) => (method, p) => {
    switch (method) {
      case 'Network.requestWillBeSent': {
        const r = rec(p.requestId);
        if (p.redirectResponse) r.redirects++;
        r.url = p.request.url; r.method = p.request.method; r.type = p.type || r.type; r.from = from;
        if (r.t_start === null) { r.t_start = p.timestamp; r.wall_start = p.wallTime; }
        r.frame = p.frameId || null;
        r.document = p.type === 'Document' && p.requestId === p.loaderId;
        if (!r.initiator && p.initiator) r.initiator = initiatorOf(p.initiator);
        break;
      }
      case 'Network.responseReceived': {
        const r = rec(p.requestId);
        r.url ??= p.response.url;
        r.type ??= p.type;
        r.status = p.response.status; r.protocol = p.response.protocol || null; r.mime = p.response.mimeType || null;
        r.remote = p.response.remoteIPAddress ? `${p.response.remoteIPAddress}:${p.response.remotePort}` : null;
        r.cached = Boolean(p.response.fromDiskCache || p.response.fromPrefetchCache || p.response.fromServiceWorker);
        // the body's encoding: a response with no content-encoding header is identity
        r.enc = headerOf(p.response.headers, 'content-encoding') ?? 'identity';
        if (p.response.timing) { r.timing = p.response.timing; if (r.t_start === null) r.t_start = p.response.timing.requestTime; }
        if (r.from === 'page' && from !== 'page') r.from = from;
        break;
      }
      case 'Network.dataReceived': {
        rec(p.requestId).chunks.push([p.timestamp, p.encodedDataLength || 0, p.dataLength || 0]);
        break;
      }
      case 'Network.loadingFinished': {
        const r = rec(p.requestId);
        r.t_end = p.timestamp; r.encoded = p.encodedDataLength;
        break;
      }
      case 'Network.loadingFailed': {
        const r = rec(p.requestId);
        r.t_end = p.timestamp; r.failed = { error: p.errorText || null, blocked: p.blockedReason || null, cors: p.corsErrorStatus?.corsError || null, canceled: Boolean(p.canceled) };
        break;
      }
      case 'Network.requestServedFromCache': rec(p.requestId).cached = true; break;
      // WebSockets: a row of type WebSocket, from its creation to its close or failure
      case 'Network.webSocketCreated': {
        const r = rec(p.requestId);
        r.url = p.url; r.type = 'WebSocket'; r.method = 'GET'; r.from = from;
        if (!r.initiator && p.initiator) r.initiator = initiatorOf(p.initiator);
        break;
      }
      case 'Network.webSocketWillSendHandshakeRequest': {
        const r = rec(p.requestId);
        r.type = 'WebSocket';
        if (r.t_start === null) { r.t_start = p.timestamp; r.wall_start = p.wallTime; }
        break;
      }
      case 'Network.webSocketHandshakeResponseReceived': {
        const r = rec(p.requestId);
        r.type = 'WebSocket'; r.status = p.response?.status ?? null;
        break;
      }
      case 'Network.webSocketFrameError': {
        const r = rec(p.requestId);
        r.type = 'WebSocket'; r.failed = r.failed ?? { error: cut(String(p.errorMessage ?? 'WebSocket error'), 300), blocked: null, cors: null, canceled: false };
        if (r.t_end === null) r.t_end = p.timestamp;
        break;
      }
      case 'Network.webSocketClosed': {
        const r = rec(p.requestId);
        r.type = 'WebSocket'; r.t_end = p.timestamp;
        break;
      }
      default: break;
    }
  };
  const pageHandler = on('page');
  for (const m of ['Network.requestWillBeSent', 'Network.responseReceived', 'Network.dataReceived', 'Network.loadingFinished', 'Network.loadingFailed', 'Network.requestServedFromCache',
    'Network.webSocketCreated', 'Network.webSocketWillSendHandshakeRequest', 'Network.webSocketHandshakeResponseReceived', 'Network.webSocketFrameError', 'Network.webSocketClosed']) {
    cdp.on(m, (p) => pageHandler(m, p));
  }
  // Workers: attached without pausing them (pausing alongside Playwright's own session loses their
  // requestWillBeSent), with Network.enable sent through the old non-flat message channel, because
  // Playwright's sessions can't address a flat child session.
  cdp.on('Target.attachedToTarget', (e) => {
    const sid = e.sessionId;
    workerSessions.set(sid, { type: e.targetInfo.type, url: cut(e.targetInfo.url || '', 512) });
    cdp.send('Target.sendMessageToTarget', { sessionId: sid, message: JSON.stringify({ id: msgId++, method: 'Network.enable', params: {} }) }).catch(() => {});
    if (cacheDisabled) cdp.send('Target.sendMessageToTarget', { sessionId: sid, message: JSON.stringify({ id: msgId++, method: 'Network.setCacheDisabled', params: { cacheDisabled: true } }) }).catch(() => {});
  });
  cdp.on('Target.receivedMessageFromTarget', (e) => {
    let m;
    try { m = JSON.parse(e.message); } catch { return; }
    if (m && typeof m.method === 'string' && m.method.startsWith('Network.')) {
      const w = workerSessions.get(e.sessionId);
      on(w ? `${w.type}` : 'worker')(m.method, m.params || {});
    }
  });
  await cdp.send('Network.enable', { maxPostDataSize: 0 });
  if (cacheDisabled) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const tp = throttleParams(throttle);
  if (tp) await cdp.send('Network.emulateNetworkConditions', tp);
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: false });
  return {
    cdp,
    workers: () => [...workerSessions.values()],
    requests: () => [...reqs.values()],
    async stop() { await cdp.detach().catch(() => {}); },
  };
}

// The navigation request: the first Document request of the main frame.
export function navigationRequest(requests) {
  return requests.filter((r) => r.type === 'Document' && r.t_start !== null && r.wall_start)
    .sort((a, b) => a.t_start - b.t_start)[0] || null;
}

// A function mapping CDP monotonic seconds to page milliseconds:
// page_ms = (wallTime_nav + (T - timestamp_nav)) * 1000 - performance.timeOrigin
export function clockMap(requests, timeOrigin) {
  const nav = navigationRequest(requests);
  if (!nav || typeof timeOrigin !== 'number') return null;
  const base = nav.wall_start * 1000 - timeOrigin;
  return (t) => (t == null ? null : base + (t - nav.t_start) * 1000);
}

// A response header, read case-insensitively.
function headerOf(headers, name) {
  if (!headers || typeof headers !== 'object') return null;
  for (const [k, v] of Object.entries(headers)) if (k.toLowerCase() === name) return cut(String(v), 100).trim().toLowerCase();
  return null;
}

// What a request's CDP initiator says about who asked: { type, url, stack: [script URLs, innermost first, the
// stack's parents included, at most 20] }.
export function initiatorOf(ini) {
  const stack = [];
  for (let s = ini?.stack, depth = 0; s && depth < 20; s = s.parent, depth++) {
    for (const f of s.callFrames ?? []) {
      if (f?.url && !stack.includes(f.url)) stack.push(cut(String(f.url), 512));
      if (stack.length >= 20) break;
    }
  }
  return { type: ini?.type ?? null, url: ini?.url ? cut(String(ini.url), 512) : null, stack };
}

function pathOf(url, origin) {
  try {
    const u = new URL(url);
    // a WebSocket compares as its http(s) twin (ws: as http:, wss: as https:)
    const o = u.protocol === 'ws:' || u.protocol === 'wss:' ? new URL(`${u.protocol === 'wss:' ? 'https:' : 'http:'}//${u.host}`).origin : u.origin;
    return { origin: o, path: u.pathname, same: origin ? o === origin : null };
  } catch {
    return { origin: null, path: null, same: false };
  }
}

const PROBE = '/m1-kit/probe.js';
const POST = '/m1-kit/api/post';
const isProbeUrl = (url, origin) => {
  try {
    const u = new URL(url);
    return u.pathname === PROBE && (!origin || u.origin === origin);
  } catch {
    return false;
  }
};

// Whether a /m1-kit/ request is the harness's own (see the top of this file).
export function harnessOwn(r, { path, harnessPage, origin }) {
  if (harnessPage) return true;
  if (path === PROBE) return true;
  if (path === POST && r.method === 'POST') return true;
  const ini = r.initiator;
  if (ini && (isProbeUrl(ini.url, origin) || (ini.stack ?? []).some((u) => isProbeUrl(u, origin)))) return true;
  return false;
}

// The log written to network.ndjson: one line per request, page times in ms (3 decimals), chunks as
// [page_ms, encoded_bytes]. harness marks the harness's own /m1-kit/ requests, and kit_borrowed the build's (see the
// top of this file). intake (the staged build's intake.json) gives each file's Brotli share for chunkBytes.
export function networkLog(requests, { timeOrigin, origin, intake = null }) {
  const map = clockMap(requests, timeOrigin) || (() => null);
  const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
  const nav = navigationRequest(requests);
  const harnessPage = nav ? String(pathOf(nav.url || '', origin).path ?? '').startsWith('/m1-kit/pages/') : false;
  const brShare = new Map();
  for (const f of intake?.files ?? []) if (f && typeof f.path === 'string' && f.bytes > 0 && typeof f.br_bytes === 'number') brShare.set(`/${f.path.replace(/^\/+/, '')}`, f.br_bytes / f.bytes);
  return requests.map((r) => {
    const p = pathOf(r.url || '', origin);
    const kitPath = Boolean(p.same && p.path && p.path.startsWith('/m1-kit/'));
    const own = kitPath && harnessOwn(r, { path: p.path, harnessPage, origin });
    const servedPath = p.path === '/' ? '/index.html' : p.path;
    const { bytes, how } = chunkBytes(r, { brShare: p.same ? brShare.get(servedPath) ?? null : null });
    return {
      id: r.id, url: cut(r.url || '', 2048), path: p.path ? cut(p.path, 1024) : null, origin: p.origin, same_origin: p.same,
      harness: own,
      ...(kitPath && !own ? { kit_borrowed: true } : {}),
      method: r.method, type: r.type, from: r.from, status: r.status, protocol: r.protocol, mime: r.mime ? cut(r.mime, 200) : null,
      encoding: r.enc ?? null,
      cached: r.cached, from_cache: r.cached, redirects: r.redirects, failed: r.failed,
      error_text: r.failed?.error ?? null, blocked_reason: r.failed?.blocked ?? null,
      initiator: r.initiator ?? null,
      start_ms: r3(map(r.t_start)), end_ms: r3(map(r.t_end)), encoded_bytes: r.encoded,
      received_bytes: bytes.reduce((s, b) => s + b, 0),
      chunk_bytes: how,
      chunks: r.chunks.map((c, i) => [r3(map(c[0])), bytes[i]]),
    };
  });
}

// Shares a total out over chunks by their decoded bytes, with a running rounding, so the parts add up to it.
function shareOut(total, dec) {
  const decSum = dec.reduce((s, b) => s + b, 0);
  let acc = 0, given = 0;
  return dec.map((d) => {
    acc += d;
    const upto = Math.round((total * acc) / decSum);
    const b = upto - given;
    given = upto;
    return b;
  });
}

// The network bytes of each chunk of a request: [encoded bytes per chunk], and how they were found (see the
// top of this file). Chunks are [timestamp, encodedDataLength, dataLength]. brShare: the file's br_bytes / bytes
// from intake.json, for a request served as br that never finished.
export function chunkBytes(r, { brShare = null } = {}) {
  const enc = r.chunks.map((c) => c[1] || 0);
  const dec = r.chunks.map((c) => c[2] || 0);
  const encSum = enc.reduce((s, b) => s + b, 0), decSum = dec.reduce((s, b) => s + b, 0);
  if (encSum > 0 || decSum === 0) return { bytes: enc, how: 'encoded' };
  if (typeof r.encoded === 'number' && r.encoded > 0) return { bytes: shareOut(r.encoded, dec), how: 'shared' };
  // no loadingFinished total: still loading at the end, or failed
  if (r.enc === 'br' && typeof brShare === 'number') return { bytes: shareOut(Math.round(decSum * brShare), dec), how: 'scaled' };
  if (r.enc === 'identity') return { bytes: dec, how: 'body' };
  return { bytes: dec, how: 'decoded' };
}

// Bytes received over the network before a mark (page ms), counting only the build's own requests.
export function bytesBefore(log, mark_ms, { includeHarness = false } = {}) {
  let total = 0;
  for (const r of log) {
    if (r.harness && !includeHarness) continue;
    if (r.cached) continue;
    if (r.end_ms != null && r.end_ms <= mark_ms && r.encoded_bytes != null && !r.failed) { total += r.encoded_bytes; continue; }
    for (const [t, b] of r.chunks) if (t != null && t <= mark_ms) total += b;
  }
  return total;
}

// Bytes of the given served paths over the whole run (engine_runtime_bytes, gap 28: the team report's
// engine_files, as served paths).
export function bytesOfPaths(log, paths) {
  const want = new Set(paths.map((p) => (p.startsWith('/') ? p : `/${p}`)));
  let total = 0;
  const found = new Set();
  for (const r of log) {
    if (!r.path || !want.has(r.path) || r.harness) continue;
    found.add(r.path);
    total += r.encoded_bytes ?? r.received_bytes;
  }
  return { bytes: total, missing: [...want].filter((p) => !found.has(p)) };
}

// Requests to any origin but the build's own (and the tabs origin, for runs with the other tabs open).
export function otherOrigins(log, allowed) {
  const ok = new Set(allowed);
  return log.filter((r) => r.origin && !ok.has(r.origin) && !/^(data|blob):/.test(r.url));
}

export async function writeNdjson(path, lines) {
  await new Promise((resolve, reject) => {
    const s = createWriteStream(path);
    s.on('error', reject);
    for (const l of lines) s.write(JSON.stringify(l) + '\n');
    s.end(resolve);
  });
}
