# The character files: Skywright and Rafi

Two game files, each one character with its skeleton, skin and every animation in one binary glTF:

- `skywright.glb`, built from the two Skywright exports Tripo made on its rig v3.0.
- `rafi.glb`, built from Rafi's rig-v3.0 export, plus seven animations carried over from his two older rig-v1.0
  exports and three chalk gestures made in code.

`tools/art/character_kit.py` builds both, every time, so don't edit the .glb files by hand: change the kit (or
the modules it uses, below) and rebuild. The hands come from `tools/art/hands.py`, the carried-over animations
from `tools/art/retarget.py` and the chalk gestures from `tools/art/gestures.py`. Their own headers explain them
in full; this page is what an engine needs.

Updated 2026-11-05 (hands fix round 5) for the files built that day: the chalk tray is a block the build keeps
the hand out of (`chalk_tray_box_m`), the chalk gestures are longer (4.0, 4.2 and 6.0 s) and keep the wrist
turning one way, Rafi's wrists get an edge loop (`--wrist-loop 8`), the fall's knees point the way Tripo's clip's
do, and the kit checks more: the wrist-ring and wrist-motion checks are new, the hand-body check also counts the
other arm and the tray, and the knee check the knee's direction, the thigh's roll and the crotch's skin.

## The files

| | `skywright.glb` | `rafi.glb` |
|---|---|---|
| Standing height (rest pose) | 1.25 m | 1.10 m |
| Bytes | 41,658,764 | 40,279,732 |
| Triangles | 20,039 | 19,665 (the wrist loops add 96) |
| Vertices | 30,539 | 28,158 (the wrist loops add 65) |
| Meshes, materials | 1 skinned mesh, 1 material (double-sided) | the same |
| Joints | 82: Tripo's 78 and 4 sockets | the same 82 |
| Animations | 16: 8 body actions and 8 hand poses | 23: 15 body actions and 8 hand poses |
| Textures, inside the file | colour 8192 x 8192 JPEG, normal 4096 x 4096 JPEG, metal and roughness 4096 x 4096 PNG (38.2 MB together; the colour texture is stored again, at JPEG quality 92, after the strap and glove repaints under Rebuild, 11.9 MB of it) | the same sizes (34.5 MB; the colour texture as Tripo made it, 9.0 MB) |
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
spread over the first and last 20 frames (on a clip under 50 frames, 0.4 of it and at least 8: 15 on the run),
so the last frame leads into the first with no jump, and the fingers loop too. Measured on these files, at every
looping clip's seam each joint is within 0.12 degrees of the first frame and the hands and feet within 0.07 cm. A
joint's speed can still change across the seam. The largest change of a body joint's turn from a clip's last step
to its first, in degrees a frame: Skywright's `climb` 0.9, `idle` 0.3, `run` 2.5 (the left forearm, 12.7 into
the seam and 10.2 out of it), `walk` 1.6 and `push` 1.3; Rafi's `idle` 0.4, `run` 2.5 (the left forearm, 12.7 and
10.2), `walk` 1.6, `cheer` 0.9, `clap` 6.9 (the left forearm, 0.3 into the seam and 7.2 out of it), `look_around`
0.2, `standing_relax` 0.15, `victory_celebration` 1.0 and `wave_goodbye_01` 0.1. (`climb` loops in its pose but rises,
below.)

### Skywright

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `climb` | 0-103 | 3.433 | loops (closed by the kit), but rises and moves forward (below) | a run-up with soft fists, a jump, then a mantle onto a ledge whose top is 1.335 m up and whose front edge (the lip) is 0.45 m in front of the origin: the hands come up past the lip and both palms come down flat on the top, 3.5 cm past the lip (the right palm at f44; the left is planted from f50 to f57); the right hand lets go over f60-f65, easing off: the palm lifts first and the fingertips leave the top after it, the index first and the little finger last (2 mm above it at f62), the knuckles bending back at most 6 degrees; the hips' rise is held back by up to 7.8 cm (f57-f65) while it lets go; the left foot is on the top from f65 to f88, the right foot from f89 to f94 and the left again from f96 to the end, and the right leg touches the top at f65-f68; nothing touches the top at f64, between the hand and the feet, or at f95 (Known issues); after each palm lifts, its hand eases into a relaxed curl; the body climbs up the ledge's face without going into it (0.2 cm at most) and over the lip, and the character ends on the ledge top in mid-stride, as the clip began; the game's ledge must be at that place (below) |
| `fall` | 0-90 | 3.000 | one-shot | falls back onto the ground; the hands brace, then come down onto the ground and stay planted to the end without sliding: the left hand on its little-finger edge, 9 cm from where the clip brings it down (it lands at f51), its wrist in line with the forearm, the right palm down and flat, the fingers keeping a slight bend (it lands at f53); on the way down each wrist's bend goes smoothly from the clip's to the landing's, and the right arm's way down bows out 6.0 cm so its sleeve stays out of the body and its hand off the left forearm (2.3 mm from it at the closest, f51, and 7.6 mm or more while he lies); from f52 the body settles onto the ground over a third of a second, so for the last 20 frames he lies on it: the hips and satchel on the ground, the back of the jacket 1.7 to 1.8 cm above it (the small of the back), the head turned up to 24 degrees at the neck off the planted arms and resting on the ground (0.3 to 0.6 cm above it from f76); the left forearm rests on the ground without going into it (its lowest skin 0.1 to 3.7 mm above it over the last 20 frames), and as the body settles each knee bends no further sideways than in Tripo's clip and points the way the clip's knee does (within 3.9 degrees), each thigh rolling against the hips at most 1.1 degrees more than in the clip |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned, each finger taking its own share of it, which slowly swells and fades, and the left wrist drifting slowly (up to 3 degrees toward the palm or back and 1.5 sideways); the right hand hangs by the satchel, 8 mm or more off it |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot; the hands open while they are raised and moving fast; the free wrists swing half as far as in Tripo's clip, round a rest a little toward the palm, so they don't flap at each arm pump (bent back at most 25 degrees), and their swing changes speed smoothly (a free wrist's rate changes by at most 2.9 degrees from one frame to the next) |
| `push` | 0-94 | 3.133 | loops | made by the kit from the walk: short, heavy steps further back, the spine leaning 36 degrees into the push and the head up; both palms stay planted flat on an upright surface in front of the character (the plane 0.309 m in front of the origin, the palm sockets 0.82 m up), the elbows open 107 to 125 degrees, while the arms take up the body's bob; his face comes within 2.5 cm of the wall (Known issues) |
| `run` | 0-37 | 1.233 | loops (closed by the kit) | run in place, soft fists; the wrists' swing changes speed smoothly (at most 2.0 degrees from one frame to the next) |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below), relaxed hands |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands that follow the arm swing |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

### Rafi

| Action | Frames | Seconds | Loop | What it shows |
|---|---|---|---|---|
| `chalk_mark` | 0-120 | 4.000 | one-shot | takes the chalk from the tray at the foot of his chalk board, draws one tally mark with his right hand, and puts the chalk back |
| `chalk_cross` | 0-125 | 4.167 | one-shot | takes the chalk from the tray, draws the diagonal stroke across four marks that makes five, and puts it back |
| `chalk_write` | 0-180 | 6.000 | one-shot | takes the chalk from the tray, writes a small 3 under the tally, slowing into each corner and stopping there for 3 frames, and puts it back |
| `cheer` | 0-362 | 12.067 | loops (closed by the kit) | carried over from rig v1.0: cheering, hands opening when raised |
| `clap` | 0-410 | 13.667 | loops (closed by the kit) | carried over: clapping; at each of the 56 claps the palms meet palm to palm (the closest skin 1 to 1.5 mm apart, the palm centres 0.9 cm, the palms within 1.5 degrees of square to each other), the fingers keeping a slight bend and the thumbs along the index fingers; between claps the hands open a little more, each finger a little after the one before |
| `greet_01` | 0-105 | 3.500 | one-shot | carried over: steps on the spot and waves with his right hand raised beside his hat, palm forward (from about f44 to f61), the wrist bent back at most 39 degrees; the raised arm goes into his head, hair or hat on 14 frames by the arm-and-hair check (Known issues) |
| `idle` | 0-460 | 15.333 | loops | standing idle, with the clip's own finger motion kept and cleaned, each finger taking its own share of it, which slowly swells and fades, and the left wrist drifting slowly (up to 3 degrees toward the palm or back and 1.5 sideways) |
| `jump` | 0-66 | 2.200 | one-shot | jump on the spot; the free wrists swing half as far as in Tripo's clip, round a rest a little toward the palm, so they don't flap at each arm pump (bent back at most 28 degrees), and their swing changes speed smoothly (a free wrist's rate changes by at most 2.6 degrees from one frame to the next) |
| `look_around` | 0-467 | 15.567 | loops (closed by the kit) | carried over: stands and looks around, hands relaxed |
| `run` | 0-37 | 1.233 | loops (closed by the kit) | run in place, soft fists; the wrists' swing changes speed smoothly (at most 2.0 degrees from one frame to the next) |
| `standing_relax` | 0-527 | 17.567 | loops (closed by the kit) | carried over: a relaxed standing idle |
| `turn` | 0-115 | 3.833 | one-shot | turns 177 degrees on the spot (below) |
| `victory_celebration` | 0-170 | 5.667 | loops (it ends on its start pose) | carried over: arms up, hands open overhead |
| `walk` | 0-70 | 2.333 | loops | walk in place, relaxed hands |
| `wave_goodbye_01` | 0-197 | 6.567 | loops (closed by the kit) | carried over: **seated** (his hips 0.33 m up, the underside of his hips and thighs 0.21 m up, on nothing: it needs a seat that high) and waving goodbye with his **left** hand, the wrist bent back at most 39 degrees |
| `hand_*` (8) | 0-1 | 0.033 | held | the hand poses (below) |

The seven carried-over clips came from rig v1.0, which gave them no finger motion; the hand system gave them
their fingers. Their arms and legs are carried over with a soft reach (`retarget.py`): near full stretch the
hand or foot eases off instead of locking the limb, so an elbow keeps at least 9 degrees of bend and a knee 2,
and no joint snaps straight and bent again from one frame to the next.

The chalk gestures start and end exactly on the first frame of `idle`, so they blend in and out of it: the right
hand starts open and relaxed as in the idle, closes on the chalk as it comes down onto it in the tray, and opens
again at the tray once it has put it back. That holds only near the idle's first frame: the idle's feet wander from it (up to 13 cm, the left foot at
about f240), so a cross-fade from most idle frames would slide his feet. Start a chalk gesture when the idle is
within a few frames of its start, or blend with the feet held in place by IK.

The hands touch what is around them: in `push` the palms stay flat on the wall, in `climb` on the ledge top and in
`fall` on the ground (the right palm flat, the left hand on its little-finger edge), without sliding (the arms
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
| `hand_grip` | a power grip round a bar 3 cm thick lying across the bases of the fingers: the fingers wrap it, bending at every joint (Skywright's about 30 to 53 degrees at the knuckles, 27 to 38 at the middle joints and 15 to 33 at the end joints; Rafi's 30 to 58, 50 to 65 and 32 to 40), the end segments on it (0.3 to 1.1 mm off it), and the thumb closes over it from the other side, its end segment on it (0.2 to 0.8 mm off it); on Rafi every finger segment is within 4.4 mm of it (the thumb's middle segment 3 and 8.5 mm) and the palm 0.8 to 5.3 mm; on Skywright the palm is on it (0 to 0.3 mm) and the middle segments within 6.3 mm, but the first segments' skin within 11 mm of their bones stays 5 to 9 mm off it, and counted on all their skin (the index and little fingers' glove leather lies 12 to 13 mm from the bones) the index and little fingers' first segments are 1.0 to 1.9 mm off it and the middle and ring fingers' 5.1 to 7.2 mm (Known issues); no skin goes into it (with the Sockets table's rounded numbers, two vertices of Skywright's right hand 0.6 mm). Measured with each piece of skin given to the finger bone it lies along; counted by skin weight alone, some of Skywright's middle segments read up to 18 mm, because Tripo's weights give most of their palm-side skin to the neighbouring bones |
| `hand_flat_press` | palm and fingers laid on one flat surface (measured with rays from the surface in the Sockets table): on Skywright the fingertip pads are on it (0.2 to 1 mm off it), the fingers bow up to 1 cm off it between the knuckles and the tips (the middle of each finger 6 to 10 mm), the palm 0 to 8 mm off it and the ball of the thumb 2 to 3.3 mm pressed into it, the thumb lying along it beside the index finger (about 32 degrees out from it), its pad on it (0 to 0.9 mm off it); on Rafi the palm is 1.0 to 5.0 mm off it (no skin pressed into it more than 0.1 mm), the fingers 0.1 to 3.7 mm off it along their length with the very tips curving up 2.3 to 5.6 mm, and the thumb 0.2 to 2.5 mm off it up to its pad, its tip curving up 4.6 to 6.0 mm. The middle and end joints keep a slight curve (about 6-8 and 5-6 degrees). That surface is not square to the palm socket (the table under Sockets) |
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
| `hand_flat_press`'s surface against PalmSocket: the direction straight into the surface | (0, 0.24, 0.97) | (0, 0.24, 0.97) | (0, 0.12, 0.99) | (0, 0.10, 0.99) |
| the socket's distance from that surface | 0.6 mm short of it | 0.1 mm short of it | 2.8 mm short of it | 2.8 mm short of it |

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
socket's +Z: the fingers then tip down onto the surface, 14 degrees from square on Skywright and 6 to 7 on Rafi.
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
expect it, or the chalk misses the slate and the tray:

- An upright, flat writing surface (not tilted), facing Rafi squarely, with a chalk tray along its foot.
- Its anchor, the centre of the tally group, is 0.80 m above the ground, 0.30 m in front of his hips and 0.07 m
  to the right of their centre line, so the chalk lands in front of his right shoulder and he writes with his
  elbow bent.
- Measured from the model's origin (his idle stands about 13 cm to the left of it), the anchor is at
  **x = 0.291, y = 0.80, z = -0.0625 m in glTF axes** (0.291 forward, 0.80 up, 0.0625 to his left), and the
  writing surface is the plane **x = 0.291 m**, facing back toward him.
- **The chalk tray** is a block along the slate's foot: its top is 0.20 m below the anchor (**0.60 m above the
  ground**), it stands **0.07 m out from the slate's face** toward Rafi, and it is 0.56 m wide (centred
  left-right on the anchor) and 2 cm thick. The chalk stands upright in a hole in its top 12 mm across (a 6 mm
  radius, for the 1 cm chalk), tip down, 4 mm of it in the hole, 6 cm to the right of the anchor and 5 cm out
  from the slate: its centre at **x = 0.241, y = 0.626, z = -0.0025 m in glTF axes** (0.25 m in front of his
  hips and 0.13 m to the right of their centre line). Each chalk animation carries the block as
  `chalk_tray_box_m` (below). The hand system keeps his right hand's skin 1.5 mm above the block, closing the
  fingers further toward the pinch where they would come nearer (the middle finger up to 0.54 of the way, at
  f16; 0.57 in `chalk_write`, at f19), and the hand-body check stops the build if any skin goes into it.
- The strokes, on the slate from the anchor, as Rafi sees it: a tally mark is a 9 cm vertical line through the
  anchor, drawn top to bottom; marks in a group sit 3.2 cm apart (four span 9.6 cm); the cross runs from 6 cm
  left and 3.5 cm up to 6 cm right and 3.5 cm down; the numeral is 7 cm tall and 5 cm wide, its centre 10.5 cm
  below the anchor.
- The check renders used a slate 0.56 m wide, centred left-right on the anchor, from the tray's top up to 0.12 m
  above the anchor (0.60 to 0.92 m above the ground).
- The animations move Rafi only. The game draws the marks and the chalk: each chalk animation carries its timing
  in its glTF `extras`, for example `chalk_mark`:

  ```json
  {"chalk_touch_s": [1.4333], "chalk_lift_s": [1.9], "chalk_show_s": 0.7, "chalk_hide_s": 3.0,
   "chalk_pinch_s": [0.4333, 0.8333, 3.0333, 3.5333], "chalk_tray_s": [0.6, 0.9, 3.0, 3.2667],
   "chalk_tray_m": [0.2409, 0.0025, 0.626],
   "chalk_tray_box_m": [0.29086, 0.06247, 0.6, -1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, -1.0, 0.0,
                        0.56, 0.07, 0.02, 0.24086, 0.00247, 0.6, 0.006],
   "chalk_seconds": 4.0, "chalk_board_anchor_m": [0.2909, 0.0625, 0.8]}
  ```

  The chalk is on the slate from each `chalk_touch_s` to the matching `chalk_lift_s` (seconds from the clip's
  start): `chalk_mark` 1.433 to 1.900 s, `chalk_cross` 1.433 to 2.000 s, `chalk_write` 1.700 to 3.533 s. Reveal
  the stroke between those times. **`chalk_board_anchor_m`, `chalk_tray_m` and `chalk_tray_box_m` are in
  Blender's axes** (forward, his left, up), so in glTF they are (x, z, -y): the anchor (0.2909, 0.8, -0.0625),
  the chalk in the tray (0.2409, 0.626, -0.0025). `chalk_tray_box_m` is the tray block, in metres: the middle
  of its top where it meets the slate's face (3 numbers), the slate's normal toward Rafi, up and his right (3
  each), the block's width, depth out from the slate and thickness, the chalk hole's centre on the top (3) and
  its radius.
- The chalk is a stick 1 cm thick and 6 cm long. Outside `chalk_show_s` to `chalk_hide_s` it stands upright in
  the tray, centred on `chalk_tray_m`, tip down; from `chalk_show_s` to `chalk_hide_s` show it on
  `R_PinchSocket` instead, along its +Y, centred on it (0.700 to 3.000 s in `chalk_mark`, 0.700 to 3.133 s in
  `chalk_cross`, 0.833 to 4.833 s in `chalk_write`). `chalk_tray_s` is [the hand reaches the chalk in the tray,
  lifts it out, has put it back, leaves it]: 0.600, 0.900, 3.000 and 3.267 s in `chalk_mark`; 0.600, 0.900,
  3.133 and 3.400 s in `chalk_cross`; 0.733, 1.033, 4.833 and 5.100 s in `chalk_write`. The stick changes place
  while the hand holds still at the tray: on every frame of the two holds the stick on the socket stands upright
  where the one in the tray stands (its tip within 0.1 mm of it, by the build's own check), so it moves without a
  jump. `chalk_pinch_s` is [closing starts, closed, opening starts, open]: the hand closes as it comes down onto
  the chalk (from f13, closed at f25; in `chalk_write` f17 to f29) and opens at the tray once it has put it back
  (from f91, open at f106; in `chalk_cross` f95 to f110, in `chalk_write` f146 to f161).
- The timing, at 30 frames a second: he reaches the chalk in the tray at f18 and lifts it out at f27
  (`chalk_write` f22 and f31), and the chalk first touches the slate at f43 (`chalk_write` f51); it rests on the
  slate 3 frames before it moves and 2 after; a tally mark takes 9 frames and the cross 12; the numeral is
  written at about 0.20 m a second, slowing into each corner and stopping there 3 frames. The chalk is back in
  the tray at f90 (`chalk_cross` f94, `chalk_write` f145), and the hand leaves it 8 frames later. On the ways
  between the tray and the slate the hand turns with the forearm, so the wrist's bend goes one way, from the
  tray's to the slate's and back: at most 34.6 degrees toward the palm (the tray's own 31.8 to 32.2), changing
  by at most 4.5 degrees a frame, and at most 24.6 toward the little finger. A way on which the wrist would turn
  faster is made longer, which is why the clips are 4.0, 4.2 and 6.0 s long. To reach the tray he bends 6
  degrees more at the hips; his knees stay as in the idle.
- Checked on this file: while the chalk is in his hand, the thumb, index and middle finger pads stay between
  0.5 mm into it (the thumb pad, on the frame it moves into the hand at the tray) and 0.6 mm off it; during every
  touch the rim of the chalk's end stays 0.3 mm off the writing surface, the chalk 17 to 22 degrees off square to
  it (24 to 28 in `chalk_write`); his right hand stays at least 5.7 mm in front of the slate in `chalk_mark` and
  `chalk_cross` and 4.1 mm in `chalk_write`; at the tray his right hand's lowest skin stays 1.3 mm or more above
  the block, and no skin goes into it on any frame.
- To draw a mark somewhere else on the board (the second, third and fourth tallies), the game moves the hand by
  the same offset with IK; the clips draw only at the anchor.
- Rafi chalks right-handed, and the chalk comes from the tray and goes back to it (the lead's ruling H10 in the
  hands work, 2026-11-02). These and where the board stands are working choices, not the game owner's
  decisions. If any of them changes, change `gestures.py` and rebuild.

## Rebuild

From the `aetherwild` folder:

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.25 --push --fps 30 --start-at-zero --hands --fix-straps --fix-gloves --out art/3d/characters/skywright.glb art/3d/source/tripo/skywright/anim-a/tripo-out/sky-anim-a-bfb7503f/model.glb art/3d/source/tripo/skywright/anim-b/tripo-out/sky-anim-b-d169bfe4/model.glb
```

```
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/character_kit.py -- --height 1.1 --fps 30 --start-at-zero --hands --knuckles 0.30,12 --wrist-loop 8 --chalk --retarget art/3d/source/tripo/rafi/anim-a/tripo-out/rafi-anim-a-ab6b888d/model.glb --retarget art/3d/source/tripo/rafi/anim-b/tripo-out/rafi-anim-b-2700988f/model.glb --retarget-actions cheer,clap,greet_01,look_around,standing_relax,victory_celebration,wave_goodbye_01 --out art/3d/characters/rafi.glb art/3d/source/tripo/rafi/anim3/tripo-out/rafi-anim3-45a9e079/model.glb
```

These two commands made the files described here, on 2026-11-05. On this Mac that day Skywright took about 12
minutes (721 s) and Rafi about 14 (843 s), each while other Blender jobs ran; earlier that day the kit as it
then was took 1730 s and 2065 s, the two built at the same time as each other and as other Blender jobs. Both
need Blender 5.2. Then check each file:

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
| `--wrist-loop MM` | with `--hands`: cuts one more edge loop round each forearm MM millimetres before the wrist joint, before the weight fix, which gives it and its neighbours a gentler step of the hand's share, so a wrist bent well back bends over two loops and the joint, not at one ring. Rafi's file uses `8` (his forearms from Tripo have no skin 0 to 12 mm before the left wrist and 0 to 16 mm before the right) |
| `--fix-straps` | repaints the jacket-blue patches Tripo baked into the Skywright's crossbody strap where it crosses his back (the texture only; the mesh and its weights are not changed) |
| `--fix-gloves` | repaints the skin that shows through the Skywright's fingerless gloves (on the right palm and a small spot on the left) with the glove's own leather, its scuffs kept; the bare fingers and the skin beyond the cuffs stay (the texture only) |
| `--chalk` | Rafi's three chalk gestures with their timing in `extras` (needs `--hands`, which gives them the chalk hold) |
| `--retarget FILE` | carries the animations of an older rig-v1.0 file of the same character onto the first file's skeleton; repeatable |
| `--retarget-actions a,b` | only these animations from the `--retarget` files (by default, every one the first files don't have) |
| `--only a,b` | for test builds: keeps only these animations (and `idle` with `--chalk`, which the chalk gestures are made from); the hand pose clips and chalk gestures still come, and the head check reports instead of stopping the build. Never use it for the game's files |

The kit's order: import, carry over (retarget), the strap and glove repaints (the repainted colour texture is
stored once, as a JPEG at quality 92), push; then the hand system: the finger joints
moved to where the skin bends (the two hands' joints made mirror images where their skins are, and a knuckle that
sits out in the finger moved back into the palm, further with `--knuckles`), the hand skin-weight fix (with a bend
zone over each knuckle moved more than 2 mm; with `--wrist-loop` the extra wrist loop goes in first), and the hands
on every clip; the head check (a
carried-over clip with arm skin inside the head stops the build, any other clip is reported); the ledge check
(for a climb given a ledge: how far the skin below the ledge's top reaches past its lip, how deep any skin goes
inside the ledge, and where each foot ends; it reports, it never stops the build); the hand-and-hair check (hand
and finger skin more than 2 mm inside the head, face or hair, counted solid; it reports); the held-wrist check (a
planted hand's wrist bent back more than 75 degrees on a held frame stops the build) and the ground check (a
fall's settled body whose torso and hips lie more than 1 cm off the ground, or into it, over the last 20 frames
stops the build); the chalk gestures (made from the idle as the hand system left it, then given the chalk hold);
then, on every clip the hand system wrote, the chalk gestures included, the hand-body check (hand skin, or
forearm skin within 6 cm of the wrist, more than 3 mm inside the rest of the character, its body, clothes and
props, more than 1 mm inside the other arm's hand and forearm, in every clip but `clap`, where the palms meet on
purpose, or any inside a chalk gesture's tray, stops the build), the finger-motion check (a finger value whose second difference
`|x[k] - (x[k-1] + x[k+1]) / 2|` is over 4 degrees, a lone one-frame jump of a finger bone over 5 degrees, thumbs
included, or a finger bone turning more than 5 degrees in one frame while a hand lets go of a surface, stops the
build), the idle-arm check (in the idle, an upper arm turning more than 1 degree a frame beyond Tripo's clip's
own turn, or a hand moving faster than twice the clip's top speed, stops the build), the knee check (in the
fall, a knee bending sideways more than 3 degrees beyond the clip's own, its bend jolting more than 3 degrees a
frame squared beyond the clip's own, or a boot reaching the ground sooner than the clip's or moving more than
2 mm a frame within 3 mm of it, or more than the clip's own boot there where that is faster, a knee pointing
more than 10 degrees away from the clip's own knee or turning more than 3 degrees a frame faster than it, a thigh
rolling more than 10 degrees against the hips beyond the clip's own roll, or the crotch's skin squashed shorter
than 0.35 of its rest length, or than the clip's own shortest, or with more than one turned-over triangle beyond
the clip's own, stops the build), the wrist-ring check (with `--wrist-loop`, a 4 mm ring of forearm skin more
than 8 mm before the wrist that keeps under 0.75 of its rest radius about the posed forearm stops the build; the
joint's own ring is reported), the wrist-motion check (a free wrist whose bend, toward the palm or back or
sideways, changes its rate by more than 4 degrees in a frame, in a clip where no contact or clap holds the hands,
stops the build; the others are reported) and the arm-and-hair check (upper-arm and forearm skin inside
the head or hair, the hair counted solid; it reports); the hand pose clips and sockets; the twin-weight check
(the build stops if two skin vertices on the same spot would carry different weights, which would tear the skin
open between them); scale, export. Each check prints one line per clip it checks (`LEDGE_CHECK`,
`HELD_WRIST_CHECK`, `GROUND_CHECK`, `HAND_BODY_CHECK`, `FINGER_MOTION_CHECK`, `IDLE_ARM_CHECK`, `KNEE_CHECK`,
`WRIST_RING_CHECK`, `WRIST_MOTION_CHECK`);
`HEAD_CHECK`, `HAND_HAIR_CHECK` and `ARM_HAIR_CHECK` print a line only for a clip where they find skin inside (for
these files no `HEAD_CHECK` or `HAND_HAIR_CHECK` line, and `ARM_HAIR_CHECK` lines for Skywright's `fall` and
Rafi's `cheer`, `greet_01` and `victory_celebration`: Known issues). Their frames count from 1, one more than the
file's (which start at 0), but for the chalk gestures', which the kit keys from 0 and so count as the file does.

`tools/art/hand_renders.py` makes close-up renders of the hands of any built file (its header lists the views,
strips, poses and stress tests); run it with `--fps 30` for these files.

## Known issues

- The clips stand the character in different places (the table under Axes); `run` is 55 to 66 cm forward.
- `climb` rises 1.36 m and moves 0.82 m forward, and `turn` travels sideways: the game has to follow the root
  motion (above).
- `climb`'s hips rise 1.358 m while its ledge's top is 1.335 m up, 23 mm less. Tripo's climb is a stand-in (the
  mantle gets its own captured clip later), and the game's ledge heights come from the level kit and that clip,
  so this is left as it is (the lead's ruling H12).
- In `climb` nothing touches the ledge's top at f64, after the right hand has let go and before the left foot
  comes down, or at f95, between the feet's steps (the lowest foot 1.0 cm above it); by the kit's own count no
  foot is planted at f87-f89 and f95-f97. In review set 4 the right hand's fingertips were still within 4 mm of
  the top at f64 and the right foot stood on it from f89 to f96: the earlier lift comes from easing the hand's
  release over f60-f65 (the lead's ruling H1), the shorter stand from keeping the feet's plants at least 3 frames
  apart (ruling H7).
- The hands touch surfaces where the clips expect them: the push's wall 0.309 m in front of the origin, the
  climb's ledge (its top 1.335 m up, its lip 0.45 m in front of the origin), the fall's ground at 0 (above).
  Anywhere else the palms land on nothing or go into the surface. In `push` the balls of the thumbs go up to
  4 mm into the wall (left 3.7, right 4.0) and the palms up to 1.9 mm; the fingertips are from 0.4 mm into it to
  1.8 mm off it, and the fingers bow between: the nearest skin of their middle segments is 0.1 to 13.5 mm off it
  on the left hand and 9.9 to 22.1 mm on the right. Where a palm lands it presses in a little, as a soft palm
  does: up to 4 mm into the ledge's top in `climb` (f48) and 3.2 to 3.9 mm into the ground in `fall` (from f53).
- In `push` his face comes within 2.5 cm of the wall (f55). The lead's ruling H8 asked for at least 10 cm, with
  the elbows open 100 to 120 degrees and only the arms and hands changed: the elbows now open 107 to 125 degrees
  (the palms 0.82 m up, 0.79 m before), but the push's lean, which stays as it is, puts his face 20 to 23 cm in
  front of his shoulders, and with his 26 cm arm and the palms flat on the wall the face cannot come 10 cm off
  it unless the body moves.
- `wave_goodbye_01` is seated and needs a seat about 0.21 m high under him.
- `greet_01` steps on the spot while he waves.
- Hands against the body: by the hand-body check (Rebuild) no hand skin is inside the rest of the character in
  any clip, none is inside the other arm's hand and forearm (every clip but `clap`), none is inside a chalk
  gesture's tray, and no forearm skin within 6 cm of the wrist is inside the body, but for Skywright's right
  forearm in `fall`, up to 2.1 mm in at f70 (inside on 21 frames of f62-f90 by the kit's measure), while that
  hand is planted on the ground under him (the kit's keep-out leaves planted frames alone; review set 5: 0.9 mm
  at f61, on 9 frames). The lead's ruling H3 asked for 2 to 3 mm of room. The keep-out keeps 2.5 mm and takes a
  pose whose skin comes within 1 mm of that, so most hands keep 1.5 mm or more. In the chalk gestures it turns
  only the left arm (by up to 4.4 degrees), so it never pulls the chalk off its strokes, and that hand keeps
  1.50 mm or more there. The closest, by the kit's own measure (the ground left out), under H3's 2 mm though
  nothing goes in: Skywright's fists against his coat in `jump`, the left 1.39 mm at f35 (under 2 mm on 5
  frames), the right 1.50 at f35; his right forearm's end by the thigh and satchel, 1.46 mm in `idle` (f417);
  Rafi's left wrist by the oil can in his left pocket, 0.30 mm at f317 of `cheer` (one frame), and his left
  fingertips by the can's spout, 0.52 mm at the least (`standing_relax` f279) and 1.19 to 1.53 mm on a frame
  or a few of `turn`, `greet_01`, `look_around`, `walk`, `victory_celebration` and `jump`; and his right hand by
  the brush in his right pocket, 1.35 mm in `jump` (f42) and 1.60 in `greet_01` (f94).
- Arms and hair: in `fall` the planted arms keep out of his head and hair (his head turns up to 24 degrees at the
  neck, rolling on the ground, off them), but end only 1 mm from them where the lead's ruling H2 asked at least
  3; and as the right arm swings past his face to brace, the arm-and-hair check, which counts the hair solid,
  finds up to 6 vertices of the right upper arm in the hair (the most at f47), up to 8.6 mm deep (f44), on 5
  frames. No hand goes into the head or hair in any clip. In Rafi's carried-over clips the raised right arm
  goes into his head, hair or hat by that check: `cheer` up to 46 vertices (at f352), up to 2.5 cm in, over
  150 frames, `greet_01` up to 18 vertices (at f54), up to 2.2 cm, over 14 frames, and `victory_celebration`
  up to 32 vertices (at f33), up to 2.4 cm, over 74 frames (review set 5: 7.4 mm in Skywright's fall; 2.5, 2.1
  and 2.4 cm over 147, 14 and 75 frames in Rafi's three); the kit turns the arms out of the head and hair,
  counted solid, only in the fall.
- Wrists (measured from the posed bones on these files; a real wrist bends about 70 degrees back on its own, more
  under the body's weight, about 20 toward the thumb and 30 to 35 toward the little finger): in `fall` the right
  wrist, its palm planted flat, is bent back 41.4 to 63 degrees on the held frames (63 at f87; the build stops
  above 75) and at most 22 degrees toward the little finger (f69). The left hand lands on its little-finger edge
  with its wrist in line: 1.7 to 6.4 degrees toward the thumb and 8 to 26 toward the palm while it lies there
  (f52-f90); on the way down it bends up to 25.5 degrees toward the thumb (f49). In `climb` the right wrist bends
  back up to 63 degrees (f63) as the body goes up over the planted palm, then eases off as the hand lets go (62
  at f64, 54 at f68), and in `push` the wrists bend back 43 to 46. Elsewhere Skywright's wrists bend at most 37.5
  degrees back (`climb`'s left, f59), 20 toward the thumb (`climb`'s right, f72) and 34 toward the little finger
  (`climb`, f46 and f59); Rafi's at most 46.6 back (`clap`'s left hand, f359; `cheer`'s left 43.8; his waving
  hands 39 at most, `greet_01`'s right 38.8 and `wave_goodbye_01`'s left 39.4), 30.5 toward the little finger
  (`victory_celebration`'s left, f140; `jump` 22.1; the chalk gestures' right hand at most 24.6 as it carries
  the chalk between the tray and the slate) and 15.5 toward the thumb. With `--wrist-loop 8` the kit adds one
  edge loop round each of Rafi's wrists 8 mm before the joint, then blends the hand's share of his wrist skin
  into the forearm's over a wider band, raising it where it was too low as well as lowering it where it was too
  high (ruling H5), so his strongest back-bends read as a straight forearm running into one rounded corner: by
  the wrist-ring check every 4 mm ring of forearm skin more than 8 mm before the joint keeps 0.76 or more of
  its rest radius in every clip (0.77 to 0.89 at the six strongest back-bends), the joint's own ring 0.62 or
  more.
- In `fall` the left forearm rests on the ground without going into it, but lifts off it toward the end: its
  lowest skin is 0.1 to 1.0 mm above the ground over f69-f79 and 1.5 to 3.7 mm over f80-f90 (the lead's ruling H2
  asked 0 to 1 mm). Its elbow swings round as one eased path while the hand lies still (at most 2 degrees a
  frame, never turning back more than 0.8), but moves 1.1, 1.0 and 0.7 cm a frame over f51-f54, just after the
  hand lands, as the forearm comes down onto the ground (H2 asked under 0.7). While the hand lies still the
  forearm still rolls about its length as Tripo's clip does, up to 24 degrees a frame (from f60 to f61).
- In `fall` the right forearm turns fast as the arm swings down to brace: by the deformation critic's measure 13
  and 24 degrees a frame at f48-f49, then back 18, 12 and 14 at f51, f52 and f55 (review set 5: 16 and 28, then 20, 13 and 14.5).
- Bent back hard, Skywright's right wrist narrows where the forearm enters the glove's cuff (Tripo's cuff
  weights): in `fall`'s held end (f62-f90, the wrist bent back 50 to 63 degrees) the skin just past the wrist is 0.86
  to 0.93 of its rest thickness, in `climb` about f63 0.92. The wrist-ring check, which only reports for Skywright
  (his build has no `--wrist-loop`), reads lower, since it takes each ring's vertex that comes nearest the
  forearm's axis: the rings of forearm skin more than 8 mm before the joint keep 0.49 of their rest radius at the
  least in `fall` (f84; under 0.75 on 40 frames) and 0.47 in `climb` (f63; on 18 frames), and in `push`, whose
  wrists stay bent back 43 to 46 degrees, 0.60 on the left and 0.65 on the right (under 0.75 on 95 and 93
  frames); the joint's own ring keeps 0.35 to 0.62 there.
- In `climb` the leg bones' acceleration over f60-f103 stays within 1.5 times Tripo's clip's plus 3 degrees a
  frame squared (the lead's ruling H7) but for one bone-frame: the left foot at f66, as it plants on the top,
  1.1 over (review set 4: 26 bone-frames over, up to 7.7).
- Neighbouring fingers press up to 4 to 5 mm into each other in a few places, measured on closed finger tubes:
  Rafi's left `hand_grip` and right `hand_point` (ring into little finger), Skywright's `climb` at f40 (index
  into thumb) and `run` (ring into little finger). The critics' skin audit, which tests the fingers' open skin
  patches, reads up to 10 to 12 mm in Skywright's `run`, `climb` (f17) and `hand_point` and in Rafi's `run`
  (f8), and 7.7 mm in Rafi's `chalk_write` (ring finger into the index, f38) and 5.0 in his `run` (ring into
  little finger, f17), where review set 5's file read 5.5 and 0.9. Close-ups at those frames show the fingers
  pressed together, none sunk out of sight. In `hand_pinch` the index and middle fingers go into each other on
  all four hands, at the deepest 3.6 to 4.1 mm on each hand, and in Rafi's chalk gestures, which hold the chalk
  that way, up to 4.2 mm (4.9 at f20 of `chalk_write`, as the pinch closes over the tray).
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
- The kit re-weights both characters' hands and wrists, so their skin weights there are not Tripo's (the build
  prints what it changed, `HANDS fix_weights`): it moves stray finger weight (33 vertices on Skywright, 17 on
  Rafi), re-blends each finger's joints where Tripo's weights would stretch the skin, and fits the hand's share of
  the wrist's skin to a gradual step (Skywright: 220 vertices of the left wrist, the hand's share raised on 72 of
  them by up to 0.21 and lowered by up to 0.22, and 252 of the right, lowered by up to 0.35; Rafi, after the
  wrist loops, 33 vertices round the left wrist and 32 round the right: 88 of the left, lowered by up to 0.31
  and raised on 9 by up to 0.04, and 92 of the right, lowered by up to 0.37 and raised on 11 by up to 0.05);
  the forearm's skin is spread over its twist bones.
- Skywright's crossbody strap across his back (`--fix-straps`): the jacket-blue patches Tripo baked into it are
  repainted leather, but small notches of jacket colour are left along its edges, so from behind the strap's
  edges look jagged in places (the third-person view shows it).
- `clap` keeps much more arm motion than the clip it was carried over from: each forearm turns in bursts round
  every clap, 5.8 (left) and 6.1 (right) degrees a frame at the median and up to 15.4 and 12.9 degrees in one frame,
  with nearly still frames between, where Tripo's clip turns them 0.3 and 0.5 at the median and at most 1.4 and
  2.7; the left elbow pumps about 18 degrees at each clap, and the hands meet a little lower than in the source.
- At `run`'s loop seam (both files) the left elbow opens fast into the seam and across it (12.7 and 10.2 degrees
  a frame) and then almost stops (2.1, then 0.6), where Tripo's clip turns it 1.8 degrees in that first step.
- Skywright's `hand_grip`: the 3 cm bar (the size of the climbing trellis's rungs and rails) lies in the curl at
  the base of his fingers. The palm (0 to 0.3 mm), the end segments and the thumb's end are on it. His first
  finger segments' skin within 11 mm of their bones stays 5 to 9 mm off it; counted on all their skin, the
  index and little fingers' first segments are 1.0 to 1.9 mm off it, but the middle and ring fingers' 5.1 to
  7.2 mm. His thumb's tip reaches 54 to 57 degrees round the bar (Rafi's 102 to 107), so 96 to 121 degrees of
  the bar stays bare between it and the fingertips (Rafi's 47 to 90). The lead's ruling H6 asked for the palm
  and every first segment within 2 mm, the thumb about 100 degrees round and the bare arc under about 90: with
  the palm on the bar his knuckle joints sit 17 to 22 mm off its surface (Rafi's 10 to 16), so the bar is
  thinner than the curl his fingers make. Re-solving the fingers (more bend at the knuckles, other weights on
  the segments, wider thumb ranges, a thumb goal 100 degrees round, the bar seated at other places along the
  fingers) never brought a first segment closer than 5.1 mm by the 11 mm measure, and the thumb came round as
  far as Rafi's only with the bar seated 18 to 22 mm toward the wrist, which lifted the first segments 17 to
  21 mm off it.
- Rafi's fingertips are narrow, pointed low-poly tips (the mesh as Tripo made it).
- In a full fist (a stress test, not one of the poses) the skin folds at the knuckles.
- The eye bones have no skin, so where `chalk_*` turns his eyes toward the chalk, only his head's turn shows.
