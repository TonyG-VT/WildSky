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
| Bytes | 41,633,724 | 40,094,228 |
| Triangles | 20,039 | 19,569 |
| Vertices | 30,539 | 28,093 |
| Meshes, materials | 1 skinned mesh, 1 material (double-sided) | the same |
| Joints | 82: Tripo's 78 and 4 sockets | the same 82 |
| Animations | 16: 8 body actions and 8 hand poses | 23: 15 body actions and 8 hand poses |
| Textures, inside the file | colour 8192 x 8192 JPEG, normal 4096 x 4096 JPEG, metal and roughness 4096 x 4096 PNG (38.2 MB together; the colour texture is stored again, at JPEG quality 92, after the strap repaint under Rebuild, 11.9 MB of it) | the same sizes (34.5 MB; the colour texture as Tripo made it, 9.0 MB) |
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
close ("closed by the kit" below), the hand system closes it before anything else: each body bone's seam is
spread over the first and last 20 frames (10 on the short run), so the last frame leads into the first with no
jump and no change of speed, and the fingers loop too. Measured on these files, at every looping clip's seam each
joint is within 0.1 degrees of the first frame and the hands and feet within 0.1 cm. (`climb` loops in its pose
but rises, below.)

### Skywright

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `climb` | 0-103 | 3.433 | loops (closed by the kit), but rises and moves forward (below) | a run-up with soft fists, a jump, then a mantle onto a ledge whose top is 1.335 m up and whose front edge (the lip) is 0.45 m in front of the origin: the hands come up past the lip and both palms come down flat on the top, 3.5 cm past the lip, and stay planted through the pull-up (the right palm lands at f44 and is still to f62, then rolls up onto its fingers, which leave the top after f64; the left is still from f50 to f57); the hips rise only as fast as the planted right arm allows, so from f44 to the end something always holds the body up: a hand, then the thighs resting on the lip (f65), then the left foot on the top (from f66); after each palm lifts, its hand eases into a relaxed curl over about 8 frames; the body climbs up the ledge's face without going into it and over the lip, the right foot stands on the top from f89 to f96 while the left steps, and the character ends on the ledge top in mid-stride, as the clip began; the game's ledge must be at that place (below) |
| `fall` | 0-90 | 3.000 | one-shot | falls back onto the ground; the hands brace, then come down onto the ground and stay planted to the end without sliding: the left hand on its back, as the clip brings it down, the fingers curled (it touches at f51 and is still from f52), the right palm down and flat, the fingers keeping a slight bend (it touches at f53 and is still from f54); from f52 the body settles onto the ground over a third of a second, so for the last 20 frames he lies on it: the hips and satchel on the ground, the back of the jacket 1.6 to 1.8 cm above it (the small of the back), the head coming to rest on it (0.3 to 0.6 cm above it from f78); the arms stay above the ground but for the left forearm, which lies up to 0.6 cm into it from about f63 (Known issues) |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned; the right hand rests on the satchel |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot; the hands open while they are raised and moving fast; the free wrists swing half as far as in Tripo's clip, round a rest a little toward the palm, so they don't flap at each arm pump (bent back at most 27 degrees) |
| `push` | 0-94 | 3.133 | loops | made by the kit from the walk: short, heavy steps further back, the spine leaning 36 degrees into the push and the head up; both palms stay planted flat on an upright surface in front of the character (the plane 0.309 m in front of the origin, the palm sockets 0.79 m up) while the arms take up the body's bob |
| `run` | 0-37 | 1.233 | loops (closed by the kit) | run in place, soft fists |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below), relaxed hands |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands that follow the arm swing |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

### Rafi

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `chalk_mark` | 0-65 | 2.167 | one-shot | draws one tally mark on his chalk board with his right hand |
| `chalk_cross` | 0-70 | 2.333 | one-shot | draws the diagonal stroke across four marks that makes five |
| `chalk_write` | 0-105 | 3.500 | one-shot | writes a small 3 under the tally, slowing almost to a stop where its two curves meet |
| `cheer` | 0-362 | 12.067 | loops (closed by the kit) | carried over from rig v1.0: cheering, hands opening when raised |
| `clap` | 0-410 | 13.667 | loops (closed by the kit) | carried over: clapping; at each of the 56 claps the palms meet palm to palm (the closest skin 1 to 1.5 mm apart, the palm centres 0.9 cm, the palms within 1.5 degrees of square to each other), the fingers keeping a slight bend and the thumbs along the index fingers; between claps the hands open a little more, each finger a little after the one before |
| `greet_01` | 0-105 | 3.500 | one-shot | carried over: steps on the spot and waves with his right hand raised beside his hat, palm forward (from about f44 to f61), the arm kept clear of his face and hat |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot; the free wrists swing half as far as in Tripo's clip, round a rest a little toward the palm, so they don't flap at each arm pump (bent back at most 30 degrees) |
| `look_around` | 0-467 | 15.567 | loops (closed by the kit) | carried over: stands and looks around, hands relaxed |
| `run` | 0-37 | 1.233 | loops (closed by the kit) | run in place, soft fists |
| `standing_relax` | 0-527 | 17.567 | loops (closed by the kit) | carried over: a relaxed standing idle |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below) |
| `victory_celebration` | 0-170 | 5.667 | loops (it ends on its start pose) | carried over: arms up, hands open overhead |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands |
| `wave_goodbye_01` | 0-197 | 6.567 | loops (closed by the kit) | carried over: **seated** (his hips 0.33 m up, the underside of his hips and thighs 0.21 m up, on nothing: it needs a seat that high) and waving goodbye with his **left** hand |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

The seven carried-over clips came from rig v1.0, which gave them no finger motion; the hand system gave them
their fingers. Their arms and legs are carried over with a soft reach (`retarget.py`): near full stretch the
hand or foot eases off instead of locking the limb, so an elbow keeps at least 9 degrees of bend and a knee 2,
and no joint snaps straight and bent again from one frame to the next.

The chalk gestures start and end exactly on the first frame of `idle`, so they blend in and out of it: the right
hand starts open and relaxed as in the idle, closes on the chalk while it reaches, and opens again on the way
back. That holds only near the idle's first frame: the idle's feet wander from it (up to 13 cm, the left foot at
about f240), so a cross-fade from most idle frames would slide his feet. Start a chalk gesture when the idle is
within a few frames of its start, or blend with the feet held in place by IK.

The hands touch what is around them: in `push` the palms stay flat on the wall, in `climb` on the ledge top and in
`fall` on the ground (the right palm flat, the left hand on its back), without sliding (the arms
bend to keep them still), and the clap's palms meet. The game's
surfaces have to be where the clips expect them: the push's wall is the upright plane 0.309 m in front of the
origin (x = 0.309 in glTF), the climb's ledge is a block whose top is 1.335 m above the ground and whose front
face, with the lip on top of it, is the upright plane 0.45 m in front of the origin (x = 0.450 in glTF; the
ledge reaches forward from there), and the fall's ground is the floor at height 0.

### Movement inside the clips (root motion)

`BoneRoot` never moves, it only turns; `Hip` carries the travel. Walk, run and push stay in place: the game moves
the character.

- `climb`: the hips rise 1.36 m and move 0.82 m forward over the clip (the kit's mantle: the forward travel
  starts at f33 as the body goes up the ledge's face, 0.55 m by f80, and the rest is the walk-on over the
  top); `BoneRoot` turns up to 67 degrees in the middle and back. To repeat it, the game moves the character
  up by 1.36 m and forward by 0.82 m each time, or takes that travel out of the clip.
- `turn`: `BoneRoot` turns 177 degrees, and the hips move 67 cm (Skywright) or 57 cm (Rafi) toward the right
  the character faced at the start.
- `fall`: ends lying on the ground, the hips 44 cm lower, 9 cm back and 5 cm to the right; `BoneRoot` turned 57
  degrees.
- `jump`: the hips go up 29 cm (Rafi) to 35 cm (Skywright) and land about 2 cm higher than they started.

## The hand poses and how to layer them

Eight short clips that hold one pose of both hands each. They are for laying over any body animation, on the
fingers only, when a hand has to hold or touch something:

| Clip | The hand |
|---|---|
| `hand_relaxed` | the natural resting curl: each finger bent at all three joints, a little more toward the little finger (about 20/30/12 degrees at the index, 35/45/20 at the little finger), the thumb gently bent beside the index and a little forward of the palm |
| `hand_open` | open, fingers nearly straight but never locked (about 7-16 / 12-18 / 5-9 degrees) |
| `hand_soft_fist` | loosely closed, the thumb resting on the curled index finger |
| `hand_grip` | a power grip round a bar 3 cm thick lying across the bases of the fingers: the fingers wrap it, bending at every joint (Skywright's about 30 to 53 degrees at the knuckles, 27 to 38 at the middle joints and 15 to 33 at the end joints; Rafi's 30 to 58, 50 to 65 and 32 to 40), the end segments on it (0.3 to 1.1 mm off it), and the thumb closes over it from the other side, its end segment on it (0.2 to 0.8 mm off it); on Rafi every finger segment is within 4.4 mm of it (the thumb's middle segment 3 and 8.5 mm) and the palm 0.8 to 5.3 mm; on Skywright the palm is on it (0 to 0.3 mm) and the middle segments within 6.3 mm, but the first segments stay 5 to 9 mm off it (Known issues); no skin goes into it (with the Sockets table's rounded numbers, two vertices of Skywright's right hand 0.6 mm). Measured with each piece of skin given to the finger bone it lies along; counted by skin weight alone, some of Skywright's middle segments read up to 18 mm, because Tripo's weights give most of their palm-side skin to the neighbouring bones |
| `hand_flat_press` | palm and fingers laid on one flat surface (measured with rays from the surface in the Sockets table): on Skywright the fingertip pads are on it (0.2 to 1 mm off it), the fingers bow up to 1 cm off it between the knuckles and the tips (the middle of each finger 6 to 10 mm), the palm 0 to 8 mm off it and the ball of the thumb 2 to 3.3 mm pressed into it, the thumb lying along it beside the index finger (about 32 degrees out from it), its pad on it (0 to 0.9 mm off it); on Rafi the palm is on it (0 to 5.4 mm off it, its soft middle pressed in up to 0.1 mm), the fingers 0 to 4 mm off it along their length with the very tips curving up 2 to 4.5 mm, and the thumb 0 to 2 mm off it up to its pad, its tip curving up 5.5 to 6.5 mm. The middle and end joints keep a slight curve (about 6-8 and 5-6 degrees). That surface is not square to the palm socket (the table under Sockets) |
| `hand_pinch` | thumb, index and middle fingertip pads on a stick 1 cm thick (chalk, a bead), 0.2 to 0.3 mm off it; the ring and little fingers curled |
| `hand_point` | the index finger out with a slight bend, the others curled, the thumb's tip resting on the curled middle finger |
| `hand_cup` | fingers together and curved, the palm hollowed (the fingers are 2 to 9 mm apart: Known issues) |

**These clips hold every other joint at the rest pose** (the arms out, palms down). Never play one on its own or
across the whole body: play it through a **finger mask**, a filter that lets the clip move only these bones.

- Both hands, 30 bones: `L_Thumb1-3`, `L_Index1-3`, `L_Mid1-3`, `L_Ring1-3`, `L_Pinky1-3` and the same with
  `R_`.
- One hand, 15 bones: the ones with that hand's `L_` or `R_`. Use one hand's mask when only that hand holds
  something.
- The wrist (`L_Hand`, `R_Hand`) is not in the mask: the body animation or the arm's IK keeps it.

Blend the pose in over a few frames when the hand closes (about 0.1 to 0.2 s), and out again when it lets go.

**Keeping a held hand alive.** Each pose clip is one held pose (two identical keys), so at full weight it
freezes the fingers it covers: none of the drift and follow-through the body clips' own fingers have. Two
ways to keep some life in a held hand:

- Where the fingers only have to look like the pose (a loose hold, a point, a relaxed hand), stop the blend at
  a weight of about 0.85 to 0.9 instead of 1, so a little of the body clip's own finger motion shows through.
- Where the fingers must stay on an object (a grip on a rung, a pinch on the chalk), keep the weight at 1, or
  the body clip's fingers pull them off it, and add a slow breathing on top instead: a sine of 2 to 3 degrees
  on each finger's knuckle bend over about 3 to 4 seconds, each finger a little later than the one before.
  In three.js, after `mixer.update()`, turn each finger's first bone (`R_Index1` and so on) about its own bend
  axis by that angle; in Unity, an additive layer above the pose layer; in Godot, an Add2 node after the Blend2.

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
| `L_PalmSocket`, `R_PalmSocket` | the centre of the palm, on its skin; 4.1 to 5.2 cm from the wrist | **+Y** along the hand toward the middle fingertip; **+Z** straight out of the palm; **+X** = Y x Z |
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
| `hand_grip`'s bar (3 cm thick) against PalmSocket: its centre line passes through | (0.000, 0.028, 0.004) | (0.000, 0.031, 0.003) | (0.000, 0.024, 0.011) | (0.000, 0.023, 0.016) |
| the bar's direction (X, Y, Z) | (-0.99, 0.17, 0) | (0.99, 0.16, 0) | (-0.93, 0.38, 0) | (0.92, 0.38, 0) |
| `hand_pinch`'s stick (1 cm thick, 6 cm long) against PinchSocket | centred on the socket, along +Y, its tip 3 cm out along +Y | the same | the same | the same |
| `hand_flat_press`'s surface against PalmSocket: the direction straight into the surface | (0, 0.24, 0.97) | (0, 0.24, 0.97) | (0, 0.07, 1.00) | (0, 0.07, 1.00) |
| the socket's distance from that surface | 0.6 mm short of it | 0.1 mm short of it | 2.0 mm short of it | 1.1 mm short of it |

So the bar runs across the hand, along the socket's X, tipped 9 to 22 degrees toward the fingers (the slant of
a real power grip), and lies in the curl of the fingers at their bases: its centre line passes 2.3 to 3.1 cm
from the palm socket toward the fingers (along +Y) and 0.3 to 1.6 cm out from the palm (along +Z).

**Hand IK, for example a hand on a ladder rung:**

1. Decide where the palm socket must be: turned so its X runs along the rung (tipped toward +Y as in the table)
   with the palm (+Z) facing the rung, and placed so the rung's centre line passes through the table's point
   (2.3 to 3.1 cm along +Y, toward the fingers, and 0.3 to 1.6 cm out along +Z).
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
something small held in the fingertips. For `hand_flat_press`, put the palm socket on the surface and turn the
hand so the table's "straight into the surface" direction (in the socket's axes) points into it, not the
socket's +Z: the fingers then tip down onto the surface, 14 degrees from square on Skywright and 4 on Rafi.
With +Z square to the surface, Skywright's fingertips stay 2 to 3 cm off it. The kit's own `push` does this
with a real wall: the palm heels and fingertips both touch it.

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
  {"chalk_touch_s": [0.6667], "chalk_lift_s": [1.0333], "chalk_show_s": 0.4667, "chalk_hide_s": 1.5667,
   "chalk_pinch_s": [0.1, 0.6, 1.5167, 2.1], "chalk_seconds": 2.1667,
   "chalk_board_anchor_m": [0.2909, 0.0625, 0.8]}
  ```

  The chalk is on the slate from each `chalk_touch_s` to the matching `chalk_lift_s` (seconds from the clip's
  start): `chalk_mark` 0.667 to 1.033 s, `chalk_cross` 0.667 to 1.133 s, `chalk_write` 0.667 to 2.333 s. Reveal
  the stroke between those times. **`chalk_board_anchor_m` is in Blender's axes** (forward, his left, up), so in
  glTF it is (x, z, -y) = (0.2909, 0.8, -0.0625).
- The chalk in his hand: show a stick 1 cm thick and 6 cm long on `R_PinchSocket`, along its +Y, centred on it,
  from `chalk_show_s` to `chalk_hide_s` (0.467 to 1.567 s in `chalk_mark`, 0.467 to 1.733 s in `chalk_cross`,
  0.467 to 2.9 s in `chalk_write`). His right hand starts open and relaxed as in the idle and closes on the
  chalk while he reaches, then opens again on the way back: `chalk_pinch_s` is [closing starts, closed,
  opening starts, open]. The stick shows from the frame the closing finger pads reach it (f14) until the frame
  the hand visibly starts to open (f47, f52 and f87), so it never appears or vanishes in a hand already closed
  on nothing. Where the chalk comes from and goes (a pocket, the board's ledge) is not decided, so for now it
  simply appears and disappears at those two moments.
- Checked on this file: during every touch the chalk's tip stays 0.15 mm in front of the writing surface, and
  while the chalk shows, the thumb, index and middle finger pads stay between touching it and 0.6 mm off it (on
  the first frame it shows the thumb pad is 0.2 mm into it; on the last, as the hand starts to open, the index
  pad is 1 mm off). His right hand stays in front of the slate: at least 3.7 mm in `chalk_mark` and
  `chalk_cross` and 1.6 mm in `chalk_write`.
- To draw a mark somewhere else on the board (the second, third and fourth tallies), the game moves the hand by
  the same offset with IK; the clips draw only at the anchor.
- That Rafi chalks right-handed and where the board stands are working choices made in `gestures.py`, not yet
  confirmed by the game's owner. If either changes, change `gestures.py` and rebuild.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.25 --push --fps 30 --start-at-zero --hands --fix-straps --out art/3d/characters/skywright.glb art/3d/source/tripo/skywright/anim-a/tripo-out/sky-anim-a-bfb7503f/model.glb art/3d/source/tripo/skywright/anim-b/tripo-out/sky-anim-b-d169bfe4/model.glb
```

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.1 --fps 30 --start-at-zero --hands --knuckles 0.30,12 --chalk --retarget art/3d/source/tripo/rafi/anim-a/tripo-out/rafi-anim-a-ab6b888d/model.glb --retarget art/3d/source/tripo/rafi/anim-b/tripo-out/rafi-anim-b-2700988f/model.glb --retarget-actions cheer,clap,greet_01,look_around,standing_relax,victory_celebration,wave_goodbye_01 --out art/3d/characters/rafi.glb art/3d/source/tripo/rafi/anim3/tripo-out/rafi-anim3-45a9e079/model.glb
```

These two commands made the files described here. On this Mac, Skywright takes about seven minutes and Rafi
about twelve (measured while other Blender jobs ran). Both need Blender 5.2. Then check each file:

```
PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH" npx gltf-transform validate art/3d/characters/rafi.glb
```

The inputs: Skywright's two rig-v3.0 exports (`anim-a`: climb, idle, jump, run, walk; `anim-b`: fall, turn);
Rafi's rig-v3.0 export (`anim3`: idle, jump, run, turn, walk) and his two rig-v1.0 exports (`anim-a`: cheer,
clap, idle, run, walk, of which only cheer and clap are carried over; `anim-b`: greet_01, look_around,
standing_relax, victory_celebration, wave_goodbye_01).

| Option | What it does |
|---|---|
| `--height M` | the standing height in metres, as a scale on `Armature` |
| `--out FILE` | the file to write |
| `--push` | adds `push`, made from `walk` |
| `--fps 30` | sets the scene to 30 frames a second before importing, the rate Tripo keys at, so every key lands on a frame and the loops close (without it the scene stays at Blender's 24) |
| `--start-at-zero` | starts every animation at 0 s (Tripo's start a frame in, which an engine plays as a short stall at each loop) |
| `--hands` | the hand system: natural fingers on every clip, the hand skin-weight fix, the 8 hand pose clips and the 4 sockets |
| `--knuckles SHARE,MM` | with `--hands`: moves each knuckle's pivot into the palm until the finger's first segment is SHARE of the wrist-to-knuckle length (at most MM millimetres), and gives the skin over it a bend zone, so the fingers bend at the knuckles and not at the webs. Rafi's file uses `0.30,12` |
| `--fix-straps` | repaints the jacket-blue patches Tripo baked into the Skywright's crossbody strap where it crosses his back (the texture only; the mesh and its weights are not changed) |
| `--chalk` | Rafi's three chalk gestures with their timing in `extras` (needs `--hands`, which gives them the chalk hold) |
| `--retarget FILE` | carries the animations of an older rig-v1.0 file of the same character onto the first file's skeleton; repeatable |
| `--retarget-actions a,b` | only these animations from the `--retarget` files (by default, every one the first files don't have) |
| `--only a,b` | for test builds: keeps only these animations (and `idle` with `--chalk`, which the chalk gestures are made from); the hand pose clips and chalk gestures still come, and the head check reports instead of stopping the build. Never use it for the game's files |

The kit's order: import, carry over (retarget), the strap repaint, push; then the hand system: the finger joints
moved to where the skin bends (the two hands' joints made mirror images where their skins are, and a knuckle that
sits out in the finger moved back into the palm, further with `--knuckles`), the hand skin-weight fix (with a bend
zone over each knuckle moved more than 2 mm), and the hands on every clip; the head check (a
carried-over clip with arm skin inside the head stops the build, any other clip is reported); the ledge check
(for a climb given a ledge: how far the skin below the ledge's top reaches past its lip, how deep any skin goes
inside the ledge, and where each foot ends; it reports, it never stops the build); the hand-and-hair check (hand
and finger skin more than 2 mm inside the head, face or hair, counted solid; it reports); the held-wrist check (a
planted hand's wrist bent back more than 75 degrees on a held frame stops the build) and the ground check (a
fall's settled body whose torso and hips lie more than 1 cm off the ground, or into it, over the last 20 frames
stops the build); the chalk gestures (made from the idle as the hand system left it, then given the chalk hold);
the hand pose clips and sockets; the twin-weight check (the build stops if two skin vertices on the same spot
would carry different weights, which would tear the skin open between them); scale, export. Each check prints
one line (`HEAD_CHECK`, `LEDGE_CHECK`, `HAND_HAIR_CHECK`, `HELD_WRIST_CHECK`, `GROUND_CHECK`); their frames
count from 1, one more than the file's (which start at 0).

`tools/art/hand_renders.py` makes close-up renders of the hands of any built file (its header lists the views,
strips, poses and stress tests); run it with `--fps 30` for these files.

## Known issues

- The clips stand the character in different places (the table under Axes); `run` is 55 to 66 cm forward.
- `climb` rises 1.36 m and moves 0.82 m forward, and `turn` travels sideways: the game has to follow the root
  motion (above).
- The hands touch surfaces where the clips expect them: the push's wall 0.309 m in front of the origin, the
  climb's ledge (its top 1.335 m up, its lip 0.45 m in front of the origin), the fall's ground at 0 (above).
  Anywhere else the palms land on nothing or go into the surface. In `push` the balls of the thumbs go up to
  3.5 mm into the wall, and the fingers bow a little: their tips are 0 to 2.5 mm off it, the middle of each finger
  5 to 11 mm. Where a palm lands it presses in a little, as a soft palm does: up to 4 mm into the ledge's top in
  `climb` (f48) and up to 3.9 mm into the ground in `fall` (f53).
- `wave_goodbye_01` is seated and needs a seat about 0.21 m high under him.
- `greet_01` steps on the spot while he waves.
- Where Tripo's clips push a hand into the body, the hand system turns the upper arm out by the least that
  clears it. What is left: on Skywright up to 0.4 cm (`fall`'s right hand; every other clip 0.26 cm or less);
  on Rafi 0.21 cm or less (outside the chalk gestures).
- The chalk gestures have that keep-out turned off, so it never pulls the chalk off its strokes; in them his
  right hand's skin goes up to 2 to 4 mm into the rest of him at times (`chalk_cross` 3.8 mm; his idle has 2 mm).
- Skywright's arms touch his head in `fall`: once he lies on the ground, his left upper arm lies in the hair
  beside his head (the build's head check: 65 vertices up to 2.0 cm in, on 32 frames; 0.8 to 1.9 cm in from f63
  to the end, the deepest at f65), and the right hand brushes the hair for one frame as it swings past his face
  (the hand-and-hair check: 2 vertices, 0.6 cm in, f47). His left hand stays out of his head and hair, and
  in `climb` his chin no longer comes down onto the left cuff. The checks find none in Rafi's clips (the chalk
  gestures, made after them, are not checked).
- Wrists (measured from the posed bones on these files; a real wrist bends about 70 degrees back on its own, more
  under the body's weight, about 20 toward the thumb and 30 to 35 toward the little finger): in `fall` the right
  wrist, its palm planted flat, is bent back up to 64.5 degrees on the held frames (the build stops above 75),
  and while that hand comes down it bends at most 29.5 degrees toward the little finger (f48). The left hand,
  which lands on its back as the clip brings it down, lies with its wrist bent 16 to 43 degrees toward the little
  finger (43 at about f80), more than a real wrist goes on its own. In `climb` the right wrist bends back up to 63.5 degrees (f63) as
  the body goes up over the planted palm, and in `push` the wrists bend back 53 to 57.
  Elsewhere Skywright's wrists bend at most 38 degrees back (`climb`'s left, f59), 20 toward the thumb and 34
  toward the little finger (`climb`'s left, f46); Rafi's at most 59 back (`greet_01`'s waving right hand; his
  waving and cheering left hand 45 to 50, and Tripo's weights fold his wrist at one line there), 32.5 toward the
  little finger (`jump`) and 15.5 toward the thumb.
- In `fall` the left forearm lies up to 0.6 cm into the ground from about f63 (its lowest skin, about 10 cm back
  from the wrist, toward the elbow).
- In `fall` the right forearm turns fast as the arm swings down to brace: 24 to 40 degrees a frame at f46-f49,
  1.6 to 3.2 times Tripo's clip, though the elbow's swivel moves one way and its speed rises and falls once.
- Bent back hard, Skywright's right wrist narrows where the forearm enters the glove's cuff (Tripo's cuff
  weights): in `fall`'s held end (f64 to the end, the wrist bent back 58 to 64.5 degrees) the skin just past the
  wrist is 0.84 to 0.87 of its rest thickness, in `climb` about f63 0.86.
- In `climb` some leg steps run faster than Tripo's clip where the kit plants the feet on the ledge: the left
  foot rolls down flat turning 8 to 11 degrees a frame over f65-f69 (the clip 3 to 4.6), the right foot turns
  13.8 degrees in one frame (f80) as it steps onto the top (the clip 6.1), and the left leg's steps after it reach
  9 to 14 degrees a frame over f90-f94 (the clip 0.3 to 10).
- Neighbouring fingers press up to 4 to 5 mm into each other in a few places, measured on closed finger tubes:
  Rafi's left `hand_grip` and right `hand_point` (ring into little finger), Skywright's `climb` at f40 (index
  into thumb) and `run` (ring into little finger). The critics' skin audit, which tests the fingers' open skin
  patches, reads up to 10 to 12 mm in Skywright's `run`, `climb` (f17) and `hand_point` and in Rafi's `run`
  (f8). Close-ups at those frames show the fingers pressed together, none sunk out of sight. In `hand_pinch` the
  index and middle fingers go 2.8 to 4.1 mm into each other on all four hands, and Rafi's chalk gestures, which
  hold the chalk that way, up to 4.7 mm (`chalk_mark`).
- In the relaxed hand the thumb is turned 20 to 25 degrees toward the palm, and its tip stays 1.7 to 2.8 cm
  from the index finger's middle segment rather than resting by it.
- Rafi's knuckle joints were moved 0.8 to 1.2 cm into the palm (`--knuckles 0.30,12`), with a bend zone in the
  skin over them, so his fingers bend at the knuckles rather than at the webs. The two numbers were chosen by
  eye from close-ups, not from a measured child's hand.
- `hand_cup`'s fingers are 2 to 9 mm apart (widest, 8.8 mm, between Skywright's left ring and little fingers),
  so a cup of water would leak.
- In Skywright's right `hand_point` the thumb's tip rests on the middle finger's end segment, not by its middle
  joint as on the left hand and on Rafi. In `hand_point` the ring and little fingers bend less at the knuckle than the
  middle finger, and Skywright's two hands split the little finger's bend differently (knuckle 42 degrees and
  middle joint 76 on the left, 60 and 61 on the right).
- The hand pose clips are held poses (above, "Keeping a held hand alive").
- Tripo's own body weights: the inner elbows crease at deep bends (mostly hidden by the cuffs), Skywright's
  crossbody strap pokes through the jacket at the folded right armpit (`fall` about f50), and the side of Rafi's
  sweater under a raised right arm stretches thin (`cheer`, `greet_01`, the chalk gestures). Nothing tears.
- Skywright's crossbody strap across his back (`--fix-straps`): the jacket-blue patches Tripo baked into it are
  repainted leather, but small notches of jacket colour are left along its edges, so from behind the strap's
  edges look jagged in places (the third-person view shows it).
- `clap` keeps more arm motion than the clip it was carried over from: each forearm turns about 2.5 degrees a
  frame between claps (about 0.5 in the source), the left elbow pumps about 18 degrees at each clap, and the
  hands meet a little lower than in the source.
- Skywright's `hand_grip`: the 3 cm bar lies in the curl at the base of his fingers, so their first segments stay
  5 to 9 mm off it, and his left index and middle fingers' middle segments about 6 mm; the end segments, the palm
  and the thumb's end are on it. His fingers wrap it bending at every joint (about 30 to 53, 27 to 38 and 15 to 33
  degrees), less at the middle joints than Rafi's (30 to 58, 50 to 65 and 32 to 40). With the end segments and
  the palm on the bar, the first segments' gap means the bar is thinner than the curl his fingers make.
- Rafi's fingertips are narrow, pointed low-poly tips (the mesh as Tripo made it).
- In a full fist (a stress test, not one of the poses) the skin folds at the knuckles.
- The eye bones have no skin, so where `chalk_*` turns his eyes toward the chalk, only his head's turn shows.
