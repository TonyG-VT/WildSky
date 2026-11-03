// m1 run capture (kit/harness/DESIGN.md §7.6; capture_routes): headless Chrome at the kit's window, the route
// at its tier (each tier kit data gives it: R9 at both, gap 35), stepped by the probe (§5.8), with sound=mute
// and, in every route but R7 and R8, captions=hide (capture_routes.recording). Every frame the probe sends
// becomes a video frame (capture/<route>.mp4); stills and crops as capture.mjs says; R7 and R8 then get the
// sound the harness mixes (mix.mjs). capture.json sums up the capture.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startCapture, probeVideo } from '../capture.mjs';
import { mixCapture } from '../mix.mjs';
import { sequence, sequencesFor, captionsShown, soundMixed } from '../sequences.mjs';
import { withRetries } from './session.mjs';
import { cut } from '../../lib/util.mjs';

export function captureSpecs(env, o) {
  const ids = !o.sequence || o.sequence === 'all' ? sequencesFor(env.kit, 'capture').map((s) => s.id) : [o.sequence];
  const out = [];
  for (const id of ids) {
    const s = sequence(env.kit, id, 'capture');
    if (!s) throw new Error(`${id} isn't a capture route in kit data (capture_routes.routes)`);
    for (const tier of o.tier ? [o.tier] : s.tiers) out.push({ id, tier });
  }
  return out;
}

export async function captureJob(env, o) {
  const all = [];
  let anyVoid = false;
  for (const { id, tier } of captureSpecs(env, o)) {
    const res = await withRetries(env, {
      job: 'capture', seq: id, tier, browser: o.browser ?? 'chrome', mode: 'capture', input: o.input ?? null, sound: 'mute', captions: captionsShown(id) ? null : 'hide',
      noMemory: true, round: o.round ?? null, rerun_of: o.rerun_of ?? null,
      hooks: {
        async beforeGoto(r) { r.cap = await startCapture({ r, route: id, video: true }); },
        onFrame: (r, m) => r.cap.onFrame(m),
        async files(r) {
          if (!r.cap) return;
          const sum = await r.cap.close();
          if (sum.video && sum.video.code === 0 && sum.video.frames > 0) {
            try { sum.video.probe = await probeVideo(join(r.dir, sum.video.file)); } catch (err) { sum.video.probe = { error: cut(String(err.message || err), 300) }; }
            if (soundMixed(id) && r.end?.result !== 'void') {
              try {
                sum.mix = await mixCapture({ kit: r.kit, dir: r.dir, route: id.replace(/[^A-Za-z0-9._-]+/g, '_'), mp4: join(r.dir, sum.video.file) });
                sum.video.probe_with_sound = await probeVideo(join(r.dir, sum.video.file));
                // a sound kit data doesn't name, or whose file isn't there, is silent in the track: say so in run.json
                if (sum.mix.missing.length) r.notes.push(`mix: kit data names no file for ${sum.mix.missing.length} sound${sum.mix.missing.length === 1 ? '' : 's'} (${sum.mix.missing.slice(0, 5).join(', ')}${sum.mix.missing.length > 5 ? ', …' : ''}), so they are silent`);
                if (sum.mix.absent.length) r.notes.push(`mix: ${sum.mix.absent.length} sound file${sum.mix.absent.length === 1 ? ' isn\'t' : 's aren\'t'} there (${sum.mix.absent.slice(0, 3).join(', ')}${sum.mix.absent.length > 3 ? ', …' : ''}), so ${sum.mix.absent.length === 1 ? 'it is' : 'they are'} silent`);
              } catch (err) {
                sum.mix = { error: cut(String(err.message || err), 400) };
              }
            }
          }
          writeFileSync(join(r.dir, 'capture.json'), JSON.stringify({ format: 'm1-capture/1', run: r.id, tier, captions: captionsShown(id), sound: soundMixed(id) ? 'mixed by the harness' : 'none', ...sum }, null, 2) + '\n');
          r.files.capture = 'capture.json';
          r.capture = sum;
        },
      },
    });
    all.push(...res.runs);
    if (res.void) anyVoid = true;
  }
  return { runs: all, void: anyVoid };
}
