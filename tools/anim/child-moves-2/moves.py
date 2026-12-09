"""moves.py: build the child's ten moves from real motion capture carried onto the boy (carry.py's npz files),
numpy and scipy only, with the rig's own solver (mv_core / r31_contacts from CHILD_MOVES_WS).

A move is cut from one or more carried clips, retimed (a smooth map from output frame to source frame), joined
(the later clip turned and shifted on the ground so its feet land where the earlier one's are, then a crossfade of
every joint's local turn), and then fitted to the boy and his props frame by frame:
  feet      each ball of the foot that rests and stays still is pinned where it rests (middle of the rest, rest
            height), the hip carried along so no leg overstretches, then no sole under the ground;
  knee      a kneeling knee is put on the ground (the hip lowered, the feet pinned again);
  reach     extra bend in the trunk and collar bone where the hand must go lower than the person's did;
  hands     the grip hand goes to the prop on a path from above, the fingers open then close on the fitted grip, and
            the prop then rides in the hand; the free hand is lifted off any skin it sinks into;
  gaze      the head turns toward the prop (eyes on it), led in before the body moves and held after;
and the rig's clean-up (limb twist, forearm twist bones, helpers). Then it is measured.

  moves.py MOVE [MOVE ...]      writes $R/moves/MOVE.npz (names, parents, R, P, T, prop_*) and MOVE.json
"""
import os, sys, json, pickle, time
import numpy as np
from scipy.spatial.transform import Rotation as Rot
from scipy.interpolate import PchipInterpolator

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import carry as K          # noqa: E402

M, C, rm = K.M, K.C, K.rm
IDX, NB, ORDER = K.IDX, K.NB, K.ORDER
PARENT = np.array(M.PARENT)
RR0, RP0 = C.RR0, C.RP0
X, Y, Z = C.X, C.Y, C.Z
HIP = M.HIP_I
ROOT = 0
RUN = os.environ.get('CHILD_MOVES_RUN', '/Users/tony.guillaro/ai-runs/aetherwild-demo/run/child-moves-2')
CARRY = os.path.join(RUN, 'carry')
OUT = os.path.join(RUN, 'moves')
FPS = 30.0


# ------------------------------------------------------------------ turns as quaternions (scipy: x, y, z, w)
def to_q(Rm):
    sh = Rm.shape[:-2]
    return Rot.from_matrix(Rm.reshape(-1, 3, 3)).as_quat().reshape(sh + (4,))


def to_m(q):
    sh = q.shape[:-1]
    return Rot.from_quat(q.reshape(-1, 4)).as_matrix().reshape(sh + (3, 3))


def qslerp(q0, q1, t):
    """slerp along the last axis; t broadcasts against q.shape[:-1]"""
    q0 = np.asarray(q0, float); q1 = np.asarray(q1, float)
    t = np.asarray(t, float)
    d = np.sum(q0 * q1, -1)
    q1 = np.where((d < 0)[..., None], -q1, q1); d = np.abs(d)
    t = np.broadcast_to(t, d.shape)
    th = np.arccos(np.clip(d, -1.0, 1.0)); s = np.sin(th)
    small = s < 1e-6
    ss = np.where(small, 1.0, s)
    w0 = np.where(small, 1 - t, np.sin((1 - t) * th) / ss)
    w1 = np.where(small, t, np.sin(t * th) / ss)
    q = w0[..., None] * q0 + w1[..., None] * q1
    return q / np.linalg.norm(q, axis=-1, keepdims=True)


def slerp_R(A, B, t):
    return to_m(qslerp(to_q(A), to_q(B), t))


# ------------------------------------------------------------------ a motion as local turns plus the hip's place
class Mo:
    def __init__(self, Q, H):
        self.Q = np.asarray(Q, float); self.H = np.asarray(H, float)

    @property
    def F(self):
        return len(self.Q)

    @classmethod
    def from_world(cls, Rs, Ps):
        L = np.empty_like(Rs)
        for i in range(NB):
            p = PARENT[i]
            L[:, i] = Rs[:, i] if p < 0 else np.einsum('fji,fjk->fik', Rs[:, p], Rs[:, i])
        return cls(to_q(L), Ps[:, HIP].copy())

    def world(self):
        F = self.F
        L = to_m(self.Q)
        R = np.empty((F, NB, 3, 3)); P = np.empty((F, NB, 3))
        for i in ORDER:
            p = PARENT[i]
            if p < 0:
                R[:, i] = RR0[i]; P[:, i] = RP0[i]
            else:
                R[:, i] = R[:, p] @ L[:, i]
                P[:, i] = self.H if i == HIP else P[:, p] + np.einsum('fij,j->fi', R[:, p], M.REST_OFF[i])
        return R, P

    def cut(self, a, b):
        return Mo(self.Q[a:b], self.H[a:b])

    def at(self, t):
        t = np.clip(np.asarray(t, float), 0, self.F - 1)
        i0 = np.floor(t).astype(int); i1 = np.minimum(i0 + 1, self.F - 1); w = t - i0
        Q = qslerp(self.Q[i0], self.Q[i1], w[:, None])
        H = (1 - w)[:, None] * self.H[i0] + w[:, None] * self.H[i1]
        return Mo(Q, H)


def load(name, a=0, b=None):
    d = np.load(os.path.join(CARRY, name + '.npz'))
    Rs, Ps = d['R'].astype(float), d['P'].astype(float)
    b = len(Rs) if b is None else b
    return Mo.from_world(Rs[a:b], Ps[a:b])


def place(mo, yaw=0.0, shift=(0, 0, 0), pivot=(0, 0, 0)):
    """the whole motion turned about the up axis through `pivot` (degrees) and shifted"""
    Rz = C.ax(Z, yaw)
    pivot = np.asarray(pivot, float); shift = np.asarray(shift, float)
    Q = mo.Q.copy()
    Lh = to_m(Q[:, HIP])
    A = RR0[ROOT].T @ Rz @ RR0[ROOT]
    Q[:, HIP] = to_q(np.einsum('ij,fjk->fik', A, Lh))
    H = pivot + (mo.H - pivot) @ Rz.T + shift
    return Mo(Q, H)


def fit2d(A, B):
    """turn (degrees, about up) and shift taking ground points A onto B (least squares)"""
    A = np.asarray(A, float)[:, :2]; B = np.asarray(B, float)[:, :2]
    ca, cb = A.mean(0), B.mean(0)
    a, b = A - ca, B - cb
    ang = np.arctan2(np.sum(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]), np.sum(a * b))
    c, s = np.cos(ang), np.sin(ang)
    Rm = np.array([[c, -s], [s, c]])
    t = cb - Rm @ ca
    res = np.linalg.norm((A @ Rm.T + t) - B, axis=1)
    return float(np.degrees(ang)), np.array([t[0], t[1], 0.0]), res


def join(a, b, n):
    """a's last n frames crossfade into b's first n"""
    w = C.sstep((np.arange(n) + 0.5) / n)
    Qm = qslerp(a.Q[-n:], b.Q[:n], w[:, None])
    Hm = (1 - w)[:, None] * a.H[-n:] + w[:, None] * b.H[:n]
    return Mo(np.concatenate([a.Q[:-n], Qm, b.Q[n:]]), np.concatenate([a.H[:-n], Hm, b.H[n:]]))


def retime(mo, keys):
    """keys: [(output frame, source frame), ...], eased between (no overshoot)"""
    ko = np.array([k[0] for k in keys], float); ks = np.array([k[1] for k in keys], float)
    f = PchipInterpolator(ko, ks)
    t = f(np.arange(int(ko[-1]) + 1))
    return mo.at(t), t


def concat(*mos):
    return Mo(np.concatenate([m.Q for m in mos]), np.concatenate([m.H for m in mos]))


def hold(mo, n, end=True):
    """n frames held at the motion's last (or first) frame"""
    i = -1 if end else 0
    return Mo(np.repeat(mo.Q[i:i + 1 or None], n, 0), np.repeat(mo.H[i:i + 1 or None], n, 0))


# ------------------------------------------------------------------ measures of a posed frame
def up_dir(R, n):
    return R[IDX[n]] @ RR0[IDX[n]].T @ Z


def fwd_dir(R, n):
    return R[IDX[n]] @ RR0[IDX[n]].T @ (-Y)


def pitch_of(R, n='Spine02'):
    u = up_dir(R, n)
    return float(np.degrees(np.arctan2(-u[1] * 1.0, u[2])))


def yaw_of(R, n='Hip'):
    f = fwd_dir(R, n)
    return float(np.degrees(np.arctan2(f[0], -f[1])))


# the front of each knee (skin in front of the knee joint, within 6 cm of it), to kneel on
_CO = M.skin_all(RR0, RP0)
KNEE_V = {}
for _sd in 'LR':
    _k = RP0[IDX[_sd + '_Calf']]
    _sel = np.where((M.VPART == _sd + '_leg') & (np.linalg.norm(_CO - _k, axis=1) < 0.06) & (_CO[:, 1] < _k[1]))[0]
    KNEE_V[_sd] = _sel


def knee_low(R, P, sd):
    pts = M.skin_all(R, P, KNEE_V[sd])
    i = int(pts[:, 2].argmin())
    return float(pts[i, 2]), pts[i]


def contacts(Ps, sd, lift=0.02, speed=0.25, min_len=3):
    ib = IDX[sd + '_ToeBase']
    ball = Ps[:, ib]
    F = len(Ps)
    v = np.zeros(F)
    if F > 2:
        v[1:-1] = np.linalg.norm(ball[2:, :2] - ball[:-2, :2], axis=1) * FPS / 2
        v[0], v[-1] = v[1], v[-2]
    low = ball[:, 2] < RP0[ib, 2] + lift
    return M.spans_of(low & (v < speed), min_len)


# ------------------------------------------------------------------ fitting to the boy
def plant(Rs, Ps, spans, fade=4, iters=3, log=None, hip_xy=True):
    """pin each ball of the foot inside its rests at the rest's middle (rest height); the hip carried so the
    planted legs need the least change; then no sole under the ground"""
    F = len(Rs)
    W = {sd: M.ramp(F, spans[sd], fade) if spans[sd] else np.zeros(F) for sd in 'LR'}
    tgt = {sd: np.full((F, 3), np.nan) for sd in 'LR'}
    for sd in 'LR':
        ib = IDX[sd + '_ToeBase']
        for a, b in spans[sd]:
            anchor = Ps[(a + b) // 2, ib].copy(); anchor[2] = RP0[ib, 2]
            for f in range(max(0, a - fade), min(F, b + fade + 1)):
                if np.isnan(tgt[sd][f, 0]) or a <= f <= b:
                    tgt[sd][f] = anchor
    if hip_xy:
        num = np.zeros((F, 3)); den = np.zeros(F)
        for sd in 'LR':
            ok = W[sd] > 1e-4
            d = tgt[sd] - Ps[:, IDX[sd + '_ToeBase']]
            num[ok] += W[sd][ok, None] * d[ok]; den[ok] += W[sd][ok]
        have = den > 1e-3
        step = np.zeros((F, 3))
        step[have] = num[have] / den[have, None]
        step[:, 2] = 0.0
        fr = np.arange(F)
        if (~have).any() and have.any():
            for k in range(2):
                step[~have, k] = np.interp(fr[~have], fr[have], step[have, k])
        step = K.gauss(step, 2.0)
        for f in range(F):
            Ps[f, HIP] += step[f]
            M.fk(Rs[f], Ps[f], HIP)
        if log is not None:
            log['plant_hip_shift_mm'] = round(1000 * float(np.abs(step).max()), 1)
    miss = 0.0
    for f in range(F):
        R, P = Rs[f], Ps[f]
        for sd in 'LR':
            w = W[sd][f]
            if w <= 1e-4:
                continue
            ifo, ib = IDX[sd + '_Foot'], IDX[sd + '_ToeBase']
            ank = tgt[sd][f] - R[ifo] @ M.REST_OFF[ib]
            K.ik2(R, P, sd + '_leg', ank, w)
            miss = max(miss, w * float(np.linalg.norm(P[ib] - tgt[sd][f])))
    lifted = 0
    for f in range(F):
        R, P = Rs[f], Ps[f]
        for sd in 'LR':
            lo = K.sole_low(R, P, sd)
            if lo < -0.0003:
                ifo = IDX[sd + '_Foot']
                K.ik2(R, P, sd + '_leg', P[ifo] + np.array([0, 0, -lo]), 1.0)
                lifted += 1
    if log is not None:
        log['ball_miss_mm'] = round(1000 * miss, 2); log['soles_lifted'] = lifted
    return W, tgt


def knee_down(Rs, Ps, sd, spans_feet, lo_full=0.05, lo_none=0.09, on=0.0015, iters=4, log=None):
    """lower the hip so a kneeling knee rests on the ground (fully where the person's knee was within lo_full of
    it, fading out by lo_none), the feet pinned again each pass"""
    F = len(Rs)
    low0 = np.array([knee_low(Rs[f], Ps[f], sd)[0] for f in range(F)])
    w = C.sstep((lo_none - low0) / (lo_none - lo_full))
    want = low0 - (low0 - on) * w
    dz = np.zeros(F)
    for _ in range(iters):
        low = np.array([knee_low(Rs[f], Ps[f], sd)[0] for f in range(F)])
        step = (want - low) * (w > 1e-3)
        step = K.gauss(step, 1.0)
        dz += step
        for f in range(F):
            if abs(step[f]) > 1e-6:
                Ps[f, HIP, 2] += step[f]
                M.fk(Rs[f], Ps[f], HIP)
        plant(Rs, Ps, spans_feet, hip_xy=False)
    low = np.array([knee_low(Rs[f], Ps[f], sd)[0] for f in range(F)])
    if log is not None:
        log['knee_%s' % sd] = {'hip_lowered_mm': round(-1000 * float(dz.min()), 1),
                               'kneel_frames': [int(x) for x in np.where(w > 0.99)[0][[0, -1]]] if (w > 0.99).any() else [],
                               'skin_low_mm_in_kneel': [round(1000 * float(low[w > 0.99].min()), 2),
                                                        round(1000 * float(low[w > 0.99].max()), 2)] if (w > 0.99).any() else []}
    return w, low


def spine_pitch(R, P, deg):
    """extra forward bend spread over the trunk (SPINE weights), each about its own left axis"""
    for n, k in C.SPINE:
        i = IDX[n]
        dl = R[i] @ RR0[i].T
        M.rotate_sub(R, P, i, C.ax(dl @ X, deg * k))


def look_at(R, P, target, w, max_deg=55.0, passes=2):
    """turn neck and head (NECK weights) so the face points at `target`, blend w"""
    if w <= 1e-4:
        return 0.0
    eye = 0.5 * (P[IDX['L_Eye']] + P[IDX['R_Eye']])
    ang_total = 0.0
    for _ in range(passes):
        eye = 0.5 * (P[IDX['L_Eye']] + P[IDX['R_Eye']])
        f = fwd_dir(R, 'Head')
        d = rm.unit(np.asarray(target, float) - eye)
        ax_ = np.cross(f, d)
        s = np.linalg.norm(ax_)
        if s < 1e-6:
            break
        ang = np.degrees(np.arctan2(s, f @ d))
        ang = min(ang, max_deg) * w
        ax_ = ax_ / s
        for n, k in C.NECK:
            M.rotate_sub(R, P, IDX[n], C.ax(ax_, ang * k))
        ang_total += ang
    return ang_total


def free_hand_off(R, P, sd, max_up=0.08, ok_mm=1.5):
    """lift a resting hand (its wrist straight up, its turn kept) until its skin sinks no more than ok_mm into the
    rest of the body"""
    d, _ = C.skin_depths(R, P)
    worst = max(d[sd + '_hand'], d[sd + '_arm'])
    if worst <= ok_mm:
        return 0.0
    ih = IDX[sd + '_Hand']
    w0 = P[ih].copy(); Rh = R[ih].copy()
    R0, P0 = R.copy(), P.copy()
    lo, hi = 0.0, max_up
    for _ in range(7):
        mid = 0.5 * (lo + hi)
        R[:], P[:] = R0, P0
        C.arm(R, P, sd, w0 + np.array([0, 0, mid]), Rh=Rh)
        d, _ = C.skin_depths(R, P)
        if max(d[sd + '_hand'], d[sd + '_arm']) <= ok_mm:
            hi = mid
        else:
            lo = mid
    R[:], P[:] = R0, P0
    C.arm(R, P, sd, w0 + np.array([0, 0, hi]), Rh=Rh)
    return hi


# ------------------------------------------------------------------ the grip on the bead (a ball r 4 cm)
FITS = os.path.join(RUN, 'probe', 'fits')


def bead_grip(r=0.04, tau=45, yaw=0.0):
    rec = pickle.load(open(os.path.join(FITS, 'L_%.3f_%d.pkl' % (r, tau)), 'rb'))
    along = np.array([0, -np.cos(np.radians(tau)), -np.sin(np.radians(tau))])
    back = np.array([0, -np.sin(np.radians(tau)), np.cos(np.radians(tau))])
    Rg = C.ax(Z, yaw) @ C.hand_R('L', along, back)
    return rec, Rg


def save(name, Rs, Ps, props, log, folder=OUT):
    os.makedirs(folder, exist_ok=True)
    d = dict(names=np.array(M.NAMES), parents=np.array(M.PARENT), R=Rs.astype(np.float32), P=Ps.astype(np.float32),
             T=K.tails(Rs, Ps).astype(np.float32))
    for k, (pp, rr) in props.items():
        d['prop_' + k + '__p'] = np.asarray(pp, np.float32); d['prop_' + k + '__R'] = np.asarray(rr, np.float32)
    np.savez_compressed(os.path.join(folder, name + '.npz'), **d)
    json.dump(log, open(os.path.join(folder, name + '.json'), 'w'), indent=1,
              default=lambda o: o.tolist() if hasattr(o, 'tolist') else str(o))


def measure(name, Rs, Ps, props, solids, planted_spans, every=1):
    """the rig's measures (skin in skin, soles, props' insides, turns per frame) plus slides and prop jumps"""
    F = len(Rs)
    cl = C.Clip(name, F)
    for f in range(F):
        cl.put(f, Rs[f], Ps[f])
    m = cl.measure(every=every, planted=('L', 'R'), solids=solids)
    slide = {}
    for sd in 'LR':
        ib = IDX[sd + '_ToeBase']
        s = 0.0
        for a, b in planted_spans[sd]:
            bp = Ps[a:b + 1, ib, :2]
            s = max(s, float(np.linalg.norm(bp - bp[0], axis=1).max()))
        slide[sd] = round(1000 * s, 2)
    m['ball_slide_mm'] = slide
    for k, (pp, rr) in props.items():
        m['prop_%s_max_move_mm_per_frame' % k] = round(1000 * float(np.linalg.norm(np.diff(pp, axis=0), axis=1).max()), 2)
    m['fold_max'] = {limb: round(max(C.fold(Ps[f], limb) for f in range(F)), 1) for limb in ('L_leg', 'R_leg', 'L_arm', 'R_arm')}
    return m


# ------------------------------------------------------------------ the moves
def pickup_ground(put_down=False):
    """kneel (survival-stand-to-kneel, a grown-up's, retimed for a child), take the bead from the ground with the
    left hand, rise (a grown-up rising from the same kneel: pitch-tent01), bead held at the stomach"""
    log = {'move': 'put-down' if put_down else 'pickup-ground'}
    t0 = time.time()
    kd = load('kneel-down')          # 155 frames
    tr = load('tent-rise')           # 74 frames
    Rk, Pk = kd.world(); Rt, Pt = tr.world()
    # the rise joined on the kneel's bottom: feet and kneeling knee matched on the ground
    fk_, ft_ = 120, 12
    A = [Pt[ft_, IDX['R_ToeBase']], Pt[ft_, IDX['L_ToeBase']], knee_low(Rt[ft_], Pt[ft_], 'L')[1]]
    B = [Pk[fk_, IDX['R_ToeBase']], Pk[fk_, IDX['L_ToeBase']], knee_low(Rk[fk_], Pk[fk_], 'L')[1]]
    yaw, sh, res = fit2d(A, B)
    log['join_fit'] = {'yaw_deg': round(yaw, 1), 'shift_mm': np.round(1000 * sh, 1).tolist(), 'residual_mm': np.round(1000 * res, 1).tolist()}
    tr2 = place(tr, yaw, sh)
    # timing: the kneel faster than the grown-up's (a child, and his smaller size), the rise a little faster
    a, nk = retime(kd.cut(0, 113), [(0, 0), (14, 8), (40, 52), (58, 96), (66, 112)])
    b, nr = retime(tr2.cut(14, 74), [(0, 0), (12, 12), (40, 42), (52, 59)])
    mo = join(a, b, 8)
    Rs, Ps = mo.world()
    F = len(Rs)
    log['frames'] = F
    # face the start: hip facing at frame 0 turned to -Y about the start hip
    y0 = yaw_of(Rs[0])
    mo = place(mo, -y0, pivot=Ps[0, HIP])
    Rs, Ps = mo.world()
    # feet
    spans = {sd: contacts(Ps, sd) for sd in 'LR'}
    log['foot_spans'] = spans
    plant(Rs, Ps, spans, log=log)
    # knee on the ground
    wk, klow = knee_down(Rs, Ps, 'L', spans, log=log)
    spans = {sd: contacts(Ps, sd, lift=0.01) for sd in 'LR'}
    log['foot_spans_after'] = spans
    log['t_feet_s'] = round(time.time() - t0, 1)
    print('feet and knee', json.dumps(log, default=str), flush=True)
    return Rs, Ps, log, spans, wk


def main():
    moves = sys.argv[1:]
    for mv in moves:
        if mv == 'pickup-ground':
            Rs, Ps, log, spans, wk = pickup_ground()
            save('pickup-ground', Rs, Ps, {}, log)


if __name__ == '__main__':
    main()
