"""rigmath.py: small rotation helpers on numpy (3x3 matrices, quaternions as (w, x, y, z)) for the clip steps."""
import numpy as np


def unit(v):
    v = np.asarray(v, float)
    return v / np.linalg.norm(v)


def q_from_m(m):
    m = np.asarray(m, float)
    t = m[0, 0] + m[1, 1] + m[2, 2]
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        w = 0.25 * s; x = (m[2, 1] - m[1, 2]) / s; y = (m[0, 2] - m[2, 0]) / s; z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        w = (m[2, 1] - m[1, 2]) / s; x = 0.25 * s; y = (m[0, 1] + m[1, 0]) / s; z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        w = (m[0, 2] - m[2, 0]) / s; x = (m[0, 1] + m[1, 0]) / s; y = 0.25 * s; z = (m[1, 2] + m[2, 1]) / s
    else:
        s = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        w = (m[1, 0] - m[0, 1]) / s; x = (m[0, 2] + m[2, 0]) / s; y = (m[1, 2] + m[2, 1]) / s; z = 0.25 * s
    q = np.array([w, x, y, z])
    return q / np.linalg.norm(q)


def m_from_q(q):
    w, x, y, z = q / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                     [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                     [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])


def axis_angle(axis, ang):
    a = unit(axis)
    c, s = np.cos(ang), np.sin(ang)
    K = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + s * K + (1 - c) * (K @ K)


def m_log(R):
    """rotation matrix -> rotation vector"""
    q = q_from_m(R)
    w = np.clip(q[0], -1, 1)
    ang = 2 * np.arccos(abs(w))
    v = q[1:] * (1 if w >= 0 else -1)
    n = np.linalg.norm(v)
    if n < 1e-12:
        return np.zeros(3)
    return v / n * ang


def m_exp(v):
    a = np.linalg.norm(v)
    if a < 1e-12:
        return np.eye(3)
    return axis_angle(v / a, a)


def slerp_m(A, B, t):
    """rotation A -> B, fraction t (world-space: A x exp(t log(A^-1 B)))"""
    return A @ m_exp(t * m_log(A.T @ B))


def angle_between(R1, R2):
    return np.degrees(np.linalg.norm(m_log(R1.T @ R2)))


def swing_twist(R, axis):
    """split rotation R (3x3) into swing and twist about unit axis (both 3x3): R = swing @ twist; returns the twist
    angle in radians too."""
    q = q_from_m(R)
    a = unit(axis)
    p = np.dot(q[1:], a) * a
    tw = np.array([q[0], p[0], p[1], p[2]])
    n = np.linalg.norm(tw)
    if n < 1e-12:
        tw = np.array([1.0, 0, 0, 0])
    else:
        tw = tw / n
    ang = 2 * np.arctan2(np.dot(tw[1:], a), tw[0])
    if ang > np.pi:
        ang -= 2 * np.pi
    if ang < -np.pi:
        ang += 2 * np.pi
    T = m_from_q(tw)
    return R @ T.T, T, ang


def two_bone_ik(root, mid, end, target, pole_dir, l1=None, l2=None, soft=0.999, max_bend=150.0):
    """positions: returns new mid and end for a chain root->mid->end reaching target, the bend in the plane of
    root, target and pole_dir (the side the middle joint goes). Lengths kept. The middle joint never folds past
    max_bend degrees (a knee or elbow stops against the limb: a closer target is reached as far as that allows)."""
    root, mid, end, target = map(lambda v: np.asarray(v, float), (root, mid, end, target))
    l1 = np.linalg.norm(mid - root) if l1 is None else l1
    l2 = np.linalg.norm(end - mid) if l2 is None else l2
    d = target - root
    L = np.linalg.norm(d)
    L = min(L, (l1 + l2) * soft)
    inner = np.radians(180.0 - max_bend)
    L = max(L, np.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * np.cos(inner)), abs(l1 - l2) * 1.001 + 1e-6)
    dn = unit(d)
    # angle at root
    cos_a = (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L)
    a = np.arccos(np.clip(cos_a, -1, 1))
    pd = np.asarray(pole_dir, float)
    pd = pd - np.dot(pd, dn) * dn
    if np.linalg.norm(pd) < 1e-9:
        pd = np.cross(dn, [0, 0, 1.0])
    pd = unit(pd)
    new_mid = root + dn * (l1 * np.cos(a)) + pd * (l1 * np.sin(a))
    new_end = root + dn * L
    return new_mid, new_end


def rot_to(a, b):
    """smallest rotation taking direction a to direction b"""
    a, b = unit(a), unit(b)
    v = np.cross(a, b)
    c = np.dot(a, b)
    if np.linalg.norm(v) < 1e-12:
        if c > 0:
            return np.eye(3)
        p = np.cross(a, [1, 0, 0])
        if np.linalg.norm(p) < 1e-6:
            p = np.cross(a, [0, 1, 0])
        return axis_angle(p, np.pi)
    return axis_angle(v, np.arctan2(np.linalg.norm(v), c))
