"""sticks.py NPZ OUT.png [--every K] [--from A] [--to B] [--cols C]
Draw a source clip (or a carried-over boy clip) as stick figures, side view (facing right) and front view, one cell
per sampled frame, with the frame number in the corner, to pick the stretch of real motion each move starts from.
numpy only (its own line drawing, digit font and PNG writer). Left limbs blue, right red, trunk and head black."""
import sys, zlib, struct
import numpy as np

def canon(n):
    n = str(n)
    if n.startswith('CC_Base_'): n = n[8:]
    mot = {'Hips': 'Hip', 'Spine': 'Waist', 'Spine1': 'Spine01', 'Spine2': 'Spine02', 'Neck': 'NeckTwist01', 'Head': 'Head'}
    if n in mot: return mot[n]
    for side, s in (('Left', 'L_'), ('Right', 'R_')):
        if n.startswith(side):
            rest = n[len(side):]
            m = {'Shoulder': 'Clavicle', 'Arm': 'Upperarm', 'ForeArm': 'Forearm', 'Hand': 'Hand', 'HandMiddle1': 'Mid1',
                 'HandIndex1': 'Index1', 'HandPinky1': 'Pinky1', 'HandThumb1': 'Thumb1', 'UpLeg': 'Thigh', 'Leg': 'Calf',
                 'Foot': 'Foot', 'ToeBase': 'ToeBase'}
            if rest in m: return s + m[rest]
    return n

CHAINS = [('k', ['Hip', 'Waist', 'Spine01', 'Spine02', 'NeckTwist01', 'Head', 'Head*'])]
for s, c in (('L_', 'b'), ('R_', 'r')):
    CHAINS += [(c, ['Spine02', s + 'Clavicle', s + 'Upperarm', s + 'Forearm', s + 'Hand', s + 'Mid1']),
               (c, ['Hip', s + 'Thigh', s + 'Calf', s + 'Foot', s + 'ToeBase', s + 'ToeBase*'])]
COL = {'k': (20, 20, 20), 'b': (30, 90, 220), 'r': (220, 50, 40), 'g': (120, 120, 120)}
FONT = {'0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
        '5': '111100111001111', '6': '111100111101111', '7': '111001001001001', '8': '111101111101111', '9': '111101111001111'}

def line(img, a, b, col, w=1.6):
    h, wd, _ = img.shape
    x0, x1 = int(max(0, min(a[0], b[0]) - 3)), int(min(wd - 1, max(a[0], b[0]) + 3))
    y0, y1 = int(max(0, min(a[1], b[1]) - 3)), int(min(h - 1, max(a[1], b[1]) + 3))
    if x1 < x0 or y1 < y0: return
    ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1].astype(float)
    ab = np.array(b, float) - np.array(a, float); L2 = max(ab @ ab, 1e-9)
    t = np.clip(((xs - a[0]) * ab[0] + (ys - a[1]) * ab[1]) / L2, 0, 1)
    d = np.hypot(xs - (a[0] + t * ab[0]), ys - (a[1] + t * ab[1]))
    al = np.clip(w - d, 0, 1)[..., None]
    reg = img[y0:y1 + 1, x0:x1 + 1].astype(float)
    img[y0:y1 + 1, x0:x1 + 1] = (reg * (1 - al) + np.array(col, float) * al).astype(np.uint8)

def text(img, x, y, s, sc=2, col=(0, 0, 0)):
    for ch in s:
        g = FONT.get(ch)
        if g:
            for k, bit in enumerate(g):
                if bit == '1':
                    r, c = divmod(k, 3)
                    img[y + r * sc:y + r * sc + sc, x + c * sc:x + c * sc + sc] = col
        x += 4 * sc

def png(path, img):
    h, w, _ = img.shape
    raw = b''.join(b'\x00' + img[r].tobytes() for r in range(h))
    def chunk(t, d): return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) +
                           chunk(b'IDAT', zlib.compress(raw, 6)) + chunk(b'IEND', b''))

def main():
    a = sys.argv[1:]
    src, out = a[0], a[1]
    opt = lambda k, d: type(d)(a[a.index(k) + 1]) if k in a else d
    d = np.load(src)
    names = [canon(n) for n in d['names']]
    P = d['P']; T = d['T'] if 'T' in d else None
    F = P.shape[0]
    f0, f1 = opt('--from', 0), opt('--to', F - 1)
    every = opt('--every', max(1, int(np.ceil((f1 - f0 + 1) / 96))))
    cols = opt('--cols', 8)
    frames = list(range(f0, f1 + 1, every))
    idx = {n: i for i, n in enumerate(names)}
    def pt(f, n):
        if n.endswith('*'):
            i = idx.get(n[:-1]);
            if i is None or T is None: return None
            return T[f, i]
        i = idx.get(n)
        return None if i is None else P[f, i]
    hip = idx['Hip']
    zmax = max(float(P[:, :, 2].max()) + 0.15, 0.6)
    cw, ch = 150, 230
    scale = (ch - 30) / zmax
    rows = int(np.ceil(len(frames) / cols))
    img = np.full((rows * ch, cols * cw * 2, 3), 250, np.uint8)
    for k, f in enumerate(frames):
        r, c = divmod(k, cols)
        ox, oy = c * cw * 2, r * ch
        img[oy:oy + ch, ox:ox + 1] = 160; img[oy:oy + 1, ox:ox + cw * 2] = 160
        hx, hy = P[f, hip, 0], P[f, hip, 1]
        gy = oy + ch - 12
        for v in range(2):
            px0 = ox + v * cw + cw / 2
            line(img, (ox + v * cw + 6, gy), (ox + v * cw + cw - 6, gy), COL['g'], 0.8)
            def proj(p):
                u = -(p[1] - hy) if v == 0 else (p[0] - hx)
                return (px0 + u * scale, gy - p[2] * scale)
            for cname, chain in CHAINS:
                pts = [pt(f, n) for n in chain]
                for p, q in zip(pts[:-1], pts[1:]):
                    if p is not None and q is not None:
                        line(img, proj(p), proj(q), COL[cname])
        text(img, ox + 4, oy + 4, str(f))
    png(out, img)
    print('sheet', out, 'frames', frames[0], '..', frames[-1], 'every', every, 'cells', len(frames))

main()
