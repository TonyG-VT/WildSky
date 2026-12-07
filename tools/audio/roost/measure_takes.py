"""Measure sound takes before anyone listens: length, peak, where the sound starts and ends, edges, noise floor
between events, how tonal it is, and where its energy sits. One JSON line per file, and a table.

  ~/.local/opt/coacd-1.0.14/bin/python -I measure_takes.py FILE_OR_DIR [...] [--json OUT.jsonl]

Columns: dur (s), peak (dBFS), onset (s: first 5 ms window within 40 dB of the peak), end (s: last such window),
edge0/edge1 (dB of the first/last 10 ms against the loudest 10 ms: -60 or lower is clean), floor (dB re peak: the
quietest 10% of 20 ms windows, the room between sounds), flat (spectral flatness of the loudest 100 ms, 0 tonal to 1
noisy), peakHz (the strongest frequency in the loudest 100 ms), bands (% energy: <150 Hz, 150-1k, 1-4k, 4k+),
stereo (dB difference between channels' RMS, and L-R correlation).
"""
import json
import os
import sys
import wave

import numpy as np


def read(path):
    with wave.open(path) as w:
        sr, ch, sw = w.getframerate(), w.getnchannels(), w.getsampwidth()
        raw = w.readframes(w.getnframes())
    if sw != 2:
        raise SystemExit(f'{path}: not 16-bit')
    x = np.frombuffer(raw, dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    return x, sr


def db(v):
    return 20 * np.log10(max(v, 1e-12))


def measure(path):
    x, sr = read(path)
    mono = x.mean(axis=1)
    n = len(mono)
    peak = np.abs(x).max()
    w5 = max(1, int(0.005 * sr))
    env5 = np.array([np.abs(mono[i:i + w5]).max() for i in range(0, n, w5)])
    loud = np.where(env5 >= peak * 10 ** (-40 / 20))[0]
    onset = loud[0] * w5 / sr if len(loud) else None
    end = (loud[-1] + 1) * w5 / sr if len(loud) else None
    w10 = int(0.01 * sr)
    rms10 = np.array([np.sqrt((mono[i:i + w10] ** 2).mean()) for i in range(0, n - w10 + 1, w10)])
    edge0 = db(np.abs(mono[:w10]).max() / max(peak, 1e-12))
    edge1 = db(np.abs(mono[-w10:]).max() / max(peak, 1e-12))
    w20 = int(0.02 * sr)
    rms20 = np.sort([np.sqrt((mono[i:i + w20] ** 2).mean()) for i in range(0, n - w20 + 1, w20)])
    floor = db(rms20[:max(1, len(rms20) // 10)].mean() / max(peak, 1e-12))
    w100 = int(0.1 * sr)
    if n > w100:
        e = np.convolve(mono ** 2, np.ones(w100), 'valid')
        a = int(e.argmax())
        seg = mono[a:a + w100] * np.hanning(w100)
    else:
        seg = mono * np.hanning(n)
    spec = np.abs(np.fft.rfft(seg)) ** 2 + 1e-20
    freqs = np.fft.rfftfreq(len(seg), 1 / sr)
    flat = float(np.exp(np.log(spec).mean()) / spec.mean())
    peak_hz = float(freqs[spec.argmax()])
    full = np.abs(np.fft.rfft(mono)) ** 2
    ff = np.fft.rfftfreq(n, 1 / sr)
    tot = full.sum() + 1e-20
    bands = [round(100 * full[(ff >= lo) & (ff < hi)].sum() / tot, 1) for lo, hi in ((0, 150), (150, 1000), (1000, 4000), (4000, sr / 2))]
    out = {'file': path, 'dur': round(n / sr, 3), 'peak': round(db(peak), 1), 'onset': onset, 'end': end,
           'edge0': round(edge0, 1), 'edge1': round(edge1, 1), 'floor': round(floor, 1), 'flat': round(flat, 3),
           'peakHz': round(peak_hz), 'bands': bands, 'ch': x.shape[1]}
    if x.shape[1] == 2:
        l, r = x[:, 0], x[:, 1]
        out['stereo_db'] = round(db(np.sqrt((l ** 2).mean())) - db(np.sqrt((r ** 2).mean())), 1)
        out['corr'] = round(float(np.corrcoef(l, r)[0, 1]) if l.std() > 0 and r.std() > 0 else 1.0, 3)
    return out


def main():
    args = sys.argv[1:]
    jpath = None
    if '--json' in args:
        jpath = args[args.index('--json') + 1]
        args = [a for i, a in enumerate(args) if a != '--json' and (i == 0 or args[i - 1] != '--json')]
    files = []
    for a in args:
        if os.path.isdir(a):
            for root, _, fs in os.walk(a):
                files += [os.path.join(root, f) for f in sorted(fs) if f.endswith('.wav')]
        else:
            files.append(a)
    rows = [measure(f) for f in sorted(files)]
    if jpath:
        with open(jpath, 'w') as fh:
            for r in rows:
                fh.write(json.dumps(r) + '\n')
    for r in rows:
        name = os.path.relpath(r['file'])
        print(f"{name[-42:]:42s} {r['dur']:5.2f}s pk{r['peak']:6.1f} on{(r['onset'] or 0):5.2f} end{(r['end'] or 0):5.2f} "
              f"e0{r['edge0']:6.1f} e1{r['edge1']:6.1f} fl{r['floor']:6.1f} flat{r['flat']:5.2f} {r['peakHz']:5d}Hz "
              f"{r['bands']} {('st' + str(r.get('stereo_db')) + ' c' + str(r.get('corr'))) if r['ch'] == 2 else 'mono'}")


if __name__ == '__main__':
    main()
