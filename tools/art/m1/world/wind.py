#!/usr/bin/env python3
"""The M1 piece's shared gust curve: art/3d/m1/world/wind.json, delivered as kit/assets/wind.json.

The kit (kit/m1-roost.yaml, sky.wind, BOC-46) asks for "a strength from 0 to 1, ten samples a second, looping
every 60 seconds, with lulls about 0.3 and gusts peaking between 0.7 and 1.0 every 6 to 12 seconds". This script
makes exactly that, the same every run (no randomness: the gust times and peaks are written out below), and
checks it before writing. The wind's direction is anchor.wind's -Z (tools/art/m1/world/layout.py, WIND_TRAVEL).

Run from aetherwild/:  /opt/homebrew/bin/python3 -I tools/art/m1/world/wind.py
"""
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
OUT = os.path.join(REPO, 'art', '3d', 'm1', 'world', 'wind.json')

RATE_HZ = 10
LOOP_S = 60.0
SAMPLES = int(RATE_HZ * LOOP_S)          # 600; sample i is at i / RATE_HZ seconds
LULL = 0.3
# Gusts: where each peaks (seconds into the loop) and how strong. The gaps between peaks, the last one wrapping
# round to the first, are 7.2, 9.6, 6.4, 11.1, 8.0, 10.3 and 7.4 s: all between 6 and 12, adding up to 60.
GUSTS = [(4.0, 0.82), (11.2, 0.95), (20.8, 0.74), (27.2, 1.0), (38.3, 0.78), (46.3, 0.88), (56.6, 0.71)]
RISE_S = 1.2                             # a gust builds over about 1.2 s (to 1/e of its height)...
FALL_S = 2.0                             # ...and dies away more slowly, over about 2 s
# The lull drifts a little so it isn't flat: two slow waves that both repeat exactly over the loop.
DRIFT = [(0.025, 2, 0.0), (0.015, 5, 1.3)]  # (height, waves per loop, phase in radians)
DIRECTION = (-0.8, 0.0, -0.6)            # anchor.wind's -Z in the ground's frame (layout.py, WIND_TRAVEL)


def lull_at(t):
    return LULL + sum(h * math.sin(2 * math.pi * n * t / LOOP_S + ph) for h, n, ph in DRIFT)


def strength_at(t):
    base = lull_at(t)
    best = base
    for centre, peak in GUSTS:
        dt = (t - centre + LOOP_S / 2) % LOOP_S - LOOP_S / 2   # the nearest way round the loop
        width = RISE_S if dt < 0 else FALL_S
        best = max(best, base + (peak - base) * math.exp(-(dt / width) ** 2))
    return min(1.0, max(0.0, best))


def main():
    values = [round(strength_at(i / RATE_HZ), 3) for i in range(SAMPLES)]
    # Checks: what the kit asks, measured on the samples themselves.
    problems = []
    if len(values) != SAMPLES:
        problems.append(f'{len(values)} samples, not {SAMPLES}')
    if not all(0.0 <= v <= 1.0 for v in values):
        problems.append('a sample outside 0 to 1')
    gaps = [(GUSTS[(k + 1) % len(GUSTS)][0] - c) % LOOP_S for k, (c, _) in enumerate(GUSTS)]
    if not all(6.0 <= g <= 12.0 for g in gaps) or abs(sum(gaps) - LOOP_S) > 1e-9:
        problems.append(f'gust gaps {gaps}')
    for c, p in GUSTS:
        got = values[round(c * RATE_HZ) % SAMPLES]
        if not (0.7 <= got <= 1.0) or abs(got - p) > 0.0015:
            problems.append(f'gust at {c} s peaks at {got}, not {p}')
    peaks = [i for i in range(SAMPLES) if values[i] > values[i - 1] and values[i] >= values[(i + 1) % SAMPLES] and values[i] > 0.6]
    if len(peaks) != len(GUSTS):
        problems.append(f'{len(peaks)} gust peaks in the samples, not {len(GUSTS)}')
    # each lull: the lowest sample between one gust's peak and the next
    lulls = []
    for k, (c, _) in enumerate(GUSTS):
        a = round(c * RATE_HZ)
        b = round(GUSTS[(k + 1) % len(GUSTS)][0] * RATE_HZ) + (SAMPLES if k == len(GUSTS) - 1 else 0)
        lulls.append(min(values[i % SAMPLES] for i in range(a, b + 1)))
    if not all(0.25 <= v <= 0.35 for v in lulls):
        problems.append(f'the lulls between gusts are {lulls}, not about 0.3')
    seam = abs(values[0] - values[-1])
    step = max(abs(values[i] - values[i - 1]) for i in range(1, SAMPLES))
    if seam > step:
        problems.append(f'the loop seam jumps {seam}, more than any step inside it ({step})')
    if problems:
        sys.exit('wind.py: ' + '; '.join(problems))
    doc = {
        'format': 'aetherwild-wind/1',
        'what': "The M1 piece's one shared gust curve (kit/m1-roost.yaml, sky.wind, BOC-46): the wind's strength from 0 to 1 at the player, ten samples a second, looping every 60 seconds.",
        'how_to_read': "Sample i is the strength at i / sample_rate_hz seconds after the curve's time 0 (the start control, or the last setup: test_hook.setups). Between two samples, interpolate linearly; after the last sample the curve goes on from the first, so the strength at t seconds is the curve's at t modulo loop_seconds.",
        'direction': {
            'what': "where the wind blows to, as a unit vector in the ground's frame: anchor.wind's -Z (kit sky.wind; haven-ground.glb's node anchor.wind). It doesn't change over the loop.",
            'vector': list(DIRECTION),
        },
        'sample_rate_hz': RATE_HZ,
        'loop_seconds': LOOP_S,
        'lull': LULL,
        'gusts': [{'peak_at_s': c, 'peak': p} for c, p in GUSTS],
        'gust_shape': {'rise_s': RISE_S, 'fall_s': FALL_S, 'what': 'each gust rises and falls as a bell curve, exp(-(dt / rise_s)^2) before its peak and exp(-(dt / fall_s)^2) after it, over the drifting lull; where two overlap the stronger counts'},
        'made_by': 'tools/art/m1/world/wind.py',
        'samples': values,
    }
    text = json.dumps(doc, indent=1)
    # keep the 600 samples on a few lines, 20 to a line, so the file stays readable
    head, _ = text.split('"samples": [', 1)
    rows = [', '.join(f'{v:.3f}' for v in values[i:i + 20]) for i in range(0, SAMPLES, 20)]
    text = head + '"samples": [\n  ' + ',\n  '.join(rows) + '\n ]\n}\n'
    json.loads(text)
    with open(OUT, 'w') as f:
        f.write(text)
    print(f'wrote {os.path.relpath(OUT, REPO)}: {SAMPLES} samples, gusts {[c for c, _ in GUSTS]} s, '
          f'peaks {[p for _, p in GUSTS]}, lulls {lulls}, min {min(values)}, max {max(values)}, seam {seam:.3f}')


if __name__ == '__main__':
    main()
