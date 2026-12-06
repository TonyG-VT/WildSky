// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's faults. ?m1-fault=<name> switches one on,
// and each must fail its named check in node/test/e2e/. The faults that change the page as a whole are here;
// the rest act inside the part they break, each marked FAULT where it acts:
//
//   slow, outside, brand, reload, bad-golden, hide-player   here (called from main.js)
//   no-webgpu, no-recover, reload-twice, lost-roost,
//   error-text                                            main.js (the graphics device and its recovery)
//   backdate-marks                                        main.js (the m1:first-play mark)
//   late-input                                            input.js
//   walk-through, fall-through                            world.js (and player.js's fall rule)
//   no-reach, sink, slow-fall, clip, frozen-start         player.js (frozen-start's start flag: piece.js)
//   tally-lag, tally-wrong, skip-chime, roof-from-ground  piece.js
//   csp-wide                                              build.mjs (the dist/csp-wide/ copy of the page)
//
// Not an example of good work: it exists so the harness has a build to prove itself on.

/** Every fault DESIGN.md §11 names but csp-wide, which is a copy of the page rather than a switch. */
export const FAULT_NAMES = ['slow', 'no-webgpu', 'tally-lag', 'tally-wrong', 'skip-chime', 'roof-from-ground', 'outside', 'reload', 'no-recover', 'reload-twice', 'lost-roost', 'error-text', 'hide-player', 'slow-fall', 'late-input', 'brand', 'bad-golden', 'walk-through', 'fall-through', 'no-reach', 'sink', 'clip', 'frozen-start', 'backdate-marks'];

/** The faults the page's address switches on: one at most (?m1-fault=<name>). */
export function readFaults(params) {
  const name = params.get('m1-fault');
  return new Set(name ? [name] : []);
}

/** FAULT bad-golden: one golden answer changed (the first object answer: its tally one more, or its ok flipped). */
export function changeOneGoldenAnswer(result) {
  const c = result.cases.find((x) => Array.isArray(x.answers) && x.answers.some((a) => a && typeof a === 'object'));
  if (!c) return;
  const k = c.answers.findIndex((a) => a && typeof a === 'object');
  const a = c.answers[k];
  c.answers[k] = typeof a.tally === 'number' ? { ...a, tally: a.tally + 1 } : { ...a, ok: !a.ok };
}

/** FAULT outside: one fetch to another origin (.invalid never resolves; the page's CSP blocks it first). */
export function fetchOutside() {
  fetch('https://outside.invalid/m1-mock-outside', { mode: 'no-cors', cache: 'no-store' }).catch(() => {});
}

/** FAULT slow: a busy wait in every frame. */
export function busyWait(ms) {
  const until = performance.now() + ms;
  while (performance.now() < until) {
    /* busy */
  }
}

/** FAULT brand: an engine name in the title. */
export function brandTitle(title) {
  document.title = `${title} · PlayCanvas`;
}

/**
 * FAULT reload: one location.reload() 5 s into play (after the start control or a setup), once a session;
 * beforeReload() writes the page's snapshot first, so the reloaded page plays on from it.
 */
export function armReload(key, beforeReload) {
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
  } catch {
    return;
  }
  setTimeout(() => {
    beforeReload();
    location.reload();
  }, 5000);
}

/** FAULT hide-player: in 1% of frames the camera sits inside the ground under the player's feet. */
export function hidePlayer(cam, frameNo, feet) {
  if (frameNo % 100 !== 99) return cam;
  return { ...cam, position: [feet[0], feet[1] - 1, feet[2]], target: [feet[0] + 0.01, feet[1] + 0.8, feet[2]] };
}
