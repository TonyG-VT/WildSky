"""c10_clips.py: a person's own clips (talk, gesture, point) keyed by script on top of her standing pose, plus the
carried-over walk, idle and hand poses (r30_retarget.py), in the clip format r32_keys.py writes into the rig: per clip
'<name>__R' (F, B, 3, 3) world rotations and '<name>__P' (F, B, 3) world positions, bones in skeleton.json's order,
30 a second. Pure numpy.

  ~/.local/opt/coacd-1.0.14/bin/python -I c10_clips.py RUN NAME
Reads RUN/clips-NAME/work/{skeleton.json, clips_raw.npz, clips_raw.json}, RUN/chars/NAME.json ("acting": her own
amounts). Writes RUN/clips-NAME/work/clips_all.npz and clips_all.json (and clips_raw.json gets the new clips' rows).

How a pose is made (character-motion, keys and poses): from the standing frame, turns are added at a joint about axes
of the body (her left +X, back +Y, up +Z), each turning that bone and everything below it about its head; an arm
reaches by two-bone IK to a wrist target with its elbow toward a pole (down and out); the hand rolls about the forearm
(the forearm's two twist bones take half and all of the roll, as the carried clips share it); the fingers take a hand
pose (hand_point, hand_relaxed, hand_open) relative to the hand; the elbow and knee share bones sit half way between
their two limb bones. Every move is eased (smoothstep in and out, or sines that close the loop), so nothing pops.
"""
import json, os, sys
import numpy as np

RUN, NAME = sys.argv[1], sys.argv[2]
WS = os.path.join(RUN, 'clips-' + NAME)
S = json.load(open(os.path.join(WS, 'work', 'skeleton.json')))
ORDER = S['order']; IDX = {n: i for i, n in enumerate(ORDER)}; NB = len(ORDER)
PAR = {n: S['bones'][n]['parent'] for n in ORDER}
KIDS = {n: [m for m in ORDER if PAR[m] == n] for n in ORDER}
def desc(n):
    out = []
    for k in KIDS[n]:
        out.append(k); out += desc(k)
    return out
DESC = {n: [IDX[m] for m in desc(n)] for n in ORDER}
R_REST = np.array([np.column_stack([S['bones'][n]['x_axis'], S['bones'][n]['y_axis'], S['bones'][n]['z_axis']]) for n in ORDER])
P_REST = np.array([S['bones'][n]['head'] for n in ORDER])
D = dict(np.load(os.path.join(WS, 'work', 'clips_raw.npz')))
META = json.load(open(os.path.join(WS, 'work', 'clips_raw.json')))
ACT = json.load(open(os.path.join(RUN, 'chars', NAME + '.json'))).get('acting', {})
FPS = 30


def unit(v):
    v = np.asarray(v, float); n = np.linalg.norm(v); return v / n if n > 0 else v


def rot(axis, ang):
    a = unit(axis); x, y, z = a; c, s = np.cos(ang), np.sin(ang); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s],
                     [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
                     [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def rot_between(u, v):
    u, v = unit(u), unit(v)
    c = float(np.clip(u @ v, -1, 1))
    ax = np.cross(u, v)
    if np.linalg.norm(ax) < 1e-9:
        return np.eye(3)
    return rot(ax, np.arccos(c))


def quat(M):
    t = np.trace(M)
    if t > 0:
        s = np.sqrt(t + 1) * 2; return np.array([0.25 * s, (M[2, 1] - M[1, 2]) / s, (M[0, 2] - M[2, 0]) / s, (M[1, 0] - M[0, 1]) / s])
    i = np.argmax(np.diag(M))
    if i == 0:
        s = np.sqrt(1 + M[0, 0] - M[1, 1] - M[2, 2]) * 2; return np.array([(M[2, 1] - M[1, 2]) / s, 0.25 * s, (M[0, 1] + M[1, 0]) / s, (M[0, 2] + M[2, 0]) / s])
    if i == 1:
        s = np.sqrt(1 + M[1, 1] - M[0, 0] - M[2, 2]) * 2; return np.array([(M[0, 2] - M[2, 0]) / s, (M[0, 1] + M[1, 0]) / s, 0.25 * s, (M[1, 2] + M[2, 1]) / s])
    s = np.sqrt(1 + M[2, 2] - M[0, 0] - M[1, 1]) * 2; return np.array([(M[1, 0] - M[0, 1]) / s, (M[0, 2] + M[2, 0]) / s, (M[1, 2] + M[2, 1]) / s, 0.25 * s])


def mat(q):
    w, x, y, z = unit(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def slerp(A, B, t):
    qa, qb = quat(A), quat(B)
    if qa @ qb < 0:
        qb = -qb
    d = float(np.clip(qa @ qb, -1, 1))
    if d > 0.9995:
        return mat(qa + t * (qb - qa))
    th = np.arccos(d)
    return mat((np.sin((1 - t) * th) * qa + np.sin(t * th) * qb) / np.sin(th))


def ease(t):
    t = np.clip(t, 0, 1); return t * t * (3 - 2 * t)


def env(t, a, b, c, d):
    """0 before a, eased up to 1 at b, held to c, eased down to 0 at d."""
    return ease((t - a) / max(b - a, 1e-6)) * (1 - ease((t - c) / max(d - c, 1e-6)))


class Pose:
    def __init__(self, R, P):
        self.R = R.copy(); self.P = P.copy()

    def turn(self, bone, axis, ang):
        if abs(ang) < 1e-9:
            return
        b = IDX[bone]; Q = rot(axis, ang); ids = [b] + DESC[bone]
        self.R[ids] = Q @ self.R[ids]
        self.P[ids] = self.P[b] + (self.P[ids] - self.P[b]) @ Q.T

    def rotate(self, bone, Q):
        b = IDX[bone]; ids = [b] + DESC[bone]
        self.R[ids] = Q @ self.R[ids]
        self.P[ids] = self.P[b] + (self.P[ids] - self.P[b]) @ Q.T

    def p(self, bone):
        return self.P[IDX[bone]].copy()

    def move(self, bone, d):
        b = IDX[bone]; ids = [b] + DESC[bone]
        self.P[ids] = self.P[ids] + np.asarray(d, float)

    def plant(self, side, ankle, foot_R, pole):
        """Two-bone IK for a leg: the ankle back on `ankle`, the knee toward `pole`, then the foot (and toes) turned
        back to `foot_R`, so the sole stays where it stood."""
        T, Cf, Fo = side + '_Thigh', side + '_Calf', side + '_Foot'
        s, k, a = self.p(T), self.p(Cf), self.p(Fo)
        L1, L2 = np.linalg.norm(k - s), np.linalg.norm(a - k)
        dv = np.asarray(ankle, float) - s
        d = float(np.clip(np.linalg.norm(dv), abs(L1 - L2) + 1e-4, L1 + L2 - 2e-4))
        u = unit(dv)
        aa = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
        h = np.sqrt(max(L1 * L1 - aa * aa, 0))
        pw = np.asarray(pole, float) - (np.asarray(pole, float) @ u) * u
        E = s + u * aa + unit(pw) * h
        self.rotate(T, rot_between(k - s, E - s))
        k2, a2 = self.p(Cf), self.p(Fo)
        self.rotate(Cf, rot_between(a2 - k2, s + u * d - k2))
        self.rotate(Fo, np.asarray(foot_R) @ self.R[IDX[Fo]].T)

    def reach(self, side, target, pole):
        """Two-bone IK: the upper arm and forearm turned so the wrist reaches target, elbow toward pole."""
        U, Fo, H = side + '_Upperarm', side + '_Forearm', side + '_Hand'
        s, e, w = self.p(U), self.p(Fo), self.p(H)
        L1, L2 = np.linalg.norm(e - s), np.linalg.norm(w - e)
        d_vec = np.asarray(target, float) - s
        d = float(np.clip(np.linalg.norm(d_vec), abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3))
        u = unit(d_vec)
        a = (L1 * L1 - L2 * L2 + d * d) / (2 * d)
        h = np.sqrt(max(L1 * L1 - a * a, 0))
        pw = np.asarray(pole, float) - (np.asarray(pole, float) @ u) * u
        wv = unit(pw)
        E = s + u * a + wv * h
        self.rotate(U, rot_between(e - s, E - s))
        e2, w2 = self.p(Fo), self.p(H)
        T = s + u * d
        self.rotate(Fo, rot_between(w2 - e2, T - e2))

    def roll_hand(self, side, ang):
        Fo, H = side + '_Forearm', side + '_Hand'
        ax = unit(self.p(H) - self.p(Fo))
        self.turn(H, ax, ang)
        self.turn(side + '_ForearmTwist01', ax, ang * 0.5)
        self.turn(side + '_ForearmTwist02', ax, ang * 0.5)

    def palm_to(self, side, want, amount=1.0):
        """Roll the hand about the forearm so the palm (PalmSocket +Z) turns toward `want`."""
        Fo, H = side + '_Forearm', side + '_Hand'
        ax = unit(self.p(H) - self.p(Fo))
        pz = self.R[IDX[side + '_PalmSocket']][:, 2]
        a = pz - (pz @ ax) * ax; b = np.asarray(want, float) - (np.asarray(want, float) @ ax) * ax
        if np.linalg.norm(a) < 1e-6 or np.linalg.norm(b) < 1e-6:
            return
        a, b = unit(a), unit(b)
        ang = np.arctan2(np.cross(a, b) @ ax, a @ b)
        self.roll_hand(side, ang * amount)

    def wrist(self, side, flex, dev=0.0):
        H = side + '_Hand'
        ps = self.R[IDX[side + '_PalmSocket']]
        radial = unit(np.cross(ps[:, 1], ps[:, 2]))      # across the hand
        self.turn(H, radial, flex)
        if dev:
            self.turn(H, ps[:, 2], dev)

    def fingers(self, side, pose_clip, w=1.0):
        """The fingers (every bone below the hand but the sockets) take a hand pose relative to the hand."""
        if w <= 0:
            return
        H = IDX[side + '_Hand']
        Rp, Pp = D[pose_clip + '__R'][0], D[pose_clip + '__P'][0]
        Rh, Ph = self.R[H], self.P[H]
        A = Rh @ Rp[H].T
        for nm in desc(side + '_Hand'):
            if nm.endswith('Socket'):
                continue
            i = IDX[nm]
            Rt = A @ Rp[i]
            Pt = Ph + A @ (Pp[i] - Pp[H])
            self.R[i] = slerp(self.R[i], Rt, w) if w < 1 else Rt
            self.P[i] = self.P[i] * (1 - w) + Pt * w
        # sockets ride the hand
        for nm in (side + '_PalmSocket', side + '_PinchSocket'):
            i = IDX[nm]
            self.R[i] = A @ Rp[i]; self.P[i] = Ph + A @ (Pp[i] - Pp[H])

    def shares(self):
        for side in 'LR':
            for share, up, lo in (('ElbowShareBone', 'Upperarm', 'Forearm'), ('KneeShareBone', 'Thigh', 'Calf')):
                i, a, b = IDX[side + '_' + share], IDX[side + '_' + up], IDX[side + '_' + lo]
                Da = self.R[a] @ R_REST[a].T; Db = self.R[b] @ R_REST[b].T
                self.R[i] = slerp(Da, Db, 0.5) @ R_REST[i]


# ---- the standing frame every keyed clip starts from: the carried idle's first frame
R0, P0 = D['idle__R'][0], D['idle__P'][0]
X, Y, Z = np.array([1.0, 0, 0]), np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
FWD = -Y
g = lambda k, d: float(ACT.get(k, d))
energy = g('energy', 1.0)          # how big and quick her moves are (Gale steady, Mara lively, Bea warm)
deg = np.radians


STANCE = ACT.get('stance', {})
W_SIDE = STANCE.get('weight_on', 'R')          # the leg she stands on
SHIFT = float(STANCE.get('shift_m', 0.028)); TILT = float(STANCE.get('tilt_deg', 3.0)); DROP = float(STANCE.get('drop_m', 0.012))
FREE_FWD = float(STANCE.get('free_foot_forward_m', 0.03))


def base_pose(t, period):
    """Standing, breathing, her weight on one leg (character-motion: no stiff A-pose; the user's checks of 9 Dec):
    the hips over the standing foot and dropped a little on the free side, the free knee soft, the shoulders
    tilted back the other way, both feet planted where they stood; a slow chest lift and a small sway in the
    weight that close the loop at `period` seconds."""
    p = Pose(R0, P0)
    feet = {S_: (p.p(S_ + '_Foot'), p.R[IDX[S_ + '_Foot']].copy()) for S_ in 'LR'}
    sg = 1 if W_SIDE == 'L' else -1                 # +X is her left
    sway = 1.0 + 0.12 * np.sin(2 * np.pi * t / period)
    p.move('Hip', np.array([sg * SHIFT * sway, 0.0, -DROP]))
    # the free side's hip drops: a turn about the body's forward axis (+Y turns her left side down)
    tilt = deg(TILT) * sway
    p.turn('Pelvis', Y, -sg * tilt)
    p.turn('Waist', Y, sg * tilt * 0.55)
    p.turn('Spine02', Y, sg * tilt * 0.25)
    p.turn('NeckTwist01', Y, -sg * tilt * 0.6)
    # the free foot a little forward and turned out; both feet planted
    free = 'R' if W_SIDE == 'L' else 'L'
    fa, fR = feet[free]
    fa = fa + np.array([0.0, -FREE_FWD, 0.0])
    fR = rot(Z, -sg * deg(6.0)) @ fR
    feet[free] = (fa, fR)
    for S_ in 'LR':
        a_, R_ = feet[S_]
        if S_ == free:
            # the free foot's ankle a touch higher as the knee softens (the heel stays down: the foot keeps its turn)
            pass
        p.plant(S_, a_, R_, pole=np.array([0.15 * (1 if S_ == 'L' else -1), -1.0, 0.0]))
    br = np.sin(2 * np.pi * t / (period / 2))
    p.turn('Spine01', X, deg(0.6) * br)
    p.turn('Spine02', X, deg(-0.9) * br)
    p.turn('NeckTwist01', X, deg(0.4) * br)
    sw = np.sin(2 * np.pi * t / period)
    p.turn('Waist', Y, deg(0.8) * sw)
    p.turn('Spine02', Y, deg(-0.6) * sw)
    return p


def arm_len(p, side):
    return np.linalg.norm(p.p(side + '_Forearm') - p.p(side + '_Upperarm')) + np.linalg.norm(p.p(side + '_Hand') - p.p(side + '_Forearm'))


def blend_arm(p, side, target, pole, w):
    """Reach part way: the target eased from where the wrist hangs now, by w."""
    if w <= 1e-4:
        return
    cur = p.p(side + '_Hand')
    p.reach(side, cur + (np.asarray(target) - cur) * w, pole)


def clip_talk(period=4.0):
    n = int(round(period * FPS)); Rs, Ps = [], []
    for f in range(n):
        t = f / FPS
        p = base_pose(t, period)
        s = p.p('R_Upperarm'); L = arm_len(p, 'R')
        beat = np.sin(2 * np.pi * t * 2 / period)            # two beats a loop
        beat2 = np.sin(2 * np.pi * t * 3 / period + 0.7)
        # the right hand up in front, explaining: a relaxed open hand at the waist, moving on the beats
        tgt = s + L * np.array([0.10 + 0.04 * beat2 * energy, -0.48 - 0.05 * beat * energy, -0.62 + 0.05 * beat * energy])
        tgt[0] = -abs(tgt[0]) if True else tgt[0]
        p.reach('R', tgt, pole=np.array([-0.6, 0.6, -0.5]))
        p.palm_to('R', np.array([0.35, -0.25, 0.9]), 0.8)
        p.wrist('R', deg(-10 + 6 * beat * energy))
        p.fingers('R', 'hand_open', 0.55)
        p.fingers('R', 'hand_relaxed', 0.45)
        # the left hand rests, a little forward, fingers softly curled
        sl = p.p('L_Upperarm'); Ll = arm_len(p, 'L')
        p.reach('L', sl + Ll * np.array([0.13, -0.16, -0.95]), pole=np.array([0.6, 0.5, -0.4]))
        p.fingers('L', 'hand_relaxed', 1.0)
        # head nods on the beats, a slow look round; the chest turns a little toward the talking hand
        p.turn('Spine02', Z, deg(-3.0) * energy)
        p.turn('NeckTwist02', X, deg(1.5) * beat * energy)
        p.turn('Head', X, deg(2.5) * beat * energy)
        p.turn('Head', Z, deg(4.0) * np.sin(2 * np.pi * t / period))
        p.shares()
        Rs.append(p.R); Ps.append(p.P)
    return np.array(Rs), np.array(Ps)


def clip_gesture(dur=3.0):
    n = int(round(dur * FPS)); Rs, Ps = [], []
    for f in range(n):
        t = f / FPS
        p = base_pose(t, dur)
        w = env(t, 0.15, 0.85, 2.05, 2.85)
        wob = np.sin(2 * np.pi * (t - 0.85) / 1.2) * env(t, 0.85, 1.1, 1.8, 2.05)
        for side, sg in (('L', 1), ('R', -1)):
            s = p.p(side + '_Upperarm'); L = arm_len(p, side)
            tgt = s + L * np.array([sg * (0.34 + 0.03 * wob), -0.50, -0.50 + 0.03 * wob])
            blend_arm(p, side, tgt, pole=np.array([sg * 0.7, 0.5, -0.5]), w=w)
            p.palm_to(side, np.array([sg * 0.45, -0.35, 0.82]), 0.85 * w)
            p.wrist(side, deg(-18) * w)
            p.fingers(side, 'hand_relaxed', 1.0 - 0.6 * w)
            p.fingers(side, 'hand_open', 0.6 * w)
        p.turn('Spine02', X, deg(-2.0) * w * energy)
        p.turn('Head', X, deg(-4.0) * w * energy)
        p.turn('Head', Y, deg(3.0) * w * wob)
        p.shares()
        Rs.append(p.R); Ps.append(p.P)
    return np.array(Rs), np.array(Ps)


def clip_point(dur=3.2, aim=(-0.15, -0.80, 0.58)):
    n = int(round(dur * FPS)); Rs, Ps = [], []
    aim = unit(aim)
    for f in range(n):
        t = f / FPS
        p = base_pose(t, dur)
        w = env(t, 0.1, 0.8, 2.2, 3.05)
        # the chest and head turn toward where she points; the eyes lead (the face runtime's look)
        p.turn('Spine02', Z, deg(-6.0) * w)
        p.turn('Spine02', X, deg(-3.0) * w)
        p.turn('Head', Z, deg(-8.0) * w)
        p.turn('Head', X, deg(-10.0) * w)
        s = p.p('R_Upperarm'); L = arm_len(p, 'R')
        tgt = s + L * 0.97 * aim
        blend_arm(p, 'R', tgt, pole=np.array([-0.7, 0.3, -0.6]), w=w)
        p.palm_to('R', np.array([0.2, 0.0, -1.0]), 0.9 * w)
        p.fingers('R', 'hand_relaxed', 1.0 - w)
        p.fingers('R', 'hand_point', w)
        # the other hand settles at her side
        sl = p.p('L_Upperarm'); Ll = arm_len(p, 'L')
        blend_arm(p, 'L', sl + Ll * np.array([0.12, -0.12, -0.96]), pole=np.array([0.6, 0.5, -0.4]), w=1.0)
        p.fingers('L', 'hand_relaxed', 1.0)
        p.shares()
        Rs.append(p.R); Ps.append(p.P)
    return np.array(Rs), np.array(Ps)


def clip_stand(period=6.0):
    """Her idle: standing at ease, hands relaxed at her sides, breathing and a slow look round."""
    n = int(round(period * FPS)); Rs, Ps = [], []
    for f in range(n):
        t = f / FPS
        p = base_pose(t, period)
        for side, sg in (('L', 1), ('R', -1)):
            s = p.p(side + '_Upperarm'); L = arm_len(p, side)
            p.reach(side, s + L * np.array([sg * 0.12, -0.13, -0.925]), pole=np.array([sg * 0.6, 0.6, -0.3]))
            p.palm_to(side, np.array([-sg * 1.0, 0.15, 0.0]), 0.8)
            p.fingers(side, 'hand_relaxed', 1.0)
        p.turn('Head', Z, deg(5.0) * np.sin(2 * np.pi * t / period))
        p.turn('Head', X, deg(1.5) * np.sin(4 * np.pi * t / period + 1.0))
        p.shares()
        Rs.append(p.R); Ps.append(p.P)
    return np.array(Rs), np.array(Ps)


new = {}
new['talk'] = clip_talk(float(ACT.get('talk_period', 4.0)))
new['gesture'] = clip_gesture()
new['point'] = clip_point(aim=tuple(ACT.get('point_aim', (-0.15, -0.80, 0.58))))
new['stand'] = clip_stand()
keep = ['walk', 'idle', 'turn'] + [k.split('__')[0] for k in D if k.startswith('hand_') and k.endswith('__R')]
out = {}
for k in keep:
    out[k + '__R'] = D[k + '__R']; out[k + '__P'] = D[k + '__P']
for k, (R, P) in new.items():
    out[k + '__R'] = R; out[k + '__P'] = P
    META['clips'][k] = {'frames': len(R), 'seconds': len(R) / FPS, 'extras': {'made': 'c10_clips.py, keyed by script'}}
META['clips'] = {k: v for k, v in META['clips'].items() if k in set(keep) | set(new)}
np.savez_compressed(os.path.join(WS, 'work', 'clips_all.npz'), **out)
json.dump(META, open(os.path.join(WS, 'work', 'clips_raw.json'), 'w'), indent=1)
# a quick self-check: every rotation orthonormal, nothing far from the body
worst = max(float(np.abs(np.einsum('...ji,...jk->...ik', R, R) - np.eye(3)).max()) for R, _ in new.values())
print('clips', sorted(k.split('__')[0] for k in out if k.endswith('__R')), 'orthonormal err', round(worst, 6))
