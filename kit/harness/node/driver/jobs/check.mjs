// m1 run check (kit/harness/DESIGN.md §5.7, §9.3): the check runs, headless at the kit's window, in the
// browsers and tiers sequences.mjs gives each (or --browser and --tier). What the driver adds per sequence:
//   g6-loss-*   in Chrome, a fresh launch with G6's switches; the probe's crash-gpu becomes CDP
//               Browser.crashGpuProcess (loss.json: when it was sent); a screenshot when the probe posts edge
//               `live` (screens/g6-live.png, §5.7 step 5). WebKit loses the device through __m1.loseDevice().
//   g12-ladder  screenshots 0.5 s and 1 s after each help-offer event and 1 s after the help-level event for
//               scaffold (tassel.help.levels in the YAML gives scaffold's level), which state() doesn't show
//               (§9.3, G12). The event's time is its frame's read time (the probe's state line for that frame).
//   stepped     (g10-jump, g14-sweep, g15-close): the stills the probe sends, as capture.mjs saves them.
//   touch       Playwright's touch emulation (hasTouch) for the touch sequences and --input touch.
// screens/index.ndjson lists every screenshot with when it was due and when it was taken (page ms).
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { defaults } from '../../lib/paths.mjs';
import { ndjsonSink, cut } from '../../lib/util.mjs';
import { startCapture } from '../capture.mjs';
import { sequence, sequencesFor } from '../sequences.mjs';
import { withRetries } from './session.mjs';

// The help level whose id is `id` (tassel.help.levels), read from the YAML at run time.
let levelsCache = null;
export function helpLevel(id, yamlPath = defaults().yaml) {
  if (!levelsCache) {
    const y = parseYaml(readFileSync(yamlPath, 'utf8'));
    levelsCache = new Map((y?.tassel?.help?.levels ?? []).map((l) => [l.id, l.level]));
  }
  const v = levelsCache.get(id);
  if (!Number.isInteger(v)) throw new Error(`kit/m1-roost.yaml tassel.help.levels has no level ${id}`);
  return v;
}

export function checkSpecs(env, o) {
  const entries = !o.sequence || o.sequence === 'all' ? sequencesFor(env.kit, 'check') : [sequence(env.kit, o.sequence)];
  if (entries.some((e) => !e)) throw new Error(`unknown sequence ${o.sequence}`);
  const out = [];
  for (const e of entries) {
    if (e.job !== 'check') throw new Error(`${e.id} is a ${e.job} sequence, not a check run (use m1 run ${e.job})`);
    for (const browser of o.browser ? [o.browser] : e.browsers) {
      for (const tier of o.tier ? [o.tier] : e.tiers) out.push({ e, browser, tier });
    }
  }
  return out;
}

function screens(r) {
  if (!r.screens) {
    mkdirSync(join(r.dir, 'screens'), { recursive: true });
    r.screens = { sink: ndjsonSink(join(r.dir, 'screens', 'index.ndjson')), pending: new Set(), n: 0 };
  }
  return r.screens;
}

// Takes a screenshot of the build tab now (at the window's pixel ratio) into screens/<name>.png.
async function screenshot(r, name, info) {
  const s = screens(r);
  const file = `screens/${name}.png`;
  const t0 = Date.now();
  const p = (async () => {
    try {
      await r.page.screenshot({ path: join(r.dir, file), type: 'png', timeout: 15_000 });
      const taken = r.timeOrigin != null ? Math.round((t0 - r.timeOrigin) * 1000) / 1000 : null;
      s.sink({ file, ...info, taken_page_ms: taken, late_ms: info.due_page_ms != null && taken != null ? Math.round((taken - info.due_page_ms) * 1000) / 1000 : null });
      r.files.screens = 'screens/index.ndjson';
    } catch (err) {
      s.sink({ file: null, ...info, error: cut(String(err.message || err), 300) });
    }
  })();
  s.pending.add(p);
  p.finally(() => s.pending.delete(p));
  return p;
}

// The page time now, from the document's time origin (the wall clock and performance.timeOrigin share a base).
const pageNow = (r) => (r.timeOrigin != null ? Date.now() - r.timeOrigin : null);

function shotsHooks(kind) {
  if (kind === 'g6') {
    return {
      onPost(r, stream, lines) {
        if (stream !== 'loss') return;
        for (const l of lines) {
          if (l && l.edge === 'live') {
            screenshot(r, 'g6-live', { why: 'G6: the controls are live (edge live)', edge_wall_ms: typeof l.wall === 'number' ? l.wall : null, due_page_ms: null });
          }
        }
      },
    };
  }
  if (kind === 'g12') {
    let scaffold = null;
    try { scaffold = helpLevel('scaffold'); } catch { scaffold = null; }
    const frameT = new Map();
    return {
      onPost(r, stream, lines, info) {
        if (stream === 'state') {
          for (const l of lines) if (l && l.s && typeof l.s.frame === 'number' && typeof l.t === 'number') frameT.set(l.s.frame, l.t);
          if (frameT.size > 4000) for (const k of [...frameT.keys()].slice(0, 2000)) frameT.delete(k);
          return;
        }
        if (stream !== 'events') return;
        for (const e of lines) {
          if (!e || typeof e.type !== 'string') continue;
          const plan = [];
          if (e.type === 'help-offer') plan.push([500, 'offer']), plan.push([1000, 'offer']);
          if (e.type === 'help-level' && scaffold !== null && e.level === scaffold) plan.push([1000, 'scaffold']);
          if (!plan.length) continue;
          r.g12k = (r.g12k ?? 0) + 1;
          const k = r.g12k;
          const at = frameT.get(e.frame) ?? pageNow(r);
          for (const [offset, what] of plan) {
            const due = at != null ? at + offset : null;
            const now = pageNow(r);
            const wait = due != null && now != null ? Math.max(0, due - now) : offset;
            const name = `g12-${String(k).padStart(2, '0')}-${what}-${offset / 1000}s`;
            const s = screens(r);
            const p = new Promise((resolve) => setTimeout(resolve, wait)).then(() => {
              if (r.page && !r.page.isClosed()) return screenshot(r, name, { why: `G12: ${offset / 1000} s after the ${e.type} event`, event: { type: e.type, frame: e.frame, level: e.level ?? null }, event_page_ms: at, due_page_ms: due, load: info?.load ?? null });
              return null;
            });
            s.pending.add(p);
            p.finally(() => s.pending.delete(p));
          }
        }
      },
    };
  }
  return {};
}

export async function checkJob(env, o) {
  const all = [];
  let anyVoid = false;
  for (const { e, browser, tier } of checkSpecs(env, o)) {
    const touch = e.device === 'touch' || o.input === 'touch';
    const shots = shotsHooks(e.shots);
    const res = await withRetries(env, {
      job: 'check', seq: e.id, tier, browser, mode: 'check', input: e.route ? o.input ?? null : null,
      crashable: e.crash && (browser === 'chrome' || browser === 'chromium'), hasTouch: touch, noMemory: true, round: o.round ?? null, rerun_of: o.rerun_of ?? null,
      hooks: {
        ...shots,
        async beforeGoto(r) { if (e.stepped) r.cap = await startCapture({ r, route: e.id, video: false }); },
        onFrame: (r, m) => (r.cap ? r.cap.onFrame(m) : { ok: true }),
        async afterEnd(r) {
          // screenshots still due after the end (G12's last offer) are taken while the page is open
          if (r.screens) {
            const deadline = Date.now() + 5000;
            while (r.screens.pending.size && Date.now() < deadline) {
              await Promise.race([...r.screens.pending, new Promise((res) => setTimeout(res, Math.max(0, deadline - Date.now())))]);
            }
          }
        },
        async files(r) {
          if (r.cap) r.run.json.capture = await r.cap.close();
          if (r.screens) {
            await Promise.allSettled([...r.screens.pending]);
            await r.screens.sink.close();
          }
        },
      },
    });
    all.push(...res.runs);
    if (res.void) anyVoid = true;
  }
  return { runs: all, void: anyVoid };
}
