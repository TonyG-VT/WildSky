"""film_loudness.py: loudness of a played-through film's sound, chapter by chapter (EBU R128, ffmpeg's ebur128).

  /opt/homebrew/bin/python3 -I film_loudness.py FILM.mp4 [--chapters film.json|chapters.txt] [--json OUT.json]

For the whole film and each chapter: integrated loudness (LUFS), LRA, true peak, and the momentary loudness (400 ms
windows) at the 10th, 50th and 95th percentiles of the windows louder than -60 LUFS. If the game ducks its beds under
speech, the 95th percentile is mostly the voice and the 10th mostly the beds under it: their gap is a rough measure of
how far the voice sits above the beds. A chapter far off the others' integrated level is the one to listen to first.
--chapters: as in film_parts.py; with none, only the whole film. Needs ffmpeg. No numpy.

Riverheart's 2026-11-24 film (7:11): whole film -16.1 LUFS, LRA 10.6; chapters -15.3 to -17.2 LUFS; gaps 14.0 to 21.7 dB.
Even chapters did not mean an even mix: the listener still heard single sounds jump out (stacked effects over speech,
creature chirps, whispered lines; ~/ai-runs/riverheart/wed/listen-back.md, question 4). These numbers find a chapter
that is off; only listening finds the single sounds. One game's numbers, not a bar.

From ~/Code/nerdy-games/riverheart/content/voice/tools/film_loudness.py (commit 5de40c5, 2026-11-24), made general for
the voices-and-sounds skill 2026-11-26 (film path, chapters file and output as arguments; it no longer writes into the
film's folder). Proven by measuring a copy of that film: the same numbers as its loudness.json.
"""
import argparse
import json
import os
import re
import subprocess
import sys

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import FF, duration, read_chapters  # noqa: E402


def momentary(film):
    p = subprocess.run([FF, '-hide_banner', '-nostats', '-i', film, '-vn', '-af',
                        'ebur128=metadata=1,ametadata=mode=print:key=lavfi.r128.M', '-f', 'null', '-'],
                       capture_output=True, text=True)
    t, out = None, []
    for line in (p.stdout + p.stderr).splitlines():
        m = re.search(r'pts_time:([\d.]+)', line)
        if m:
            t = float(m.group(1))
            continue
        m = re.search(r'lavfi\.r128\.M=(-?[\d.]+|-inf)', line)
        if m and t is not None:
            out.append((t, float(m.group(1)) if m.group(1) != '-inf' else -120.0))
    return out


def integrated(film, start, end):
    p = subprocess.run([FF, '-hide_banner', '-nostats', '-ss', f'{start:.3f}', '-to', f'{end:.3f}', '-i', film, '-vn',
                        '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    txt = p.stderr
    i = re.findall(r'I:\s+(-?[\d.]+) LUFS', txt)
    lra = re.findall(r'LRA:\s+(-?[\d.]+) LU', txt)
    tp = re.findall(r'Peak:\s+(-?[\d.]+) dBFS', txt)
    return (float(i[-1]) if i else None, float(lra[-1]) if lra else None, float(tp[-1]) if tp else None)


def pct(xs, q):
    xs = sorted(xs)
    if not xs:
        return None
    return xs[min(len(xs) - 1, int(round(q * (len(xs) - 1))))]


def main():
    ap = argparse.ArgumentParser(description="Loudness of a film's sound by chapter (see the header of this file)")
    ap.add_argument('film')
    ap.add_argument('--chapters')
    ap.add_argument('--json')
    a = ap.parse_args()
    for f in [a.film] + ([a.chapters] if a.chapters else []):
        if not os.path.exists(f):
            print(f'missing: {f}', file=sys.stderr)
            sys.exit(2)
    ch = read_chapters(a.chapters) if a.chapters else []
    dur = duration(a.film)
    mom = momentary(a.film) if ch else []
    rows = []
    for k, (name, start) in enumerate(ch):
        end = ch[k + 1][1] if k + 1 < len(ch) else dur
        vals = [v for (t, v) in mom if start <= t < end and v > -60]
        I, lra, tp = integrated(a.film, start, end)
        rows.append({'chapter': name, 'start': round(start, 1), 'end': round(end, 1), 'integratedLUFS': I, 'LRA': lra, 'truePeak': tp,
                     'momentaryP10': pct(vals, 0.10), 'momentaryP50': pct(vals, 0.50), 'momentaryP95': pct(vals, 0.95),
                     'gapP95minusP10': (round(pct(vals, 0.95) - pct(vals, 0.10), 1) if vals else None)})
    I, lra, tp = integrated(a.film, 0, dur)
    res = {'film': a.film, 'seconds': round(dur, 1), 'integratedLUFS': I, 'LRA': lra, 'truePeak': tp, 'chapters': rows}
    if a.json:
        json.dump(res, open(a.json, 'w'), indent=1)
    print(f"whole film: {I} LUFS, LRA {lra}, peak {tp} dBFS, {dur:.0f} s")
    for r in rows:
        print(f"{r['chapter'][:28]:28} {r['start']:7.1f}-{r['end']:7.1f}  I {r['integratedLUFS']}  P10 {r['momentaryP10']}  "
              f"P50 {r['momentaryP50']}  P95 {r['momentaryP95']}  gap {r['gapP95minusP10']}")


if __name__ == '__main__':
    main()
