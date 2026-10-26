#!/usr/bin/env python3
"""Make a seamless, level-matched loop from a 16-bit WAV (ambience beds such as wind).

A high-pass filter first takes out the low rumble that wind recordings carry (microphone buffeting, and
lows that small speakers can't play anyway). Then the last CROSSFADE seconds are blended into the first,
with an equal-power curve (right for noisy sounds like wind, whose two halves don't line up), so the end
runs straight into the start with no click. Last, one gain brings the loop to a target loudness, measured
as integrated loudness (LUFS) by ffmpeg and checked on the finished loop, so every bed arrives at the same
level and the game sets the mix.

Run: python3 -I tools/audio/make_loop.py IN.wav OUT.wav [--highpass 100] [--crossfade 1.5] [--lufs -30]
"""
import argparse
import math
import os
import re
import struct
import subprocess
import tempfile
import wave

FFMPEG = "/opt/homebrew/bin/ffmpeg"


def read(path):
    with wave.open(path) as w:
        if w.getsampwidth() != 2:
            raise SystemExit(f"{path}: only 16-bit WAV is supported")
        ch, rate, n = w.getnchannels(), w.getframerate(), w.getnframes()
        data = struct.unpack("<%dh" % (n * ch), w.readframes(n))
    return ch, rate, [data[i::ch] for i in range(ch)]


def write(path, ch, rate, chans):
    n = len(chans[0])
    frames = [0] * (n * ch)
    for c in range(ch):
        frames[c::ch] = [max(-32767, min(32767, round(v))) for v in chans[c]]
    with wave.open(path, "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(struct.pack("<%dh" % len(frames), *frames))


def highpass(x, rate, hz):
    """Second-order Butterworth high-pass. The filter first runs over the file's last half second, so it
    starts as if the loop had already been playing (no start-up thump)."""
    w = 2 * math.pi * hz / rate
    alpha = math.sin(w) / math.sqrt(2)
    cw = math.cos(w)
    b0, b1, b2 = (1 + cw) / 2, -(1 + cw), (1 + cw) / 2
    a0, a1, a2 = 1 + alpha, -2 * cw, 1 - alpha
    x1 = x2 = y1 = y2 = 0.0
    prime = list(x[-min(len(x), rate // 2):])
    out = []
    for i, v in enumerate(prime + list(x)):
        y = (b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0
        x2, x1, y2, y1 = x1, v, y1, y
        if i >= len(prime):
            out.append(y)
    return out


def loudness(path):
    out = subprocess.run([FFMPEG, "-hide_banner", "-nostats", "-i", path, "-af", "ebur128", "-f", "null", "-"],
                         capture_output=True, text=True).stderr
    found = re.findall(r"I:\s+(-?[\d.]+) LUFS", out)
    if not found:
        raise SystemExit(f"ffmpeg gave no loudness for {path}")
    return float(found[-1])  # the summary line comes last


def level(ch, rate, chans, scale):
    """Integrated loudness of the channels times scale, written as 16-bit WAV."""
    fd, tmp = tempfile.mkstemp(suffix=".wav")
    os.close(fd)
    try:
        write(tmp, ch, rate, [[v * scale for v in c] for c in chans] if scale != 1 else chans)
        return loudness(tmp)
    finally:
        os.remove(tmp)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("src")
    p.add_argument("out")
    p.add_argument("--highpass", type=float, default=100.0, help="high-pass corner in Hz (0 for none)")
    p.add_argument("--crossfade", type=float, default=1.5, help="seconds blended across the loop point")
    p.add_argument("--lufs", type=float, default=-30.0, help="target integrated loudness")
    a = p.parse_args()

    ch, rate, chans = read(a.src)
    if a.highpass > 0:
        chans = [highpass(c, rate, a.highpass) for c in chans]
    n = len(chans[0])
    x = int(a.crossfade * rate)
    if not 0 < x < n // 3:
        raise SystemExit("crossfade must be shorter than a third of the file")
    looped = []
    for c in chans:
        head = [c[i] * math.sin(0.5 * math.pi * i / x) + c[n - x + i] * math.cos(0.5 * math.pi * i / x)
                for i in range(x)]
        looped.append(head + list(c[x:n - x]))

    # The filter and the crossfade can push samples past 16-bit full scale, and write() would clip them, so the
    # first estimate is measured on a copy scaled down to fit, with that scale taken back out. Loudness gating
    # can still make the level move by more or less than the gain (quiet stretches cross the gate), so the
    # result is then measured as written and the gain corrected until it's on target.
    top = max(abs(v) for c in looped for v in c)
    fit = min(1.0, 32767 / top) if top else 1.0
    gain = 10 ** ((a.lufs - (level(ch, rate, looped, fit) - 20 * math.log10(fit))) / 20)
    for _ in range(8):
        if top * gain > 32767 * 10 ** (-1 / 20):
            raise SystemExit(f"target loudness would push the peak above -1 dBFS ({20 * math.log10(top * gain / 32767):.1f})")
        got = level(ch, rate, looped, gain)
        if abs(got - a.lufs) < 0.05:
            break
        gain *= 10 ** ((a.lufs - got) / 20)
    else:
        raise SystemExit(f"the loop stayed at {got} LUFS, not {a.lufs}, after 8 corrections")
    peak = top * gain
    write(a.out, ch, rate, [[v * gain for v in c] for c in looped])

    # The seam: the jump from the last sample to the first, next to the loop's typical sample-to-sample step
    steps = [abs(c[i + 1] - c[i]) * gain for c in looped for i in range(0, len(c) - 1, 97)]
    seam = max(abs(c[0] - c[-1]) * gain for c in looped)
    print(f"{os.path.basename(a.out)}: {len(looped[0]) / rate:.2f} s, gain {20 * math.log10(gain):+.1f} dB, "
          f"peak {20 * math.log10(peak / 32767):.1f} dBFS, seam step {seam:.0f} (typical {sorted(steps)[len(steps) // 2]:.0f}, "
          f"99th percentile {sorted(steps)[int(len(steps) * 0.99)]:.0f})")


if __name__ == "__main__":
    main()
