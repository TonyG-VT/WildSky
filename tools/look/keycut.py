#!/usr/bin/env python3
"""Cuts a figure out of a design picture whose background is one flat colour, keeping the figure's own pixels.

  keycut.py IN.png OUT.png [--crop X:Y:W:H] [--tol 3] [--pocket 40]

For sheets on a plain, shadowless background (the boy's passed design sheets are flat grey 220,220,220). Made on
2026-12-06 when macOS's subject lifting (tools/look/cutout.swift) failed on both the Neural Engine and the GPU. Python
on this Mac has no picture library, so ffmpeg reads and writes the pixels.

- The background is what a flood fill from the picture's edge reaches through pixels within --tol of the corner
  colour, plus any closed pocket of pure background colour of at least --pocket pixels (a gap between an arm and
  the body closed off by a strap).
- Every figure pixel more than 2 px from the background is kept exactly as drawn (alpha 255, same RGB).
- Only the 2 px edge band changes: each edge pixel's coverage is measured against the nearest inside colour
  (C = a*F + (1-a)*B, solved for a along F-B), and its colour has the background taken back out, so no grey fringe
  shows on another backdrop.
- --crop cuts one view out of a sheet first (ffmpeg's crop: width:height:x:y order is NOT used; give X:Y:W:H).
Prints the figure's box in the same JSON as cutout.swift: {"width", "height", "x", "y", "w", "h", "instances"},
plus "kept_exact" (the share of figure pixels left exactly as drawn), "pockets" (closed pockets removed) and
"specks_removed" (loose faint specks under 50 px, not joined to the figure). "instances" counts the pieces kept.
"""
import json
import subprocess
import sys
from collections import deque


def arg(name, default):
    if name in sys.argv:
        return sys.argv[sys.argv.index(name) + 1]
    return default


src, out = sys.argv[1], sys.argv[2]
tol = int(arg("--tol", 3))
pocket_min = int(arg("--pocket", 40))
crop = arg("--crop", None)

vf = []
if crop:
    x0, y0, cw, ch = (int(v) for v in crop.split(":"))
    vf = ["-vf", f"crop={cw}:{ch}:{x0}:{y0}"]
probe = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "csv=p=0", src], capture_output=True, text=True, check=True).stdout.strip().split(",")
W, H = (cw, ch) if crop else (int(probe[0]), int(probe[1]))
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", src, *vf, "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24",
                      "-"], capture_output=True, check=True).stdout
if len(raw) != W * H * 3:
    sys.exit(f"unexpected pixel data: {len(raw)} bytes for {W}x{H}")
N = W * H
R, G, B = raw[0::3], raw[1::3], raw[2::3]

corners = [0, W - 1, (H - 1) * W, (H - 1) * W + W - 1]
cs = sorted((R[i], G[i], B[i]) for i in corners)
bg = cs[1]  # one of the middle corners: robust to one odd corner
if max(max(abs(c[k] - bg[k]) for k in range(3)) for c in cs) > tol:
    print(f"warning: the corners differ by more than --tol {tol}: {cs}", file=sys.stderr)
br, bgc, bb = bg


def dist(i):
    return max(abs(R[i] - br), abs(G[i] - bgc), abs(B[i] - bb))


near = bytearray(1 if dist(i) <= tol else 0 for i in range(N))

# 1. flood fill the background from the picture's edge
back = bytearray(N)
q = deque()
for x in range(W):
    for i in (x, (H - 1) * W + x):
        if near[i] and not back[i]:
            back[i] = 1
            q.append(i)
for y in range(H):
    for i in (y * W, y * W + W - 1):
        if near[i] and not back[i]:
            back[i] = 1
            q.append(i)
while q:
    i = q.popleft()
    x, y = i % W, i // W
    for j in ((i - 1) if x > 0 else -1, (i + 1) if x < W - 1 else -1, (i - W) if y > 0 else -1, (i + W) if y < H - 1 else -1):
        if j >= 0 and near[j] and not back[j]:
            back[j] = 1
            q.append(j)

# 2. closed pockets of pure background colour (not reached from the edge)
pockets = []
seen = bytearray(N)
for s in range(N):
    if near[s] and not back[s] and not seen[s]:
        comp = [s]
        seen[s] = 1
        k = 0
        while k < len(comp):
            i = comp[k]
            k += 1
            x, y = i % W, i // W
            for j in ((i - 1) if x > 0 else -1, (i + 1) if x < W - 1 else -1, (i - W) if y > 0 else -1, (i + W) if y < H - 1 else -1):
                if j >= 0 and near[j] and not back[j] and not seen[j]:
                    seen[j] = 1
                    comp.append(j)
        if len(comp) >= pocket_min:
            xs = [i % W for i in comp]
            ys = [i // W for i in comp]
            pockets.append({"pixels": len(comp), "x": min(xs), "y": min(ys), "w": max(xs) - min(xs) + 1, "h": max(ys) - min(ys) + 1})
            for i in comp:
                back[i] = 1

# 2b. loose specks: figure pieces not joined to the largest piece, small and faint (noise in the background), go
lab = [0] * N
sizes = {}
nl = 0
for s in range(N):
    if back[s] or lab[s]:
        continue
    nl += 1
    lab[s] = nl
    comp = [s]
    k = 0
    while k < len(comp):
        i = comp[k]
        k += 1
        x, y = i % W, i // W
        for dy in (-1, 0, 1):
            yy = y + dy
            if 0 <= yy < H:
                for dx in (-1, 0, 1):
                    xx = x + dx
                    if 0 <= xx < W:
                        j = yy * W + xx
                        if not back[j] and not lab[j]:
                            lab[j] = nl
                            comp.append(j)
    sizes[nl] = (len(comp), max(dist(i) for i in comp), comp)
main = max(sizes, key=lambda k: sizes[k][0]) if sizes else 0
specks = kept_pieces = 0
for k, (n, mx, comp) in sizes.items():
    if k == main:
        continue
    if n < 50 and mx < 30:
        specks += 1
        for i in comp:
            back[i] = 1
    else:
        kept_pieces += 1
del lab, sizes

# 3. the edge band: figure pixels within 2 px (8-neighbour steps) of the background
band = bytearray(N)
frontier = [i for i in range(N) if back[i]]
cur = bytearray(back)
for step in range(2):
    nxt = []
    for i in frontier:
        x, y = i % W, i // W
        for dy in (-1, 0, 1):
            yy = y + dy
            if yy < 0 or yy >= H:
                continue
            for dx in (-1, 0, 1):
                xx = x + dx
                if 0 <= xx < W:
                    j = yy * W + xx
                    if not cur[j]:
                        cur[j] = 1
                        band[j] = 1
                        nxt.append(j)
    frontier = nxt

# 4. alpha and colour
outbuf = bytearray(N * 4)
exact = figure = 0
minx, miny, maxx, maxy = W, H, -1, -1
for i in range(N):
    o = i * 4
    if back[i]:
        continue  # fully see-through, RGB 0
    r, g, b = R[i], G[i], B[i]
    a = 1.0
    if band[i]:
        x, y = i % W, i // W
        # the nearest inside colour: mean of figure pixels outside the band in the 7x7 around this one
        sr = sg = sb = n = 0
        strongest, sd = -1, -1
        for yy in range(max(0, y - 3), min(H, y + 4)):
            for xx in range(max(0, x - 3), min(W, x + 4)):
                j = yy * W + xx
                if back[j]:
                    continue
                if not band[j]:
                    sr += R[j]; sg += G[j]; sb += B[j]; n += 1
                dj = dist(j)
                if dj > sd:
                    strongest, sd = j, dj
        if not n and strongest >= 0:
            # a thin detail (a hair tip, a lace) is all edge: measure against its strongest pixel nearby
            sr, sg, sb, n = R[strongest], G[strongest], B[strongest], 1
        if n:
            fr, fg, fb = sr / n, sg / n, sb / n
            vx, vy, vz = fr - br, fg - bgc, fb - bb
            den = vx * vx + vy * vy + vz * vz
            if den > 100:  # the inside colour differs from the background enough to measure coverage
                a = ((r - br) * vx + (g - bgc) * vy + (b - bb) * vz) / den
                a = min(1.0, max(0.0, a))
        if a < 1.0:
            if a <= 0.02:
                continue
            # take the background back out of the colour
            r = int(round(min(255, max(0, (r - (1 - a) * br) / a))))
            g = int(round(min(255, max(0, (g - (1 - a) * bgc) / a))))
            b = int(round(min(255, max(0, (b - (1 - a) * bb) / a))))
    A = int(round(a * 255))
    outbuf[o], outbuf[o + 1], outbuf[o + 2], outbuf[o + 3] = r, g, b, A
    figure += 1
    if A == 255 and (r, g, b) == (R[i], G[i], B[i]):
        exact += 1
    if A > 127:
        x, y = i % W, i // W
        minx, miny, maxx, maxy = min(minx, x), min(miny, y), max(maxx, x), max(maxy, y)

subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-i", "-",
                "-frames:v", "1", "-pix_fmt", "rgba", out], input=bytes(outbuf), check=True)
print(json.dumps({"width": W, "height": H, "x": minx, "y": miny, "w": maxx - minx + 1, "h": maxy - miny + 1,
                  "instances": 1 + kept_pieces, "background": list(bg), "kept_exact": round(exact / max(1, figure), 4),
                  "pockets": pockets, "specks_removed": specks}))
