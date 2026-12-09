"""r30_retarget.py: carry the built boy's 22 clips onto his skeleton, frame by frame at 30 a second (numpy).

    ~/.local/opt/coacd-1.0.14/bin/python -I r30_retarget.py WS

Reads  WS/in/skywright.glb (the built boy: 82 joints, 22 clips), WS/work/skeleton.json (his rest frames)
Writes WS/work/clips_raw.npz: per clip, world rotations (F, B, 3, 3) and positions (F, B, 3) of every bone in the
       .blend's axes (he faces -Y), before any contact fix; WS/work/clips_raw.json: frames, seconds, loop flags,
       the scale used for the hips' travel, and the built boy's own clip extras.

How each bone's turn carries over (the built boy faces +X in glTF; H turns him to face -Y like the .blend):
  POSE bones   (clavicles, arms, hands, fingers, thighs, calves and their twist bones): his bone takes the built
               boy's posed direction and roll, H x R_built. Their rest difference is pose (the built boy rests in
               a T with palms down, he in an A with palms forward; the built boy's clavicles shrug in his T), so
               copying the direction is what puts his arms where each clip puts them.
  SHAPE bones  (BoneRoot, Hip, Pelvis, Waist, Spine01, Spine02, NeckTwist01/02, Head, FacialBone, feet, toes): his
               bone keeps its own rest angle to its parent and turns by the built boy's turn from rest,
               local = rest_local_his x (rest_local_built^-1 x local_built). Their rest difference is his body
               shape (his belly and neck lean otherwise, his bare foot sits flatter than a boot), so copying the
               direction would bend his posture.
  FIXED        eyes, jaw, sockets: at rest (no clip moves a look joint or the mouth: rule 43).
  Recomputed   ElbowShareBone, KneeShareBone: half way between the two limb bones (the skin's share bones);
               UpperarmTwist01/02, ThighTwist01/02: turned back by half and all of the limb's roll from rest, so the
               shoulder and hip ends take none of it (character-rigging step 7). The forearm twist bones keep the
               built boy's (half and all of the hand's roll), the calf's follow the calf (the built boy's clips
               never turn them).
Positions: each joint at its own rest offset from its parent; Hip (which alone carries travel; BoneRoot only turns)
at his rest place plus the built boy's hip travel times k = his hip height / the built boy's (0.847), except the
clips whose surfaces are fixed in the world (mantle, the six climbs), where the travel is kept as it is (k = 1).
Hand poses (hand_*): his body held at rest and only the fingers posed (finger-mask layers, rule 43).
"""
import json, os, sys
import numpy as np

WS = sys.argv[1]
sys.path.insert(0, os.path.join(WS, 'scripts'))
from gltf_read import GLB
import rigmath as rm

S = json.load(open(os.path.join(WS, 'work', 'skeleton.json')))
SB = S['bones']
NAMES = S['order']
IDX = {n: i for i, n in enumerate(NAMES)}
PARENT = [IDX[SB[n]['parent']] if SB[n]['parent'] else -1 for n in NAMES]
NB = len(NAMES)
# topological order
order = []
seen = set()
def visit(i):
    if i in seen:
        return
    if PARENT[i] >= 0:
        visit(PARENT[i])
    seen.add(i); order.append(i)
for i in range(NB):
    visit(i)
REST_R = np.array([np.column_stack([SB[n]['x_axis'], SB[n]['y_axis'], SB[n]['z_axis']]) for n in NAMES])
REST_P = np.array([SB[n]['head'] for n in NAMES])
# orthonormalise the stored frames
for i in range(NB):
    U, _, Vt = np.linalg.svd(REST_R[i]); REST_R[i] = U @ Vt
REST_LOCAL_R = np.array([REST_R[PARENT[i]].T @ REST_R[i] if PARENT[i] >= 0 else REST_R[i] for i in range(NB)])
REST_OFF = np.array([REST_R[PARENT[i]].T @ (REST_P[i] - REST_P[PARENT[i]]) if PARENT[i] >= 0 else REST_P[i] for i in range(NB)])

g = GLB(os.path.join(WS, 'in', 'skywright.glb'))
Cg = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)
Hh = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]], float)
MS = Hh @ Cg
GI = [g.index[n] if n in g.index else -1 for n in NAMES]


def sky_world(Wg):
    R = np.zeros((NB, 3, 3)); P = np.zeros((NB, 3))
    for i, gi in enumerate(GI):
        if gi < 0:
            continue
        A = Wg[gi][:3, :3]
        A = A / np.linalg.norm(A, axis=0)
        R[i] = MS @ A
        P[i] = MS @ Wg[gi][:3, 3]
    return R, P


SR0, SP0 = sky_world(g.rest_world())
S_REST_LOCAL = np.array([SR0[PARENT[i]].T @ SR0[i] if PARENT[i] >= 0 else SR0[i] for i in range(NB)])

POSE, SHAPE, FIXED = set(), set(), set()
for n in NAMES:
    b = n[2:] if n[:2] in ('L_', 'R_') else n
    if n in ('L_Eye', 'R_Eye', 'Jaw') or 'Socket' in n:
        FIXED.add(n)
    elif b in ('BoneRoot', 'Hip', 'Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'NeckTwist02', 'Head',
               'FacialBone', 'Foot', 'ToeBase'):
        SHAPE.add(n)
    else:
        POSE.add(n)
K_HIP = REST_P[IDX['Hip']][2] / SP0[IDX['Hip']][2]
WORLD_TRAVEL = {'mantle', 'climb_on_bottom', 'climb_up', 'climb_off_top', 'climb_on_top', 'climb_down', 'climb_off_bottom'}
Y = np.array([0, 1.0, 0])


def pose_frame(Wg, hand_clip=False, k=K_HIP):
    SR, SP = sky_world(Wg)
    R = np.zeros((NB, 3, 3)); P = np.zeros((NB, 3))
    for i in order:
        n = NAMES[i]; p = PARENT[i]
        if hand_clip:
            fingers = any(f in n for f in ('Thumb', 'Index', 'Mid', 'Ring', 'Pinky'))
            if fingers:
                # the built boy's finger turn from ITS hand, on his hand at rest
                R[i] = R[p] @ (SR[p].T @ SR[i]) if p >= 0 else REST_R[i]
            else:
                R[i] = (R[p] @ REST_LOCAL_R[i]) if p >= 0 else REST_R[i]
        elif n in POSE:
            R[i] = SR[i]
        elif n in SHAPE:
            delta = S_REST_LOCAL[i].T @ (SR[p].T @ SR[i] if p >= 0 else SR[i])
            R[i] = (R[p] @ REST_LOCAL_R[i] @ delta) if p >= 0 else (REST_LOCAL_R[i] @ delta)
        else:
            R[i] = (R[p] @ REST_LOCAL_R[i]) if p >= 0 else REST_R[i]
        if p < 0:
            P[i] = REST_P[i]
        elif n == 'Hip' and not hand_clip:
            P[i] = REST_P[i] + k * (SP[i] - SP0[i])
        else:
            P[i] = P[p] + R[p] @ REST_OFF[i]
    if not hand_clip:
        # share bones: half way between the limb's two bones
        for Sd in 'LR':
            for up, lo, sh in (('Upperarm', 'Forearm', 'ElbowShareBone'), ('Thigh', 'Calf', 'KneeShareBone')):
                iu, il, ish = IDX[f'{Sd}_{up}'], IDX[f'{Sd}_{lo}'], IDX[f'{Sd}_{sh}']
                Du = R[iu] @ REST_R[iu].T; Dl = R[il] @ REST_R[il].T
                R[ish] = rm.slerp_m(Du, Dl, 0.5) @ REST_R[ish]
            # upper arm and thigh twist bones: turned back by half and all of the limb's roll from rest
            for limb, t1, t2 in (('Upperarm', 'UpperarmTwist01', 'UpperarmTwist02'), ('Thigh', 'ThighTwist01', 'ThighTwist02')):
                il = IDX[f'{Sd}_{limb}']; ip = PARENT[il]
                loc = REST_LOCAL_R[il].T @ (R[ip].T @ R[il])          # the limb's turn from rest, in its own axes
                _, _, ang = rm.swing_twist(loc, Y)
                R[IDX[f'{Sd}_{t1}']] = R[il] @ rm.axis_angle(Y, -ang / 2)
                R[IDX[f'{Sd}_{t2}']] = R[il] @ rm.axis_angle(Y, -ang)
        # positions of children after the recomputed bones (their children: none but the twist chain)
        for i in order:
            n = NAMES[i]; p = PARENT[i]
            if p >= 0 and n != 'Hip':
                P[i] = P[p] + R[p] @ REST_OFF[i]
    return R, P


out = {}
meta = {'k_hip': K_HIP, 'fps': 30, 'clips': {}, 'pose_bones': sorted(POSE), 'shape_bones': sorted(SHAPE), 'fixed': sorted(FIXED)}
for clip in g.anim_names():
    chans = g.anim_channels(clip)
    t0, t1 = g.anim_range(clip)
    F = int(round((t1 - t0) * 30)) + 1
    hand = clip.startswith('hand_')
    k = 1.0 if clip in WORLD_TRAVEL else K_HIP
    Rs = np.zeros((F, NB, 3, 3)); Ps = np.zeros((F, NB, 3))
    for f in range(F):
        t, r, s, _ = g.sample_pose(clip, t0 + f / 30.0, chans)
        Wg = g.world(t, r, s)
        Rs[f], Ps[f] = pose_frame(Wg, hand_clip=hand, k=k)
    out[clip + '__R'] = Rs.astype(np.float32)
    out[clip + '__P'] = Ps.astype(np.float32)
    anim = g.anim(clip)
    meta['clips'][clip] = {'frames': F, 'seconds': (F - 1) / 30.0, 'hip_travel_scale': k, 'hand_pose': hand,
                           'extras': anim.get('extras', {})}
    print(clip, F, 'k', round(k, 3))
np.savez_compressed(os.path.join(WS, 'work', 'clips_raw.npz'), **out)
json.dump(meta, open(os.path.join(WS, 'work', 'clips_raw.json'), 'w'), indent=1)
print('names', len(NAMES))
