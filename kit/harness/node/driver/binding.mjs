// window.__m1driver(msg), the probe's line to the driver (kit/harness/DESIGN.md §5.10), through
// Playwright's exposeBinding. Messages come from the page, so they are data: their shape is checked,
// strings are cut, and a call from any page but the build's tab is refused.
import { cut } from '../lib/util.mjs';

const str = (v, max = 200) => (typeof v === 'string' ? cut(v, max) : null);
const int = (v) => (Number.isSafeInteger(v) ? v : null);
const numv = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function cleanFrame(m) {
  const still = m.still && typeof m.still === 'object' ? {
    name: str(m.still.name, 100),
    crops: Array.isArray(m.still.crops) ? m.still.crops.slice(0, 64).map((c) => ({
      name: str(c && c.name, 100),
      rect: Array.isArray(c && c.rect) && c.rect.length === 4 && c.rect.every((x) => typeof x === 'number' && Number.isFinite(x)) ? c.rect.slice() : null,
    })) : [],
  } : null;
  return { type: 'frame', n: int(m.n), piece_ms: numv(m.piece_ms), still };
}

// handlers: { phase(msg), frame(msg), 'crash-gpu'(msg), burst(msg), end(msg) }, each may return a value or a
// promise; what it resolves to goes back to the page. isBuildPage(page) says whether a call may be served.
// calls keeps the first CALLS_KEEP calls' times and kinds (a page can call as often as it likes: review finding,
// 2026-11-05); dropped counts the rest.
export const CALLS_KEEP = 10_000;
export async function exposeDriver(context, handlers, { isBuildPage = () => true, log = () => {} } = {}) {
  const calls = [];
  let dropped = 0;
  await context.exposeBinding('__m1driver', async (source, msg) => {
    if (!isBuildPage(source.page)) return { ok: false, why: 'not the build tab' };
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return { ok: false, why: 'bad message' };
    let clean;
    switch (msg.type) {
      case 'phase': clean = { type: 'phase', name: str(msg.name), edge: msg.edge === 'start' || msg.edge === 'end' ? msg.edge : null }; break;
      case 'frame': clean = cleanFrame(msg); break;
      case 'crash-gpu': clean = { type: 'crash-gpu' }; break;
      case 'burst': clean = { type: 'burst', ms: int(msg.ms) }; break;
      case 'end': clean = { type: 'end' }; break;
      default: return { ok: false, why: `unknown type ${cut(msg.type, 40)}` };
    }
    if (calls.length < CALLS_KEEP) calls.push({ t: Date.now(), type: clean.type, name: clean.name ?? null, edge: clean.edge ?? null });
    else dropped++;
    const h = handlers[clean.type];
    if (!h) return { ok: true };
    try {
      const r = await h(clean, source.page);
      return r === undefined ? { ok: true } : r;
    } catch (err) {
      log({ level: 'error', msg: `__m1driver ${clean.type}: ${String(err && err.message || err).slice(0, 500)}` });
      return { ok: false, why: String(err && err.message || err).slice(0, 200) };
    }
  });
  return { calls, get dropped() { return dropped; } };
}
