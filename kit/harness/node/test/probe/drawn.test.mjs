// What window.__m1probe.drawn(rafAt?) records (kit/harness/DESIGN.md §5.1, gap 14; review findings, 2026-11-05), on
// the probe's own Runtime (probe/src/modes.ts, imported as TypeScript) over a stand-in page: a frame's time is the
// rAF timestamp of the callback drawn() runs in; a build drawing in a worker passes drawn(performance.timeOrigin +
// its worker's rAF timestamp) from outside a main-thread rAF callback, and only then is that time taken, when it is
// no later than now and no earlier than the last drawn frame's; every other rafAt is ignored and noted, so a
// main-thread build can't name its own frame times. The frames stream's rows are [n, raf | null, call].
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { HARNESS_DIR } from '../../lib/paths.mjs';

const { Runtime } = await import(pathToFileURL(join(HARNESS_DIR, 'probe', 'src', 'modes.ts')).href);

/** A Runtime over a page whose rAF time and graphics path the test sets; gives { rt, page, rows(), notes, close() }. */
function runtime(path) {
  const page = { raf: null, path };
  const raw = [];
  const notes = [];
  const rt = new Runtime({
    mode: 'measure',
    page: { rafTs: () => page.raf, path: () => page.path },
    poster: { raw: (stream, text) => raw.push([stream, text]), line: () => {} },
    log: (level, msg) => notes.push(msg),
  });
  const seen = [];
  rt.frameListeners.push((n, raf, call) => seen.push({ n, raf, call }));
  return {
    rt,
    page,
    seen,
    notes,
    rows: () => {
      rt.postFrames();
      return raw.filter(([s]) => s === 'frames').map(([, t]) => JSON.parse(t));
    },
    close: () => {
      rt.stop();
      rt.pressChannel.port1.close();
      rt.pressChannel.port2.close();
    },
  };
}

test('on the main thread the frame time is the rAF callback\'s, a rafAt given there is ignored, and a call outside rAF has none', () => {
  const r = runtime('webgpu');
  try {
    r.page.raf = 100;
    r.rt.drawn();
    r.rt.drawn(performance.timeOrigin + 90); // a build naming its own time inside a rAF callback
    r.page.raf = null;
    r.rt.drawn(); // after an await or in a timer
    r.rt.drawn(performance.timeOrigin + performance.now() - 5); // outside rAF, but not a worker build
    assert.deepEqual(r.seen.map((x) => x.raf), [100, 100, null, null]);
    assert.equal(r.rt.rafAtUsed, 0);
    assert.equal(r.rt.rafAtIgnored, 2);
    assert.deepEqual(r.notes.map((x) => x.kind), ['drawn-raf-at-ignored', 'drawn-raf-at-ignored']);
    assert.deepEqual(r.notes.map((x) => [x.msg.in_raf, x.msg.path]), [[true, 'webgpu'], [false, 'webgpu']]);
    const rows = r.rows();
    assert.deepEqual(rows.map(([n, raf]) => [n, raf]), [[1, 100], [2, 100], [3, null], [4, null]]);
    for (const [, , call] of rows) assert.equal(typeof call, 'number');
  } finally {
    r.close();
  }
});

test("a worker build's drawn(timeOrigin + ts) outside rAF gives its frame time; one later than now, earlier than the last frame's, or not a number is ignored", () => {
  const r = runtime('worker');
  try {
    const now = performance.now();
    const at = (ms) => performance.timeOrigin + ms;
    r.rt.drawn(at(now - 40));
    r.rt.drawn(at(now - 23.3));
    r.rt.drawn(at(now - 30)); // earlier than the last drawn frame's time
    r.rt.drawn(at(now + 5000)); // later than now
    r.rt.drawn('soon');
    r.rt.drawn(); // no time given: outside rAF
    r.rt.drawn(at(now - 6.7));
    const raf = r.seen.map((x) => (x.raf === null ? null : Math.round((x.raf - now) * 10) / 10));
    assert.deepEqual(raf, [-40, -23.3, null, null, null, null, -6.7]);
    assert.equal(r.rt.rafAtUsed, 3);
    assert.equal(r.rt.rafAtIgnored, 3);
    // the report's intervals: 16.7 ms and 16.6 ms between the three timed frames, and four drawn() calls outside rAF
    const rows = r.rows();
    assert.equal(rows.filter(([, x]) => x === null).length, 4);
    // inside a main-thread rAF callback the page's own rAF time wins, even for a worker build
    r.page.raf = now + 1;
    r.rt.drawn(at(now - 1));
    assert.equal(r.seen.at(-1).raf, now + 1);
    assert.equal(r.rt.rafAtIgnored, 4);
  } finally {
    r.close();
  }
});
