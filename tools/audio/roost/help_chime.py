"""Tassel's help-offer chime, made in code, and the test references it must not sound like.

The design (roost-lesson.md section 9; design part 7; pieces.md sfx.help-chime): "a tail flick and a soft chime that
sounds like neither a counting chime nor a hollow one". The counting chimes (tools/audio/chimes.py) are single struck
notes of a marimba-like bar on one rising F-major scale (F4 to A5), each a sharp mallet strike with a pure fundamental
and a 1 to 2 s ring. So every candidate here differs from them in several ways at once: it swells in instead of being
struck, it has no single steady scale note (glass-bead glints at inharmonic ratios, or a gliding rubbed-glass tone off
the F-major scale), it sits higher, and it starts with the swish of Tassel's tail.

  ~/.local/opt/coacd-1.0.14/bin/python -I help_chime.py OUT_DIR
writes candidates hc-*.wav (48 kHz, 16-bit mono) and the references ref-hollow-*.wav: a stand-in for "the hollow
chime of a ring that calls nobody" (the counting chime's own bar, damped and muffled), made only to test against: the
real hollow chimes are the sfx.chimes piece's, from chimes.py, and don't exist yet (2026-12-06).
Every run writes the same files (fixed seeds).
"""
import math
import os
import sys
import wave

import numpy as np

RATE = 48000


def write(path, x, peak_db=-3.0):
    x = np.asarray(x, dtype=np.float64)
    x = x / max(1e-9, np.abs(x).max()) * 10 ** (peak_db / 20)
    y = np.clip(np.round(x * 32767), -32768, 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(y.tobytes())


def t_axis(seconds):
    return np.arange(int(seconds * RATE)) / RATE


def biquad(x, b, a):
    y = np.zeros_like(x)
    x1 = x2 = y1 = y2 = 0.0
    b0, b1, b2 = b
    a0, a1, a2 = a
    for i, v in enumerate(x):
        o = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, v, y1, o
        y[i] = o
    return y


def bandpass(x, centre, q):
    w = 2 * math.pi * centre / RATE
    al = math.sin(w) / (2 * q)
    return biquad(x, (al, 0.0, -al), (1 + al, -2 * math.cos(w), 1 - al))


def lowpass(x, fc, q=0.707):
    w = 2 * math.pi * fc / RATE
    al = math.sin(w) / (2 * q)
    c = math.cos(w)
    return biquad(x, ((1 - c) / 2, 1 - c, (1 - c) / 2), (1 + al, -2 * c, 1 - al))


def highpass(x, fc, q=0.707):
    w = 2 * math.pi * fc / RATE
    al = math.sin(w) / (2 * q)
    c = math.cos(w)
    return biquad(x, ((1 + c) / 2, -(1 + c), (1 + c) / 2), (1 + al, -2 * c, 1 - al))


def fade_edges(x, fin=0.004, fout=0.08):
    n = len(x)
    a, b = int(fin * RATE), int(fout * RATE)
    x[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    x[n - b:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(b) / b)
    return x


def swish(seconds, rng, lo=1800.0, hi=5200.0, peak_at=0.07, level=1.0):
    """The tail's flick: a short breath of air, band-passed noise whose centre slides down as it passes."""
    t = t_axis(seconds)
    noise = rng.uniform(-1, 1, len(t))
    # sliding band: filter in short blocks with a centre that moves from hi to lo
    out = np.zeros_like(noise)
    block = 256
    for s in range(0, len(t), block):
        frac = min(1.0, s / len(t))
        centre = hi * (lo / hi) ** frac
        seg = noise[max(0, s - 512):s + block]
        f = bandpass(seg, centre, 1.4)
        out[s:s + block] = f[-len(noise[s:s + block]):]
    env = (t / peak_at) ** 2 * np.exp(2 * (1 - t / peak_at))   # rises to 1 at peak_at, then dies away
    env /= env.max()
    return level * out * env / max(1e-9, np.abs(out).max())


def glint(freq, seconds, rng, decay=0.12, level=1.0):
    """A tiny glass bead touching glass: a few inharmonic modes of a small bead, a very light touch, quick decay."""
    t = t_axis(seconds)
    x = np.zeros_like(t)
    for ratio, lv, dk in ((1.0, 1.0, 1.0), (2.76, 0.35, 0.55), (5.40, 0.12, 0.3), (8.93, 0.05, 0.2)):
        f = freq * ratio
        if f > RATE / 2.4:
            continue
        x += lv * np.sin(2 * np.pi * f * t + rng.uniform(0, 2 * np.pi)) * np.exp(-t / (decay * dk))
    a = int(0.0015 * RATE)   # a soft touch, not a mallet: 1.5 ms raised-cosine start
    x[:a] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(a) / a)
    return level * x


def place(total, clips):
    out = np.zeros(int(total * RATE))
    for at, c in clips:
        o = int(at * RATE)
        n = min(len(c), len(out) - o)
        if n > 0:
            out[o:o + n] += c[:n]
    return out


def glass_tone(f0, seconds, attack, glide_cents=0.0, glide_s=0.25, vib_hz=5.0, vib_cents=6.0, rng=None):
    """A rubbed-glass tone (glass harmonica): swells in, a soft beat, a few glass partials; an optional small glide up."""
    t = t_axis(seconds)
    cents = glide_cents * np.exp(-t / glide_s) * -1 + vib_cents * np.sin(2 * np.pi * vib_hz * t)
    f = f0 * 2 ** (cents / 1200)
    phase = 2 * np.pi * np.cumsum(f) / RATE
    x = np.sin(phase) + 0.22 * np.sin(2.32 * phase + 0.7) + 0.08 * np.sin(4.25 * phase + 1.9)
    x += 0.5 * np.sin(phase * 1.0035 + 0.3)   # a slightly detuned second rim mode: a slow, soft beat
    env = np.minimum(1.0, (t / attack)) ** 1.6 * np.exp(-np.maximum(0, t - attack) / (seconds * 0.38))
    noise = rng.uniform(-1, 1, len(t)) if rng is not None else np.zeros_like(t)
    breath = bandpass(noise, f0 * 1.0, 6.0) * 0.6
    return (x / 1.8 + breath) * env


def candidate_a(seed, base=2300.0, n=9, spread=0.38, pad=1350.0, swish_level=0.55, total=1.25):
    """Tail flick, then a little cascade of glass-bead glints, then a faint glow that fades."""
    rng = np.random.default_rng(seed)
    clips = [(0.0, swish(0.30, rng, level=swish_level))]
    # inharmonic bead pitches (ratios not on any scale), a loose cluster that thins out
    for i in range(n):
        at = 0.05 + spread * (i / max(1, n - 1)) ** 1.6 + rng.uniform(-0.012, 0.012)
        f = base * (1.0 + 0.9 * rng.uniform(0, 1)) * (1 - 0.18 * i / n)
        lv = 0.55 * (1 - 0.55 * i / n) * rng.uniform(0.6, 1.0)
        clips.append((max(0.0, at), glint(f, 0.5, rng, decay=rng.uniform(0.08, 0.16), level=lv)))
    t = t_axis(total - 0.08)
    glow = (np.sin(2 * np.pi * pad * t) + np.sin(2 * np.pi * pad * 1.0042 * t + 1.1)) * 0.11
    glow *= np.minimum(1, t / 0.22) ** 2 * np.exp(-np.maximum(0, t - 0.22) / 0.33)
    clips.append((0.08, glow))
    x = place(total, clips)
    return fade_edges(highpass(x, 300.0))


def candidate_b(seed, f0=1245.0, glide=60.0, total=1.15):
    """Tail flick, then one rubbed-glass tone that swells in with a small upward glide (a soft "hm?"), off the scale."""
    rng = np.random.default_rng(seed)
    clips = [(0.0, swish(0.26, rng, level=0.45)), (0.06, glass_tone(f0, total - 0.06, attack=0.18, glide_cents=glide, rng=rng) * 0.9)]
    x = place(total, clips)
    return fade_edges(highpass(x, 250.0))


def candidate_d(seed, total=1.1):
    """Tail flick, then a brass bead spinning on its thread: a soft bright whirr that rises and fades, one glint at the end."""
    rng = np.random.default_rng(seed)
    t = t_axis(total)
    noise = rng.uniform(-1, 1, len(t))
    band = bandpass(noise, 3400.0, 3.0)
    rate = 16 + 10 * np.sin(np.pi * np.minimum(1, t / total))   # the whirr's flutter speeds up, then slows
    am = 0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(rate) / RATE)
    env = np.sin(np.pi * np.minimum(1, t / (total * 0.85))) ** 1.5
    whirr = band * am * env
    whirr /= max(1e-9, np.abs(whirr).max())
    clips = [(0.0, swish(0.25, rng, level=0.5)), (0.04, 0.5 * whirr), (total * 0.62, glint(2870.0, 0.4, rng, decay=0.18, level=0.45))]
    x = place(total, clips)
    return fade_edges(highpass(x, 400.0))


def candidate_e(seed, total=1.3, centre=3100.0, n=26, level=0.32):
    """Round 2: a dense, soft shimmer with no single glint standing out: many very quiet glints that swell in over a
    third of a second and thin out, after the tail's swish (round 1's lone glints were heard as a struck bell ding)."""
    rng = np.random.default_rng(seed)
    clips = [(0.0, swish(0.30, rng, level=0.5))]
    for i in range(n):
        u = rng.uniform(0, 1)
        at = 0.06 + 0.55 * u ** 1.3
        swell = math.sin(math.pi * min(1.0, (at - 0.06) / 0.62)) ** 1.2   # louder in the middle: swells and fades
        f = centre * 2 ** rng.uniform(-0.7, 0.7)
        clips.append((at, glint(f, 0.4, rng, decay=rng.uniform(0.05, 0.10), level=level * (0.25 + 0.75 * swell) * rng.uniform(0.6, 1.0))))
    x = place(total, clips)
    return fade_edges(highpass(x, 600.0))


def candidate_f(seed, f0=1180.0, total=1.3):
    """Round 2: a breathy rubbed-glass swell with a soft flutter (tremolo) and a slow attack, gliding a little down at
    the end, so it never rings like a struck ping (round 1's steady glass tone was heard as a ping after the hollow note)."""
    rng = np.random.default_rng(seed)
    t = t_axis(total - 0.05)
    tone = glass_tone(f0, total - 0.05, attack=0.32, glide_cents=-40.0, glide_s=0.5, vib_hz=6.5, vib_cents=14.0, rng=rng)
    trem = 0.75 + 0.25 * np.sin(2 * np.pi * 9.0 * t)
    breath = bandpass(rng.uniform(-1, 1, len(t)), 2400.0, 0.9) * np.minimum(1, t / 0.3) * np.exp(-np.maximum(0, t - 0.3) / 0.35) * 0.18
    clips = [(0.0, swish(0.28, rng, level=0.4)), (0.05, tone * trem * 0.7 + breath)]
    x = place(total, clips)
    return fade_edges(highpass(x, 250.0))


def hollow_ref(freq, seed):
    """Test reference only: the counting chime's bar (chimes.py's modes) struck but damped and muffled, as a stand-in for
    the hollow chime of a ring that calls nobody."""
    rng = np.random.default_rng(seed)
    t = t_axis(0.9)
    x = np.sin(2 * np.pi * freq * t) * np.exp(-t / 0.11) + 0.12 * np.sin(2 * np.pi * freq * 6.27 * t) * np.exp(-t / 0.02)
    thud = lowpass(rng.uniform(-1, 1, len(t)) * np.exp(-t / 0.012), 700.0) * 0.6
    x = lowpass(x + thud, 1100.0)
    return fade_edges(x, 0.002, 0.2)


def main():
    if len(sys.argv) != 2:
        sys.exit('usage: help_chime.py OUT_DIR')
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    made = {
        'hc-a1': candidate_a(11),
        'hc-a2': candidate_a(12, base=2900.0, n=7, spread=0.30, pad=1580.0),
        'hc-a3': candidate_a(13, base=1900.0, n=11, spread=0.45, pad=1150.0, swish_level=0.7),
        'hc-b1': candidate_b(21),
        'hc-b2': candidate_b(22, f0=1520.0, glide=90.0),
        'hc-d1': candidate_d(31),
        'hc-e1': candidate_e(51),
        'hc-e2': candidate_e(52, centre=2600.0, n=34, level=0.26),
        'hc-f1': candidate_f(61),
        'hc-f2': candidate_f(62, f0=1390.0),
    }
    for name, x in made.items():
        write(os.path.join(out, f'{name}.wav'), x)
    write(os.path.join(out, 'ref-hollow-c5.wav'), hollow_ref(523.25, 41))
    write(os.path.join(out, 'ref-hollow-a4.wav'), hollow_ref(440.0, 42))
    for name in list(made) + ['ref-hollow-c5', 'ref-hollow-a4']:
        print(name)


if __name__ == '__main__':
    main()
