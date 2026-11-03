// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's input. Keys, a gamepad and touch, mapped
// as the kit's input table says (world.json inputs, from player.inputs): held moves and walk, presses for the
// rest, the left stick, the touch buttons and Tassel's touch area, and taps on the scene. Before the piece
// starts, any key, tap, click or controller button uses the start control (start_screen). Every input waits
// for the next frame the page draws, which takes it with take(). The late-input fault is marked FAULT where it
// acts. Not an example of good work: it exists so the harness has a build to prove itself on.

const HELD = new Set(['move_forward', 'move_back', 'move_left', 'move_right', 'walk']);

/**
 * opts: { world, canvas, tasselArea, faults, started() (whether the piece has started), start() (the start
 * control), gesture() (a tap, click or key: the sound may start only at one, start_screen) }.
 */
export function createInput({ world, canvas, tasselArea, faults, started, start, gesture }) {
  const codeAction = new Map();
  for (const [action, codes] of Object.entries(world.inputs.keys)) for (const c of codes) codeAction.set(c, action);
  const padAction = new Map(Object.entries(world.inputs.pad).map(([a, b]) => [b, a]));
  const heldCodes = new Set();
  let pressQ = [];
  let tapQ = [];
  let stick = [0, 0];
  const padPrev = [];
  let touchSeen = false;
  let lateInput = null;

  function heldActions() {
    const out = new Set();
    for (const c of heldCodes) {
      const a = codeAction.get(c);
      if (a && HELD.has(a)) out.add(a);
    }
    return out;
  }

  window.addEventListener('keydown', (e) => {
    heldCodes.add(e.code);
    const a = codeAction.get(e.code);
    if (a || e.code === 'Enter') e.preventDefault();
    if (e.repeat) return;
    gesture();
    if (!started()) {
      start(); // any key starts (start_screen)
      return;
    }
    if (a && !HELD.has(a)) pressQ.push(a);
  });
  window.addEventListener('keyup', (e) => heldCodes.delete(e.code));
  window.addEventListener('blur', () => heldCodes.clear());

  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') touchSeen = true;
    gesture();
    if (!started()) {
      start();
      return;
    }
    const t = e.target;
    const btn = t && t.closest ? t.closest('.btn') : null;
    if (btn) {
      pressQ.push(btn.dataset.does);
      return;
    }
    if (t === tasselArea) {
      pressQ.push('tap_tassel');
      return;
    }
    // a touch on the scene walks there, climbs, pushes or climbs down (BOC-16)
    if ((e.pointerType === 'touch' || e.pointerType === 'pen') && t === canvas) tapQ.push({ x: e.clientX, y: e.clientY, w: innerWidth, h: innerHeight });
  });

  // A touch lets a page start sound only once the finger lifts (Chrome at pointerup, WebKit at touchend and
  // click), so those may start a held tone too.
  for (const type of ['pointerup', 'touchend', 'click']) document.addEventListener(type, () => gesture(), { passive: true });

  /** Reads the first connected gamepad: a button going down is a press (any button starts), and the left stick. */
  function readPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && Array.from(pads).find((p) => p && p.connected !== false);
    if (!pad) {
      stick = [0, 0];
      return;
    }
    pad.buttons.forEach((b, i) => {
      const down = !!(b && (b.pressed || b.value > 0.5));
      if (down && !padPrev[i]) {
        if (!started()) start();
        else {
          const a = padAction.get(i);
          if (a) pressQ.push(a);
        }
      }
      padPrev[i] = down;
    });
    stick = [Number(pad.axes[0]) || 0, Number(pad.axes[1]) || 0];
  }

  return {
    readPad,
    /** This frame's input: { keys: Set<action> held, stick: [x, y], presses: [action], taps: [{ x, y, w, h }] }. */
    take() {
      readPad();
      let input = { keys: heldActions(), stick: [...stick], presses: pressQ, taps: tapQ };
      pressQ = [];
      tapQ = [];
      if (faults.has('late-input')) {
        // FAULT late-input: every input lands one frame late
        const now = input;
        input = lateInput ?? { keys: new Set(), stick: [0, 0], presses: [], taps: [] };
        lateInput = now;
      }
      return input;
    },
    /** Drops the presses and taps waiting (the start control and every setup start with none). */
    clear() {
      pressQ = [];
      tapQ = [];
      lateInput = null;
    },
    /** Whether a touch has been seen (the touch buttons show from then on). */
    get touchSeen() {
      return touchSeen;
    },
  };
}
