"""measure.py: noise floor and cut-off edges of voice takes, measured the way the game ships them.

For each file:
  floor     ffmpeg astats' noise floor of the clip as the game would ship it: evened to --lufs (two-pass loudnorm,
            linear), then encoded to Opus at --opus-kbps (0 = no encode, measure the evened WAV)
  floor_wav the same before the encode; gap = the mean level of the quietest 10% of 20 ms frames (not digital silence)
  edges     the level of the first and last 10 ms against the loudest 10 ms. A start or end cut off mid-word stays
            loud at the edge; a clean take starts and ends far under its peak
  speech    where sound first and last rises within 50 dB of the peak (seconds)
Bars (only when given): --floor-max dB (Riverheart's: -78) and --edge-max dB (Riverheart's: -60). A file over a bar is
listed in "fails", and the exit code is 1.

  /opt/homebrew/bin/python3 -I measure.py FILE [FILE ...] [--lufs -23] [--opus-kbps 48]
                                          [--floor-max -78] [--edge-max -60] [--json OUT.json]
Prints one JSON line per file, then a summary. Needs ffmpeg with libopus. No numpy.

Proven numbers (Riverheart, -23 LUFS, Opus 48 kbps, this script on copies of the takes): one clean voice's 55 eleven_v4
takes measured -79.6 to -87.3 dB, and 13 of them failed the -60 edge bar (granny-voice-c, 2026-11-26); the recording the
user called "a bad audio recording" measured -68.3 to -73.4 on its three lines; noisy design previews measured -63 to -74
(granny-voice, 2026-11-25).

From ~/ai-runs/riverheart/wed/granny-voice-b/tools/measure.py and the edges() of
~/ai-runs/riverheart/wed/granny-voice-c/tools/measure_takes.py (2026-11-26), made general for the voices-and-sounds skill.
"""
import argparse
import array
import json
import math
import os
import subprocess
import sys
import tempfile

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import FF, astats_floor, loudnorm_to, opus_copy  # noqa: E402


def pcm(path, sr=48000):
    raw = subprocess.run([FF, '-v', 'error', '-i', path, '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'],
                         capture_output=True, check=True).stdout
    a = array.array('h')
    a.frombytes(raw[: len(raw) // 2 * 2])
    return a


def gap_noise(s, fr=960):
    vals = []
    for i in range(0, len(s) - fr, fr):
        e = sum(x * x for x in s[i:i + fr]) / fr
        if e > 0.5:   # skip digital silence
            vals.append(10 * math.log10(e / 32768.0 ** 2))
    if not vals:
        return None
    vals.sort()
    k = max(1, len(vals) // 10)
    return round(sum(vals[:k]) / k, 1)


def edges(s, sr=48000):
    fr = sr // 100
    n = len(s) // fr
    db = []
    for i in range(n):
        e = sum(x * x for x in s[i * fr:(i + 1) * fr]) / fr
        db.append(10 * math.log10(e / 32768.0 ** 2) if e > 0 else -120.0)
    if not db:
        return {'first10ms_db': None, 'last10ms_db': None, 'speech_start': None, 'speech_end': None, 'seconds': round(len(s) / sr, 3)}
    pk = max(db)
    above = [i for i, v in enumerate(db) if v > pk - 50]
    return {'first10ms_db': round(db[0] - pk, 1), 'last10ms_db': round(db[-1] - pk, 1),
            'speech_start': round(above[0] * 0.01, 2) if above else None,
            'speech_end': round((above[-1] + 1) * 0.01, 2) if above else None,
            'seconds': round(len(s) / sr, 3)}


def measure(src, lufs=-23.0, kbps=48):
    with tempfile.TemporaryDirectory() as t:
        wav = os.path.join(t, 'n.wav')
        ln = loudnorm_to(src, wav, I=lufs)
        floor_wav = astats_floor(wav)
        if kbps:
            ogg = os.path.join(t, 'n.ogg')
            opus_copy(wav, ogg, kbps)
            floor = astats_floor(ogg)
        else:
            floor = floor_wav
        gap = gap_noise(pcm(wav))
    return {'file': src, 'floor': floor, 'floor_wav': floor_wav, 'gap': gap,
            'lufs_in': float(ln['input_i']) if ln.get('input_i') not in (None, '-inf') else None,
            'method': ln.get('normalization_type'), **edges(pcm(src))}


def main():
    ap = argparse.ArgumentParser(description='Noise floor as shipped, and cut-off edges (see the header of this file)')
    ap.add_argument('files', nargs='+')
    ap.add_argument('--lufs', type=float, default=-23.0, help="the game's voice loudness (default -23)")
    ap.add_argument('--opus-kbps', type=int, default=48, help="the game's Opus bitrate for this kind of clip; 0 = no encode")
    ap.add_argument('--floor-max', type=float, help='fail a file whose floor is above this (dB)')
    ap.add_argument('--edge-max', type=float, help='fail a file whose first or last 10 ms is above this, relative to its loudest 10 ms (dB)')
    ap.add_argument('--json', help='write every result as one JSON list here too')
    a = ap.parse_args()
    rows, bad = [], 0
    for f in a.files:
        if not os.path.exists(f):
            print(f'missing: {f}', file=sys.stderr)
            sys.exit(2)
        r = measure(f, a.lufs, a.opus_kbps)
        fails = []
        if a.floor_max is not None and (r['floor'] is None or r['floor'] > a.floor_max):
            fails.append(f"floor {r['floor']}")
        if a.edge_max is not None:
            if r['first10ms_db'] is None or r['first10ms_db'] > a.edge_max:
                fails.append(f"start {r['first10ms_db']}")
            if r['last10ms_db'] is None or r['last10ms_db'] > a.edge_max:
                fails.append(f"end {r['last10ms_db']}")
        if a.floor_max is not None or a.edge_max is not None:
            r['fails'] = fails
        bad += bool(fails)
        rows.append(r)
        print(json.dumps(r), flush=True)
    floors = [r['floor'] for r in rows if r['floor'] is not None]
    print(f"{len(rows)} files; floor {min(floors):.1f} to {max(floors):.1f} dB" if floors else f'{len(rows)} files; no floor measured',
          (f'; {bad} over a bar' if (a.floor_max is not None or a.edge_max is not None) else ''), file=sys.stderr)
    if a.json:
        json.dump(rows, open(a.json, 'w'), indent=1)
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
