"""Dandy's float as two real takes laid together: a soft cloth flutter (move-float take 26, round 6: "soft pulsing swish
and light crinkle of cloth", failed only for missing the key's whirl) and a small spinning top's quiet whirr (whirl take
2, round 8), the whirr WHIRL_DB under the cloth, the cloth's rumble and hiss taken off.

  ~/.local/opt/coacd-1.0.14/bin/python -I layer_float.py SOUNDS_DIR OUT_DIR
writes layer-a.wav (whirr 9 dB under) and layer-b.wav (whirr 14 dB under), 4 s, 48 kHz mono, for finish_roost.py's loop.
"""
import os
import sys
import wave

import numpy as np
from scipy.signal import butter, sosfilt

SR = 48000


def read(p):
    with wave.open(p) as w:
        ch = w.getnchannels()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64).reshape(-1, ch) / 32768
    return x.mean(axis=1)


def band(x, lo=None, hi=None):
    if lo:
        s = butter(2, lo, 'highpass', fs=SR, output='sos'); x = sosfilt(s, sosfilt(s, x))
    if hi:
        s = butter(2, hi, 'lowpass', fs=SR, output='sos'); x = sosfilt(s, sosfilt(s, x))
    return x


def rms(x):
    return np.sqrt((x ** 2).mean())


def main():
    S, out = sys.argv[1], sys.argv[2]
    os.makedirs(out, exist_ok=True)
    cloth = band(read(os.path.join(S, 'takes/move-float/take26.wav')), 200, 5000)
    whirl = band(read(os.path.join(S, 'takes/whirl/take2.wav')), 150, 6000)
    n = min(len(cloth), len(whirl))
    cloth, whirl = cloth[:n], whirl[:n]
    for tag, db in (('a', -9.0), ('b', -14.0)):
        w = whirl * (rms(cloth) / rms(whirl)) * 10 ** (db / 20)
        x = cloth + w
        x = x / np.abs(x).max() * 0.7
        y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
        with wave.open(os.path.join(out, f'layer-{tag}.wav'), 'wb') as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR); f.writeframes(y.tobytes())
    print('layer-a.wav layer-b.wav in', out)


if __name__ == '__main__':
    main()
