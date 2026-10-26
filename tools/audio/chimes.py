#!/usr/bin/env python3
"""Aetherwild's counting chimes, made in code.

The plan: "Counting chimes are generated in code: one rising scale from 1 to 10, with a bell added on 5
and 10." The roost's exact world response (docs/slice/contract.yaml) also needs "the low bell of ten"
after the tenth chime.

Every sound is a struck bar or bell built from its modes of vibration (modal synthesis): one decaying sine
per mode, each at its own frequency ratio, level and decay, plus a few milliseconds of filtered noise for
the mallet's contact. These voices won a listening test on 2026-10-26 (three chime voices, two count bells
and three final bells, ranked by Gemini, with each of its claims checked by measurement). After Gemini's
notes on the winner, the count bell was made quieter and darker on the high notes, and the mallets softer.

Writes 48 kHz, 16-bit mono WAV files:
  chime-01.wav .. chime-10.wav  one per count, rising one scale step each; 05 and 10 include the bell
  bell-ten.wav                  the low bell that rings once ten is made; play it about 0.8 s after
                                chime-10, so the two don't blur together

Pure Python, no packages, and the same output on every run (the mallet noise has fixed seeds).
Run: python3 -I tools/audio/chimes.py audio/game/chimes
"""
import math
import os
import random
import struct
import sys
import wave

RATE = 48000
BASE_HZ = 349.228  # F4: the scale runs F4 to A5 (349 to 880 Hz), a warm range on small speakers
MAJOR_STEPS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16]  # one rising major scale, ten steps
BELL_COUNTS = (5, 10)

# A mode: (frequency ratio, level, seconds to fade to about a third).
# A mallet: (level, centre frequency in Hz, Q, seconds of contact).
# A darkening: (Hz, power): a mode above that frequency keeps (Hz / its frequency) ** power of its level,
# so the high notes stay as warm as the low ones.
# The chime: a soft wooden-glassy bar, like a small marimba: a round, pure fundamental, with the bar's own
# high modes (6.27 and 17.55), quiet and short, for the "tok" of the strike
CHIME_MODES = [(1.0, 1.0, 1.0), (6.27, 0.25, 0.08), (17.55, 0.05, 0.03)]
CHIME_MALLET = (0.05, 2000, 1.0, 0.003)
CHIME_DARKEN = (4000, 1.0)
# The bell on 5 and 10, at the chime's own pitch: a sweet handbell, whose strong twelfth (3.0) and long ring
# set it apart from the chimes. It sits quietly under the chime
COUNT_BELL_MODES = [(1.0, 1.0, 2.0), (3.0, 0.45, 1.0), (4.21, 0.12, 0.4), (5.43, 0.08, 0.25), (6.8, 0.04, 0.15)]
COUNT_BELL_MALLET = (0.05, 2400, 1.0, 0.004)
COUNT_BELL_LEVEL = 0.5
COUNT_BELL_DARKEN = (2000, 1.5)
# The low bell of ten: a church bell with a major third (1.26) instead of the usual minor third, so it sounds
# warm and finished, and slightly stretched upper modes like a real bell's, struck with a soft mallet; over
# it, a quick rolled chord of the scale's own F, A, C and F (F4, A4, C5, F5) on a brighter bar: ten is made.
# (A try with a slowly beating bell and the chord an octave up lost a second listening test: harsher.)
BELL_MODES = [(0.5, 0.30, 3.0), (1.0, 0.70, 2.2), (1.26, 0.35, 1.6), (1.50, 0.25, 1.2), (2.0, 0.60, 1.4),
              (2.52, 0.15, 0.7), (3.03, 0.12, 0.5), (4.07, 0.06, 0.3)]
BELL_MALLET = (0.12, 900, 0.8, 0.006)
BELL_LEVEL = 0.6
ROLL_MODES = [(1.0, 1.0, 1.4), (2.0, 0.10, 0.6), (2.756, 0.15, 0.25), (5.404, 0.05, 0.08)]
ROLL_MALLET = (0.09, 1200, 0.9, 0.004)
ROLL_LEVEL = 0.35
ROLL = [(0.0, 0), (0.05, 4), (0.10, 7), (0.15, 12)]  # (seconds after the bell's strike, scale step)


def hz(step):
    return BASE_HZ * 2 ** (step / 12)


def bandpass(x, centre, q):
    """Second-order band-pass filter: gives the mallet's noise its colour."""
    w = 2 * math.pi * centre / RATE
    alpha = math.sin(w) / (2 * q)
    a0, a1, a2 = 1 + alpha, -2 * math.cos(w), 1 - alpha
    out = []
    x1 = x2 = y1 = y2 = 0.0
    for v in x:
        y = (alpha * v - alpha * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, v, y1, y
        out.append(y)
    return out


def strike(freq, modes, seconds, mallet, seed, darken=None, attack=0.002):
    n = int(seconds * RATE)
    out = [0.0] * n
    for ratio, level, decay in modes:
        f = freq * ratio
        if f > RATE / 2.5:
            continue  # keep well below the Nyquist limit
        if darken and f > darken[0]:
            level *= (darken[0] / f) ** darken[1]
        w = 2 * math.pi * f / RATE
        k = math.exp(-1.0 / (decay * RATE))
        amp = level
        for i in range(n):
            out[i] += amp * math.sin(w * i)
            amp *= k
    a = max(1, int(attack * RATE))  # a smooth (raised-cosine) start for the ringing, so no click
    for i in range(min(a, n)):
        out[i] *= 0.5 - 0.5 * math.cos(math.pi * i / a)
    # The mallet's contact: a few milliseconds of noise in a half-sine envelope, through the band-pass
    level, centre, q, dur = mallet
    rnd = random.Random(seed)
    m = int(dur * RATE)
    burst = [rnd.uniform(-1, 1) * math.sin(math.pi * i / m) for i in range(m)]
    burst = bandpass(burst + [0.0] * int(0.01 * RATE), centre, q)
    peak = max(abs(v) for v in burst) or 1
    for i, v in enumerate(burst[:n]):
        out[i] += level * v / peak
    tail = int(0.3 * RATE)  # and a smooth fade over the last 300 ms, so no file ends in a click
    for i in range(tail):
        out[n - 1 - i] *= 0.5 - 0.5 * math.cos(math.pi * i / tail)
    return out


def place(clips):
    """Mix (start in seconds, samples) clips into one track."""
    n = max(int(t * RATE) + len(c) for t, c in clips)
    out = [0.0] * n
    for t, c in clips:
        o = int(t * RATE)
        for i, v in enumerate(c):
            out[o + i] += v
    return out


def scaled(level, samples):
    return [level * s for s in samples]


def write(path, samples, gain):
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(b"".join(struct.pack("<h", max(-32767, min(32767, round(s * gain * 32767))))
                               for s in samples))


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: chimes.py OUT_DIR")
    out_dir = sys.argv[1]
    os.makedirs(out_dir, exist_ok=True)
    sounds = {}
    for count, step in enumerate(MAJOR_STEPS, start=1):
        f = hz(step)
        clips = [(0.0, strike(f, CHIME_MODES, 2.2, CHIME_MALLET, seed=count, darken=CHIME_DARKEN))]
        if count in BELL_COUNTS:
            bell = strike(f, COUNT_BELL_MODES, 3.2, COUNT_BELL_MALLET, seed=50 + count, darken=COUNT_BELL_DARKEN)
            clips.append((0.0, scaled(COUNT_BELL_LEVEL, bell)))
        sounds[f"chime-{count:02d}.wav"] = place(clips)
    f3 = hz(0) / 2  # F3, an octave below count 1
    clips = [(0.0, scaled(BELL_LEVEL, strike(f3, BELL_MODES, 5.0, BELL_MALLET, seed=90)))]
    for i, (t, step) in enumerate(ROLL):
        clips.append((t, scaled(ROLL_LEVEL, strike(hz(step), ROLL_MODES, 2.0, ROLL_MALLET, seed=70 + i))))
    sounds["bell-ten.wav"] = place(clips)
    # One gain for every file, so their loudness stays in proportion; the loudest peak sits at -2 dBFS
    peak = max(max(abs(s) for s in v) for v in sounds.values())
    gain = 10 ** (-2 / 20) / peak
    for name, samples in sounds.items():
        write(os.path.join(out_dir, name), samples, gain)
        print(name, f"{len(samples) / RATE:.2f} s")


if __name__ == "__main__":
    main()
