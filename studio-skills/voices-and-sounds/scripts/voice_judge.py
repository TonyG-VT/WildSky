"""voice_judge.py: blind voice comparisons by an audio AI through OpenRouter. CALLS A PAID SERVICE (OpenRouter, spent per
request) unless --dry-run. The answers only help leave weak voices out; a person (the user) chooses.

  /opt/homebrew/bin/python3 -I voice_judge.py join OUT.wav LINE.wav [LINE.wav ...]
      one audition file per voice: each line evened to -23 LUFS (two-pass loudnorm, linear), 0.7 s of silence between,
      then 24 kHz mono 16-bit (small enough to send). Offline.
  ... voice_judge.py same   --model M --out DIR [--who TEXT] NAME=AUDITION.wav NAME=AUDITION.wav [...] [--dry-run]
      every pair, in both orders: "the SAME person, or clearly two DIFFERENT people? Be strict: if they could pass for
      one person, say same." Prints each pair's "same k/2".
  ... voice_judge.py anchor --model M --out DIR --anchor NAME=AUDITION.wav [--ask TEXT] [--seeds 2] NAME=AUDITION.wav [...] [--dry-run]
      each voice against one anchor voice, both orders x --seeds seeds, the question --ask (default "Which voice sounds
      older? Judge only by how old each voice sounds."). Prints each voice's wins over the anchor (k/n).
Answers are cached by name in DIR/same (A__B.oN.json, names sorted, o1 = A first) and DIR/anchor (V__ANCHOR.oN.sS.json);
a re-run asks only what is missing. Each answer keeps its order and cost. Use a new DIR when the audio or the question
changes. --dry-run writes the request bodies (audio replaced by its size) to
DIR/dry and sends nothing; it needs no key. Without --dry-run the key comes from OPENROUTER_API_KEY in this command's own
environment, set the way ~/Code/nerdy-games/CLAUDE.md (Tools on this Mac, OpenRouter) says. It is never printed.
--model: an audio model on OpenRouter; Riverheart used google/gemini-4-neon (reasoning effort high).

Proven in Riverheart (granny-voice-b, 2026-11-26, ~/ai-runs/riverheart/wed/granny-voice-b/tools/pair_judge.py,
older_judge.py, joinlines.py, solo_judge.py): the five voices that passed distinct.py were heard "same" in 0 of 20 pair
answers, and older than the anchor in 3/4 or 4/4. It also called many pairs "same" in both orders that distinct.py put
2.5 or more apart, so neither check is enough alone. About $25.90 over 1,587 requests for the whole search.
Made general for the voices-and-sounds skill 2026-11-26: the prompts no longer name a character; the age estimates and
the solo questionnaire are left out (absolute ages swung by decades between runs; its solo said/read flag marked
everything "read"). Proven offline only: join rebuilt Riverheart's audition files byte for byte; the dry run and the
tables were run on Riverheart's saved answers, and the request path on a stub server on 127.0.0.1.
"""
import argparse
import base64
import concurrent.futures as cf
import hashlib
import itertools
import json
import os
import subprocess
import sys
import tempfile
import time
import urllib.request

sys.dont_write_bytecode = True   # no __pycache__ in the skill folder
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _audio import FF, loudnorm_to  # noqa: E402

ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
SAME = '''Two short recordings follow, A then B. In each, {who} says the same lines. Listen to the voices themselves (pitch, timbre, texture, accent, way of speaking), not the words.
Would an ordinary listener believe A and B are the SAME person, or clearly two DIFFERENT people? Be strict: if they could pass for one person, say same.
Answer with JSON only: {{"same": true or false, "confidence": 1 to 5, "difference": "in a few words, how they differ (or why they sound alike)"}}'''
ANCHOR = '''Two short recordings follow, A then B. In each, {who} says the same lines. Listen to the voices themselves, not the words.
{ask} Answer with JSON only:
{{"pick": "A" or "B" or "equal", "how": "in a few words, what in the voice decides it"}}'''


def join(out, lines):
    with tempfile.TemporaryDirectory() as t:
        sil = os.path.join(t, 'sil.wav')
        subprocess.run([FF, '-v', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', '0.7', '-c:a', 'pcm_s16le', sil], check=True)
        parts = []
        for i, f in enumerate(lines):
            n = os.path.join(t, f'n{i}.wav')
            loudnorm_to(f, n)
            parts += [n, sil]
        lst = os.path.join(t, 'l.txt')
        open(lst, 'w').write(''.join(f"file '{p}'\n" for p in parts[:-1]))
        j48 = os.path.join(t, 'j48.wav')
        subprocess.run([FF, '-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '1', j48], check=True)
        subprocess.run([FF, '-v', 'error', '-y', '-i', j48, '-ar', '24000', '-ac', '1', '-c:a', 'pcm_s16le', out], check=True)


def body(model, prompt, a_path, b_path, seed=None):
    def clip(p):
        return {'type': 'input_audio', 'input_audio': {'data': base64.b64encode(open(p, 'rb').read()).decode(), 'format': 'wav'}}
    content = [{'type': 'text', 'text': prompt}, {'type': 'text', 'text': 'Recording A:'}, clip(a_path),
               {'type': 'text', 'text': 'Recording B:'}, clip(b_path)]
    b = {'model': model, 'messages': [{'role': 'user', 'content': content}], 'reasoning': {'effort': 'high'},
         'response_format': {'type': 'json_object'}}
    if seed is not None:
        b['seed'] = seed
    return b


def ask(job, dry_dir=None, endpoint=ENDPOINT):
    fn, b, order = job
    if os.path.exists(fn):
        return 'have'
    if dry_dir:
        d = json.loads(json.dumps(b))
        for part in d['messages'][0]['content']:
            if part['type'] == 'input_audio':
                raw = base64.b64decode(part['input_audio']['data'])
                part['input_audio']['data'] = f'<{len(raw)} bytes, sha1 {hashlib.sha1(raw).hexdigest()[:12]}>'
        json.dump({'order': order, 'body': d}, open(os.path.join(dry_dir, os.path.basename(fn)), 'w'), indent=1)
        return 'dry'
    err = ''
    for i in range(4):
        try:
            req = urllib.request.Request(endpoint, data=json.dumps(b).encode(),
                                         headers={'Authorization': 'Bearer ' + os.environ['OPENROUTER_API_KEY'], 'Content-Type': 'application/json'})
            r = json.load(urllib.request.urlopen(req, timeout=180))
            t = r['choices'][0]['message']['content']
            j = json.loads(t[t.find('{'): t.rfind('}') + 1])
            j['_order'] = order
            j['_model'] = r.get('model')
            j['_cost'] = (r.get('usage') or {}).get('cost')
            json.dump(j, open(fn, 'w'), indent=1)
            return 'ok'
        except Exception as e:  # noqa: BLE001 - retried, then reported
            err = str(e)[:150].replace(os.environ.get('OPENROUTER_API_KEY', '') or '\0', '***')
            time.sleep(3 * (i + 1))
    return 'FAIL ' + err


def voices(specs, ap):
    out = {}
    for s in specs:
        if '=' not in s:
            ap.error(f'{s}: give voices as NAME=AUDITION.wav')
        n, p = s.split('=', 1)
        if not os.path.exists(p):
            print(f'missing: {p}', file=sys.stderr)
            sys.exit(2)
        out[n] = p
    return out


def run(jobs, a):
    dry = os.path.join(a.out, 'dry') if a.dry_run else None
    if dry:
        os.makedirs(dry, exist_ok=True)
    elif any(not os.path.exists(j[0]) for j in jobs) and not os.environ.get('OPENROUTER_API_KEY'):
        print('OPENROUTER_API_KEY is not set: put it in this command\'s own environment the way ~/Code/nerdy-games/CLAUDE.md '
              '(Tools on this Mac, OpenRouter) says, or use --dry-run.', file=sys.stderr)
        sys.exit(2)
    with cf.ThreadPoolExecutor(10) as pool:
        res = list(pool.map(lambda j: ask(j, dry, a.endpoint), jobs))
    counts = {k: sum(r.startswith(k) for r in res) for k in ('have', 'ok', 'dry', 'FAIL')}
    print(f"{len(jobs)} answers wanted: {counts['have']} cached, {counts['ok']} asked, {counts['dry']} written to {dry or '-'} "
          f"(not sent), {counts['FAIL']} failed", [r for r in res if r.startswith('FAIL')][:3])


def cost(folder):
    c = 0.0
    for f in os.listdir(folder):
        if f.endswith('.json'):
            c += json.load(open(os.path.join(folder, f))).get('_cost') or 0
    return c


def main():
    ap = argparse.ArgumentParser(description='Blind voice comparisons through OpenRouter (see the header of this file)')
    sub = ap.add_subparsers(dest='cmd', required=True)
    j = sub.add_parser('join')
    j.add_argument('out')
    j.add_argument('lines', nargs='+')
    for name in ('same', 'anchor'):
        p = sub.add_parser(name)
        p.add_argument('--model', required=True)
        p.add_argument('--out', required=True)
        p.add_argument('--who', default='a person')
        p.add_argument('--dry-run', action='store_true')
        p.add_argument('--endpoint', default=ENDPOINT, help='only https://openrouter.ai/ or a local test server on http://127.0.0.1')
        p.add_argument('voices', nargs='+')
        if name == 'anchor':
            p.add_argument('--anchor', required=True)
            p.add_argument('--ask', default='Which voice sounds older? Judge only by how old each voice sounds.')
            p.add_argument('--seeds', type=int, default=2)
    a = ap.parse_args()
    if a.cmd == 'join':
        missing = [f for f in a.lines if not os.path.exists(f)]
        if missing:
            print('missing:', *missing, file=sys.stderr)
            sys.exit(2)
        join(a.out, a.lines)
        print(a.out)
        return
    if not (a.endpoint.startswith('https://openrouter.ai/') or a.endpoint.startswith('http://127.0.0.1:')):
        ap.error('--endpoint must be OpenRouter or a local test server on 127.0.0.1')
    vs = voices(a.voices, ap)
    if a.cmd == 'same':
        if len(vs) < 2:
            ap.error('give at least two voices')
        d = os.path.join(a.out, 'same')
        os.makedirs(d, exist_ok=True)
        prompt = SAME.format(who=a.who)
        jobs = []
        pairs = [tuple(sorted(p)) for p in itertools.combinations(vs, 2)]   # file names don't depend on the argument order
        for x, y in pairs:
            for o in (1, 2):
                first, second = (x, y) if o == 1 else (y, x)
                jobs.append((os.path.join(d, f'{x}__{y}.o{o}.json'), body(a.model, prompt, vs[first], vs[second]), [first, second]))
        run(jobs, a)
        for x, y in pairs:
            rs = [json.load(open(f)) for f in (os.path.join(d, f'{x}__{y}.o{o}.json') for o in (1, 2)) if os.path.exists(f)]
            same = sum(bool(r.get('same')) for r in rs)
            print(f"{x:24s} {y:24s} same {same}/{len(rs)} | {' / '.join(str(r.get('difference'))[:60] for r in rs)}")
        print(f'cost of the answers in {d}: ${cost(d):.2f}')
    else:
        if '=' not in a.anchor:
            ap.error('--anchor wants NAME=AUDITION.wav')
        an, ap_path = a.anchor.split('=', 1)
        if not os.path.exists(ap_path):
            print(f'missing: {ap_path}', file=sys.stderr)
            sys.exit(2)
        d = os.path.join(a.out, 'anchor')
        os.makedirs(d, exist_ok=True)
        prompt = ANCHOR.format(who=a.who, ask=a.ask)
        jobs = []
        for c in vs:
            for o in (1, 2):
                for s in range(1, a.seeds + 1):
                    first, second = (vs[c], ap_path) if o == 1 else (ap_path, vs[c])
                    jobs.append((os.path.join(d, f'{c}__{an}.o{o}.s{s}.json'), body(a.model, prompt, first, second, 3000 + s),
                                 [c, an] if o == 1 else [an, c]))
        run(jobs, a)
        rows = []
        for c in vs:
            wins, n = 0, 0
            for o in (1, 2):
                for s in range(1, a.seeds + 1):
                    f = os.path.join(d, f'{c}__{an}.o{o}.s{s}.json')
                    if not os.path.exists(f):
                        continue
                    r = json.load(open(f))
                    pick = r.get('pick', r.get('older'))  # 'older': answers saved by Riverheart's older_judge.py
                    n += 1
                    wins += (pick == 'A') if o == 1 else (pick == 'B')
            rows.append((wins, n, c))
        print(f'"{a.ask}" ({an} is the anchor)')
        for wins, n, c in sorted(rows, key=lambda r: -r[0]):
            print(f'  {c:26s} picked over {an}: {wins}/{n}')
        print(f'cost of the answers in {d}: ${cost(d):.2f}')


if __name__ == '__main__':
    main()
