"""Build a blind "same person or not" round (voice_round.py run/read) for pairs of voices, from the first voices run's
pairs.py, with child controls.
  pairs2.py OUT_ROUND.json AUD_DIR SEED "A|B" ["A|B" ...]
A voice is NAME as in judge/common-all (NAME.m1.t1.wav ...): this job's PART-SLUG, or lib1-PART-SLUG for the first
run's takes. A pair file is A saying m1 and m2, a 1.6 s gap, then B saying m1 and m2; both orders go in. Controls in
every batch: one new child voice against itself on other words (expect "same"), and two library children the first
run's listener told apart in every pass (Teddy and Piku, 7.33 apart; expect "different")."""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE); FF = '/opt/homebrew/bin/ffmpeg'
CA = os.path.join(B, 'judge', 'common-all')
out_round, aud, seed, specs = sys.argv[1], sys.argv[2], int(sys.argv[3]), sys.argv[4:]
os.makedirs(aud, exist_ok=True)
def files(v, keys=('m1', 'm2')):
    fs = [os.path.realpath(os.path.join(CA, f'{v}.{k}.t1.wav')) for k in keys]
    for f in fs:
        if not os.path.exists(f): raise SystemExit('missing ' + f)
    return fs
def make(name, fa, fb):
    out = os.path.join(aud, name + '.wav')
    if os.path.exists(out): return out
    allf = fa + fb; n = len(allf)
    args = [FF, '-v', 'error', '-y']
    for f in allf: args += ['-i', f]
    fg = ''.join(f'[{i}:a]aresample=48000,aformat=channel_layouts=mono,loudnorm=I=-20:TP=-1.5,apad=pad_dur={1.6 if i == len(fa) - 1 else 0.4}[a{i}];' for i in range(n))
    fg += ''.join(f'[a{i}]' for i in range(n)) + f'concat=n={n}:v=0:a=1[o]'
    subprocess.run(args + ['-filter_complex', fg, '-map', '[o]', '-ar', '48000', '-ac', '1', out], check=True)
    return out
items = {}
for s in specs:
    a, b = s.split('|')
    items[f'{a}~{b}'] = make(f'{a}~{b}', files(a), files(b))
    items[f'{b}~{a}'] = make(f'{b}~{a}', files(b), files(a))
same_v = 'kids-teddy-b3'
ctl_same = make('ctl-same', files(same_v), [os.path.join(B, 'takes', 'kids', f'teddy-b3.{k}.t1.wav') for k in ('b', 'c')])
ctl_diff = make('ctl-diff', files('lib1-kids-teddy'), files('lib1-kids-piku'))
prompt = '''The folder "listen" holds pairs of voices for a game. In each file, one voice says two short lines, there is a pause, then a voice says two short lines again. Use only your file tools to listen: do not run any shell command. The files: {files}.

For each file, decide whether the voice before the pause and the voice after it are the same person or two different people. Be strict: if they could pass for one person, answer "same". Ignore the words; judge only the voices.
Work through the files one after another and answer as soon as every file has its answer: no second rounds.

Answer with JSON only, in this shape: {"files": {"x01": {"same": "same" or "different", "why": "a few words"}, ...}}'''
json.dump({'prompt': prompt, 'batch': 10, 'items': items, 'seed': seed,
           'controls': {'ctl-same': {'file': ctl_same, 'expect': {'same': ['same']}},
                        'ctl-diff': {'file': ctl_diff, 'expect': {'same': ['different']}}}}, open(out_round, 'w'), indent=1)
print(len(items), 'pair files')
