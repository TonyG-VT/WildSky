"""Median pitch of each file (the skill's distinct.py pitch track), fast pass before a full profile.
  f0only.py OUT.jsonl FILE...   (skips files already in OUT.jsonl). Run with the coacd python (numpy)."""
import importlib.util, json, os, sys, concurrent.futures as cf
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('distinct', os.path.join(HERE, 'distinct.py')); dz = importlib.util.module_from_spec(spec); spec.loader.exec_module(dz)
def one(p):
    try:
        x = dz.load(p)[: 16000 * 25]; f0 = dz.pitch_track(x); fv = f0[~np.isnan(f0)]
        return {'file': p, 'f0': round(float(np.median(fv)), 1) if len(fv) else None,
                'f0_p10': round(float(np.percentile(fv, 10)), 1) if len(fv) else None,
                'f0_p90': round(float(np.percentile(fv, 90)), 1) if len(fv) else None}
    except Exception as e:
        return {'file': p, 'error': str(e)[:120]}
if __name__ == '__main__':
    out, files = sys.argv[1], sys.argv[2:]
    done = set()
    if os.path.exists(out):
        done = {json.loads(l)['file'] for l in open(out)}
    todo = [f for f in files if f not in done]
    with cf.ProcessPoolExecutor(8) as pool, open(out, 'a') as fo:
        for r in pool.map(one, todo, chunksize=4):
            fo.write(json.dumps(r) + '\n'); fo.flush()
    print('f0 for', len(todo))
