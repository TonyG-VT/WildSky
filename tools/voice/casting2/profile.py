"""Profile audio files: the noise floor as the game ships it (the skill's measure.py: -23 LUFS, Opus 48 kbps), the
4-6 kHz and 6-8 kHz level against 0.5-2 kHz (muffled if low), pitch and resonances (the skill's distinct.py measures).
Adapted from Riverheart's granny-voice-b/tools/profile.py. Run with ~/.local/opt/coacd-1.0.14/bin/python -I.
  profile.py OUT.jsonl FILE [FILE...]   (skips files already in OUT.jsonl)"""
import importlib.util, json, os, sys, subprocess, concurrent.futures as cf
import numpy as np
sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
spec = importlib.util.spec_from_file_location('distinct', os.path.join(HERE, 'distinct.py')); dz = importlib.util.module_from_spec(spec); spec.loader.exec_module(dz)
from measure import measure
FF = '/opt/homebrew/bin/ffmpeg'
def bands(p):
    raw = subprocess.run([FF, '-v', 'error', '-i', p, '-ac', '1', '-ar', '48000', '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.float32).astype(np.float64)
    n = 4096; acc = np.zeros(n // 2 + 1); k = 0
    for i in range(0, len(x) - n, n // 2):
        f = x[i:i + n] * np.hanning(n)
        if np.sqrt(np.mean(f ** 2)) < 1e-3: continue
        acc += np.abs(np.fft.rfft(f)) ** 2; k += 1
    fr = np.fft.rfftfreq(n, 1 / 48000); ref = acc[(fr >= 500) & (fr < 2000)].mean() + 1e-20
    return {f'{a//1000}-{b//1000}k': round(float(10 * np.log10(acc[(fr >= a) & (fr < b)].mean() / ref + 1e-20)), 1)
            for a, b in ((2000, 4000), (4000, 6000), (6000, 8000), (8000, 12000))}
def prof(p):
    try:
        m = measure(p)
        x = dz.load(p); f0 = dz.pitch_track(x); fv = f0[~np.isnan(f0)]; fm = dz.formants(x, f0)
        r = {'file': p, 'floor': m['floor'], 'gap': m['gap'], 'lufs_in': m['lufs_in'], 'first10': m.get('first10ms_db'),
             'last10': m.get('last10ms_db'), 'bands': bands(p),
             'f0': round(float(np.median(fv)), 1) if len(fv) else None, 'f0_p10': round(float(np.percentile(fv, 10)), 1) if len(fv) else None,
             'f0_p90': round(float(np.percentile(fv, 90)), 1) if len(fv) else None, 'voiced_frac': round(len(fv) / max(len(f0), 1), 3), 'dur': round(len(x) / 16000, 2)}
        if len(fm): r.update({'F1': round(float(np.median(fm[:, 0]))), 'F2': round(float(np.median(fm[:, 1]))), 'F3': round(float(np.median(fm[:, 2])))})
        return r
    except Exception as e:
        return {'file': p, 'error': str(e)[:200]}
if __name__ == '__main__':
    out, files = sys.argv[1], sys.argv[2:]
    done = set()
    if os.path.exists(out):
        for l in open(out):
            try: done.add(json.loads(l)['file'])
            except Exception: pass
    todo = [f for f in files if f not in done]
    with cf.ThreadPoolExecutor(6) as pool, open(out, 'a') as fo:
        for r in pool.map(prof, todo):
            fo.write(json.dumps(r) + '\n'); fo.flush()
    print('profiled', len(todo), 'into', out)
