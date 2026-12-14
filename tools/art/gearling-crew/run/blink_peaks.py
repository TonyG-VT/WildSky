"""When is an eye shut in a film? Prints each run of frames in which no white of the eye shows inside a box.

~/.local/opt/coacd-1.0.14/bin/python -I blink_peaks.py FILM.mp4 X Y W H [MIN_WHITE_SHARE]

The box (film pixels) goes round one eye. A frame counts as shut when under MIN_WHITE_SHARE (default 0.002) of the
box is the white of the eye (pale and unsaturated: S < 0.22, V > 0.62). Use each run's middle frame as the blink's
most-shut frame on a sheet; a frame picked from the film's time marks alone can still be half open.
"""
import subprocess
import sys

import numpy as np

film = sys.argv[1]
x, y, w, h = (int(v) for v in sys.argv[2:6])
least = float(sys.argv[6]) if len(sys.argv) > 6 else 0.002
raw = subprocess.run(['/opt/homebrew/bin/ffmpeg', '-nostdin', '-loglevel', 'error', '-i', film, '-vf', f'crop={w}:{h}:{x}:{y}',
                      '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True, check=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, h, w, 3).astype(np.float32) / 255.0
mx, mn = fr.max(axis=3), fr.min(axis=3)
white = ((mx > 0.62) & ((mx - mn) / np.maximum(mx, 1e-6) < 0.22)).mean(axis=(1, 2))
shut = white < least
runs, start = [], None
for i, s in enumerate(list(shut) + [False]):
    if s and start is None:
        start = i
    elif not s and start is not None:
        runs.append((start, i - 1))
        start = None
print(f'{len(fr)} frames; open-eye white share (median) {np.median(white):.3f}')
for a, b in runs:
    print(f'shut {a}-{b} ({b - a + 1} frames), middle {(a + b) // 2}')
