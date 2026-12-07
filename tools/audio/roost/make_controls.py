"""Known-bad controls made from real takes, so a blind round proves the listener hears a technical fault:
a click dropped into a clean take, hiss laid under one, and the counting chime's own bar at a pitch off its scale
(it must be heard as the same kind of sound as a counting chime).
  ~/.local/opt/coacd-1.0.14/bin/python -I make_controls.py SOUNDS_DIR AETHERWILD_DIR
"""
import os
import sys
import wave

import numpy as np


def read(p):
    with wave.open(p) as w:
        sr, ch = w.getframerate(), w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    return x, sr


def write(p, x, sr):
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(p, 'wb') as w:
        w.setnchannels(x.shape[1]); w.setsampwidth(2); w.setframerate(sr); w.writeframes(y.tobytes())


def main():
    s, aw = sys.argv[1], sys.argv[2]
    out = os.path.join(s, 'controls')
    os.makedirs(out, exist_ok=True)
    rng = np.random.default_rng(7)
    # a chalk mark with a hard digital click in the middle of the stroke
    x, sr = read(os.path.join(s, 'takes/chalk-mark/take5.wav'))
    pk = np.abs(x).max()
    i = int(0.45 * sr)
    x[i:i + 3] = pk * 1.0
    x[i + 3:i + 6] = -pk * 1.0
    write(os.path.join(out, 'ctl-chalk-click.wav'), x, sr)
    # a landing with hiss under it (about 26 dB under the thump's peak)
    x, sr = read(os.path.join(s, 'takes/perch-land/take7.wav'))
    pk = np.abs(x).max()
    x = x + rng.normal(0, pk * 0.05 / 1.4, x.shape)
    write(os.path.join(out, 'ctl-land-hiss.wav'), x, sr)
    # wheels loop with a clipped, distorted stretch
    x, sr = read(os.path.join(s, 'takes/move-wheels/take2.wav'))
    pk = np.abs(x).max()
    a, b = int(1.4 * sr), int(2.2 * sr)
    x[a:b] = np.clip(x[a:b] * 12, -pk, pk)
    write(os.path.join(out, 'ctl-wheels-clip.wav'), x, sr)
    print('made ctl-chalk-click, ctl-land-hiss, ctl-wheels-clip in', out)


if __name__ == '__main__':
    main()
