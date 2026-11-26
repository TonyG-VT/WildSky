"""film_parts.py: cut a played-through film of a game into small parts a listener AI can take, split where chapters start.

  /opt/homebrew/bin/python3 -I film_parts.py FILM.mp4 OUT_DIR [--chapters film.json|chapters.txt] [--max 200]

Each part is 960 x 540 H.264 (veryfast, CRF 30) with the film's sound as 160 kbps AAC, no longer than --max seconds
(default 200) unless one chapter is longer, which is then cut into equal pieces; neighbouring chapters are joined while
they fit. OUT_DIR/parts.txt says where each part starts in the whole film and which chapters it holds, so the listener
can give every finding its time in the whole film. --chapters: a JSON file with "chapters": [{"title" or "id",
"startSeconds"}], or a text file of "m:ss Name" lines; with none, the whole film is one chapter. Needs ffmpeg. No numpy.

From ~/Code/nerdy-games/riverheart/content/voice/tools/film_parts.py (commit 5de40c5, 2026-11-24), made general for the
voices-and-sounds skill 2026-11-26 (film path and chapters file as arguments). Proven by cutting a copy of the
2026-11-24 film (~/ai-runs/riverheart/film/2026-11-24-2141-unknown) into the same three parts Riverheart's listen-back
used (~/ai-runs/riverheart/voice-judge/film-wed/parts.txt).
"""
import argparse
import math
import os
import subprocess
import sys

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import FF, duration, read_chapters  # noqa: E402


def clock(s):
    return f'{int(s // 60)}:{int(s % 60):02d}'


def plan(chapters, dur, most):
    spans = [(name, start, chapters[i + 1][1] if i + 1 < len(chapters) else dur) for i, (name, start) in enumerate(chapters)]
    pieces = []
    for name, a, b in spans:
        n = max(1, math.ceil((b - a) / most))
        for k in range(n):
            pieces.append(([name + (f' ({k + 1} of {n})' if n > 1 else '')], a + (b - a) * k / n, a + (b - a) * (k + 1) / n))
    parts = []
    for names, a, b in pieces:
        if parts and b - parts[-1][1] <= most:
            parts[-1] = (parts[-1][0] + names, parts[-1][1], b)
        else:
            parts.append((names, a, b))
    return parts


def main():
    ap = argparse.ArgumentParser(description='Cut a film into parts for a listener (see the header of this file)')
    ap.add_argument('film')
    ap.add_argument('out')
    ap.add_argument('--chapters')
    ap.add_argument('--max', type=float, default=200.0)
    a = ap.parse_args()
    for f in [a.film] + ([a.chapters] if a.chapters else []):
        if not os.path.exists(f):
            print(f'missing: {f}', file=sys.stderr)
            sys.exit(2)
    dur = duration(a.film)
    ch = read_chapters(a.chapters) if a.chapters else []
    if not ch or ch[0][1] > 0:
        ch = [('(before the first chapter)' if ch else 'film', 0.0)] + ch
    os.makedirs(a.out, exist_ok=True)
    rows = []
    for i, (names, s0, s1) in enumerate(plan(ch, dur, a.max), 1):
        f = os.path.join(a.out, f'part{i}.mp4')
        subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y', '-ss', f'{s0:.3f}', '-to', f'{s1:.3f}', '-i', a.film,
                        '-vf', 'scale=960:540', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '30', '-c:a', 'aac', '-b:a', '160k',
                        '-movflags', '+faststart', f], check=True)
        mb = os.path.getsize(f) / 1e6
        rows.append(f'part{i}.mp4: {clock(s0)} to {clock(s1)} of the whole film ({s1 - s0:.0f} s, {mb:.1f} MB): ' + '; '.join(names))
    open(os.path.join(a.out, 'parts.txt'), 'w').write('\n'.join(rows) + '\n')
    print('\n'.join(rows))


if __name__ == '__main__':
    main()
