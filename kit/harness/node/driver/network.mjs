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
//   of the mock's download runs), which would count nothing for a request still loading at a mark. So when a
//   request's chunks carry no encoded bytes, its loadingFinished.encodedDataLength is shared out over its
//   chunks by their decoded bytes (dataLength); a request that never finished counts its decoded bytes.
//   network.ndjson says which with chunk_bytes: 'encoded', 'shared' or 'decoded'.
// - Times: CDP timestamps map to page time through the navigation request's wallTime and
//   performance.timeOrigin.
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
    if (!r) { r = { id, url: null, method: null, type: null, from: 'page', t_start: null, wall_start: null, status: null, protocol: null, mime: null, chunks: [], t_end: null, encoded: null, failed: null, cached: false, remote: null, redirects: 0, timing: null }; reqs.set(id, r); }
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
        break;
      }
      case 'Network.responseReceived': {
        const r = rec(p.requestId);
        r.url ??= p.response.url;
        r.type ??= p.type;
        r.status = p.response.status; r.protocol = p.response.protocol || null; r.mime = p.response.mimeType || null;
        r.remote = p.response.remoteIPAddress ? `${p.response.remoteIPAddress}:${p.response.remotePort}` : null;
        r.cached = Boolean(p.response.fromDiskCache || p.response.fromPrefetchCache || p.response.fromServiceWorker);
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
      default: break;
    }
  };
  const pageHandler = on('page');
  for (const m of ['Network.requestWillBeSent', 'Network.responseReceived', 'Network.dataReceived', 'Network.loadingFinished', 'Network.loadingFailed', 'Network.requestServedFromCache']) {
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

function pathOf(url, origin) {
  try {
    const u = new URL(url);
    return { origin: u.origin, path: u.pathname, same: origin ? u.origin === origin : null };
  } catch {
    return { origin: null, path: null, same: false };
  }
}

// The log written to network.ndjson: one line per request, page times in ms (3 decimals), chunks as
// [page_ms, encoded_bytes]. `kit` marks /m1-kit/ requests on the build origin.
export function networkLog(requests, { timeOrigin, origin }) {
  const map = clockMap(requests, timeOrigin) || (() => null);
  const r3 = (x) => (x == null ? null : Math.round(x * 1000) / 1000);
  return requests.map((r) => {
    const p = pathOf(r.url || '', origin);
    const { bytes, how } = chunkBytes(r);
    return {
      id: r.id, url: cut(r.url || '', 2048), path: p.path ? cut(p.path, 1024) : null, origin: p.origin, same_origin: p.same,
      harness: Boolean(p.same && p.path && p.path.startsWith('/m1-kit/')),
      method: r.method, type: r.type, from: r.from, status: r.status, protocol: r.protocol, mime: r.mime ? cut(r.mime, 200) : null,
      cached: r.cached, from_cache: r.cached, redirects: r.redirects, failed: r.failed,
      error_text: r.failed?.error ?? null, blocked_reason: r.failed?.blocked ?? null,
      start_ms: r3(map(r.t_start)), end_ms: r3(map(r.t_end)), encoded_bytes: r.encoded,
      received_bytes: bytes.reduce((s, b) => s + b, 0),
      chunk_bytes: how,
      chunks: r.chunks.map((c, i) => [r3(map(c[0])), bytes[i]]),
    };
  });
}

// The network bytes of each chunk of a request: [encoded bytes per chunk], and how they were found (see the
// top of this file). Chunks are [timestamp, encodedDataLength, dataLength].
export function chunkBytes(r) {
  const enc = r.chunks.map((c) => c[1] || 0);
  const dec = r.chunks.map((c) => c[2] || 0);
  const encSum = enc.reduce((s, b) => s + b, 0), decSum = dec.reduce((s, b) => s + b, 0);
  if (encSum > 0 || decSum === 0) return { bytes: enc, how: 'encoded' };
  if (typeof r.encoded === 'number' && r.encoded > 0) {
    let acc = 0, given = 0;
    const bytes = dec.map((d) => {
      acc += d;
      const upto = Math.round((r.encoded * acc) / decSum);
      const b = upto - given;
      given = upto;
      return b;
    });
    return { bytes, how: 'shared' };
  }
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
