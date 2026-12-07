"""Runs the voices-and-sounds skill's listen_file.py with a better AAC encode for sound effects: Apple's AAC encoder
(ffmpeg's aac_at, AudioToolbox) at a constant 192 kbps. ffmpeg's own AAC encoder gave the skill's even-mode file about
15 to 21 kbps on 2026-12-07 (its noise substitution codes noisy bands, most of a chalk scrape, as made-up noise), and
switching that off didn't change the rate. It also keeps sparse rows of sounds from being boosted over single sounds (even(), below).
The skill script itself is left as it is.

  ~/.local/opt/coacd-1.0.14/bin/python -I listen_hq.py PLAN.json OUT.m4a
"""
import importlib.util
import os
import subprocess
import sys

import numpy as np

sys.dont_write_bytecode = True
path = os.path.expanduser('~/.claude/skills/voices-and-sounds/scripts/listen_file.py')
spec = importlib.util.spec_from_file_location('listen_file', path)
lf = importlib.util.module_from_spec(spec)
sys.path.insert(0, os.path.dirname(path))
spec.loader.exec_module(lf)


def encode(y, out, codec, tmp):
    # The skill's even mode lowers the whole file until its highest true peak is -1.5 dBTP; short, peaky sounds (chalk
    # strokes, knocks) then held it at about -29 LUFS, too quiet for a laptop. So bring it to -19 LUFS and catch the few
    # transient peaks with a look-ahead limiter at -2 dBFS, as the game's own master limiter would (at -16 the chalk
    # strokes' first taps lost about 8 dB; at -19 about 5).
    y = np.asarray(y, dtype=np.float64)
    m = lf.ebur128_array(y, lf.SR)
    y = y * 10 ** ((-19.0 - m['integrated']) / 20)
    if os.environ.get('LISTEN_HQ_RAW'):   # a copy without the limiter, to measure what it takes off
        np.asarray(y, dtype=np.float32).tofile(os.environ['LISTEN_HQ_RAW'])
    src = os.path.join(tmp, 'out.f32')
    y.astype(np.float32).tofile(src)
    kbps = '256k' if y.shape[1] == 2 else '192k'
    subprocess.run([lf.FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(lf.SR), '-ac', str(y.shape[1]), '-i', src,
                    '-af', 'alimiter=limit=0.79:attack=2:release=60:level=disabled',
                    '-c:a', 'aac_at', '-aac_at_mode', 'cbr', '-b:a', kbps, '-movflags', '+faststart', out], check=True)


def even(x, target=-20.0):
    """The skill's evening (integrated loudness to -20 LUFS for an item over 0.6 s; a shorter one by its loudest 400 ms
    less 3 dB), except that no item's loudest 400 ms may end up more than 3 dB over the target: a sparse row of knocks
    or steps was boosted by its integrated loudness well over the single sounds (the listen-back heard level jumps).
    Evening every item by its loudest 400 ms instead made the chalk strokes' peaks cap the whole file at -28.6 LUFS."""
    pad = np.zeros((int(0.5 * lf.SR), x.shape[1]))
    m = lf.ebur128_array(np.concatenate([pad, x, pad]), lf.SR)
    if len(x) > lf.SR * 0.6 and m['integrated'] > -60:
        gain = min(target - m['integrated'], target + 3 - m['momentaryMax'])
    else:
        gain = target - (m['momentaryMax'] - 3)
    return x * 10 ** (gain / 20)


lf.encode = encode
lf.even = even
lf.main()
