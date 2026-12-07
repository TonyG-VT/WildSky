"""ElevenLabs sound-effect takes for the roost's sounds (Aetherwild demo, lane roost-sounds, 2026-12-06).
Run it only through elk.sh, which loads the studio's key into this one process's environment.

  elk.sh sub                               the plan's credits (tier, used, limit, reset) as one JSON line
  elk.sh gen JOBS.json OUTROOT [--only ID,ID] [--workers N]
        every take of every job -> OUTROOT/ID/takeK.wav (48 kHz WAV as ElevenLabs sends it) + takeK.json (prompt,
        model, seconds, loop, influence, round, bytes, character-cost header). A take already on disk is skipped, so a
        re-run costs nothing.

JOBS.json: [{"id": "chalk-mark", "round": "r1", "prompt": "...", "seconds": 1.0, "loop": false, "influence": 0.5,
             "takes": [1, 2, 3]}, ...]   (takes are take numbers, so a later round adds new numbers)

The key goes only in the xi-api-key header and is scrubbed from every message; it is never printed.
"""
import concurrent.futures as cf
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dnsfix  # noqa: F401,E402  (falls back to /usr/bin/host if the Mac's resolver fails, as it did on 2026-12-06)

API = 'https://api.elevenlabs.io'
KEY = os.environ.get('ELEVENLABS_API_KEY', '')
MODEL = 'eleven_text_to_sound_v3'


def scrub(s):
    return s.replace(KEY, '[key]') if KEY else s


def call(method, path, params=None, body=None, accept='application/json', tries=6, timeout=240):
    url = API + path + ('?' + urllib.parse.urlencode(params) if params else '')
    data = json.dumps(body).encode() if body is not None else None
    last = ''
    for i in range(tries):
        req = urllib.request.Request(url, data=data, method=method,
                                     headers={'xi-api-key': KEY, 'content-type': 'application/json', 'accept': accept})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read(), dict(r.headers)
        except urllib.error.HTTPError as e:
            msg = scrub(e.read().decode('utf-8', 'replace'))[:1500]
            if e.code in (429, 500, 502, 503, 504) and i < tries - 1:
                ra = e.headers.get('retry-after')
                time.sleep(float(ra) if ra and ra.replace('.', '').isdigit() else 5 * (i + 1))
                last = f'{e.code} {msg}'
                continue
            raise SystemExit(json.dumps({'refused': True, 'status': e.code, 'detail': msg}))
        except Exception as e:  # network
            last = scrub(str(e))[:300]
            time.sleep(5 * (i + 1))
    raise SystemExit('gave up: ' + last)


def sub():
    raw, _ = call('GET', '/v1/user/subscription')
    s = json.loads(raw)
    print(json.dumps({'tier': s.get('tier'), 'used': s.get('character_count'), 'limit': s.get('character_limit'),
                      'resets': s.get('next_character_count_reset_unix')}))


def one(job, take, outroot):
    d = os.path.join(outroot, job['id'])
    os.makedirs(d, exist_ok=True)
    wav = os.path.join(d, f'take{take}.wav')
    if os.path.exists(wav) and os.path.getsize(wav) > 1000:
        return wav, 'cached', None
    body = {'text': job['prompt'], 'model_id': job.get('model', MODEL), 'prompt_influence': job.get('influence', 0.5),
            'loop': bool(job.get('loop', False))}
    if job.get('seconds'):
        body['duration_seconds'] = job['seconds']
    raw, headers = call('POST', '/v1/sound-generation', params={'output_format': 'wav_48000'}, body=body, accept='audio/wav')
    tmp = wav + '.part'
    with open(tmp, 'wb') as f:
        f.write(raw)
    os.replace(tmp, wav)
    cost = {k.lower(): v for k, v in headers.items()}.get('character-cost')
    rec = {'id': job['id'], 'take': take, 'round': job.get('round'), 'prompt': job['prompt'], 'model': body['model_id'],
           'seconds': job.get('seconds'), 'loop': body['loop'], 'influence': body['prompt_influence'],
           'output_format': 'wav_48000', 'bytes': len(raw), 'character_cost': cost,
           'made': time.strftime('%Y-%m-%d %H:%M:%S %Z'), 'note': job.get('note', '')}
    json.dump(rec, open(os.path.join(d, f'take{take}.json'), 'w'), indent=1)
    return wav, 'made', cost


def gen(jobs_path, outroot, only=None, workers=4):
    jobs = json.load(open(jobs_path))
    if only:
        jobs = [j for j in jobs if j['id'] in only]
    work = [(j, t) for j in jobs for t in j['takes']]
    made = cached = 0
    costs = []
    with cf.ThreadPoolExecutor(workers) as pool:
        futs = {pool.submit(one, j, t, outroot): (j['id'], t) for j, t in work}
        for f in cf.as_completed(futs):
            jid, t = futs[f]
            try:
                wav, how, cost = f.result()
            except SystemExit as e:
                print(f'{jid} take{t}: FAILED {e}', flush=True)
                continue
            if how == 'made':
                made += 1
                if cost and str(cost).isdigit():
                    costs.append(int(cost))
            else:
                cached += 1
            print(f'{jid} take{t}: {how} {cost or ""}', flush=True)
    print(f'done: {made} made, {cached} cached, character-cost sum {sum(costs)} (from headers)')


def main():
    if not KEY:
        sys.exit('no key in the environment: run through elk.sh')
    a = sys.argv[1:]
    if not a:
        sys.exit(__doc__)
    if a[0] == 'sub':
        sub()
    elif a[0] == 'gen':
        only = None
        workers = 4
        rest = a[3:]
        if '--only' in rest:
            only = set(rest[rest.index('--only') + 1].split(','))
        if '--workers' in rest:
            workers = int(rest[rest.index('--workers') + 1])
        gen(a[1], a[2], only, workers)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
