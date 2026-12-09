"""b10_shape.py: a townsperson's base body (bald, barefoot, unclothed) from Blender Studio's stylized female base mesh
(Human Base Meshes 1.4.1, CC0), reshaped to the passed cast picture's proportions. Pure numpy.

  ~/.local/opt/coacd-1.0.14/bin/python -I b10_shape.py RUN NAME
Reads  RUN/chars/NAME.json (the proportions; every number says where it came from), RUN/work/tpl_f.npz, tpl_m.npz,
       RUN/rig-tplf/work/skeleton.json and rig-tplm/work/skeleton.json (r10's joints on each template), and the boy's
       final skin weights (char-proof build/rig/work/weights.npz: the same topology, so point i is the same place on
       every body) as the blend weights that carry each body part's change.
Writes RUN/work/NAME/doll.npz (co, eye_L, eye_R, eye_centre_L/R, eye_radius) and RUN/work/NAME/shape.json.

How (character-modeling step 1, big shapes first, then smaller ones):
 1. the body below the neck blended toward the male base (same topology) by `male_blend`, the head kept female;
 2. every body part (pelvis, waist, chest, neck, head, each clavicle, upper arm, forearm, hand, thigh, calf, foot)
    gets its own change: a new length along its bone and new thickness across it; the joints are re-chained from the
    pelvis outward so a longer thigh carries the knee down; the head scales whole about the top of the neck;
 3. each point moves by the blend of its parts' changes, weighted by the boy's skin weights (the way a pose moves
    it, so the joins stay smooth);
 4. small shape fields (soft round pushes: a fuller belly, fuller cheeks...) from `pushes`, mirrored;
 5. the whole figure scaled so the top of the head is at `height_m` (barefoot) with the soles on z = 0.
"""
import json, os, sys
import numpy as np

RUN, NAME = sys.argv[1], sys.argv[2]
P = json.load(open(os.path.join(RUN, 'chars', NAME + '.json')))
F = np.load(os.path.join(RUN, 'work', 'tpl_f.npz'))
M = np.load(os.path.join(RUN, 'work', 'tpl_m.npz'))
SKF = json.load(open(os.path.join(RUN, 'rig-tplf', 'work', 'skeleton.json')))['bones']
SKM = json.load(open(os.path.join(RUN, 'rig-tplm', 'work', 'skeleton.json')))['bones']
W = np.load(os.path.expanduser('~/ai-runs/char-proof/build/rig/work/weights.npz'))
OUT = os.path.join(RUN, 'work', NAME)
os.makedirs(OUT, exist_ok=True)
n = len(F['co'])

SEG = {'pelvis': ['Pelvis'], 'waist': ['Waist'], 'chest': ['Spine01', 'Spine02'], 'neck': ['NeckTwist01', 'NeckTwist02'],
       'head': ['Head']}
for S in 'LR':
    SEG['clav_' + S] = [S + '_Clavicle']
    SEG['uarm_' + S] = [S + '_Upperarm', S + '_UpperarmTwist01', S + '_UpperarmTwist02']
    SEG['farm_' + S] = [S + '_Forearm', S + '_ForearmTwist01', S + '_ForearmTwist02', S + '_ElbowShareBone']
    SEG['hand_' + S] = [S + '_Hand'] + [S + '_%s%d' % (f, k) for f in ('Thumb', 'Index', 'Mid', 'Ring', 'Pinky') for k in (1, 2, 3)]
    SEG['thigh_' + S] = [S + '_Thigh', S + '_ThighTwist01', S + '_ThighTwist02']
    SEG['calf_' + S] = [S + '_Calf', S + '_CalfTwist01', S + '_CalfTwist02', S + '_KneeShareBone']
    SEG['foot_' + S] = [S + '_Foot', S + '_ToeBase']
WS_ = {k: sum(W[b] for b in v) for k, v in SEG.items()}
tot = sum(WS_.values())
assert np.allclose(tot, 1.0, atol=1e-6), 'segments must cover every point'

def head_of(SK, nm):
    return np.array(SK[nm]['head'], float)

# ---- 1. the male blend below the neck (the head stays the female's)
a = float(P.get('male_blend', 0.0))
mask = np.clip(1.0 - (WS_['head'] + 0.5 * WS_['neck']), 0.0, 1.0)
co = F['co'] + (a * mask)[:, None] * (M['co'] - F['co'])
J = {nm: head_of(SKF, nm) + a * (head_of(SKM, nm) - head_of(SKF, nm)) * (0.0 if nm in ('Head', 'L_Eye', 'R_Eye', 'Jaw', 'FacialBone') else 1.0)
     for nm in SKF}
# the head itself must stay on the neck: move the female head with the blended neck top
neck_top_f = head_of(SKF, 'Head')
neck_top_b = head_of(SKF, 'Head') + a * (head_of(SKM, 'Head') - head_of(SKF, 'Head'))
J['Head'] = neck_top_b
for nm in ('L_Eye', 'R_Eye', 'Jaw', 'FacialBone'):
    J[nm] = head_of(SKF, nm) + (neck_top_b - neck_top_f)
head_shift = neck_top_b - neck_top_f
co = co + (WS_['head'][:, None] * head_shift[None, :])
eye = {S: F['eye_%s_co' % S] + head_shift for S in 'LR'}
eyec = {S: F['eye_%s_centre' % S] + head_shift for S in 'LR'}
eyer = float(F['eye_L_radius'][0])

def build(s_head):
    # ---- 2. each part's change

    UP = np.array([0, 0, 1.0]); LEFT = np.array([1.0, 0, 0]); FWD = np.array([0, -1.0, 0])
    g = lambda k, d=1.0: float(P.get(k, d))
    L_leg, L_torso, L_neck, L_arm = g('leg_length'), g('torso_length'), g('neck_length'), g('arm_length')
    T_arm, T_leg = g('arm_thick'), g('leg_thick')
    W_sh, W_hip = g('shoulder_width'), g('hip_width')
    torso = P.get('torso', {})          # per part: [width, depth]
    hand_s, foot_s = g('hand_scale'), g('foot_scale')

    def frame_along(y, ref):
        y = unit(y); x = unit(ref - (ref @ y) * y); z = np.cross(x, y)
        return np.column_stack([x, y, z])

    new = {}
    xf = {}          # part -> (old root, new root, R, scale)
    # pelvis: root at the Hip joint, stays; scales width/depth about it
    hip0 = J['Hip']
    new['Hip'] = hip0.copy()
    wd = torso.get('pelvis', [1.0, 1.0])
    xf['pelvis'] = (hip0, hip0, np.eye(3), np.array([wd[0], wd[1], 1.0]))
    # the spine: pelvis -> waist -> chest -> neck base, each piece's length times L_torso
    chain = [('Hip', 'Waist', 'pelvis'), ('Waist', 'Spine01', 'waist'), ('Spine01', 'NeckTwist01', 'chest')]
    for a_, b_, part in chain:
        seg = J[b_] - J[a_]
        new[b_] = new[a_] + seg * L_torso
    for part, (r_, nxt) in {'waist': ('Waist', 'Spine01'), 'chest': ('Spine01', 'NeckTwist01')}.items():
        wd = torso.get(part, [1.0, 1.0])
        R = np.eye(3)
        xf[part] = (J[r_], new[r_], R, np.array([wd[0], wd[1], L_torso]))
    # the pelvis's own height scales with the torso as well (its top is the waist)
    xf['pelvis'] = (hip0, hip0, np.eye(3), np.array([torso.get('pelvis', [1, 1])[0], torso.get('pelvis', [1, 1])[1], L_torso]))
    # neck
    new['Head'] = new['NeckTwist01'] + (J['Head'] - J['NeckTwist01']) * L_neck
    wn = g('neck_thick')
    xf['neck'] = (J['NeckTwist01'], new['NeckTwist01'], np.eye(3), np.array([wn, wn, L_neck]))
    # head: whole, about the top of the neck
    xf['head'] = (J['Head'], new['Head'], np.eye(3), np.array([s_head, s_head, s_head]))
    for nm in ('L_Eye', 'R_Eye', 'Jaw', 'FacialBone'):
        new[nm] = new['Head'] + (J[nm] - J['Head']) * s_head
    # arms: the clavicle's root rides the chest; the shoulder moves out by W_sh
    for S, sg in (('L', 1), ('R', -1)):
        ch = xf['chest']
        croot = ch[1] + (ch[2] @ (ch[3] * (ch[2].T @ (J[S + '_Clavicle'] - ch[0]))))
        sh_old = J[S + '_Upperarm']
        sh_rel = sh_old - J[S + '_Clavicle']
        sh_new = croot + np.array([sh_rel[0] * W_sh, sh_rel[1], sh_rel[2] * L_torso])
        new[S + '_Clavicle'] = croot; new[S + '_Upperarm'] = sh_new
        # the clavicle part: maps its root and its end (the shoulder) exactly, thickness as the chest
        d0 = sh_rel; d1 = sh_new - croot
        R = frame_along(d0, FWD)
        k = np.linalg.norm(d1) / np.linalg.norm(d0)
        Rn = frame_along(d1, FWD)
        xf['clav_' + S] = (J[S + '_Clavicle'], croot, (R, Rn), np.array([1.0, k, 1.0]))
        # upper arm, forearm: lengths L_arm, thickness T_arm, directions kept
        e_new = sh_new + (J[S + '_Forearm'] - sh_old) * L_arm
        w_new = e_new + (J[S + '_Hand'] - J[S + '_Forearm']) * L_arm
        new[S + '_Forearm'] = e_new; new[S + '_Hand'] = w_new
        xf['uarm_' + S] = (sh_old, sh_new, frame_along(J[S + '_Forearm'] - sh_old, FWD), np.array([T_arm, L_arm, T_arm]))
        xf['farm_' + S] = (J[S + '_Forearm'], e_new, frame_along(J[S + '_Hand'] - J[S + '_Forearm'], FWD), np.array([g('forearm_thick', T_arm), L_arm, g('forearm_thick', T_arm)]))
        xf['hand_' + S] = (J[S + '_Hand'], w_new, np.eye(3), np.array([hand_s, hand_s, hand_s]))
        # legs: the hip joints move out by W_hip; lengths L_leg; thickness T_leg
        th_old = J[S + '_Thigh']
        th_rel = th_old - hip0
        th_new = hip0 + np.array([th_rel[0] * W_hip, th_rel[1], th_rel[2]])
        k_new = th_new + (J[S + '_Calf'] - th_old) * L_leg
        a_new = k_new + (J[S + '_Foot'] - J[S + '_Calf']) * L_leg
        new[S + '_Thigh'] = th_new; new[S + '_Calf'] = k_new; new[S + '_Foot'] = a_new
        xf['thigh_' + S] = (th_old, th_new, frame_along(J[S + '_Calf'] - th_old, FWD), np.array([g('thigh_thick', T_leg), L_leg, g('thigh_thick', T_leg)]))
        xf['calf_' + S] = (J[S + '_Calf'], k_new, frame_along(J[S + '_Foot'] - J[S + '_Calf'], FWD), np.array([T_leg, L_leg, T_leg]))
        xf['foot_' + S] = (J[S + '_Foot'], a_new, np.eye(3), np.array([foot_s, foot_s, foot_s]))

    # ---- 3. every point by the blend of its parts' changes
    def apply(part, X):
        r0, r1, R, s = xf[part]
        if isinstance(R, tuple):          # clavicle: rotate the old direction onto the new one, stretch along it
            R0, R1 = R
            return r1 + ((X - r0) @ R0) * s @ R1.T
        return r1 + ((X - r0) @ R) * s @ R.T

    out = np.zeros_like(co)
    for part, w in WS_.items():
        out += w[:, None] * apply(part, co)
    eye_new = {S: apply('head', eye[S]) for S in 'LR'}
    eyec_new = {S: apply('head', eyec[S][None])[0] for S in 'LR'}
    eyer_new = eyer * s_head

    # ---- 4. soft round pushes, mirrored: [centre x, y, z (on the template, before scaling), radius, dx, dy, dz]
    mirror = F['mirror']
    for push in P.get('pushes', []):
        c = np.array(push['at'], float); r = float(push['radius']); d = np.array(push['move'], float)
        # the centre is given on the template female: carry it with its nearest point
        k_ = int(np.argmin(np.linalg.norm(F['co'] - c, axis=1)))
        off = c - F['co'][k_]
        cc = out[k_] + off
        for sgn in ((1,) if abs(c[0]) < 1e-6 else (1, -1)):
            ce = cc.copy(); dd = d.copy()
            if sgn == -1:
                ce[0] = -ce[0]; dd[0] = -dd[0]
            dist = np.linalg.norm(out - ce, axis=1)
            f = np.exp(-0.5 * (dist / r) ** 2)
            if push.get('only'):
                f *= sum(WS_[p_] for p_ in push['only'])
            out += f[:, None] * dd[None, :]

    # ---- 5. on the ground, the head's top at height_m
    zmin = out[:, 2].min()
    out[:, 2] -= zmin
    for S in 'LR':
        eye_new[S] = eye_new[S] - np.array([0, 0, zmin]); eyec_new[S] = eyec_new[S] - np.array([0, 0, zmin])
    H = float(P['height_m'])
    f = H / out[:, 2].max()
    out *= f
    for S in 'LR':
        eye_new[S] *= f; eyec_new[S] *= f
    eyer_new *= f
    # exact symmetry (the template is exactly mirrored; keep it so)
    outm = out[mirror].copy(); outm[:, 0] *= -1
    out = 0.5 * (out + outm)

    return out, eye_new, eyec_new, eyer_new, new, J, zmin, f

def unit(v):
    v = np.asarray(v, float); return v / np.linalg.norm(v)

tplq, tplfs = F['quads'], F['facesets']
_vs = [set() for _ in range(n)]
for _f, _k in zip(tplq, tplfs):
    for _v in _f:
        _vs[_v].add(int(_k))
CHIN = np.array([i for i in range(n) if 46 in _vs[i] and abs(F['co'][i, 0]) < 0.004 and F['co'][i, 1] < F['eye_L_centre'][1]])
CHIN = int(CHIN[np.argmin(F['co'][CHIN, 2])])
HEADPTS = np.where(WS_['head'] > 0.5)[0]

def head_height(out):
    return float(out[HEADPTS, 2].max() - out[CHIN, 2])

s_head = g_head = float(P.get('head_scale', 1.0))
target_hh = P.get('head_height_m')
for it in range(6):
    out, eye_new, eyec_new, eyer_new, new, J2, zmin, f = build(s_head)
    hh = head_height(out)
    if target_hh is None:
        break
    s_head *= float(target_hh) / hh
J = J2
print('head scale', round(s_head, 4), 'head height', round(head_height(out), 4))

np.savez_compressed(os.path.join(OUT, 'doll.npz'), co=out, eye_L=eye_new['L'], eye_R=eye_new['R'],
                    eye_centre_L=eyec_new['L'], eye_centre_R=eyec_new['R'], eye_radius=np.array([eyer_new]))
# landmarks for the report
def zof(nm):
    j = new.get(nm, J[nm])
    return float((j[2] - zmin) * f)
rep = {'name': NAME, 'height_m': float(P['height_m']), 'scale': f, 'points': n, 'head_scale': s_head, 'head_height_m': head_height(out),
       'landmarks_z': {k: round(zof(k), 4) for k in ('L_Foot', 'L_Calf', 'L_Thigh', 'Waist', 'NeckTwist01', 'Head', 'L_Eye', 'L_Upperarm', 'L_Forearm', 'L_Hand')},
       'eye_centre_L': [round(float(v), 4) for v in eyec_new['L']], 'eye_radius': eyer_new,
       'width_shoulders_m': float(np.ptp(out[(out[:, 2] > zof('L_Upperarm') - 0.05) & (out[:, 2] < zof('L_Upperarm') + 0.02), 0])),
       'bbox': [out.min(0).round(4).tolist(), out.max(0).round(4).tolist()]}
json.dump(rep, open(os.path.join(OUT, 'shape.json'), 'w'), indent=1)
print(json.dumps(rep, indent=1))
