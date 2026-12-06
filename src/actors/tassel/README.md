# Tassel's runtime

Tassel is the child's companion: a brass bead with modelled eyes behind glass, brass lids, and a yarn tail skinned to
a 21-joint chain (`aw-tassel@1.0.0` in the library; its file's own notes are `art/3d/tassel/README.md` in the
Aetherwild repo). The file's five clips are reference only: this code moves the eyes, the lids, the tail and the body,
by the rules the file writes in its root node's extras (`tail.point`, `tail.stream_wave`, `eyes.look`, `eyes.blink`),
read at load, so a rebuilt Tassel brings its own numbers.

- `core/` is the motion with no engine import (Node runs and tests it as it is): `rules.ts` reads the extras and
  throws on a missing key, `tail.ts` is the tail (a port of `tools/art/tassel_kit.py`'s rules), `eyes.ts` the gaze,
  the blink and the seeded blinks and darts, `body.ts` the float and the wiggle, `mover.ts` the stand-in mover,
  `motion.ts` all of it together (`TasselMotion`).
- `tassel.ts` is the thin PlayCanvas 2.24.0 layer: `createTassel()` and the `Tassel` class, which writes the motion's
  pose onto the file's nodes every frame.

## Making a Tassel in the game

```ts
import { createTassel } from '../actors/tassel/index.ts';

// container: Tassel's GLB loaded as a PlayCanvas 'container' asset (tassel.glb, or a web copy that keeps the
// node names and the root node's extras; otherwise pass options.extras).
const tassel = createTassel(container, { seed: 'tassel', position: [x, y, z] });
app.root.addChild(tassel.entity);     // both of the file's roots, `tassel` and `tail`; keep it at the origin

// every frame, on the game clock (seconds of game time; 0 is fine):
tassel.setWind(worldWind);            // m/s, world space: the tail streams in the wind minus Tassel's own velocity
tassel.update(dt);
```

Positions are in the space of `tassel.entity`'s parent (world space when the entity sits at the origin, unturned).
Nothing reads the wall clock or `Math.random`: the same calls on the same game times give the same poses. `update`
takes only forward time (`dt` 0 or more). The blinks and darts are pure functions of game time, but the tail, the
smoothed air and the mover carry their state from frame to frame, so after the game clock rewinds or seeks, make a
new Tassel (or `place()` it) rather than feeding a negative `dt`.

## The calls

| Call | What it does |
|---|---|
| `update(dt)` | One frame of `dt` game seconds: moves Tassel and writes its pose on the nodes. Returns the pose. |
| `setWind(v)` | The world's wind (m/s). The tail follows the air Tassel feels, the wind minus its own velocity, by the file's air rule: a smoothed air (`air_follow_s`), the side it keeps round the seam (its own 15 deg zone, held out to 20 deg for 1 s after a change), the base pose following the rule's (`pose_follow_s`), the travelling wave on top, a small wave in calm air and all of it by 4 m/s. |
| `place(p)` | Puts Tassel at a point at once (no velocity from the jump). |
| `moveTo(target)` | The stand-in mover (below): Tassel goes smoothly to a point, or follows a function of a point read every frame (a shoulder that moves). Its velocity streams the tail. |
| `lookAt(target \| null)` | Both eyes look at a point or a moving thing: one shared gaze from the eyes' midpoint in body space, both eyeballs turned by the same yaw and pitch from their rest turns (rest x yaw x pitch), within 13 deg (`look_limit_deg`). A new target is reached with a dart. `null`: back to the rest gaze with its small darts. |
| `info.gaze` | `yaw`, `pitch` (radians, the eyes' turn) and `leftYaw`, `leftPitch`: what is left past the limit, for the caller to turn Tassel by (`turnBy`), unless the rig owns the root's turn (`turnRoot: true`). |
| `turnBy(yaw, pitch)`, `setTurn(yaw, pitch)` | Turns `tassel` (radians: yaw about +Y, positive toward its left; pitch positive tips the face down). |
| `pointTail(target)` | The tail points at a point (or a moving thing) by `tail.point`: round Tassel's side, never over the cap or in front of the face, the bend spread over the first 15 joints, steep goals lifting behind the head, a 0.6 s swing that arrives moving (`arrival_k`), the overshoot carried past the point's pose (peak 1.047 of the way) and settling. A new goal while pointing swings from the pose on screen; the goal crossing the seam outside the 5 deg side zone blends round the other side. |
| `releaseTail()` | Back to streaming, blended from the pose on screen over `swing_s`. |
| `dartToward(point, metres)` | Tassel darts that far toward a point with the mover; the tail streams behind by its own velocity. |
| `showTheWay(goal, { viewDir, aheadWithinDeg, dartMetres })` | The direction's rule (section 4): a goal within `aheadWithinDeg` of the view (the camera's forward) is ahead, so the eyes turn to it and Tassel darts `dartMetres` toward it, tail streaming; any other goal gets the tail's point. The caller gives the angle and the distance: the file's held-point check uses 30 deg as where a held point can't read along the view's axis (`tail.point.held_views.goal_off_view_axis_min_deg`), and the kit measured the dart with 0.25 m. Returns `'ahead'` or `'tail'`. |
| `flick()` | The help offer's tail flick: one short burst of the happy wiggle's swish (`swish_scale` 2, `swish_hz` 2.5), eased in and out over `swing_s` the way `tail.stream_wave.how` says (the wave's rate and size ease together, so nothing jumps). The chime is the sound's. |
| `wiggle(blendS?)` | The happy wiggle: the reference clip's two hops with the side-to-side wiggle, the swish on the tail and a blink at the end, from whatever pose is on screen, blended in and out over `blendS` (default `swing_s`). |
| `tailWorldPoints()` | The tail's joints as the engine has them (for checks). |

Tassel's smile is fixed: the file has no talking shapes, and this code adds none.

## Options (`createTassel(container, options)`)

Every option the file doesn't settle is a parameter with a default and its source; the lead or the user settles them.

| Option | Default | Where the default comes from |
|---|---|---|
| `seed` | (required) | a name, never the time: the eyes' blinks and darts draw from it (`tassel/eyes/blinks`, `tassel/eyes/darts`) |
| `blinks`, `darts` | `true` | |
| `life.blinkGapS` | `[2, 5]` s | Claude's working default: about a person's resting blink rate (15 to 20 a minute) |
| `life.dartHoldS` | `[2.8, 6.5]` s | Riverheart's glance hold (`src/actors/glances.ts`, `ALIVE.held`) |
| `life.dartBackShare` | `0.3` | Riverheart's glances (`ALIVE.held.ahead`) |
| `life.dartDeg` | `[2, 6]` deg | Claude's working default: "small", under half the 13 deg limit |
| `life.dartS` | `1/24` s | the character-motion skill: eyes reach a new look in one frame at 24 a second |
| `turnRoot` | `false` | the caller turns Tassel by `info.gaze`'s leftover; `true` lets the rig do it |
| `rootTurnS` | `0.5` s | Claude's working default: the file's own follow time (`pose_follow_s`) |
| `flickHoldS` | `0` s | Claude's working default: the shortest burst the swish's way in and out allows |
| `mover.followS`, `mover.maxSpeedMps` | `0.5` s, `2` m/s | Claude's working defaults: the file's follow time, and the speed the kit flew its sudden changes at |
| `float`, `wiggle` | the kit's numbers | `FLOAT_FROM_KIT`, `WIGGLE_FROM_KIT`: what `tassel_kit.py` keyed the `idle` and `happy_wiggle` clips with (proven equal to the clips' keys) |
| `extras` | read from the container | pass the root node's extras when a web copy drops them |

**The mover is a stand-in** for the Copy A job to replace: a critically damped follow with a top speed and a guard
that never carries Tassel past its target.

## In PlayCanvas (checked on 2.24.0)

- **Dotted names.** The glTF parser names each entity exactly as its node (`eye.L.ball`, `tail.01`); `findByName`
  matches whole names and `findByPath` splits only on "/", so the dots never split a name. The anim system's curve
  paths are arrays of names, so the file's reference clips bind too. The skin finds its 21 bones with `findByName`
  and quietly falls back to the mesh's own entity for a name it can't find, so `createTassel` checks every bone and
  throws instead.
- **The tail's bounds.** The yarn swings up to about 0.45 m from where it was exported. PlayCanvas 2.24.0 bounds a
  skinned mesh from per-joint boxes moved by the joints' matrices, and updates those matrices before culling for every
  skinned mesh in the layers, so the tail's culling box follows its joints by itself. A custom box (`setCustomAabb`)
  turns that update off: never set one on the tail.
- **The slerp past 1.** The overshoot is `S (S^-1 P)^x` with x up to about 1.047, computed in `core/vec.ts`
  (`qslerp`), never with an engine slerp that might stop at 1.

## Not here

Tassel's place in the lesson, the help ladder, its lines and its mouth (the smile is fixed), the thinking knot, the
mimes, glow effects and its tail length (0.30 m as built) are other jobs'. The goals within about 50 deg of straight
ahead don't read as a tail's point from behind (the file's held-point check logs them as pending the lead's
decision); `showTheWay` sends them to the eyes and the dart, by the direction's rule.

## Checks

From the worktree root, with Node 22 (`PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`):

- `node --disable-warning=ExperimentalWarning --test 'engine-tests/standins/tassel/test/*.test.ts'` (25 tests)
- `node --disable-warning=ExperimentalWarning engine-tests/standins/tassel/node/compare-clips.ts` (the runtime against
  the file's own clips)
- `node_modules/.bin/tsc -p engine-tests/standins/tassel/tsconfig.core.json` (the core, strict, no DOM, no engine)
- `node engine-tests/standins/tassel/run.mjs --film all` (PlayCanvas on WebGPU: the checks, the measures, the films)
