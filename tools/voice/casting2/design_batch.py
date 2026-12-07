"""Run a batch of reference-audio voice designs (eleven_ttv_v3, free calls) from a plan, 4 at a time, through elo.sh.
  design_batch.py PLAN.json            PLAN: {"text": "TEXTFILE", "out": "design/NAME", "jobs": [{"key", "ref", "desc",
                                       "strength", "seed"?, "guidance"?}]}
Skips jobs whose KEY.json exists. Writes OUT/KEY-p1..3.wav + KEY.json, and OUT/refused.jsonl for every refusal, with
ElevenLabs' exact answer."""
import json, os, subprocess, sys, tempfile, concurrent.futures as cf
HERE = os.path.dirname(os.path.abspath(__file__)); B = os.path.dirname(HERE)
plan = json.load(open(sys.argv[1]))
out = os.path.join(B, plan['out']); os.makedirs(out, exist_ok=True)
text = os.path.join(B, plan['text'])
def one(j):
    if os.path.exists(os.path.join(out, j['key'] + '.json')): return f"have {j['key']}"
    with tempfile.NamedTemporaryFile('w', suffix='.txt', delete=False, dir=os.path.join(B, 'text')) as t:
        t.write(j['desc']); df = t.name
    args = [os.path.join(HERE, 'elo.sh'), 'design', out, j['key'], df, text]
    if j.get('ref'): args.append('ref=' + os.path.join(B, j['ref']))
    for k in ('strength', 'seed', 'guidance'):
        if j.get(k) is not None: args.append(f'{k}={j[k]}')
    r = subprocess.run(args, capture_output=True, text=True)
    os.unlink(df)
    line = (r.stdout.strip().splitlines() or [''])[-1]
    if r.returncode == 3:
        with open(os.path.join(out, 'refused.jsonl'), 'a') as f:
            f.write(json.dumps({'key': j['key'], 'job': j, 'answer': json.loads(line)}) + '\n')
        return f"REFUSED {j['key']}: {line[:220]}"
    if r.returncode != 0: return f"FAIL {j['key']}: {(r.stderr or r.stdout)[-300:]}"
    m = json.load(open(os.path.join(out, j['key'] + '.json'))); m['job'] = j
    json.dump(m, open(os.path.join(out, j['key'] + '.json'), 'w'), indent=1)
    return f"ok {j['key']}"
with cf.ThreadPoolExecutor(4) as pool:
    for r in pool.map(one, plan['jobs']): print(r, flush=True)
