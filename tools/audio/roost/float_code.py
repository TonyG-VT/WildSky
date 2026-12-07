"""Dandy's float, made in code, as a seamless loop: the soft air under a small canopy as it turns slowly down, and the
faint fast whirl of its key (the Gearling designs: "it spreads its canopy and floats slowly down, turning like a seed",
its key turning "in a fast whirl as it floats"). Round 4's ElevenLabs takes came back as wind on a big tarp, a clacker or
crinkled paper, so this one is built from noise shaped in the frequency domain over exactly one loop (circular, so the
end flows into the start), with every wobble a whole number of cycles per loop.

  ~/.local/opt/coacd-1.0.14/bin/python -I float_code.py OUT_DIR
writes float-code-a.wav and float-code-b.wav (48 kHz, 16-bit mono, 4.0 s, peak -3 dBFS). Fixed seeds.
"""
import os
import sys
import wave

import numpy as np

SR, SEC = 48000, 4.0
N = int(SR * SEC)


def shaped_noise(rng, lo, hi, tilt_db_per_oct=-3.0):
    """Noise with energy only between lo and hi Hz (smooth edges), circular over the loop."""
    spec = rng.normal(size=N // 2 + 1) + 1j * rng.normal(size=N // 2 + 1)
    f = np.fft.rfftfreq(N, 1 / SR)
    band = 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4)
    tilt = (np.maximum(f, 1) / lo) ** (tilt_db_per_oct / 6.02)
    x = np.fft.irfft(spec * band * tilt, n=N)
    return x / np.abs(x).max()


def wobble(cycles, depth, phase=0.0):
    t = np.arange(N) / N
    return 1 - depth * (0.5 - 0.5 * np.cos(2 * np.pi * cycles * t + phase))


def make(seed, air=(700, 3200), whirl_hz=1350, flutter=44, turn=2, whirl_rate=96, whirl_level=0.22):
    rng = np.random.default_rng(seed)
    t = np.arange(N) / N
    air_n = shaped_noise(rng, *air)
    # the canopy's edge trembles (about 11 times a second: 44 cycles in 4 s) and the air swells as it turns (2 a loop)
    air_n *= wobble(flutter, 0.35, 0.3) * wobble(turn, 0.45, 1.1)
    # the key's fast whirl: a narrow band, pulsing 24 times a second (96 a loop), swelling with the turn
    whirl = shaped_noise(rng, whirl_hz * 0.8, whirl_hz * 1.25, 0.0)
    pulse = 0.5 + 0.5 * np.sin(2 * np.pi * whirl_rate * t) ** 2
    whirl *= pulse * wobble(turn, 0.6, 2.4)
    x = air_n + whirl_level * whirl
    return x / np.abs(x).max() * 10 ** (-3 / 20)


def write(path, x):
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes(y.tobytes())


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    write(os.path.join(out, 'float-code-a.wav'), make(71))
    write(os.path.join(out, 'float-code-b.wav'), make(72, air=(500, 2600), whirl_hz=1100, flutter=36, whirl_level=0.3))
    print('float-code-a.wav float-code-b.wav in', out)


if __name__ == '__main__':
    main()
