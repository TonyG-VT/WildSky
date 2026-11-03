// TEST FIXTURE ONLY (kit/harness/DESIGN.md §11): the mock build's test hook, window.__m1 (kit/m1-roost.yaml
// test_hook): every function, and the state() object in the shape test_hook.state_fields gives (DESIGN.md
// §4), read from the running page. The page's clock for pause(), resume() and step() is here too; main.js's
// frame loop reads it. Not an example of good work: it exists so the harness has a build to prove itself on.

/** The frame loop's clock: paused, the steps waiting while paused, and the times the loop last moved and drew. */
export function createClock() {
  return { paused: false, steps: [], lastSimTs: null, lastDrawTs: null, carry: 0 };
}

/**
 * One frame's state() (test_hook.state_fields, in their order): ps is the piece's own part (piece.js
 * pieceState()), cam the camera this frame used, touchTargets the targets showing, renderSize the canvas's
 * size, and assets whether the graphics device is up.
 */
export function stateOf({ frame, tier, ps, cam, touchTargets, renderSize, assets }) {
  return {
    frame,
    time_ms: performance.now(),
    tier,
    started: ps.started,
    done: ps.done,
    ready: { collisions: true, sounds: true, assets },
    player: ps.player,
    camera: cam,
    vis_points: ps.vis_points,
    bodies: ps.bodies,
    touch_targets: touchTargets.map((t) => ({ does: t.does, rect: [...t.rect] })),
    tassel: ps.tassel,
    wind: ps.wind,
    gearlings: ps.gearlings,
    perches: ps.perches,
    tally: ps.tally,
    line: ps.line,
    render_size: [renderSize[0], renderSize[1]],
    roost_core: ps.roost_core,
  };
}

/**
 * The hook. page: { world, events (the one events array for the whole page), clock, piece, state() (the last
 * frame's state()), clearInput(), afterSetup() (what a setup or reset starts besides the piece: the reload
 * fault's timer), loseDevice() }.
 */
export function createHook(page) {
  const { world, events, clock, piece } = page;
  return {
    version: world.hook_version,
    state() {
      return page.state();
    },
    events,
    setup(name) {
      if (typeof name !== 'string' || !world.ids.setups.includes(name)) throw new Error(`no setup ${String(name)}`);
      piece.resetTo(name);
      page.clearInput();
      page.afterSetup();
    },
    reset() {
      piece.resetTo('start');
      page.clearInput();
      page.afterSetup();
    },
    pause() {
      clock.paused = true;
      clock.steps = [];
    },
    resume() {
      clock.paused = false;
      clock.steps = [];
      clock.lastSimTs = null;
      clock.lastDrawTs = null;
    },
    step(ms) {
      if (!clock.paused) throw new Error('step() needs pause() first');
      const v = Math.round(Number(ms));
      if (!(v >= 0)) throw new Error('step(ms) needs a number of milliseconds');
      clock.steps.push(v);
    },
    loseDevice() {
      page.loseDevice();
    },
    camera: {
      play(samples) {
        const s = Array.from(samples)
          .map((x) => ({ t_ms: Number(x.t_ms), position: [...x.position].map(Number), target: [...x.target].map(Number), fov: Number(x.fov) }))
          .sort((a, b) => a.t_ms - b.t_ms);
        piece.W.cam = { ...piece.W.cam, mode: 'play', samples: s, from: piece.W.t };
      },
      auto() {
        piece.W.cam = { ...piece.W.cam, mode: 'auto', samples: [], from: piece.W.t, last: null };
      },
    },
    puppet: {
      walk(points, speed) {
        return piece.puppetWalk(Array.from(points), speed);
      },
    },
  };
}
