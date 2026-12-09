"""carry.py: carry a real motion-capture clip (src_dump.py's npz: ActorCore CC_Base or MoCap Online MotusMan) onto
the passed boy's 83 joints, numpy only, with the rig's own solver (mv_core / mv_model from the child-moves work
folder, CHILD_MOVES_WS).

How each joint is carried (the two rigs' bone rolls differ by 80-150 degrees, so turns are never copied as numbers):
  trunk, neck, head, collar bones, feet, toes: the source bone's turn away from its own rest, laid on the boy's rest
      (a world-space change), so his own spine curve and shoulder line stay his;
  upper arm, forearm, thigh, calf: by anatomy. Each bone's frame is (its length, the side its lower bone bends to,
      their cross product), built the same way on both rigs: the boy's bend side is his front for elbows and his
      back for knees; the source's comes from its own motion (where its forearm and calf swing over the frames they
      bend, in the upper bone's axes). The lower bone's bend side is the upper bone's carried along the bend;
  hand: (wrist to middle knuckle, index knuckle to little knuckle), so the palm faces where the person's did;
  fingers: the boy's passed hand poses (open, relaxed, soft fist) blended by how far the person's fingers curl;
  hip: its place is the boy's rest hip plus the source hip's travel scaled by leg length (boy hip 0.558 m).
Then the rig's own clean-up: each limb's roll set to its hinge (retwist), the forearm twist bones from the hand,
the share and twist helpers, and every joint placed from its parent (fk).
Feet: where the person's foot rests on the ground and stays still, the boy's ball of the foot is pinned at the
place it reaches in the middle of that rest, at its rest height, and the leg solved to it (fades over 4 frames).

  carry.py SRC.npz OUT.npz [--from A] [--to B] [--face F] [--no-plant]
OUT.npz: names, parents, R, P, T (tails), the boy in the .blend's axes (left +X, forward -Y, up +Z), for sticks.py
and the move builder; OUT.json: what was measured."""
import os, sys, json, argparse
import numpy as np

WS = os.environ.get('CHILD_MOVES_WS', '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/child-moves-2/ws')
os.environ['CHILD_MOVES_WS'] = WS
sys.path.insert(0, os.path.join(WS, 'scripts'))
import mv_core as C          # noqa: E402

M = C.M
rm = C.rm
IDX = M.IDX
NB = M.NB
RR0, RP0 = C.RR0, C.RP0
X, Y, Z = C.X, C.Y, C.Z
SKEL = json.load(open(os.path.join(WS, 'work', 'skeleton.json')))
BLEN = np.array([SKEL['bones'][n]['length'] for n in M.NAMES])
DEPTH = np.zeros(NB, int)
for _i in range(NB):
    _p, _d = M.PARENT[_i], 0
    while _p >= 0:
        _d += 1; _p = M.PARENT[_p]
    DEPTH[_i] = _d
ORDER = [int(i) for i in np.argsort(DEPTH, kind='stable')]


# ------------------------------------------------------------------ names
MOTUS = {'Hips': 'Hip', 'Spine': 'Waist', 'Spine1': 'Spine01', 'Spine2': 'Spine02', 'Neck': 'NeckTwist01',
         'Head': 'Head', 'Root': 'BoneRoot'}
MOTUS_SIDE = {'Shoulder': 'Clavicle', 'Arm': 'Upperarm', 'ForeArm': 'Forearm', 'Hand': 'Hand', 'UpLeg': 'Thigh',
              'Leg': 'Calf', 'Foot': 'Foot', 'ToeBase': 'ToeBase'}
for _f, _g in (('Index', 'Index'), ('Middle', 'Mid'), ('Ring', 'Ring'), ('Pinky', 'Pinky'), ('Thumb', 'Thumb')):
    for _k in '1234':
        MOTUS_SIDE['Hand' + _f + _k] = _g + _k


def canon(n):
    """one name for a joint on every rig: the boy's (CC_Base_ taken off; MotusMan's names mapped)"""
    n = str(n)
    if n.startswith('CC_Base_'):
        return n[8:]
    if n in ('RL_BoneRoot',):
        return 'BoneRoot'
    if n in MOTUS:
        return MOTUS[n]
    for side, s in (('Left', 'L_'), ('Right', 'R_')):
        if n.startswith(side) and n[len(side):] in MOTUS_SIDE:
            return s + MOTUS_SIDE[n[len(side):]]
    return n


DELTA = ['Hip', 'Pelvis', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'NeckTwist02', 'Head',
         'L_Clavicle', 'R_Clavicle', 'L_Foot', 'R_Foot', 'L_ToeBase', 'R_ToeBase']
FINGERS = ('Index', 'Mid', 'Ring', 'Pinky')


# ------------------------------------------------------------------ the source clip
class Source:
    def __init__(self, path, a=None, b=None):
        d = np.load(path)
        self.path = path
        self.names = [canon(n) for n in d['names']]
        self.ix = {}
        for i, n in enumerate(self.names):
            self.ix.setdefault(n, i)
        self.parents = d['parents']
        self.rest_R = d['rest_R'].astype(float); self.rest_P = d['rest_P'].astype(float)
        self.rest_T = d['rest_T'].astype(float)
        self.allR = d['R'].astype(float); self.allP = d['P'].astype(float); self.allT = d['T'].astype(float)
        a = 0 if a is None else a
        b = self.allR.shape[0] if b is None else b
        self.R, self.P, self.T = self.allR[a:b].copy(), self.allP[a:b].copy(), self.allT[a:b].copy()
        self.F = self.R.shape[0]
        self.a, self.b = a, b
        self.rig = '%s%d_%.3f' % ('motus' if 'Hips' in [str(n) for n in d['names']] else 'cc', len(self.names),
                                  self.rest_P[self.ix['Hip'], 2])
        self.hip_rest_z = float(self.rest_P[self.ix['Hip'], 2])
        self.k = float(RP0[C.HIP, 2] / self.hip_rest_z)

    def has(self, n):
        return n in self.ix

    def j(self, n):
        return self.ix[n]

    def facing(self, f):
        """the way his hips face at frame f, flat on the ground"""
        left = self.P[f, self.j('L_Thigh')] - self.P[f, self.j('R_Thigh')]
        fw = np.cross(left, Z); fw[2] = 0
        return fw / np.linalg.norm(fw)

    def turn_to(self, f, want=-Y, at=None):
        """turn (about Z) and move the whole clip so his hips face `want` at frame f and his hip is over `at` (xy)"""
        fw = self.facing(f)
        ang = np.arctan2(np.cross(fw, want)[2], fw @ want)
        Rz = rm.axis_angle(Z, ang)
        c = self.P[f, self.j('Hip')].copy(); c[2] = 0
        to = np.zeros(3) if at is None else np.array([at[0], at[1], 0.0])
        self.R = np.einsum('ij,fbjk->fbik', Rz, self.R)
        self.P = np.einsum('ij,fbj->fbi', Rz, self.P - c) + to
        self.T = np.einsum('ij,fbj->fbi', Rz, self.T - c) + to
        return float(np.degrees(ang))


# ------------------------------------------------------------------ bend sides: from the source's own motion
FLEX_CACHE = os.path.join(os.path.dirname(WS), 'src', 'flex_sides.json')


def _flex_local(Rs, Ps, iu, il, ie):
    d1 = Ps[:, il] - Ps[:, iu]; d1 /= np.linalg.norm(d1, axis=1, keepdims=True)
    d2 = Ps[:, ie] - Ps[:, il]; d2 /= np.linalg.norm(d2, axis=1, keepdims=True)
    s = d2 - np.einsum('fi,fi->f', d2, d1)[:, None] * d1
    w = np.linalg.norm(s, axis=1)                       # sin of the bend
    ok = w > np.sin(np.radians(25))
    if ok.sum() < 5:
        return None, 0.0, int(ok.sum())
    loc = np.einsum('fji,fj->fi', Rs[ok, iu], s[ok] / w[ok, None])    # in the upper bone's own axes
    m = (loc * w[ok, None]).sum(0)
    r = np.linalg.norm(m) / w[ok].sum()                 # 1 = every bent frame agrees
    return m / np.linalg.norm(m), float(r), int(ok.sum())


def flex_sides(src):
    """{limb: bend side in the upper bone's axes} for this rig, pooled over every dumped clip of the same rig"""
    cache = json.load(open(FLEX_CACHE)) if os.path.exists(FLEX_CACHE) else {}
    if src.rig in cache:
        return {k: np.array(v['local']) for k, v in cache[src.rig].items()}
    folder = os.path.dirname(src.path)
    acc = {}
    for fn in sorted(os.listdir(folder)):
        if not fn.endswith('.npz'):
            continue
        try:
            o = Source(os.path.join(folder, fn))
        except Exception:
            continue
        if o.rig != src.rig:
            continue
        for sd in 'LR':
            for limb, (u, l, e) in (('arm', ('Upperarm', 'Forearm', 'Hand')), ('leg', ('Thigh', 'Calf', 'Foot'))):
                v, r, n = _flex_local(o.allR, o.allP, o.j(sd + '_' + u), o.j(sd + '_' + l), o.j(sd + '_' + e))
                if v is not None:
                    acc.setdefault(sd + '_' + limb, []).append((v, r, n, fn))
    out = {}
    for k, lst in acc.items():
        m = sum(v * n * r for v, r, n, _ in lst)
        out[k] = {'local': (m / np.linalg.norm(m)).tolist(),
                  'agree': [round(float(v @ (m / np.linalg.norm(m))), 3) for v, r, n, _ in lst],
                  'frames': int(sum(n for _, _, n, _ in lst)), 'clips': len(lst)}
    cache[src.rig] = out
    json.dump(cache, open(FLEX_CACHE, 'w'), indent=1)
    return {k: np.array(v['local']) for k, v in out.items()}


# ------------------------------------------------------------------ anatomical frames
def _perp(v, y):
    v = v - (v @ y) * y
    return v / np.linalg.norm(v)


def frames_limb(Ru, Pu, Pl, Pe, flex_world):
    """(upper frame, lower frame): columns (length, bend side, cross)"""
    yu = rm.unit(Pl - Pu); yl = rm.unit(Pe - Pl)
    fu = _perp(flex_world, yu)
    fl = _perp(rm.rot_to(yu, yl) @ fu, yl)
    return np.stack([yu, fu, np.cross(yu, fu)], 1), np.stack([yl, fl, np.cross(yl, fl)], 1)


def frame_hand(Ph, Pm, Pi, Pp):
    y = rm.unit(Pm - Ph)
    s = _perp(Pi - Pp, y)
    return np.stack([y, s, np.cross(y, s)], 1)


# the boy's frames at rest
BOY_A = {}
for _sd in 'LR':
    _bu, _bf = frames_limb(None, RP0[IDX[_sd + '_Upperarm']], RP0[IDX[_sd + '_Forearm']], RP0[IDX[_sd + '_Hand']], -Y)
    BOY_A[_sd + '_Upperarm'], BOY_A[_sd + '_Forearm'] = _bu, _bf
    _bt, _bc = frames_limb(None, RP0[IDX[_sd + '_Thigh']], RP0[IDX[_sd + '_Calf']], RP0[IDX[_sd + '_Foot']], Y)
    BOY_A[_sd + '_Thigh'], BOY_A[_sd + '_Calf'] = _bt, _bc
    BOY_A[_sd + '_Hand'] = frame_hand(RP0[IDX[_sd + '_Hand']], RP0[IDX[_sd + '_Mid1']], RP0[IDX[_sd + '_Index1']],
                                      RP0[IDX[_sd + '_Pinky1']])
BOY_L = {n: A.T @ RR0[IDX[n]] for n, A in BOY_A.items()}     # R_boy = A_world @ BOY_L


# ------------------------------------------------------------------ fingers: how far they curl
def _curl(P, hand, chain_pts):
    pts = [P[hand]] + chain_pts
    tot = 0.0
    for a, b, c in zip(pts[:-2], pts[1:-1], pts[2:]):
        u = rm.unit(b - a); v = rm.unit(c - b)
        tot += np.degrees(np.arccos(np.clip(u @ v, -1, 1)))
    return tot


def src_curl(src, f, sd):
    vals = []
    for fg in FINGERS:
        names = [sd + '_' + fg + k for k in '123']
        if not all(src.has(n) for n in names):
            continue
        pts = [src.P[f, src.j(n)] for n in names]
        n4 = sd + '_' + fg + '4'
        pts.append(src.P[f, src.j(n4)] if src.has(n4) else src.T[f, src.j(names[-1])])
        vals.append(_curl(src.P[f], src.j(sd + '_Hand'), pts))
    return float(np.mean(vals)) if vals else None


def boy_curl(R, P, sd):
    vals = []
    for fg in FINGERS:
        names = [sd + '_' + fg + k for k in '123']
        pts = [P[IDX[n]] for n in names]
        i3 = IDX[names[-1]]
        pts.append(P[i3] + R[i3] @ np.array([0, BLEN[i3], 0]))
        vals.append(_curl(P, IDX[sd + '_Hand'], pts))
    return float(np.mean(vals))


def _pose_curl(pose):
    out = {}
    for sd in 'LR':
        R = RR0.copy(); P = RP0.copy()
        C.fingers(R, P, sd, [(C.FP[pose][sd], 1.0)])
        out[sd] = boy_curl(R, P, sd)
    return out


CURL = {p: _pose_curl(p) for p in ('hand_open', 'hand_relaxed', 'hand_soft_fist')}


def finger_mix(sd, c):
    """the boy's passed poses, blended to curl as far as `c` (degrees, summed over a finger's three bends)"""
    c0, c1, c2 = CURL['hand_open'][sd], CURL['hand_relaxed'][sd], CURL['hand_soft_fist'][sd]
    if c <= c1:
        w = np.clip((c - c0) / max(c1 - c0, 1e-6), 0, 1)
        return [(C.FP['hand_open'][sd], 1.0), (C.FP['hand_relaxed'][sd], float(w))]
    w = np.clip((c - c1) / max(c2 - c1, 1e-6), 0, 1)
    return [(C.FP['hand_relaxed'][sd], 1.0), (C.FP['hand_soft_fist'][sd], float(w))]


# ------------------------------------------------------------------ one frame
def pose_frame(src, f, flex, hip_off=None, curl=None):
    """the boy's world turns and places for source frame f, before the feet are planted"""
    R = np.zeros((NB, 3, 3)); P = np.zeros((NB, 3))
    Rs, Ps = src.R[f], src.P[f]
    world = {}
    for n in DELTA:
        if src.has(n):
            i = src.j(n)
            world[n] = Rs[i] @ src.rest_R[i].T @ RR0[IDX[n]]
    for sd in 'LR':
        g = lambda n: src.j(sd + '_' + n)      # noqa: E731
        for (u, l, e), side in ((('Upperarm', 'Forearm', 'Hand'), 'arm'), (('Thigh', 'Calf', 'Foot'), 'leg')):
            Au, Al = frames_limb(Rs[g(u)], Ps[g(u)], Ps[g(l)], Ps[g(e)], Rs[g(u)] @ flex[sd + '_' + side])
            world[sd + '_' + u] = Au @ BOY_L[sd + '_' + u]
            world[sd + '_' + l] = Al @ BOY_L[sd + '_' + l]
        if src.has(sd + '_Mid1'):
            Ah = frame_hand(Ps[g('Hand')], Ps[g('Mid1')], Ps[g('Index1')], Ps[g('Pinky1')])
            world[sd + '_Hand'] = Ah @ BOY_L[sd + '_Hand']
    for i in ORDER:
        n = M.NAMES[i]
        if n in world:
            R[i] = world[n]
        elif M.PARENT[i] < 0:
            R[i] = RR0[i]
        else:
            R[i] = R[M.PARENT[i]] @ M.REST_LOCAL_R[i]
    P[IDX['BoneRoot']] = RP0[IDX['BoneRoot']]
    hip = RP0[C.HIP] + src.k * (Ps[src.j('Hip')] - src.rest_P[src.j('Hip')])
    if hip_off is not None:
        hip = hip + hip_off
    P[C.HIP] = hip
    M.fk(R, P, IDX['BoneRoot'])
    for sd in 'LR':
        mix = finger_mix(sd, curl[sd] if curl is not None else CURL['hand_relaxed'][sd])
        C.fingers(R, P, sd, mix)
    return R, P


def tidy(R, P):
    for limb in ('L_arm', 'R_arm', 'L_leg', 'R_leg'):
        M.retwist(R, P, limb)
    for sd in 'LR':
        C.set_forearm_twist(R, sd)
    M.recompute_helpers(R, P)
    return R, P


# ------------------------------------------------------------------ feet on the ground
def src_contacts(src, speed=0.25, lift=0.025):
    """per side: frames where the person's ball of the foot is down and still (source metres)"""
    out = {}
    for sd in 'LR':
        ball = src.P[:, src.j(sd + '_ToeBase')]
        floor = np.percentile(src.allP[:, src.j(sd + '_ToeBase'), 2], 2)
        v = np.zeros(src.F)
        if src.F > 2:
            v[1:-1] = np.linalg.norm(ball[2:, :2] - ball[:-2, :2], axis=1) * 15.0
            v[0], v[-1] = v[1], v[-2]
        low = ball[:, 2] < floor + lift
        out[sd] = M.spans_of(low & (v < speed), 3)
    return out


def sole_low(R, P, sd):
    idx, bones, w = M.SOLE[sd]
    return float(M.lbs(idx, bones, w, R, P)[:, 2].min())


MAX_BEND = 158.0      # knees and elbows stop here (the gate fails a fold past 160)


def gauss(x, sigma):
    """smooth along the first axis (frames), edges held"""
    if sigma <= 0 or len(x) < 3:
        return x
    r = int(3 * sigma + 0.5)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2); k /= k.sum()
    pad = np.pad(x, ((r, r),) + ((0, 0),) * (x.ndim - 1), mode='edge')
    return np.apply_along_axis(lambda v: np.convolve(v, k, mode='valid'), 0, pad)


def cap_fold(R, P, limb, max_bend=MAX_BEND):
    """open a knee or elbow folded past max_bend back to it (the end bone keeps its world turn)"""
    a, b, c = M.LIMBS[limb]
    u = P[a] - P[b]; v = P[c] - P[b]
    fold = C.fold(P, limb)
    if fold <= max_bend:
        return 0.0
    n = np.cross(u, v)
    if np.linalg.norm(n) < 1e-9:
        return 0.0
    Rend = R[c].copy()
    M.rotate_sub(R, P, b, rm.axis_angle(n / np.linalg.norm(n), np.radians(fold - max_bend)))
    M.rotate_sub(R, P, c, Rend @ R[c].T)
    return fold - max_bend


def ik2(R, P, limb, target, w, max_bend=MAX_BEND):
    """the rig's two-bone reach (M.ik) with the fold limit at max_bend"""
    a, b, c = M.LIMBS[limb]
    if w <= 1e-4:
        return 0.0
    Rend = R[c].copy()
    l1, l2 = M.LEN[limb]
    pole, _ = M.pole_for(R, P, limb)
    nb, nc = rm.two_bone_ik(P[a], P[b], P[c], target, pole, l1, l2, soft=0.9995, max_bend=max_bend)
    M.rotate_sub(R, P, a, rm.slerp_m(np.eye(3), rm.rot_to(P[b] - P[a], nb - P[a]), w))
    M.rotate_sub(R, P, b, rm.slerp_m(np.eye(3), rm.rot_to(P[c] - P[b], nc - nb), w))
    M.rotate_sub(R, P, c, Rend @ R[c].T)
    return float(np.linalg.norm(target - P[c]))


def dz_range(thigh, ank, dmin, dmax):
    """how far the hip may move up or down (dz) so the ankle mark stays between dmin and dmax from the thigh root"""
    v = thigh - ank
    h2 = v[0] ** 2 + v[1] ** 2
    if dmax * dmax <= h2:
        return None
    hi = np.sqrt(dmax * dmax - h2) - v[2]
    lo = (np.sqrt(dmin * dmin - h2) - v[2]) if dmin * dmin > h2 else -np.inf
    return lo, hi


def _reach(sd):
    l1, l2 = M.LEN[sd + '_leg']
    inner = np.radians(180.0 - (MAX_BEND - 1.0))
    return float(np.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * np.cos(inner))), 0.99 * (l1 + l2)


REACH = {sd: _reach(sd) for sd in 'LR'}


def carry(src, plant=True, fade=4, iters=3, log=None):
    """the whole clip: (R (F, NB, 3, 3), P (F, NB, 3), measurements). The limbs keep the person's angles; the hip
    goes where those legs put it over the planted feet (his legs are not the person's legs scaled), the feet are
    then pinned at the ball."""
    log = {} if log is None else log
    flex = flex_sides(src)
    F = src.F
    curls = {sd: np.array([src_curl(src, f, sd) or CURL['hand_relaxed'][sd] for f in range(F)]) for sd in 'LR'}
    for sd in 'LR':          # the person's finger curl, smoothed over a third of a second
        curls[sd] = gauss(curls[sd], 3.0)
    spans = src_contacts(src) if plant else {'L': [], 'R': []}
    W = {sd: M.ramp(F, spans[sd], fade) if spans[sd] else np.zeros(F) for sd in 'LR'}
    capped = {}

    def pose_all(off):
        Rs = np.zeros((F, NB, 3, 3)); Ps = np.zeros((F, NB, 3))
        for f in range(F):
            R, P = pose_frame(src, f, flex, off[f], {sd: curls[sd][f] for sd in 'LR'})
            for limb in ('L_leg', 'R_leg', 'L_arm', 'R_arm'):
                d = cap_fold(R, P, limb)
                if d > 0:
                    capped[limb] = max(capped.get(limb, 0.0), round(d, 1))
            Rs[f], Ps[f] = R, P
        return Rs, Ps

    def marks(Ps):
        tgt = {sd: np.full((F, 3), np.nan) for sd in 'LR'}
        for sd in 'LR':
            ib = IDX[sd + '_ToeBase']
            for a, b in spans[sd]:
                anchor = Ps[(a + b) // 2, ib].copy(); anchor[2] = RP0[ib, 2]
                for f in range(max(0, a - fade), min(F, b + fade + 1)):
                    tgt[sd][f] = anchor
        return tgt

    off = np.zeros((F, 3))
    Rs, Ps = pose_all(off)
    steps = []
    planted = plant and any(spans[sd] for sd in 'LR')
    if planted:
        fr = np.arange(F)
        for _ in range(iters):
            tgt = marks(Ps)
            num = np.zeros((F, 3)); den = np.zeros(F)
            for sd in 'LR':
                ok = W[sd] > 1e-4
                d = tgt[sd] - Ps[:, IDX[sd + '_ToeBase']]
                num[ok] += W[sd][ok, None] * d[ok]; den[ok] += W[sd][ok]
            have = den > 1e-3
            step = np.zeros((F, 3))
            step[have] = num[have] / den[have, None]
            # height: inside what every planted leg can reach (not past straight, not folded past the limit)
            for f in np.where(have)[0]:
                lo, hi = -np.inf, np.inf
                for sd in 'LR':
                    if W[sd][f] < 0.3:
                        continue
                    ifo, ib, ith = IDX[sd + '_Foot'], IDX[sd + '_ToeBase'], IDX[sd + '_Thigh']
                    ank = tgt[sd][f] - Rs[f, ifo] @ M.REST_OFF[ib]
                    r = dz_range(Ps[f, ith] + np.array([step[f, 0], step[f, 1], 0.0]), ank, *REACH[sd])
                    if r is not None:
                        lo, hi = max(lo, r[0]), min(hi, r[1])
                if lo <= hi:
                    step[f, 2] = np.clip(step[f, 2], lo, hi)
                elif np.isfinite(lo) and np.isfinite(hi):
                    step[f, 2] = 0.5 * (lo + hi)
            if (~have).any():
                for k in range(3):
                    step[~have, k] = np.interp(fr[~have], fr[have], step[have, k])
            step = gauss(step, 1.5)
            off = off + step
            Rs, Ps = pose_all(off)
            steps.append(round(1000 * float(np.abs(step).max()), 2))
        tgt = marks(Ps)
        miss = np.zeros(F)
        for f in range(F):
            R, P = Rs[f], Ps[f]
            for sd in 'LR':
                w = W[sd][f]
                if w <= 1e-4:
                    continue
                ifo, ib = IDX[sd + '_Foot'], IDX[sd + '_ToeBase']
                ank = tgt[sd][f] - R[ifo] @ M.REST_OFF[ib]
                ik2(R, P, sd + '_leg', ank, w)
                miss[f] = max(miss[f], w * float(np.linalg.norm(P[ib] - tgt[sd][f])))
            tidy(R, P)
        log['ball_miss_mm'] = round(1000 * float(miss.max()), 2)
    else:
        for f in range(F):
            tidy(Rs[f], Ps[f])
    # no sole under the ground: a foot that dips (a step's start or end, a toe) is lifted onto it
    lifted = 0
    for f in range(F):
        R, P = Rs[f], Ps[f]
        hit = False
        for sd in 'LR':
            lo = sole_low(R, P, sd)
            if lo < -0.0005:
                ifo = IDX[sd + '_Foot']
                ik2(R, P, sd + '_leg', P[ifo] + np.array([0, 0, -lo]), 1.0)
                hit = True; lifted += 1
        if hit:
            tidy(R, P)
    log['soles_lifted'] = lifted
    log['hip_steps_mm'] = steps
    log['hip_offset_mm'] = {'min': np.round(1000 * off.min(0), 1).tolist(), 'max': np.round(1000 * off.max(0), 1).tolist()}
    log['fold_capped_deg'] = capped
    log['foot_spans'] = {sd: spans[sd] for sd in 'LR'}
    log['k_hip'] = round(src.k, 4)
    log['rig'] = src.rig
    # measurements: soles, sliding inside rests, the biggest turn and move in one frame, knee and elbow folds
    sl = {}
    for sd in 'LR':
        lows = np.array([sole_low(Rs[f], Ps[f], sd) for f in range(F)])
        slide = 0.0
        for a, b in spans[sd]:
            bp = Ps[a:b + 1, IDX[sd + '_ToeBase'], :2]
            slide = max(slide, float(np.linalg.norm(bp - bp[0], axis=1).max()))
        sl[sd] = {'sole_low_mm': [round(1000 * lows.min(), 2), round(1000 * lows.max(), 2)],
                  'ball_slide_mm': round(1000 * slide, 2)}
    log['feet'] = sl
    dR = np.einsum('fbij,fbkj->fbik', Rs[1:], Rs[:-1])
    ang = np.degrees(np.arccos(np.clip((np.trace(dR, axis1=2, axis2=3) - 1) / 2, -1, 1)))
    i = np.unravel_index(ang.argmax(), ang.shape)
    log['max_turn_deg_per_frame'] = (round(float(ang.max()), 2), M.NAMES[i[1]], int(i[0]))
    log['fold_max'] = {limb: round(max(C.fold(Ps[f], limb) for f in range(F)), 1)
                       for limb in ('L_leg', 'R_leg', 'L_arm', 'R_arm')}
    return Rs, Ps, log


def tails(Rs, Ps):
    return Ps + np.einsum('fbij,bj->fbi', Rs, np.stack([np.zeros(NB), BLEN, np.zeros(NB)], 1))


def save(path, Rs, Ps, log=None):
    np.savez_compressed(path, names=np.array(M.NAMES), parents=np.array(M.PARENT), R=Rs.astype(np.float32),
                        P=Ps.astype(np.float32), T=tails(Rs, Ps).astype(np.float32))
    if log is not None:
        json.dump(log, open(path[:-4] + '.json', 'w'), indent=1, default=str)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--from', dest='a', type=int); ap.add_argument('--to', dest='b', type=int)
    ap.add_argument('--face', type=int, default=None, help='frame (in the cut) whose hip facing becomes -Y')
    ap.add_argument('--no-plant', action='store_true')
    o = ap.parse_args()
    src = Source(o.src, o.a, o.b)
    log = {'src': os.path.basename(o.src), 'from': src.a, 'to': src.b}
    if o.face is not None:
        log['turned_deg'] = round(src.turn_to(o.face), 1)
    Rs, Ps, log = carry(src, plant=not o.no_plant, log=log)
    save(o.out, Rs, Ps, log)
    print(json.dumps(log, default=str))


if __name__ == '__main__':
    main()
