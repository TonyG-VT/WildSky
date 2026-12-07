"""Hear every listening-file clip back with whisper.cpp and compare it with its line (numbers as words, punctuation and
case ignored). Prints MISMATCH lines; exit 1 if any.  clip_words.py   (run from the voices-2 folder)"""
import json, os, re, subprocess, sys, glob
B = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); os.chdir(B)
L = json.load(open('casting/lines.json')); lines = {**L['child'], **L['tassel'], 'ra': 'My Gearlings blew away!', 'c': L['child']['c']}
MODEL = os.path.expanduser('~/.local/opt/whisper-models/ggml-large-v3-turbo.bin')
files = sorted(glob.glob('casting/clips/*.wav'))
NUM = {'4': 'four', '5': 'five', '6': 'six'}
def norm(s):
    s = s.lower().replace('’', "'")
    s = re.sub(r'\d', lambda m: ' ' + NUM.get(m.group(0), m.group(0)) + ' ', s)
    return ' '.join(re.sub(r"[^a-z' ]", ' ', s).split())
bad = 0
for f in files:
    key = os.path.basename(f)[:-4].rsplit('.', 1)[1]
    want = lines[key]
    out = subprocess.run(['/opt/homebrew/bin/whisper-cli', '-m', MODEL, '-l', 'en', '-nt', '-np', '--prompt', 'Gearlings, Tassel, loom, bonk', '-f', f],
                         capture_output=True, text=True).stdout.strip()
    ok = norm(out) == norm(want)
    if not ok:
        bad += 1; print(f'MISMATCH {os.path.basename(f)}: want "{want}" heard "{out}"')
print(len(files), 'clips,', bad, 'mismatches'); sys.exit(1 if bad else 0)
