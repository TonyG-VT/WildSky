# The character files: Skywright and Rafi

Two game files, each one character with its skeleton, skin and every animation in one binary glTF:

- `skywright.glb`, built from the two Skywright exports Tripo made on its rig v3.0.
- `rafi.glb`, built from Rafi's rig-v3.0 export, plus seven animations carried over from his two older rig-v1.0
  exports and three chalk gestures made in code.

`tools/art/character_kit.py` builds both, every time, so don't edit the .glb files by hand: change the kit (or
the modules it uses, below) and rebuild. The hands come from `tools/art/hands.py`, the carried-over animations
from `tools/art/retarget.py` and the chalk gestures from `tools/art/gestures.py`. Their own headers explain them
in full; this page is what an engine needs.

## The files

| | `skywright.glb` | `rafi.glb` |
|---|---|---|
| Standing height (rest pose) | 1.25 m | 1.10 m |
| Bytes | 37,639,024 | 40,100,648 |
| Triangles | 20,039 | 19,569 |
| Vertices | 30,539 | 28,093 |
| Meshes, materials | 1 skinned mesh, 1 material (double-sided) | the same |
| Joints | 82: Tripo's 78 and 4 sockets | the same 82 |
| Animations | 16: 8 body actions and 8 hand poses | 23: 15 body actions and 8 hand poses |
| Textures, inside the file | colour 8192 x 8192 JPEG, normal 4096 x 4096 JPEG, metal and roughness 4096 x 4096 PNG (34.2 MB together) | the same sizes (34.5 MB) |
| `gltf-transform validate` | 0 errors; 2 warnings, both explained below | the same |

The textures are most of each file. No smaller web copies (KTX2 textures and so on) are made here.

## Axes, size and the root

- Metres. In glTF (and three.js): **+Y is up, the character faces +X, and its left is -Z** (its right is +Z).
  In Blender, where the kit works: it faces +X, its left is +Y and up is +Z.
- An engine whose characters face +Z turns the model a quarter turn about the up axis. In three.js that is
  `model.rotation.y = -Math.PI / 2` (on a parent of the loaded scene). In Unity, check which way it faces after
  import (importers convert glTF's axes to Unity's) and turn its parent until it faces +Z.
- The scene has one top node, `Armature`, with a uniform scale: 1.27847 on Skywright and 1.12758 on Rafi. That
  scale is how the kit sets the height, so everything under it (the joints, and any prop you hang on a socket)
  is scaled by it. Under `Armature` are the skinned mesh and `BoneRoot`, the top joint of the skeleton.
- Warning `NODE_SKINNED_MESH_NON_ROOT`: glTF ignores the transforms above a skinned mesh, and that is fine here:
  the mesh follows its joints, and the joints sit under the scaled `Armature`. Add the whole scene, not just the
  mesh node. Checked: the mesh's own vertex positions are already at full size (1.25 m and 1.10 m tall), and at
  the rest pose each joint's world matrix times its inverse bind matrix is the identity, so a viewer that follows
  glTF draws the characters at their height. A tool that also applies `Armature`'s scale to the mesh shows them
  1.28 or 1.13 times too big (`gltf-transform inspect`'s scene box, 1.60 m for Skywright, is that); check the
  height once after import.
- Warning `MESH_PRIMITIVE_GENERATED_TANGENT_SPACE`: the file has no tangents, so the engine works out the normal
  map's directions itself (three.js does this without being asked).
- The origin is on the ground: in the rest pose the soles are at height 0. The rest (bind) pose has the arms out
  to the sides with the palms down.
- The clips don't all stand the character over the origin. Where each clip puts the hips at its first frame
  (centimetres forward of the origin / to the character's left of it):

  | Skywright | forward / left | Rafi | forward / left |
  |---|---|---|---|
  | climb | 0 / 5 | chalk_mark, chalk_cross, chalk_write | -1 / 13 |
  | fall | 0 / 11 | cheer | -1 / 2 |
  | idle | 0 / 16 | clap | 1 / 6 |
  | jump | 1 / 9 | greet_01 | -1 / 10 |
  | push | 0 / 3 | idle | -1 / 13 |
  | **run** | **66** / 4 | jump | 0 / 8 |
  | turn | 0 / 34 (ends about 33 to the right) | look_around | -1 / 9 |
  | walk | 0 / 3 | **run** | **55** / 4 |
  | | | standing_relax | -1 / -1 |
  | | | turn | -1 / 29 (ends about 28 to the right) |
  | | | victory_celebration | -1 / 8 |
  | | | walk | -1 / 3 |
  | | | wave_goodbye_01 | -2 / 4 (seated) |

  Tripo made them this way. Crossfading between two clips slides the character by the difference (idle to run
  moves Skywright 66 cm forward), so an engine either corrects for it or the clips get re-centred in the kit
  (not done yet).
- In the clips the lowest point of the skin dips up to 3 cm below the ground, most of them 1.5 to 3 cm (Tripo's
  clips put the soles a little into the floor; in the rest pose they are exactly on it).

## The skeleton (Tripo rig v3.0)

82 joints. Tripo's 78:

- `BoneRoot` (at the hips in the rest pose, not on the ground) > `Hip` > `Pelvis` and the legs: `L_Thigh` >
  `L_Calf` > `L_Foot` > `L_ToeBase`, with the helpers `L_ThighTwist01/02`, `L_CalfTwist01/02`,
  `L_KneeShareBone` (and the same for `R_`).
- `Hip` > `Waist` > `Spine01` > `Spine02` > `NeckTwist01` > `NeckTwist02` > `Head` > `FacialBone` > `L_Eye`,
  `R_Eye`. The eyes have no skin on these meshes, so turning them shows nothing.
- `Spine02` > `L_Clavicle` > `L_Upperarm` > `L_Forearm` > `L_Hand`, with `L_UpperarmTwist01/02`,
  `L_ElbowShareBone` and `L_ForearmTwist01` > `L_ForearmTwist02` (and the same for `R_`). The two forearm twist
  bones are children of the forearm, not of the hand; the kit gives them skin so the forearm turns along its
  length instead of pinching at the wrist.
- **Fingers: 15 per hand**, each finger a chain of three under `L_Hand` / `R_Hand`:
  `L_Thumb1 > L_Thumb2 > L_Thumb3`, `L_Index1..3`, `L_Mid1..3`, `L_Ring1..3`, `L_Pinky1..3`, and the same with
  `R_`. On the four fingers 1 is the knuckle, 2 the middle joint and 3 the end joint; on the thumb 1 is its
  base at the wrist, 2 its knuckle and 3 its end joint.

And the kit's 4 sockets, `L_PalmSocket`, `R_PalmSocket`, `L_PinchSocket`, `R_PinchSocket` (see Sockets). They
are joints of the skin with no weight, so they move nothing.

Every vertex has at most 4 joint weights (glTF's JOINTS_0 and WEIGHTS_0).

## The animations

Every animation starts at 0 s. Keys come 30 times a second, one on every frame, with linear interpolation;
channels that never change are stored as two STEP keys. Every animation has 246 channels, translation, rotation
and scale for all 82 joints, so playing one sets the whole skeleton. Frames below are at 30 a second.

"Loops" means the last frame matches the first, so the clip can repeat. Where Tripo's own body motion doesn't
close, the hand system still makes the fingers loop, and the table says how far the body is off.

### Skywright

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `climb` | 0-103 | 3.433 | loops, but rises (below); the hands end 1.3 cm off their start | climbing; the hands close and open with the clip's own grip timing (closed while down by the belt, open on the way up) |
| `fall` | 0-90 | 3.000 | one-shot | falls back onto the ground; the hands brace, then press flat on the ground |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned; the right hand rests on the satchel |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot; the hands open while they are raised and moving fast |
| `push` | 0-94 | 3.133 | loops | made by the kit from the walk: legs walking slower, body leaning in about 30 degrees, both palms flat forward |
| `run` | 0-37 | 1.233 | the fingers loop; Tripo's body doesn't (the hands jump 26 cm at the seam) | run in place, soft fists |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below), relaxed hands |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands that follow the arm swing |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

### Rafi

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `chalk_mark` | 0-65 | 2.167 | one-shot | draws one tally mark on his chalk board with his right hand |
| `chalk_cross` | 0-70 | 2.333 | one-shot | draws the diagonal stroke across four marks that makes five |
| `chalk_write` | 0-85 | 2.833 | one-shot | writes a small 3 under the tally |
| `cheer` | 0-362 | 12.067 | the fingers loop; the body ends 2.6 cm off its start at the hands | carried over from rig v1.0: cheering, hands opening when raised |
| `clap` | 0-410 | 13.667 | the fingers loop; the body ends 3.6 cm off at the hands | carried over: clapping; the palms meet flat at each of the 51 claps |
| `greet_01` | 0-105 | 3.500 | one-shot | carried over: steps on the spot and waves with his right hand |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot |
| `look_around` | 0-467 | 15.567 | the fingers loop; the body ends 2.2 cm off at the hands | carried over: stands and looks around, hands relaxed |
| `run` | 0-37 | 1.233 | the fingers loop; Tripo's body doesn't (the hands jump 25 cm at the seam) | run in place, soft fists |
| `standing_relax` | 0-527 | 17.567 | loops | carried over: a relaxed standing idle |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below) |
| `victory_celebration` | 0-170 | 5.667 | loops (it ends on its start pose) | carried over: arms up, hands open overhead |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands |
| `wave_goodbye_01` | 0-197 | 6.567 | loops | carried over: **seated** (his hips 0.33 m up, the underside of his hips and thighs 0.21 m up, on nothing: it needs a seat that high) and waving goodbye with his **left** hand |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

The seven carried-over clips came from rig v1.0, which gave them no finger motion; the hand system gave them
their fingers. The chalk gestures start and end exactly on the first frame of `idle`, so they blend in and out of it.

### Movement inside the clips (root motion)

`BoneRoot` never moves, it only turns; `Hip` carries the travel. Walk, run and push stay in place: the game moves
the character.

- `climb`: the hips rise 1.36 m over the clip; `BoneRoot` turns up to 67 degrees in the middle and back. To
  repeat it, the game moves the character up by 1.36 m each time, or takes the rise out of the clip.
- `turn`: `BoneRoot` turns 177 degrees, and the hips move 67 cm (Skywright) or 57 cm (Rafi) toward the right
  the character faced at the start.
- `fall`: ends on the ground, the hips 38 cm lower, 9 cm back and 5 cm to the right; `BoneRoot` turned 57 degrees.
- `jump`: the hips go up 29 cm (Rafi) to 35 cm (Skywright) and land about 2 cm higher than they started.

## The hand poses and how to layer them

Eight short clips that hold one pose of both hands each. They are for laying over any body animation, on the
fingers only, when a hand has to hold or touch something:

| Clip | The hand |
|---|---|
| `hand_relaxed` | the natural resting curl: each finger bent at all three joints, a little more toward the little finger (about 20/30/12 degrees at the index, 35/45/20 at the little finger), the thumb gently bent beside the index |
| `hand_open` | open, fingers nearly straight but never locked (about 7-14 / 12-19 / 5-9 degrees) |
| `hand_soft_fist` | loosely closed |
| `hand_grip` | closed around a bar 3 cm thick |
| `hand_flat_press` | palm and fingers flat on a surface; the middle and end joints keep a slight curve |
| `hand_pinch` | thumb, index and middle fingertips meeting around a stick 1 cm thick (chalk, a bead); the ring and little fingers curled |
| `hand_point` | the index finger out, the others curled |
| `hand_cup` | fingers together and curved, the palm hollowed |

**These clips hold every other joint at the rest pose** (the arms out, palms down). Never play one on its own or
across the whole body: play it through a **finger mask**, a filter that lets the clip move only these bones.

- Both hands, 30 bones: `L_Thumb1-3`, `L_Index1-3`, `L_Mid1-3`, `L_Ring1-3`, `L_Pinky1-3` and the same with
  `R_`.
- One hand, 15 bones: the ones with that hand's `L_` or `R_`. Use one hand's mask when only that hand holds
  something.
- The wrist (`L_Hand`, `R_Hand`) is not in the mask: the body animation or the arm's IK keeps it.

Blend the pose in over a few frames when the hand closes (about 0.1 to 0.2 s), and out again when it lets go.

**three.js.** Split the body clip so its own finger tracks can be faded against the pose, and keep the two
finger weights adding up to 1:

```js
import * as THREE from 'three';

const RIGHT_FINGERS = /^R_(Thumb|Index|Mid|Ring|Pinky)[123]\./;   // one hand; /^[LR]_(...)[123]\./ for both

function split(clip, mask) {   // [the masked tracks, the rest]
  return [
    new THREE.AnimationClip(clip.name + '_fingers', clip.duration, clip.tracks.filter((t) => mask.test(t.name))),
    new THREE.AnimationClip(clip.name + '_body', clip.duration, clip.tracks.filter((t) => !mask.test(t.name))),
  ];
}

const mixer = new THREE.AnimationMixer(gltf.scene);
const find = (name) => THREE.AnimationClip.findByName(gltf.animations, name);
const [walkFingers, walkBody] = split(find('walk'), RIGHT_FINGERS);
const [gripFingers] = split(find('hand_grip'), RIGHT_FINGERS);

const body = mixer.clipAction(walkBody).play();          // everything except the right hand's fingers
const fingers = mixer.clipAction(walkFingers).play();    // the walk's own right-hand fingers
fingers.syncWith(body);
const grip = mixer.clipAction(gripFingers).play();

function setGrip(w) {            // 0 = the walk's own fingers, 1 = closed on the bar; ease w over ~0.15 s
  fingers.setEffectiveWeight(1 - w);
  grip.setEffectiveWeight(w);
}
setGrip(0);
```

**Unity.** Make an Avatar Mask with only the finger bones ticked (a Generic rig: the Transform list; a Humanoid
rig: the Left Fingers or Right Fingers part). Put the hand pose on its own Animator layer above the body layer,
with that mask and Override blending, and raise the layer's weight from 0 to 1 when the hand closes.

**Godot.** In an AnimationTree, a Blend2 node with its filter on and only the finger tracks ticked: the body
animation into its first input, the hand pose into its second, the blend amount from 0 to 1.

## Sockets: props and hand IK

Four joints the kit adds, each a child of a hand joint. They have no skin weight, so they move nothing; they ride
with the hand and give it fixed points for props and for IK.

| Socket | Where (rest pose) | Its axes |
|---|---|---|
| `L_PalmSocket`, `R_PalmSocket` | the centre of the palm, on its skin; 4.5 to 5.3 cm from the wrist | **+Y** along the hand toward the middle fingertip; **+Z** straight out of the palm; **+X** = Y x Z |
| `L_PinchSocket`, `R_PinchSocket` | where the thumb, index and middle fingertips meet in `hand_pinch`, the middle of the held stick; 7.6 to 8.3 cm from the wrist | **+Y** along the held stick, out past the fingertips; **+Z** square to the stick, on the palm's side; **+X** = Y x Z |

+X points toward the thumb on the right hand and toward the little finger on the left: the two hands are
mirror images, but both sockets are ordinary right-handed frames, so a prop is never turned inside out. A
symmetric prop (a bar, a stick, a ball) sits the same in either hand; one with a distinct thumb side needs a
mirrored copy for the other hand. The socket axes in the file were checked against the hand's own joints:
PalmSocket +Y lies along wrist-to-middle-knuckle and +Z along the palm's normal, both within a degree.

**A prop.** Model it with its length along +Y and its top along +Z, and hang it on the socket. Remember the
`Armature` scale: a prop under a socket is scaled by 1.27847 (Skywright) or 1.12758 (Rafi). In three.js,
place the prop in the world first and then `socket.attach(prop)`, which keeps its world size; or divide its scale
by the socket's world scale.

Where the kit's own held objects sit (metres, in each socket's axes):

| | Skywright left | Skywright right | Rafi left | Rafi right |
|---|---|---|---|---|
| `hand_grip`'s bar (3 cm thick) against PalmSocket: its centre line passes through | (0.001, 0.013, 0.010) | (-0.002, 0.015, 0.011) | (-0.007, 0.018, 0.017) | (0.005, 0.017, 0.015) |
| the bar's direction (X, Y, Z) | (-0.99, 0.17, 0) | (1.00, 0.09, 0) | (-0.89, 0.45, 0) | (0.92, 0.40, 0) |
| `hand_pinch`'s stick (1 cm thick, 6 cm long) against PinchSocket | centred on the socket, along +Y, its tip 3 cm out along +Y | the same | the same | the same |

So the bar runs across the palm, along the socket's X, tipped 5 to 27 degrees toward the fingers (the slant of a
real power grip), its centre line 1.0 to 1.7 cm out from the palm socket.

**Hand IK, for example a hand on a ladder rung:**

1. Decide where the palm socket must be: turned so its X runs along the rung (tipped toward +Y as in the table)
   and its +Z points at the rung, and placed so the rung's centre line passes through the table's point (about
   1.0 to 1.7 cm out along +Z and 1.3 to 1.8 cm along +Y).
2. Work out where that puts the hand joint. The socket's transform inside the hand joint is fixed (it's in the
   file), so: hand target = socket target x inverse(socket's local transform). Build the socket target with
   the socket's world scale in it, so the units match.
3. Solve a two-bone IK on the arm, `L_Upperarm` and `L_Forearm` (or `R_`), so `L_Hand` reaches the hand target's
   position, with the elbow pointing down and out; then give `L_Hand` the target's rotation.
4. Share the hand's turn about the forearm with the twist bones, as the baked clips do: `L_ForearmTwist01` turns
   by half of it and `L_ForearmTwist02`, its child, by the other half on top. Without this a strongly turned
   hand pinches the wrist.
5. Blend `hand_grip` in on that hand's 15 finger bones (above) as the hand arrives, and out as it lets go.

The same works with `hand_flat_press` for a palm flat on a surface, and with `hand_pinch` and PinchSocket for
something small held in the fingertips.

In three.js, the fixed part of step 2:

```js
const hand = gltf.scene.getObjectByName('R_Hand');
const socket = gltf.scene.getObjectByName('R_PalmSocket');
socket.updateMatrix();
const handFromSocket = socket.matrix.clone().invert();   // the socket's local transform, inverted, once

// each frame, after the mixer: targetPos and targetQuat place the palm socket on the rung
const s = socket.getWorldScale(new THREE.Vector3());
const socketTarget = new THREE.Matrix4().compose(targetPos, targetQuat, s);
const handTarget = socketTarget.multiply(handFromSocket);  // where R_Hand must be; solve the arm toward it
```

three.js ships `CCDIKSolver` (in `examples/jsm/animation/`), or a small two-bone solve of your own. In Unity, the
Animation Rigging package's Two Bone IK Constraint (Root `R_Upperarm`, Mid `R_Forearm`, Tip `R_Hand`) with its
target placed at the hand target, or for a Humanoid avatar the Animator's IK goals for the hands.

## Rafi's chalk board

The chalk gestures were made for a default board (`gestures.py`), so the game's board has to stand where they
expect it, or the chalk misses the slate:

- An upright, flat writing surface (not tilted), facing Rafi squarely.
- Its anchor, the centre of the tally group, is 0.80 m above the ground, 0.30 m in front of his hips and 0.07 m
  to the right of their centre line, so the chalk lands in front of his right shoulder and he writes with his
  elbow bent.
- Measured from the model's origin (his idle stands about 13 cm to the left of it), the anchor is at
  **x = 0.291, y = 0.80, z = -0.0625 m in glTF axes** (0.291 forward, 0.80 up, 0.0625 to his left), and the
  writing surface is the plane **x = 0.291 m**, facing back toward him.
- The strokes, on the slate from the anchor, as Rafi sees it: a tally mark is a 9 cm vertical line through the
  anchor, drawn top to bottom; marks in a group sit 3.2 cm apart (four span 9.6 cm); the cross runs from 6 cm
  left and 3.5 cm up to 6 cm right and 3.5 cm down; the numeral is 7 cm tall and 5 cm wide, its centre 10.5 cm
  below the anchor.
- The check renders used a slate 0.56 m wide and 0.40 m tall, centred left-right on the anchor with its top
  0.12 m above it (so from 0.52 to 0.92 m above the ground).
- The animations move Rafi only. The game draws the marks: each chalk animation carries its timing in its glTF
  `extras`, for example `chalk_mark`:

  ```json
  {"chalk_touch_s": [0.6667], "chalk_lift_s": [1.0333], "chalk_seconds": 2.1667,
   "chalk_board_anchor_m": [0.2909, 0.0625, 0.8]}
  ```

  The chalk is on the slate from each `chalk_touch_s` to the matching `chalk_lift_s` (seconds from the clip's
  start): `chalk_mark` 0.667 to 1.033 s, `chalk_cross` 0.667 to 1.133 s, `chalk_write` 0.667 to 1.600 s. Reveal
  the stroke between those times. **`chalk_board_anchor_m` is in Blender's axes** (forward, his left, up), so in
  glTF it is (x, z, -y) = (0.2909, 0.8, -0.0625).
- The chalk in his hand: show a stick 1 cm thick and 6 cm long on `R_PinchSocket`, along its +Y, centred on it.
  Checked on this file: during every touch the tip stays within 0.2 mm of the writing surface, and his right
  hand stays at least 9 mm in front of the slate.
- To draw a mark somewhere else on the board (the second, third and fourth tallies), the game moves the hand by
  the same offset with IK; the clips draw only at the anchor.
- That Rafi chalks right-handed and where the board stands are working choices made in `gestures.py`, not yet
  confirmed by the game's owner. If either changes, change `gestures.py` and rebuild.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.25 --push --fps 30 --start-at-zero --hands --out art/3d/characters/skywright.glb art/3d/source/tripo/skywright/anim-a/tripo-out/sky-anim-a-bfb7503f/model.glb art/3d/source/tripo/skywright/anim-b/tripo-out/sky-anim-b-d169bfe4/model.glb
```

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.1 --fps 30 --start-at-zero --hands --chalk --retarget art/3d/source/tripo/rafi/anim-a/tripo-out/rafi-anim-a-ab6b888d/model.glb --retarget art/3d/source/tripo/rafi/anim-b/tripo-out/rafi-anim-b-2700988f/model.glb --retarget-actions cheer,clap,greet_01,look_around,standing_relax,victory_celebration,wave_goodbye_01 --out art/3d/characters/rafi.glb art/3d/source/tripo/rafi/anim3/tripo-out/rafi-anim3-45a9e079/model.glb
```

These two commands made the files described here. On this Mac, Skywright takes about a minute and Rafi about two
and a half. Both need Blender 5.2. Then check each file:

```
PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" npx gltf-transform validate art/3d/characters/rafi.glb
```

The inputs: Skywright's two rig-v3.0 exports (`anim-a`: climb, fall, idle, jump; `anim-b`: run, turn, walk);
Rafi's rig-v3.0 export (`anim3`: idle, jump, run, turn, walk) and his two rig-v1.0 exports (`anim-a`: cheer,
clap; `anim-b`: greet_01, look_around, standing_relax, victory_celebration, wave_goodbye_01).

| Option | What it does |
|---|---|
| `--height M` | the standing height in metres, as a scale on `Armature` |
| `--out FILE` | the file to write |
| `--push` | adds `push`, made from `walk` |
| `--fps 30` | sets the scene to 30 frames a second before importing, the rate Tripo keys at, so every key lands on a frame and the loops close (without it the scene stays at Blender's 24) |
| `--start-at-zero` | starts every animation at 0 s (Tripo's start a frame in, which an engine plays as a short stall at each loop) |
| `--hands` | the hand system: natural fingers on every clip, the hand skin-weight fix, the 8 hand pose clips and the 4 sockets |
| `--chalk` | Rafi's three chalk gestures with their timing in `extras` (needs `--hands`, which gives them the chalk hold) |
| `--retarget FILE` | carries the animations of an older rig-v1.0 file of the same character onto the first file's skeleton; repeatable |
| `--retarget-actions a,b` | only these animations from the `--retarget` files (by default, every one the first files don't have) |

The kit's order: import, carry over (retarget), push, hands on every clip, the chalk gestures (made from the idle
as the hand system left it, then given the chalk hold), the hand pose clips and sockets, scale, export.

`tools/art/hand_renders.py` makes close-up renders of the hands of any built file (its header lists the views,
strips, poses and stress tests); run it with `--fps 30` for these files.

## Known issues

- `run` doesn't loop cleanly: Tripo's body motion jumps at the seam (the hands by 25 to 26 cm). Its fingers loop.
- `cheer`, `clap` and `look_around` end 2 to 4 cm off their start at the hands (the clips as Tripo made them).
- The clips stand the character in different places (the table under Axes); `run` is 55 to 66 cm forward.
- `climb` rises 1.36 m and `turn` travels sideways: the game has to follow the root motion (above).
- `wave_goodbye_01` is seated and needs a seat about 0.21 m high under him.
- `greet_01` steps on the spot while he waves.
- Where Tripo's clips push a hand into the body, the hand system turns the upper arm out by the least that
  clears it, at most 25 degrees. On Skywright that cap leaves some sinking: `climb`'s right hand up to 2.2 cm,
  `jump`'s left hand 1.8 cm, `fall`'s hands up to 1.1 cm. On Rafi up to 0.4 cm remains (a 2 mm fleck of his
  overalls shows through the back of his left hand in `idle` close-ups).
- The chalk gestures have that keep-out turned off, so it never pulls the chalk off its strokes; in them his
  right hand sinks up to 3 mm into his side at times (his idle has 2 mm).
- In a full fist (a stress test, not one of the poses) the skin folds at the knuckles.
- The eye bones have no skin, so where `chalk_*` turns his eyes toward the chalk, only his head's turn shows.
