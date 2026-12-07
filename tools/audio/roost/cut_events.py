"""Cut single events (a footstep, a rock, a hop's landing, a chalk stroke) out of a take of several, the way the
voices-and-sounds skill cuts footsteps from short walks: each event starts 30 ms before its first sound and ends 60 ms
after it dies away (38 dB under its own peak, or back to the take's quiet), or 25 ms before the next event, with
raised-cosine edges. Mono (the two channels summed).

  ~/.local/opt/coacd-1.0.14/bin/python -I cut_events.py IN.wav OUT_DIR PREFIX [--gap 0.12] [--rise 14] [--max 0.6]
      [--min-peak -30] [--json OUT.json]

--gap: the shortest time between two events (s). --rise: an event starts where the 5 ms envelope rises this many dB above
its level 20 ms before. --max: the longest an event may be (s). --min-peak: events whose peak is this far under the
take's loudest are left out (dB). Prints one line per event and writes PREFIX-NN.wav.
"""
import json
import os
import sys
import wave

import numpy as np


def read(p):
    with wave.open(p) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    return x.mean(axis=1), sr


def write(p, x, sr):
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(p, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


def db(v):
    return 20 * np.log10(np.maximum(v, 1e-12))


def main():
    a = sys.argv[1:]
    src, out, prefix = a[0], a[1], a[2]
    opt = lambda k, d: float(a[a.index(k) + 1]) if k in a else d
    gap, rise, longest, min_peak = opt('--gap', 0.12), opt('--rise', 14.0), opt('--max', 0.6), opt('--min-peak', -30.0)
    jpath = a[a.index('--json') + 1] if '--json' in a else None
    x, sr = read(src)
    hop = int(0.005 * sr)
    env = np.array([np.abs(x[i:i + hop]).max() for i in range(0, len(x), hop)])
    edb = db(env)
    top = edb.max()
    quiet = np.percentile(edb, 10)
    onsets = []
    for i in range(4, len(edb)):
        if edb[i] - edb[i - 4] >= rise and edb[i] > top + min_peak:
            if not onsets or (i - onsets[-1]) * hop / sr >= gap:
                onsets.append(i)
    os.makedirs(out, exist_ok=True)
    rows = []
    for k, i in enumerate(onsets):
        start = max(0, i * hop - int(0.03 * sr))
        nxt = onsets[k + 1] * hop - int(0.025 * sr) if k + 1 < len(onsets) else len(x)
        seg_env = edb[i:]
        pk_i = i + int(np.argmax(seg_env[: max(1, int(0.08 * sr / hop))]))
        pk = edb[pk_i]
        end_i = pk_i
        while end_i < len(edb) - 1 and edb[end_i] > max(pk - 38, quiet + 3) and (end_i - i) * hop / sr < longest:
            end_i += 1
        end = min(nxt, end_i * hop + int(0.06 * sr), start + int(longest * sr))
        if end - start < int(0.04 * sr):
            continue
        seg = x[start:end].copy()
        fi, fo = int(0.004 * sr), min(int(0.03 * sr), len(seg) // 3)
        seg[:fi] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(fi) / fi)
        seg[-fo:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(fo) / fo)
        name = f'{prefix}-{len(rows) + 1:02d}.wav'
        write(os.path.join(out, name), seg, sr)
        rows.append({'file': name, 'from': src, 'start_s': round(start / sr, 3), 'end_s': round(end / sr, 3),
                     'peak_db': round(float(pk), 1), 'ms': round(1000 * (end - start) / sr)})
        print(f"{name}  {start / sr:6.3f}-{end / sr:6.3f} s  peak {pk:6.1f} dB  {1000 * (end - start) / sr:4.0f} ms")
    if jpath:
        json.dump(rows, open(jpath, 'w'), indent=1)
    print(f'{len(rows)} events from {src}')


if __name__ == '__main__':
    main()
