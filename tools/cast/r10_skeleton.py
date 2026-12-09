"""r10_skeleton.py (cast-gale-mara-bea copy of char-proof build/rig/scripts/r10_skeleton.py; only the chin rule
changed: measured on the mesh): fit the built boy's skeleton (Tripo rig v3.0: 78 joints, plus the kit's 4 sockets) to the boy's
own body, with the face bones the face step needs. Pure numpy (run with the coacd Python: numpy + scipy).

    ~/.local/opt/coacd-1.0.14/bin/python -I r10_skeleton.py WS

Reads  WS/in/skywright.glb (the built boy: names, parents, rest frames), WS/work/body.npz (the boy's points, face sets,
       groups), WS/work/body.json (the stand-in eyes' stored centres), build/mesh/work/template.npz via body.npz.
Writes WS/work/skeleton.json: every bone's head, tail, rest frame (columns X, Y, Z in the .blend's axes: he faces -Y,
       his left is +X, up +Z), parent, deform flag, the rule that placed it, and the convention offsets (c) carried
       from the built boy; WS/work/joints.json: the measured joint centres and landmarks.

How every joint is placed (all measured on his mesh; his right side is the left mirrored: the mesh is symmetric):
  hips      the leg's top ring (template face sets 258/256) gives x and y; height = crotch + 0.045 x his height
  knee      the leg ring one step above the thigh/shin border (between that border and the crease behind the knee)
  ankle     the 5th ring below the shin/foot border, where the instep starts (the ankle's own level, 6.7 cm up)
  ball      the foot/toe-base border ring (316/317); its height the middle of the foot's thickness there
  spine     Pelvis, Waist, Spine01, Spine02 and the clavicles' inner ends at the built boy's fractions of the
            hips-to-neck-base span, at the middle of the torso's depth there
  neck      NeckTwist01 the neck's base ring, Head the neck's top ring, NeckTwist02 half way
  shoulder  the centre of a sphere fitted to the shoulder's cap (the deltoid wraps the joint)
  elbow     the upper-arm/forearm border ring (half way from shoulder to wrist, as the sheet draws it)
  wrist     the forearm/hand border ring (the arm's narrowest ring)
  fingers   knuckle = the finger's base ring moved 0.35 of the first segment back into the hand (the ring is at the
            web; the joint is under the knuckle); middle and end joints = the segment border rings
  thumb     its three rings (base, knuckle, end joint)
  eyes      each stand-in ball's stored true centre
  jaw       the hinge in front of the ears (the body job's rule: the ears' median depth less 2.5 cm, the lips' seam
            plus 1 cm, both scaled to his height), the bone pointing at the chin
  sockets   PalmSocket on the palm's skin at its middle, +Y toward the middle finger, +Z out of the palm;
            PinchSocket from the built boy's, carried in the hand's frame and scaled by the hand's size (refit later
            on his own pinch by r25_hands.py)
Rest frames: each bone keeps the built boy's own axes relative to the body part it moves (Y along the bone, its roll
as the built boy has it, even where Tripo rolled the right hand's bones off): frame = A_boy x inverse(A_built) x
frame_built, with A an anatomical frame worked out the same way on both bodies. So every clip's turns carry over
joint for joint. Two kinds of bone are set differently: the eyes and the jaw follow character-rigging's
face-joints.md (eye: Y out of the face, X level to his left; jaw: Y from the hinge to the chin, X level), and the
forearm's two twist bones spread the boy's resting palm turn (his palms face forward, the built boy's down): Twist01
takes half of it and Twist02 all of it, as the built boy's clips share a hand's roll (Twist01 half, Twist02 half on top).
"""
import json, os, sys
import numpy as np
from scipy.optimize import least_squares

WS = sys.argv[1]
sys.path.insert(0, os.path.join(WS, 'scripts'))
from gltf_read import GLB

d = np.load(os.path.join(WS, 'work', 'body.npz'))
co, quads, fs = d['co'], d['quads'], d['facesets']
info = json.load(open(os.path.join(WS, 'work', 'body.json')))
n = len(co)
HEIGHT = float(co[:, 2].max() - co[:, 2].min())
vfs = [set() for _ in range(n)]
for f, s in zip(quads, fs):
    for v in f:
        vfs[v].add(int(s))
nb = [set() for _ in range(n)]
for q in quads:
    for i in range(4):
        a, b = q[i], q[(i + 1) % 4]
        nb[a].add(b); nb[b].add(a)
side_of = np.sign(co[:, 0])
FWD = np.array([0.0, -1.0, 0.0]); UP = np.array([0.0, 0.0, 1.0]); LEFT = np.array([1.0, 0.0, 0.0])


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def border(a, b, s=1):
    return np.array([i for i in range(n) if a in vfs[i] and b in vfs[i] and side_of[i] == s])


def layers(start, keep, maxn=60):
    cur = set(start.tolist()); seen = set(cur); out = [sorted(cur)]
    for _ in range(maxn):
        nxt = {w for v in cur for w in nb[v] if w not in seen and keep(w)}
        if not nxt:
            break
        seen |= nxt; cur = nxt; out.append(sorted(cur))
    return out


# ------------------------------------------------------------------ his joints (left side, then mirrored)
J = {}
crotch_z = float(co[(np.abs(co[:, 0]) < 0.006) & (co[:, 2] > 0.3 * HEIGHT / 1.1494) & (co[:, 2] < 0.7 * HEIGHT / 1.1494), 2].min())   # (window scaled to the height)
hip_ring = border(258, 256, 1)
hc = co[hip_ring].mean(0)
J['hip'] = np.array([hc[0], hc[1], crotch_z + 0.045 * HEIGHT])
leg = layers(border(257, 288, 1), keep=lambda i: co[i, 0] > 0 and not (vfs[i] & set(range(288, 330))), maxn=50)
k_border = next(k for k, r in enumerate(leg) if 256 in set().union(*[vfs[i] for i in r]))
J['knee'] = co[leg[k_border + 1]].mean(0)
foot_sets = set(range(288, 330))
footside = layers(border(257, 288, 1), keep=lambda i: co[i, 0] > 0 and (vfs[i] & foot_sets) and not (vfs[i] & {257}), maxn=8)
J['ankle'] = co[footside[5]].mean(0)
# ball: the toes' roots (each toe set's border with the forefoot, 317), their mean moved 1 cm back along the foot
# (the toe's web lies in front of its joint, as on the fingers)
foot = np.where((side_of == 1) & (co[:, 2] < 0.12))[0]
foot = np.array([i for i in foot if vfs[i] & (foot_sets | {316, 317, 318, 319, 320, 321, 322})])
roots = np.array([co[border(317, t, 1)].mean(0) for t in (318, 319, 320, 321, 322)])
heel_back = co[foot[np.argmax(co[foot, 1])]]
toe2 = co[np.array([i for i in foot if 319 in vfs[i]])]
toe2_tip = toe2[np.argmin(toe2[:, 1])]
foot_axis = unit(np.array([toe2_tip[0] - heel_back[0], toe2_tip[1] - heel_back[1], 0.0]))
J['ball'] = roots.mean(0) - 0.010 * foot_axis
J['toe_roots'] = roots
tips = []
for t in (318, 319, 320, 321, 322):
    ti = np.array([i for i in foot if t in vfs[i]])
    tips.append((abs(co[ti, 0].mean()), co[ti[np.argmin(co[ti, 1])]]))
tips.sort(key=lambda a: a[0])
J['toe_tips'] = [p for _, p in tips]
J['toe_tip'] = np.mean([tips[1][1], tips[2][1]], axis=0)          # between the 2nd and 3rd toes: the toes' line
ground = foot[co[foot, 2] < 0.004]
J['heel'] = np.array([co[ground, 0].mean(), co[ground, 1].max(), 0.0])     # back of the sole on the ground
J['ball_ground'] = np.array([J['ball'][0], J['ball'][1], 0.0])
J['toe_ground'] = np.array([J['toe_tip'][0], J['toe_tip'][1], 0.0])

nk_base = co[border(6, 259, 1).tolist() + border(6, 259, -1).tolist()].mean(0) if len(border(6, 259, 1)) else None
head_sets = {44, 27, 28, 29, 37, 45, 46, 47, 48, 49}
top = np.array([i for i in range(n) if 6 in vfs[i] and (vfs[i] & head_sets)])
J['neck_base'] = np.array([0.0, nk_base[1], nk_base[2]])
J['neck_top'] = np.array([0.0, co[top, 1].mean(), co[top, 2].mean()])

# shoulder: a sphere fitted to the cap
cap = np.array([i for i in range(n) if 260 in vfs[i] and co[i, 0] > 0.095 * HEIGHT / 1.1494 and co[i, 2] > 0.80 * HEIGHT / 1.1494])
P = co[cap]
fit = least_squares(lambda p: np.linalg.norm(P - p[:3], axis=1) - p[3], x0=[P[:, 0].mean() - 0.03, P[:, 1].mean(), P[:, 2].mean() - 0.02, 0.04])
J['shoulder_sphere'] = fit.x[:3]
J['shoulder_border'] = co[border(260, 263, 1)].mean(0)
SH = (sys.argv[sys.argv.index('--shoulder') + 1] if '--shoulder' in sys.argv else 'sphere')
J['shoulder'] = {'sphere': J['shoulder_sphere'], 'border': J['shoulder_border'],
                 'mix': 0.5 * (J['shoulder_sphere'] + J['shoulder_border'])}[SH]
J['shoulder_rule'] = SH
J['shoulder_fit'] = {'radius': float(fit.x[3]), 'rms': float(np.sqrt(np.mean(fit.fun ** 2))), 'points': int(len(cap))}
J['elbow'] = co[border(263, 262, 1)].mean(0)
J['wrist'] = co[border(262, 273, 1)].mean(0)

# fingers (the template's segment rings, as the body job's skel.py finds them)
FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky']
palm = np.array([i for i in range(n) if 273 in vfs[i] and side_of[i] == 1])
segsets = [272] + list(range(274, 287)) + [359]
seg_pts = {t: np.array([i for i in range(n) if t in vfs[i] and side_of[i] == 1]) for t in segsets}
seg_pts = {t: v for t, v in seg_pts.items() if len(v)}
palm_set = set(palm.tolist())
sets_v = {t: set(v.tolist()) for t, v in seg_pts.items()}
prox = [t for t in seg_pts if len(sets_v[t] & palm_set) >= 7]
chains = []
for p in prox:
    chain = [p]; used = {p}
    while True:
        nxt = [(len(sets_v[chain[-1]] & sets_v[t]), t) for t in seg_pts if t not in used and t not in prox]
        nxt = [a for a in nxt if a[0] >= 7]
        if not nxt:
            break
        nxt.sort(reverse=True)
        chain.append(nxt[0][1]); used.add(nxt[0][1])
    chains.append(chain)
bases = {c[0]: co[border(273, c[0], 1)].mean(0) for c in chains}
bc = np.array([bases[c[0]] for c in chains])
far = [np.linalg.norm(bc - b, axis=1).sum() for b in bc]
ti_ = int(np.argmax(far)); thumb = chains[ti_]
rest_ch = [c for k, c in enumerate(chains) if k != ti_]
tb = bases[thumb[0]]
rest_ch.sort(key=lambda c: np.linalg.norm(bases[c[0]] - tb))
for name, c in zip(FINGERS, [thumb] + rest_ch):
    pts = [bases[c[0]]]
    for a, b in zip(c[:-1], c[1:]):
        pts.append(co[border(a, b, 1)].mean(0))
    last = seg_pts[c[-1]]
    dd = np.linalg.norm(co[last] - pts[-1], axis=1)
    pts.append(co[last[np.argmax(dd)]])
    if name == 'thumb':
        J['thumb'] = [np.asarray(p) for p in pts]        # base (CMC), knuckle, end joint, tip
    else:
        web, pip, dip, tip = [np.asarray(p) for p in pts]
        mcp = web - 0.35 * (pip - web)
        J[name] = [mcp, pip, dip, tip]
        J[name + '_web'] = web
J['palm_pts'] = palm

# hand frame on his mesh: dorsal = the back of the hand (from the palm set's thinnest axis, signed by the thumb)
Pp = co[palm]; pc = Pp.mean(0)
U, S, Vt = np.linalg.svd(Pp - pc)
nrm = Vt[2]
if (J['thumb'][3] - pc) @ nrm > 0:        # the thumb lies on the palm's side; dorsal is the other
    nrm = -nrm
J['dorsal_pca'] = nrm

# torso depth along the midline at a height: front and back of the body at |x| < 1 cm
EDGES = np.array(sorted({(min(q[i], q[(i + 1) % 4]), max(q[i], q[(i + 1) % 4])) for q in quads for i in range(4)}))


def torso_mid(z):
    """Front and back of the body at height z on the midline (edges cut by the plane, |x| < 1.5 cm)."""
    a, b = co[EDGES[:, 0]], co[EDGES[:, 1]]
    cross = (a[:, 2] - z) * (b[:, 2] - z) < 0
    t = (z - a[cross, 2]) / (b[cross, 2] - a[cross, 2])
    p = a[cross] + (b[cross] - a[cross]) * t[:, None]
    p = p[np.abs(p[:, 0]) < 0.015]
    return 0.5 * (p[:, 1].min() + p[:, 1].max()), p[:, 1].min(), p[:, 1].max()

# eyes and jaw
eyeL = np.array(info['eyes']['L']['centre']); eyeR = np.array(info['eyes']['R']['centre'])
J['eye_L'], J['eye_R'] = eyeL, eyeR
K = HEIGHT / 1.2498582355745755          # the body job's scale from its 1.25 m build
ears = np.where(d['g_ears'] > 0.5)[0]
lips = np.where((d['g_lip_upper_edge'] > 0.5) | (d['g_lip_lower_edge'] > 0.5))[0]
seam_z = float(co[lips, 2].mean())
# jaw hinge: in front of the ear at the level of its canal (40% up the ear), 7 mm in front of the ear's front edge
ez0, ez1 = co[ears, 2].min(), co[ears, 2].max()
zh = ez0 + 0.40 * (ez1 - ez0)
front_ear = ears[(np.abs(co[ears, 2] - zh) < 0.005) & (co[ears, 0] > 0)]
J['jaw_hinge'] = np.array([0.0, float(co[front_ear, 1].min()) - 0.007, zh])
J['jaw_hinge_body_job'] = np.array([0.0, float(np.median(co[ears, 1])) - 0.025 * K, seam_z + 0.01 * K])
# the chin: the body job's landmark (build/mesh/work/face3d.json, measured at its 1.25 m build), scaled to his height
# (cast-gale-mara-bea) the chin measured on this mesh: the lowest midline point of the lower face (face set 46)
# in front of the eyes, instead of the boy's body-job landmark
_mid46 = np.array([i for i in range(n) if 46 in vfs[i] and abs(co[i, 0]) < 0.004 and co[i, 1] < eyeL[1]])
J['chin'] = co[_mid46[np.argmin(co[_mid46, 2])]].copy()

# ------------------------------------------------------------------ the built boy, in his space
g = GLB(os.path.join(WS, 'in', 'skywright.glb'))
Wg = g.rest_world()
Cg = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]], float)      # glTF -> Blender
Hh = np.array([[0, 1, 0], [-1, 0, 0], [0, 0, 1]], float)       # facing +X -> facing -Y (a quarter turn about Z)
MS = Hh @ Cg
sk_names = g.skins()[0]['names']


def SP(nm):
    return MS @ Wg[g.index[nm]][:3, 3]


def SR(nm):
    A = Wg[g.index[nm]][:3, :3]
    return MS @ (A / np.linalg.norm(A, axis=0))


sky_parent = {nm: (g.node_names[g.parent[g.index[nm]]] if g.node_names[g.parent[g.index[nm]]] in sk_names else None) for nm in sk_names}

# ------------------------------------------------------------------ joint table for both bodies
def mirror(p):
    p = np.array(p, float).copy(); p[0] = -p[0]; return p


def boy_joints():
    B = {}
    hipc = np.array([0.0, J['hip'][1], J['hip'][2]])
    span0, span1 = J['hip'][2], J['neck_base'][2]
    fr = {}
    s0, s1 = SP('L_Thigh')[2], SP('NeckTwist01')[2]
    for nm in ('Pelvis', 'Waist', 'Spine01', 'Spine02', 'L_Clavicle'):
        fr[nm] = (SP(nm)[2] - s0) / (s1 - s0)
    def spine_pt(f):
        z = span0 + f * (span1 - span0)
        ymid, yf, yb = torso_mid(z)
        return np.array([0.0, ymid, z])
    B['BoneRoot'] = hipc.copy()
    B['Hip'] = hipc + np.array([0, 0, SP('Hip')[2] - SP('BoneRoot')[2]])
    B['Pelvis'] = spine_pt(fr['Pelvis']); B['Pelvis'][1] = hipc[1]
    B['Waist'] = spine_pt(fr['Waist'])
    B['Spine01'] = spine_pt(fr['Spine01'])
    B['Spine02'] = spine_pt(fr['Spine02'])
    B['NeckTwist01'] = J['neck_base'].copy()
    B['Head'] = J['neck_top'].copy()
    B['NeckTwist02'] = 0.5 * (B['NeckTwist01'] + B['Head'])
    B['FacialBone'] = 0.5 * (J['eye_L'] + J['eye_R'])
    B['L_Eye'] = J['eye_L'].copy(); B['R_Eye'] = J['eye_R'].copy()
    B['Jaw'] = J['jaw_hinge'].copy()
    shw_s = abs(SP('L_Upperarm')[0] - SP('NeckTwist01')[0])
    cl_s = abs(SP('L_Clavicle')[0] - SP('NeckTwist01')[0])
    zc = spine_pt(fr['L_Clavicle'])[2]
    for S, sg in (('L', 1), ('R', -1)):
        def m(p):
            return p if sg == 1 else mirror(p)
        B[f'{S}_Clavicle'] = m(np.array([cl_s / shw_s * J['shoulder'][0], J['neck_base'][1], zc]))
        B[f'{S}_Upperarm'] = m(J['shoulder'])
        B[f'{S}_Forearm'] = m(J['elbow'])
        B[f'{S}_UpperarmTwist01'] = m(0.5 * (J['shoulder'] + J['elbow']))
        B[f'{S}_UpperarmTwist02'] = m(J['elbow'])
        B[f'{S}_ElbowShareBone'] = m(J['elbow'])
        B[f'{S}_Hand'] = m(J['wrist'])
        B[f'{S}_ForearmTwist01'] = m(0.5 * (J['elbow'] + J['wrist']))
        B[f'{S}_ForearmTwist02'] = m(J['wrist'])
        for fn, tn in (('index', 'Index'), ('middle', 'Mid'), ('ring', 'Ring'), ('pinky', 'Pinky'), ('thumb', 'Thumb')):
            for k in range(3):
                B[f'{S}_{tn}{k + 1}'] = m(J[fn][k])
        B[f'{S}_Thigh'] = m(J['hip'])
        B[f'{S}_Calf'] = m(J['knee'])
        B[f'{S}_ThighTwist01'] = m(0.5 * (J['hip'] + J['knee']))
        B[f'{S}_ThighTwist02'] = m(J['knee'])
        B[f'{S}_KneeShareBone'] = m(J['knee'])
        B[f'{S}_Foot'] = m(J['ankle'])
        B[f'{S}_CalfTwist01'] = m(0.5 * (J['knee'] + J['ankle']))
        B[f'{S}_CalfTwist02'] = m(J['ankle'])
        B[f'{S}_ToeBase'] = m(J['ball'])
    return B


BJ = boy_joints()
SJ = {nm: SP(nm) for nm in sk_names}
# tips (leaf targets) on his body
TIP = {}
for S, sg in (('L', 1), ('R', -1)):
    m = (lambda p: p) if sg == 1 else mirror
    for fn, tn in (('index', 'Index'), ('middle', 'Mid'), ('ring', 'Ring'), ('pinky', 'Pinky'), ('thumb', 'Thumb')):
        TIP[f'{S}_{tn}3'] = m(J[fn][3])
    TIP[f'{S}_ToeBase'] = m(J['toe_tip'])


# hand references (both bodies), per side
def hand_refs(PJ, S):
    hand, m1, i1, p1 = PJ[f'{S}_Hand'], PJ[f'{S}_Mid1'], PJ[f'{S}_Index1'], PJ[f'{S}_Pinky1']
    y = unit(m1 - hand)
    radial = unit((i1 - p1) - ((i1 - p1) @ y) * y)
    dorsal = unit(np.cross(radial, y)) if S == 'L' else unit(np.cross(y, radial))
    # check: the left hand's dorsal = radial x along (thumb side x toward fingers): verified on the built boy's palms-down hands
    return y, radial, dorsal


def frame_from(y, ref, ref_axis='X'):
    y = unit(y)
    r = unit(ref - (ref @ y) * y)
    if ref_axis == 'X':
        x = r; z = np.cross(x, y)
    else:            # ref is Z
        z = r; x = np.cross(y, z)
    return np.column_stack([unit(x), y, unit(z)])


def child_dir(PJ, nm, tips=None):
    kids = {
        'Waist': 'Spine01', 'Spine01': 'Spine02', 'Spine02': 'NeckTwist01', 'NeckTwist01': 'NeckTwist02', 'NeckTwist02': 'Head',
    }
    if nm in kids:
        return PJ[kids[nm]] - PJ[nm]
    S = nm[:2]; b = nm[2:]
    chain = {'Clavicle': 'Upperarm', 'Upperarm': 'Forearm', 'UpperarmTwist01': 'Forearm', 'UpperarmTwist02': None,
             'Forearm': 'Hand', 'ForearmTwist01': 'Hand', 'ForearmTwist02': None, 'ElbowShareBone': None,
             'Hand': 'Mid1', 'Thigh': 'Calf', 'ThighTwist01': 'Calf', 'ThighTwist02': None, 'Calf': 'Foot',
             'CalfTwist01': 'Foot', 'CalfTwist02': None, 'KneeShareBone': None, 'Foot': 'ToeBase'}
    for f in ('Index', 'Mid', 'Ring', 'Pinky', 'Thumb'):
        chain[f + '1'] = f + '2'; chain[f + '2'] = f + '3'; chain[f + '3'] = 'TIP'
    chain['ToeBase'] = 'TIP'
    c = chain.get(b)
    if c is None:
        return None
    if c == 'TIP':
        return None if tips is None else tips[nm] - PJ[nm]
    return PJ[S + c] - PJ[nm]


SEG_OF = {'UpperarmTwist01': 'Upperarm', 'UpperarmTwist02': 'Upperarm', 'ForearmTwist01': 'Forearm',
          'ForearmTwist02': 'Forearm', 'ElbowShareBone': 'Forearm', 'ThighTwist01': 'Thigh', 'ThighTwist02': 'Thigh',
          'CalfTwist01': 'Calf', 'CalfTwist02': 'Calf', 'KneeShareBone': 'Calf'}


def anat(PJ, nm, own_frame=None, tips=None):
    """Anatomical frame of bone nm on a body with joints PJ (the same rule on both bodies)."""
    if nm in ('BoneRoot', 'Hip', 'Pelvis', 'Head', 'FacialBone'):
        return np.column_stack([FWD, UP, np.cross(FWD, UP)])
    if nm in ('Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'NeckTwist02'):
        return frame_from(child_dir(PJ, nm), FWD, 'X')
    S, b = nm[:2], nm[2:]
    base = SEG_OF.get(b, b)
    seg = S + base
    if base in ('Clavicle', 'Upperarm', 'Thigh', 'Calf'):
        return frame_from(child_dir(PJ, seg), FWD, 'X')
    if base == 'Forearm':
        y = child_dir(PJ, seg)
        return frame_from(y, FWD, 'X')
    if base == 'Hand':
        y, radial, dorsal = hand_refs(PJ, nm[0])
        return frame_from(y, radial, 'X')
    if base == 'Foot':
        return frame_from(child_dir(PJ, seg), UP, 'Z')
    if base == 'ToeBase':
        if tips is not None:
            y = tips[nm] - PJ[nm]
        else:                                   # the built boy: his toes lie along the ground, ahead of the ball
            fy = PJ[S + 'ToeBase'] - PJ[S + 'Foot']
            y = np.array([fy[0], fy[1], 0.0])
        return frame_from(y, UP, 'Z')
    # fingers and thumb: along the segment, Z toward the back of the hand
    y_dir = child_dir(PJ, nm, tips)
    if y_dir is None:                       # the built boy's end segments: along their own Y (Tripo's leaf bones)
        y_dir = own_frame[:, 1]
    _, _, dorsal = hand_refs(PJ, nm[0])
    return frame_from(y_dir, dorsal, 'Z')


def roll_about(F, axis_y, ang):
    """Turn a frame about its own Y by ang (radians), X toward Z (right-handed: X' = cX + sZ, Z' = -sX + cZ)."""
    c, s = np.cos(ang), np.sin(ang)
    x, y, z = F[:, 0], F[:, 1], F[:, 2]
    return np.column_stack([c * x + s * z, y, -s * x + c * z])


# the boy's resting palm turn: hand radial axis against the forearm's forward reference, about the forearm
def palm_turn(PJ, S):
    Fa = anat(PJ, S + '_Forearm')
    _, radial, _ = hand_refs(PJ, S)
    y = Fa[:, 1]
    r = unit(radial - (radial @ y) * y)
    x = Fa[:, 0]; z = Fa[:, 2]
    return float(np.arctan2(r @ z, r @ x))     # roll of the radial axis from X toward Z, about Y


bones = {}
order = []
for nm in sk_names:
    order.append(nm)
for S in 'LR':
    pass
twist_share = {'ForearmTwist01': 0.5, 'ForearmTwist02': 1.0}
diag = {'palm_turn_deg': {}, 'convention_offsets_deg': {}}
for S in 'LR':
    diag['palm_turn_deg'][S] = {'boy': round(np.degrees(palm_turn(BJ, S)), 2), 'built': round(np.degrees(palm_turn(SJ, S)), 2)}

for nm in sk_names:
    Fs = SR(nm)
    if nm.endswith('Socket'):
        continue
    if nm in ('L_Eye', 'R_Eye'):
        Ft = np.column_stack([LEFT, FWD, np.cross(LEFT, FWD)])
        rule = 'face-joints.md: at the ball\'s stored centre, Y out of the face, X level (his left)'
        c = None
    else:
        As = anat(SJ, nm, own_frame=Fs)
        At = anat(BJ, nm, tips=TIP)
        b = nm[2:] if nm[:2] in ('L_', 'R_') else nm
        if b in twist_share:
            S = nm[0]
            At = roll_about(At, At[:, 1], twist_share[b] * palm_turn(BJ, S))
            As = roll_about(As, As[:, 1], twist_share[b] * palm_turn(SJ, S))
        c = As.T @ Fs
        Ft = At @ c
        # re-orthonormalise
        U_, _, Vt_ = np.linalg.svd(Ft); Ft = U_ @ Vt_
        rule = 'the built boy\'s axes carried on his anatomy'
        ang = np.degrees(np.arccos(np.clip((np.trace(c) - 1) / 2, -1, 1)))
        diag['convention_offsets_deg'][nm] = round(float(ang), 2)
    head = BJ[nm]
    bones[nm] = {'head': head, 'frame': Ft, 'parent': sky_parent[nm], 'rule': rule}

# bone lengths: to the child joint along Y where there is one, else the built boy's own length scaled
def sky_len(nm):
    kids = [k for k in sk_names if sky_parent.get(k) == nm and not k.endswith('Socket')]
    if kids:
        return max(np.linalg.norm(SJ[k] - SJ[nm]) for k in kids)
    return 0.02

for nm, bd in bones.items():
    kids = [k for k in bones if bd is not None and bones[k]['parent'] == nm and not k.endswith(('Socket', 'Eye')) and k != 'Jaw']
    y = bd['frame'][:, 1]
    L = 0.0
    if nm in TIP:
        L = float((TIP[nm] - bd['head']) @ y)
    elif nm in ('L_Eye', 'R_Eye'):
        L = info['eyes']['L']['radius'] * 1.3
    elif kids:
        L = max(float((BJ[k] - bd['head']) @ y) for k in kids)
    if L < 0.008:
        L = max(0.012, sky_len(nm) * 0.85)
    bd['length'] = L

# the jaw (new: face-joints.md)
yj = unit(J['chin'] - J['jaw_hinge'])
xj = unit(LEFT - (LEFT @ yj) * yj)
bones['Jaw'] = {'head': J['jaw_hinge'], 'frame': np.column_stack([xj, yj, np.cross(xj, yj)]), 'parent': 'Head',
                'rule': 'face-joints.md: at the jaw hinge in front of the ears, Y to the chin, X level; a turn about X opens',
                'length': float(np.linalg.norm(J['chin'] - J['jaw_hinge']))}

# ------------------------------------------------------------------ sockets
for S, sg in (('L', 1), ('R', -1)):
    # palm socket: the palm's middle on its skin
    y_hand, radial, dorsal = hand_refs(BJ, S)
    hand = BJ[S + '_Hand']; mcp = BJ[S + '_Mid1']
    c0 = hand + 0.55 * (mcp - hand)
    palm_pts = co[J['palm_pts']] if sg == 1 else np.array([mirror(p) for p in co[J['palm_pts']]])
    # nearest palm-side skin point to the line through c0 along -dorsal
    rel = palm_pts - c0
    t_out = rel @ (-dorsal)
    perp = np.linalg.norm(rel - np.outer(t_out, -dorsal), axis=1)
    cand = np.where((t_out > 0) & (perp < 0.006))[0]
    if len(cand) == 0:
        cand = np.argsort(perp)[:5]
    k_ = cand[np.argmax(t_out[cand])]
    ps = c0 + (-dorsal) * t_out[k_]
    zsock = -dorsal                                # out of the palm
    ysock = unit((mcp - hand) - ((mcp - hand) @ zsock) * zsock)
    xsock = np.cross(ysock, zsock)
    bones[S + '_PalmSocket'] = {'head': ps, 'frame': np.column_stack([xsock, ysock, zsock]), 'parent': S + '_Hand',
                                'rule': 'rule 42: the palm\'s middle on its skin, +Y toward the middle finger, +Z out of the palm',
                                'length': 0.03}
    # pinch socket: the built boy's, in its hand's anatomical frame, scaled by the hand's size
    As = anat(SJ, S + '_Hand'); At = anat(BJ, S + '_Hand')
    s_hand = np.linalg.norm(BJ[S + '_Mid1'] - BJ[S + '_Hand']) / np.linalg.norm(SJ[S + '_Mid1'] - SJ[S + '_Hand'])
    rel_p = As.T @ (SP(S + '_PinchSocket') - SJ[S + '_Hand'])
    pp = BJ[S + '_Hand'] + At @ (rel_p * s_hand)
    Fp = At @ (As.T @ SR(S + '_PinchSocket'))
    bones[S + '_PinchSocket'] = {'head': pp, 'frame': Fp, 'parent': S + '_Hand',
                                 'rule': 'the built boy\'s pinch point carried in the hand\'s frame, scaled by the hand (refit by r25_hands.py)',
                                 'length': 0.03}

# ------------------------------------------------------------------ write
DEFORM_NO_SKIN = {'BoneRoot', 'Hip', 'FacialBone', 'Jaw', 'L_PalmSocket', 'R_PalmSocket', 'L_PinchSocket', 'R_PinchSocket'}
out = {'bones': {}, 'order': [nm for nm in sk_names] + ['Jaw'], 'height_m': HEIGHT,
       'facing': 'the .blend: he faces -Y, his left +X, up +Z; the GLB: forward +Z, up +Y, his left +X',
       'diag': diag, 'skin': {'zero_weight': sorted(DEFORM_NO_SKIN)}}
for nm in out['order']:
    bd = bones[nm]
    F = bd['frame']
    out['bones'][nm] = {'head': [float(v) for v in bd['head']], 'tail': [float(v) for v in bd['head'] + F[:, 1] * bd['length']],
                        'x_axis': [float(v) for v in F[:, 0]], 'y_axis': [float(v) for v in F[:, 1]], 'z_axis': [float(v) for v in F[:, 2]],
                        'length': float(bd['length']), 'parent': bd['parent'], 'rule': bd['rule'],
                        'skinned': nm not in DEFORM_NO_SKIN}
json.dump(out, open(os.path.join(WS, 'work', 'skeleton.json'), 'w'), indent=1)
Jout = {}
for k, v in J.items():
    if k in ('palm_pts', 'toe_tips', 'toe_roots'):
        continue
    if isinstance(v, (dict, str)):
        Jout[k] = v
    elif isinstance(v, list):
        Jout[k] = [[float(x) for x in p] for p in v]
    else:
        Jout[k] = [float(x) for x in np.asarray(v).ravel()]
Jout['toe_tips'] = [[float(x) for x in p] for p in J['toe_tips']]
Jout['crotch_z'] = crotch_z
json.dump(Jout, open(os.path.join(WS, 'work', 'joints.json'), 'w'), indent=1)
# a short report
print('height', round(HEIGHT, 4), 'bones', len(out['bones']))
print('palm turn (deg) boy vs built:', diag['palm_turn_deg'])
big = sorted(diag['convention_offsets_deg'].items(), key=lambda a: -a[1])[:16]
print('largest convention offsets (deg):', big)
for nm in ('BoneRoot', 'Hip', 'L_Thigh', 'L_Calf', 'L_Foot', 'L_ToeBase', 'L_Upperarm', 'L_Forearm', 'L_Hand', 'L_Mid1', 'L_Thumb1', 'Head', 'Jaw', 'L_Eye', 'L_PalmSocket', 'L_PinchSocket'):
    b = out['bones'][nm]
    print(f"{nm:16s} head {np.round(b['head'], 4)} len {b['length']:.4f} X {np.round(b['x_axis'], 2)} Y {np.round(b['y_axis'], 2)}")
