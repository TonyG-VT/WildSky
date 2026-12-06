// The marks' own times (kit/harness/DESIGN.md §9.3 "Marks", gap 63; review finding, 2026-11-05), one check shared by
// the first-play check (download and load-check runs) and G11 (load-check runs). The probe takes each m1: mark at
// the startTime the build gives it, and performance.mark(name, { startTime }) can give an earlier one, which would
// lower the time to first play and the bytes before each mark, and empty G11's start-screen window. So the probe also
// records when each mark was made (its wrapper of performance.mark: the call's time and any startTime option) and
// when it saw it (the observer or its 250 ms poll), and this check needs the lead, naming both times, when:
//   - a mark's startTime is earlier than the moment it was made by more than one frame at the run's rAF rate (a build
//     may stamp a mark with its frame's rAF timestamp);
//   - a mark was seen but not made through performance.mark, and then when its startTime is earlier than the moment
//     it was seen by more than one frame plus the way it was seen's delay (gap-numbers.json mark_seen_slack_ms);
//   - m1:first-play comes before the probe's start press or before m1:first-interactive-frame;
//   - (G11) the start-screen window held no screencast frame while a mark was early.
// It never fails a build on its own: the spec doesn't say a mark may not be backdated (gap 63).

import { LEAD, PASS, check, gn } from '../run-tools.mjs';
import { round } from '../util.mjs';

const FIF = 'm1:first-interactive-frame';
const FP = 'm1:first-play';

/** One frame at the run's rAF rate (summary.window.raf_hz, else the rate it expected), in ms. */
function frameMs(run) {
  const w = run.summary?.window ?? {};
  const hz = typeof w.raf_hz === 'number' && w.raf_hz > 0 ? w.raf_hz : typeof w.expect_hz === 'number' && w.expect_hz > 0 ? w.expect_hz : 60;
  return 1000 / hz;
}

/** The probe's start press in the run's last page load (inputs, action start): its page time, or null. */
function startPress(run) {
  const load = run.endLine?.load ?? null;
  const rows = (run.inputs ?? []).filter((x) => x && x.action === 'start' && typeof x.t === 'number' && (load === null || x.load === load));
  return rows.length ? rows[0].t : null;
}

/**
 * The marks' times in one run: { marks: { <name>: { start_ms, made_ms, start_option, seen_ms, seen_by, early_ms } },
 * reasons: [text] }. early_ms is how much earlier than its making (or its seeing, less the way's slack) the mark's
 * startTime is, beyond one frame; reasons are why the lead looks.
 */
export function markTimes(run, ctx) {
  const s = run.summary ?? {};
  const marks = s.marks && typeof s.marks === 'object' ? s.marks : {};
  const made = s.marks_made && typeof s.marks_made === 'object' ? s.marks_made : null;
  const seen = s.marks_seen && typeof s.marks_seen === 'object' ? s.marks_seen : {};
  const slack = gn(ctx, 'mark_seen_slack_ms');
  const frame = frameMs(run);
  const out = {};
  const reasons = [];
  const names = Object.keys(marks).filter((n) => n.startsWith('m1:') && typeof marks[n] === 'number');
  if (names.length && !made) reasons.push('the probe recorded no marks_made, so when the marks were made is unknown (a probe from before 2026-11-05)');
  for (const name of names) {
    const st = marks[name];
    const m = made?.[name] ?? null;
    const v = seen[name] ?? null;
    const e = { start_ms: round(st, 3), made_ms: m ? m.made_ms : null, start_option: m ? m.start_option ?? null : null, seen_ms: v ? v.seen_ms : null, seen_by: v ? v.by : null, early_ms: 0 };
    if (m && typeof m.made_ms === 'number') {
      const lag = m.made_ms - st;
      if (lag > frame) {
        e.early_ms = round(lag - frame, 3);
        reasons.push(`${name}'s startTime is ${round(st, 3)} ms, ${round(lag, 3)} ms before performance.mark was called for it at ${round(m.made_ms, 3)} ms (more than one frame, ${round(frame, 3)} ms${m.start_option !== null && m.start_option !== undefined ? `; it was given startTime ${m.start_option}` : ''})`);
      }
    } else if (made) {
      reasons.push(`${name} was seen (${v ? `${v.by} at ${round(v.seen_ms, 3)} ms` : 'by the probe'}) but not made through performance.mark`);
      if (v && typeof v.seen_ms === 'number') {
        const allow = frame + (slack?.[v.by] ?? slack?.poll ?? 0);
        const lag = v.seen_ms - st;
        if (lag > allow) {
          e.early_ms = round(lag - allow, 3);
          reasons.push(`${name}'s startTime is ${round(st, 3)} ms, ${round(lag, 3)} ms before the probe saw it at ${round(v.seen_ms, 3)} ms (more than one frame and the ${v.by}'s ${slack?.[v.by] ?? '?'} ms)`);
        }
      }
    }
    out[name] = e;
  }
  const press = startPress(run);
  const fp = marks[FP];
  const fif = marks[FIF];
  if (typeof fp === 'number') {
    if (press !== null && fp < press) reasons.push(`m1:first-play (${round(fp, 3)} ms) comes before the probe's start press (${round(press, 3)} ms)`);
    if (typeof fif === 'number' && fp < fif) reasons.push(`m1:first-play (${round(fp, 3)} ms) comes before m1:first-interactive-frame (${round(fif, 3)} ms)`);
  }
  return { marks: out, start_press_ms: press, frame_ms: round(frame, 3), reasons };
}

/**
 * The shared check: PASS, or LEAD naming both times. extra: { windowFrames } (G11: the screencast frames inside
 * its start-screen window), which needs the lead when it is 0 and a mark was early.
 */
export function marksCheck(id, run, ctx, { windowFrames = null } = {}) {
  const t = markTimes(run, ctx);
  const early = Object.values(t.marks).some((m) => m.early_ms > 0);
  if (windowFrames === 0 && early) t.reasons.push("G11's start-screen window held no screencast frame while a mark was early: the start screen went unchecked");
  const values = { marks: t.marks, start_press_ms: t.start_press_ms, frame_ms: t.frame_ms, ...(windowFrames !== null ? { window_frames: windowFrames } : {}) };
  if (!t.reasons.length) return check(id, run, PASS, values, { frame_ms: t.frame_ms, seen_slack_ms: gn(ctx, 'mark_seen_slack_ms') });
  return check(id, run, LEAD, values, { frame_ms: t.frame_ms, seen_slack_ms: gn(ctx, 'mark_seen_slack_ms') }, `the marks' times need the lead (test_hook.marks; DESIGN.md gap 63): ${t.reasons.slice(0, 6).join('; ')}`);
}
