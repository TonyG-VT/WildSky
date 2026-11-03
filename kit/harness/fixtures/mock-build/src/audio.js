// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's sound. It plays no kit sounds, only one
// short generated tone when the piece starts, for the sound proof (proofs_before_1_0_0, measurement.sound),
// and none at all with ?sound=mute. The tone starts with the start control or, where the browser allows sound
// only after a tap, click or key, at the first one after it (start_screen; a controller button never counts).
// No timing in the piece comes from sound. How the sound stands shows on the page's root element, as
// data-m1-sound: 'off' (before the start), 'muted', 'starting' (asked to play, the browser hasn't answered),
// 'waiting' (the browser holds sound back until a tap, click or key), 'played', or 'none' (the browser can't
// play it).
//
// The tone is a WAV the page makes itself, played by an <audio> element from a blob: URL (the CSP's
// default-src allows blob:), not through Web Audio: in headless Chrome a fresh browser's first AudioContext
// blocks the page for about a quarter of a second while Chrome starts its audio service, and that stall at the
// start control voided the download job's window check, which counts rAF over the page's first 2 s
// (window-raf, 54.5 Hz against 60). An <audio> element's play() waits for the service without blocking.
// Not an example of good work: it exists so the harness has a build to prove itself on.

const TONE_HZ = 440;
const TONE_S = 0.25;
const RATE = 22050;
const PEAK = 0.04; // of full scale, fading to nothing over the tone

/** The tone as a 16-bit mono WAV file, as a blob: URL. */
function toneUrl() {
  const n = Math.round(RATE * TONE_S);
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const text = (at, s) => {
    for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i));
  };
  text(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  v.setUint32(16, 16, true); // the fmt chunk's size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // one channel
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true); // bytes a second
  v.setUint16(32, 2, true); // bytes a sample
  v.setUint16(34, 16, true); // bits a sample
  text(36, 'data');
  v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin((2 * Math.PI * TONE_HZ * i) / RATE) * PEAK * 32767 * (1 - i / n)), true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

export function createSound({ muted }) {
  let el = null;
  let played = false;
  let tries = 0;
  const show = (how) => {
    try {
      document.documentElement.dataset.m1Sound = how;
    } catch {
      /* nothing to show it on */
    }
  };
  show(muted ? 'muted' : 'off');

  /** Asks the element to play. Only the latest try's refusal counts, since a later one may be allowed. */
  function tryPlay() {
    const mine = ++tries;
    let p;
    try {
      p = el.play();
    } catch {
      if (!played) show('none');
      return;
    }
    if (!p || typeof p.then !== 'function') {
      played = true; // a browser whose play() returns nothing has started it
      show('played');
      return;
    }
    p.then(
      () => {
        if (played) return;
        played = true;
        show('played');
      },
      (e) => {
        if (played || mine !== tries) return;
        show(e && e.name === 'NotAllowedError' ? 'waiting' : 'none');
      },
    );
  }

  return {
    /** The start control was used: the tone plays now, or once the browser lets it. */
    start() {
      if (muted || el) return;
      try {
        el = typeof Audio === 'function' ? new Audio(toneUrl()) : null;
      } catch {
        el = null;
      }
      if (!el) {
        show('none');
        return;
      }
      show('starting');
      tryPlay();
    },
    /** A tap, click or key: where the browser held the sound back, it may start now. */
    gesture() {
      if (el && !played) tryPlay();
    },
  };
}
