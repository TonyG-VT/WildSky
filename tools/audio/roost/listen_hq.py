"""Runs the voices-and-sounds skill's listen_file.py with a better AAC encode for sound effects: Apple's AAC encoder
(ffmpeg's aac_at, AudioToolbox) at a constant 192 kbps. ffmpeg's own AAC encoder gave the skill's even-mode file about
15 to 21 kbps on 2026-12-07 (its noise substitution codes noisy bands, most of a chalk scrape, as made-up noise), and
switching that off didn't change the rate.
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
    src = os.path.join(tmp, 'out.f32')
    y = np.asarray(y, dtype=np.float32)
    y.tofile(src)
    kbps = '256k' if y.shape[1] == 2 else '192k'
    subprocess.run([lf.FF, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(lf.SR), '-ac', str(y.shape[1]), '-i', src,
                    '-c:a', 'aac_at', '-aac_at_mode', 'cbr', '-b:a', kbps, '-movflags', '+faststart', out], check=True)


lf.encode = encode
lf.main()
