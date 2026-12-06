// m1 run check (kit/harness/DESIGN.md §5.7, §9.3): the check runs, headless at the kit's window, in the
// browsers and tiers sequences.mjs gives each (or --browser and --tier). What the driver adds per sequence:
//   g6-loss-*   in Chrome, a fresh launch with G6's switches; the probe's crash-gpu becomes CDP
//               Browser.crashGpuProcess (loss.json: when it was sent); a screenshot when the probe posts edge
//               `live` (screens/g6-live.png, §5.7 step 5). WebKit loses the device through __m1.loseDevice().
//   touch       Playwright's touch emulation (hasTouch) for the touch sequences and --input touch.
// The stepped check sequences (g10-jump, g14-sweep) send the driver no frames, since G14's visual review and its
// stills are cut (M5). screens/index.ndjson lists every screenshot with when it was due and when it was taken.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ndjsonSink, cut } from '../../lib/util.mjs';
import { sequence, sequencesFor } from '../sequences.mjs';
import { withRetries } from './session.mjs';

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
        async afterEnd(r) {
          // screenshots still being taken at the end finish while the page is open
          if (r.screens) {
            const deadline = Date.now() + 5000;
            while (r.screens.pending.size && Date.now() < deadline) {
              await Promise.race([...r.screens.pending, new Promise((res) => setTimeout(res, Math.max(0, deadline - Date.now())))]);
            }
          }
        },
        async files(r) {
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
