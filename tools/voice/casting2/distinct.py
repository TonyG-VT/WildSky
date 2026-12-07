"""distinct.py: are these voices really different people?

It measures each voice's pitch, resonances (formants) and timbre (12 MFCCs) over the same lines, then:
  1. the timbre distance between every pair (symmetric divergence between per-voice Gaussians of the MFCCs;
     bigger = more different), and
  2. a voice-matching test: for each line, train on every voice's other lines and guess whose voice the held-out
     line is.
PASS needs every pair at or above --min and the matching test right on every line.

Run it with a Python that has numpy and scipy (Homebrew's python3 has neither):
  ~/.local/opt/coacd-1.0.14/bin/python -I distinct.py --dir TAKES --lines L1,L2,L3 VOICE [VOICE ...]
      [--pattern '{voice}.{line}.{take}.wav'] [--take t1] [--min 2.5]
      [--base DIR:VOICE,VOICE,...] [--base-pattern PATTERN] [--json OUT.json]
Each VOICE names one take per line in --dir, found with --pattern ({voice}, {line} and {take} are filled in).
--base names real, different people (for example library voices) who said the same lines with the same model and
settings; it prints their closest pair and matching score, the floor your cast is measured against.
Exit 0 PASS, 1 FAIL, 2 missing files or bad arguments.

Calibration (read before trusting the bar): the default 2.5 comes from ONE baseline, nine ElevenLabs library
women on eleven_v4 (stability 0.5, similarity 0.75) saying the same three short lines. Their closest pair measured
2.55 and the matching test told them apart 27 of 27; two takes of one voice measured 0.17 to 0.31; six designed
voices the user heard as "all the same voice" measured 0.37 to 1.71 (matching 14 of 18). It has not been tried on
other lines, men, children, other models or other languages: record a baseline for your own cast and lines.
Passing it is necessary, not enough: a blind listener still heard some pairs at 2.5 or more as one person
(see pair_judge.py).

From ~/ai-runs/riverheart/wed/granny-voice-b/tools/distinct.py (the Riverheart lead, 2026-11-26), made general
(lines, file pattern and baseline as arguments, no built-in baseline) for the voices-and-sounds skill, 2026-11-26.
"""
import argparse
import itertools
import json
import os
import subprocess
import sys

import numpy as np
from scipy.fft import dct
from scipy.linalg import solve_toeplitz

SR = 16000
FF = '/opt/homebrew/bin/ffmpeg' if os.path.exists('/opt/homebrew/bin/ffmpeg') else 'ffmpeg'


def load(p):
    raw = subprocess.run([FF, '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def frames(x, n, h):
    if len(x) < n:
        return np.zeros((0, n))
    k = 1 + (len(x) - n) // h
    return x[np.arange(n)[None, :] + h * np.arange(k)[:, None]]


def pitch_track(x):
    """Autocorrelation pitch, 70-500 Hz, 40 ms frames every 10 ms; NaN where unvoiced or quiet."""
    n, h = 640, 160
    F = frames(x, n, h)
    F = F - F.mean(axis=1, keepdims=True)
    rms = np.sqrt((F ** 2).mean(axis=1))
    thr = np.percentile(rms, 95) * 0.1 if len(rms) else 0
    lo, hi = SR // 500, SR // 70
    f0 = np.full(len(F), np.nan)
    for i, f in enumerate(F):
        if rms[i] < thr:
            continue
        sp = np.fft.rfft(f, 2 * n)
        ac = np.fft.irfft(np.abs(sp) ** 2)[:n]
        c = np.cumsum(f ** 2)
        lags = np.arange(lo, hi + 1)
        e0 = c[n - 1 - lags]
        et = c[n - 1] - c[lags - 1]
        r = ac[lags] / np.sqrt(np.maximum(e0 * et, 1e-12))
        if r.max() < 0.5:
            continue
        # local maxima within 90% of the best, take the shortest lag (avoids octave-low errors)
        best = r.max()
        cand = [j for j in range(1, len(r) - 1) if r[j] >= r[j - 1] and r[j] >= r[j + 1] and r[j] >= 0.9 * best]
        j = cand[0] if cand else int(np.argmax(r))
        if 0 < j < len(r) - 1:
            a, b, cc = r[j - 1], r[j], r[j + 1]
            off = 0.5 * (a - cc) / (a - 2 * b + cc) if (a - 2 * b + cc) != 0 else 0
        else:
            off = 0
        f0[i] = SR / (lags[j] + off)
    return f0


def formants(x, f0):
    """First three formants (LPC order 18) in 25 ms frames at the pitch track's hop, voiced frames only."""
    xe = np.append(x[0], x[1:] - 0.97 * x[:-1])
    n, h = 400, 160
    F = frames(xe, n, h)[: len(f0)] * np.hamming(n)
    out = []
    for i, f in enumerate(F):
        if i >= len(f0) or np.isnan(f0[i]):
            continue
        r = np.correlate(f, f, 'full')[n - 1: n + 18]
        if r[0] <= 0:
            continue
        try:
            a = solve_toeplitz(r[:18], -r[1:19])
        except Exception:
            continue
        rts = np.roots(np.concatenate([[1.0], a]))
        rts = rts[np.imag(rts) > 0]
        fr = np.angle(rts) * SR / (2 * np.pi)
        bw = -0.5 * SR / np.pi * np.log(np.abs(rts))
        ok = np.sort(fr[(fr > 150) & (bw < 400)])
        if len(ok) >= 3:
            out.append(ok[:3])
    return np.array(out)


def mel_fb(nf, nfft, sr, lo, hi):
    m = lambda f: 2595 * np.log10(1 + f / 700)
    im = lambda m_: 700 * (10 ** (m_ / 2595) - 1)
    pts = im(np.linspace(m(lo), m(hi), nf + 2))
    bins = np.floor((nfft + 1) * pts / sr).astype(int)
    fb = np.zeros((nf, nfft // 2 + 1))
    for k in range(1, nf + 1):
        l, c, r = bins[k - 1], bins[k], bins[k + 1]
        for j in range(l, c):
            fb[k - 1, j] = (j - l) / max(c - l, 1)
        for j in range(c, r):
            fb[k - 1, j] = (r - j) / max(r - c, 1)
    return fb


FB = mel_fb(40, 512, SR, 60, 7600)


def mfcc(x):
    """12 MFCCs (40 mel bands, 60-7600 Hz) of the frames within 20 dB of the loud ones."""
    xe = np.append(x[0], x[1:] - 0.97 * x[:-1])
    F = frames(xe, 400, 160) * np.hamming(400)
    P = np.abs(np.fft.rfft(F, 512)) ** 2
    E = np.log(P @ FB.T + 1e-10)
    C = dct(E, type=2, norm='ortho', axis=1)[:, 1:13]
    rms = np.sqrt((F ** 2).mean(axis=1))
    return C[rms > np.percentile(rms, 95) * 0.1]


CACHE = {}


def feats(p):
    if p not in CACHE:
        x = load(p)
        f0 = pitch_track(x)
        CACHE[p] = {'f0': f0[~np.isnan(f0)], 'fm': formants(x, f0), 'mf': mfcc(x), 'dur': len(x) / SR}
    return CACHE[p]


def summary(files):
    f0 = np.concatenate([feats(f)['f0'] for f in files])
    fms = [feats(f)['fm'] for f in files if len(feats(f)['fm'])]
    fm = np.concatenate(fms) if fms else np.full((1, 3), np.nan)
    pc = lambda q: float(np.percentile(f0, q)) if len(f0) else float('nan')
    return {'f0_med': pc(50), 'f0_p10': pc(10), 'f0_p90': pc(90),
            'F1': float(np.median(fm[:, 0])), 'F2': float(np.median(fm[:, 1])), 'F3': float(np.median(fm[:, 2]))}


def gauss(frames_):
    m = frames_.mean(axis=0)
    S = np.cov(frames_.T) + 1e-3 * np.eye(frames_.shape[1])
    return m, S


def loglik(X, m, S):
    d = X - m
    Si = np.linalg.inv(S)
    _, logdet = np.linalg.slogdet(S)
    return float(np.mean(-0.5 * (np.einsum('ij,jk,ik->i', d, Si, d) + logdet + len(m) * np.log(2 * np.pi))))


def ident(voices, lines):
    """voices: {name: {line: file}}. For each line: train on the other lines, test that one. Returns hits, trials, mix-ups."""
    names = list(voices)
    hits, trials, conf = 0, 0, []
    for held in lines:
        models = {}
        for u in names:
            X = np.concatenate([feats(voices[u][l])['mf'] for l in lines if l != held])
            models[u] = gauss(X)
        for v in names:
            Xt = feats(voices[v][held])['mf']
            sc = {u: loglik(Xt, *models[u]) for u in names}
            guess = max(sc, key=sc.get)
            trials += 1
            hits += guess == v
            if guess != v:
                conf.append(f'{v}/{held}->{guess}')
    return hits, trials, conf


def skl(a, b):
    (m1, S1), (m2, S2) = a, b
    i1, i2 = np.linalg.inv(S1), np.linalg.inv(S2)
    d = m1 - m2
    k = len(m1)
    return 0.25 * (np.trace(i1 @ S2) + np.trace(i2 @ S1) - 2 * k + d @ (i1 + i2) @ d)


def voiceset(d, voice, lines, take, pattern):
    return {l: os.path.join(d, pattern.format(voice=voice, line=l, take=take)) for l in lines}


def pairs(sets):
    g = {n: gauss(np.concatenate([feats(f)['mf'] for f in vs.values()])) for n, vs in sets.items()}
    return {(a, b): float(skl(g[a], g[b])) for a, b in itertools.combinations(sets, 2)}


def main():
    ap = argparse.ArgumentParser(description='Are these voices different people? (see the header of this file)')
    ap.add_argument('voices', nargs='+', help='voice names, as used in --pattern')
    ap.add_argument('--dir', required=True, help='folder with the takes')
    ap.add_argument('--lines', required=True, help='comma-separated line names, as used in --pattern (2 or more)')
    ap.add_argument('--pattern', default='{voice}.{line}.{take}.wav')
    ap.add_argument('--take', default='t1')
    ap.add_argument('--min', type=float, default=2.5, help='smallest pair distance that passes (default 2.5)')
    ap.add_argument('--base', help='DIR:VOICE,VOICE,... real, different people saying the same lines')
    ap.add_argument('--base-pattern', help='file pattern in the baseline folder (default: --pattern)')
    ap.add_argument('--json', help='also write the results as JSON here')
    a = ap.parse_args()
    lines = [l for l in a.lines.split(',') if l]
    if len(lines) < 2:
        print('need 2 or more lines: the matching test holds one line out at a time', file=sys.stderr); sys.exit(2)
    if len(a.voices) < 2:
        print('need 2 or more voices', file=sys.stderr); sys.exit(2)
    cands = {v: voiceset(a.dir, v, lines, a.take, a.pattern) for v in a.voices}
    missing = [f for vs in cands.values() for f in vs.values() if not os.path.exists(f)]
    if missing:
        print('MISSING:', *missing, sep='\n  '); sys.exit(2)
    out = {'voices': {}, 'pairs': {}, 'min': a.min, 'lines': lines}
    print('PITCH AND RESONANCES (median Hz over the lines)')
    print(f"{'voice':28s} {'pitch':>6s} {'low':>5s} {'high':>5s} {'F1':>5s} {'F2':>5s} {'F3':>5s}")
    for s, vs in cands.items():
        m = summary(list(vs.values()))
        out['voices'][s] = m
        print(f"{s:28s} {m['f0_med']:6.0f} {m['f0_p10']:5.0f} {m['f0_p90']:5.0f} {m['F1']:5.0f} {m['F2']:5.0f} {m['F3']:5.0f}")
    print()
    pc = pairs(cands)
    print(f'TIMBRE DISTANCE, every pair (needs {a.min} or more; on the calibration baseline two takes of one voice measured 0.17 to 0.31)')
    close = []
    for (x, y), v in sorted(pc.items(), key=lambda kv: kv[1]):
        out['pairs'][f'{x}|{y}'] = round(v, 3)
        if v < a.min:
            close.append(f'{x} + {y} ({v:.2f})')
        print(f'  {x} + {y}: {v:.2f}' + ('' if v >= a.min else '   TOO CLOSE'))
    h, n, conf = ident(cands, lines)
    out['matching'] = {'right': h, 'of': n, 'mixedUp': conf}
    print(f'\nVOICE-MATCHING TEST: right {h}/{n}' + (f'; mixed up: {", ".join(conf)}' if conf else ''))
    if a.base:
        bd, bs = a.base.split(':', 1)
        bd = os.path.expanduser(bd)
        bp = a.base_pattern or a.pattern
        bsets = {s: voiceset(bd, s, lines, a.take, bp) for s in bs.split(',') if s}
        gone = [s for s, vs in bsets.items() if not all(os.path.exists(f) for f in vs.values())]
        for s in gone:
            print(f'baseline: {s} has missing takes, left out')
            del bsets[s]
        if len(bsets) >= 2:
            bv = np.array(list(pairs(bsets).values()))
            bh, bn, _ = ident(bsets, lines)
            out['baseline'] = {'voices': len(bsets), 'min': float(bv.min()), 'median': float(np.median(bv)), 'max': float(bv.max()), 'matching': [bh, bn]}
            print(f'BASELINE ({len(bsets)} real voices): distance min {bv.min():.2f}, median {np.median(bv):.2f}, max {bv.max():.2f}; matching {bh}/{bn}')
            if bv.min() < a.min:
                print(f'  note: the baseline\'s own closest pair is under --min {a.min}: your bar is stricter than real different people here')
    ok = not close and h == n
    out['pass'] = ok
    print('\n' + ('PASS: every pair is at least --min apart, and each voice is told apart on every line.'
                  if ok else 'FAIL: ' + '; '.join(([f'too close: {", ".join(close)}'] if close else []) + ([f'matching test {h}/{n}'] if h != n else []))))
    if a.json:
        json.dump(out, open(a.json, 'w'), indent=1)
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
