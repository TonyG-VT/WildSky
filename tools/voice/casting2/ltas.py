"""ltas.py: is a voice recording full-range or muffled? The long-term average spectrum of one or more files, as the
level in five bands (2-4, 4-6, 6-8, 8-12, 12-16 kHz) relative to the 0.5-2 kHz band, in dB. Quiet frames are skipped.

  ~/.local/opt/coacd-1.0.14/bin/python -I ltas.py NAME=FILE[,FILE...] [NAME=...] [--json OUT.json]
(numpy is needed; Homebrew's python3 doesn't have it.)

No pass bar was set in Riverheart. What it showed (granny-voice-b, 2026-11-26; this script on copies of those takes,
their three lines pooled): the recording the user called "a bad audio recording" measured -16.0 dB at 2-4 kHz but -60.0
at 4-6 kHz (almost nothing above about 4 kHz, like an old phone line); the five voices that passed every check measured
-7.9 to -27.8 dB at 4-6 kHz. Compare a candidate with a voice you know is clean, recorded the same way.

From ~/ai-runs/riverheart/wed/granny-voice-b/tools/ltas.py (2026-11-26), with argument checks and --json added for the
voices-and-sounds skill.
"""
import json
import os
import subprocess
import sys

import numpy as np

SR = 48000
FF = '/opt/homebrew/bin/ffmpeg' if os.path.exists('/opt/homebrew/bin/ffmpeg') else 'ffmpeg'
BANDS = [(2000, 4000), (4000, 6000), (6000, 8000), (8000, 12000), (12000, 16000)]


def load(p):
    raw = subprocess.run([FF, '-v', 'error', '-i', p, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def bands(files):
    x = np.concatenate([load(f) for f in files])
    n = 4096
    acc = np.zeros(n // 2 + 1)
    k = 0
    for i in range(0, len(x) - n, n // 2):
        f = x[i:i + n] * np.hanning(n)
        if np.sqrt(np.mean(f ** 2)) < 1e-3:
            continue
        acc += np.abs(np.fft.rfft(f)) ** 2
        k += 1
    if k == 0:
        return None
    fr = np.fft.rfftfreq(n, 1 / SR)
    ref = acc[(fr >= 500) & (fr < 2000)].mean() + 1e-30
    return {f'{a // 1000}-{b // 1000}k': round(float(10 * np.log10(acc[(fr >= a) & (fr < b)].mean() / ref + 1e-30)), 1) for a, b in BANDS}


def main():
    args = [a for a in sys.argv[1:]]
    out_json = None
    if '--json' in args:
        i = args.index('--json'); out_json = args[i + 1]; del args[i:i + 2]
    if not args or any('=' not in a for a in args):
        print(__doc__.split('\n\n')[1], file=sys.stderr); sys.exit(2)
    res = {}
    for arg in args:
        name, files = arg.split('=', 1)
        fl = [f for f in files.split(',') if f]
        missing = [f for f in fl if not os.path.exists(f)]
        if missing:
            print('missing:', *missing, file=sys.stderr); sys.exit(2)
        b = bands(fl)
        res[name] = b
        print('%-28s' % name, ' | '.join(f'{k} {v:6.1f}' for k, v in b.items()) if b else 'no frames above -60 dBFS')
    if out_json:
        json.dump(res, open(out_json, 'w'), indent=1)


if __name__ == '__main__':
    main()
