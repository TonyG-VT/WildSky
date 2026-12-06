"""ElevenLabs client for the voices-2 casting job (2026-12-06), grown from the first run's el_api.py. Run it only
through elk.sh, which loads the Keychain item elevenlabs-voices-key into this one process's environment.
  sub                                         the plan's credits (tier, used, limit, reset)
  mine                                        voices in the account (id, name, category) to ../search/mine.json
  shared NAME MAXPAGES [k=v ...]              shared-library pages to ../search/NAME-pN.json (free calls)
  add OWNER_ID VOICE_ID NAME                  add a shared voice to the account; prints the new voice_id
  remix VOICE_ID OUTDIR KEY DESCFILE TEXTFILE [seed=N guidance=G strength=S loudness=L]
                                              three previews as 48 kHz WAV + KEY.json
  design OUTDIR KEY DESCFILE TEXTFILE [ref=WAV strength=S guidance=G seed=N quality=Q]
                                              eleven_ttv_v3 design, optionally from reference audio
  create NAME DESCFILE GENERATED_ID           save a preview as a voice; prints its voice_id
  tts VOICE_ID TEXTFILE OUT.wav [stability=0.5 similarity=0.75 model=eleven_v4 seed=N]
Every refusal is printed as one JSON line {"refused": true, "status": N, "detail": ...} (exit 3), so the exact answer
can be quoted. The key is sent only in the xi-api-key header and scrubbed from every message; it is never printed."""
import sys, os, json, time, base64, wave, urllib.request, urllib.parse, urllib.error
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dnsfix  # noqa: F401  (falls back to /usr/bin/host if the Mac's resolver fails, as it did this morning)
HERE = os.path.dirname(os.path.abspath(__file__)); BASE = os.path.dirname(HERE)
API = 'https://api.elevenlabs.io'
KEY = os.environ.get('ELEVENLABS_API_KEY', '')


def scrub(s):
    return s.replace(KEY, '[key]') if KEY else s


class Refused(Exception):
    def __init__(self, status, detail):
        super().__init__(f'{status}: {detail}'); self.status = status; self.detail = detail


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
                time.sleep(float(ra) if ra and ra.replace('.', '').isdigit() else 5 * (i + 1)); last = f'{e.code} {msg}'; continue
            try:
                detail = json.loads(msg)
            except Exception:
                detail = msg
            raise Refused(e.code, detail)
        except Exception as e:  # network
            last = scrub(str(e))[:300]; time.sleep(5 * (i + 1))
    raise SystemExit('gave up: ' + last)


def jcall(*a, **k):
    raw, _ = call(*a, **k); return json.loads(raw)


def kv(args):
    return dict(x.split('=', 1) for x in args)


def write_previews(d, outdir, key, meta):
    os.makedirs(outdir, exist_ok=True)
    for i, p in enumerate(d.get('previews', []), 1):
        pcm = base64.b64decode(p['audio_base_64'])
        fn = os.path.join(outdir, f'{key}-p{i}.wav')
        with wave.open(fn, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(48000); w.writeframes(pcm)
        meta['previews'].append({'n': i, 'generated_voice_id': p.get('generated_voice_id'), 'file': fn,
                                 'duration_secs': p.get('duration_secs'), 'language': p.get('language')})
    json.dump(meta, open(os.path.join(outdir, f'{key}.json'), 'w'), indent=1)
    print(json.dumps({'key': key, 'ok': True, 'n': len(meta['previews'])}))


def cmd_sub():
    d = jcall('GET', '/v1/user/subscription')
    print(json.dumps({'tier': d.get('tier'), 'used': d.get('character_count'), 'limit': d.get('character_limit'),
                      'resets': d.get('next_character_count_reset_unix'), 'voices': d.get('voice_slots_used'),
                      'voice_limit': d.get('voice_limit'), 'at': time.strftime('%Y-%m-%d %H:%M:%S')}))


def cmd_mine():
    out, tok = [], None
    while True:
        params = {'page_size': '100'}
        if tok: params['next_page_token'] = tok
        d = jcall('GET', '/v2/voices', params=params)
        out += [{'voice_id': v['voice_id'], 'name': v.get('name'), 'category': v.get('category'),
                 'labels': v.get('labels'), 'sharing': (v.get('sharing') or {}).get('status')} for v in d.get('voices', [])]
        if not d.get('has_more'): break
        tok = d.get('next_page_token')
    json.dump(out, open(os.path.join(BASE, 'search', 'mine.json'), 'w'), indent=1)
    print(json.dumps({'voices': len(out)}))


def cmd_shared(name, maxp, *a):
    params = kv(a); params['page_size'] = '100'
    out = os.path.join(BASE, 'search'); os.makedirs(out, exist_ok=True)
    got = 0; p = 0
    for p in range(int(maxp)):
        fn = os.path.join(out, f'{name}-p{p}.json')
        if os.path.exists(fn):
            d = json.load(open(fn))
        else:
            d = jcall('GET', '/v1/shared-voices', params={**params, 'page': str(p)})
            json.dump(d, open(fn, 'w'))
        got += len(d.get('voices', []))
        if not d.get('has_more'): break
    print(json.dumps({'name': name, 'pages': p + 1, 'got': got}))


def cmd_add(owner, vid, name):
    d = jcall('POST', f'/v1/voices/add/{owner}/{vid}', body={'new_name': name})
    print(json.dumps({'name': name, 'voice_id': d.get('voice_id'), 'source': vid}))


def cmd_remix(vid, outdir, key, descfile, textfile, *a):
    o = kv(a)
    desc = open(descfile).read().strip(); text = open(textfile).read().strip()
    body = {'voice_description': desc, 'text': text}
    if 'seed' in o: body['seed'] = int(o['seed'])
    if 'guidance' in o: body['guidance_scale'] = float(o['guidance'])
    if 'strength' in o: body['prompt_strength'] = float(o['strength'])
    if 'loudness' in o: body['loudness'] = float(o['loudness'])
    d = jcall('POST', f'/v1/text-to-voice/{vid}/remix', params={'output_format': 'pcm_48000'}, body=body)
    write_previews(d, outdir, key, {'key': key, 'kind': 'remix', 'source': vid, 'description': desc, 'text': text,
                                    'settings': {k: v for k, v in body.items() if k not in ('voice_description', 'text')},
                                    'previews': []})


def cmd_design(outdir, key, descfile, textfile, *a):
    o = kv(a)
    desc = open(descfile).read().strip(); text = open(textfile).read().strip()
    body = {'voice_description': desc, 'model_id': 'eleven_ttv_v3', 'text': text}
    if 'ref' in o: body['reference_audio_base64'] = base64.b64encode(open(o['ref'], 'rb').read()).decode()
    if 'strength' in o: body['prompt_strength'] = float(o['strength'])
    if 'guidance' in o: body['guidance_scale'] = float(o['guidance'])
    if 'seed' in o: body['seed'] = int(o['seed'])
    if 'quality' in o: body['quality'] = float(o['quality'])
    d = jcall('POST', '/v1/text-to-voice/design', params={'output_format': 'pcm_48000'}, body=body)
    write_previews(d, outdir, key, {'key': key, 'kind': 'design', 'reference': o.get('ref'), 'description': desc,
                                    'text': text, 'settings': {k: v for k, v in body.items()
                                                               if k not in ('voice_description', 'text', 'reference_audio_base64')},
                                    'previews': []})


def cmd_create(name, descfile, gid):
    desc = open(descfile).read().strip()
    d = jcall('POST', '/v1/text-to-voice', body={'voice_name': name, 'voice_description': desc, 'generated_voice_id': gid})
    print(json.dumps({'name': name, 'voice_id': d.get('voice_id')}))


def cmd_tts(voice, textfile, out, *a):
    o = kv(a)
    body = {'text': open(textfile).read().strip(), 'model_id': o.get('model', 'eleven_v4'),
            'voice_settings': {'stability': float(o.get('stability', 0.5)), 'similarity_boost': float(o.get('similarity', 0.75))}}
    if 'seed' in o: body['seed'] = int(o['seed'])
    raw, hdr = call('POST', f'/v1/text-to-speech/{voice}', params={'output_format': 'wav_48000'}, body=body, accept='audio/wav')
    if len(raw) < 1000: raise SystemExit('short answer: ' + scrub(raw[:200].decode('utf-8', 'replace')))
    tmp = out + '.part'; open(tmp, 'wb').write(raw); os.replace(tmp, out)
    print(json.dumps({'out': out, 'bytes': len(raw), 'cost': hdr.get('character-cost') or hdr.get('Character-Cost')}))


if __name__ == '__main__':
    if not KEY: raise SystemExit('no ELEVENLABS_API_KEY: run through elk.sh')
    c, *a = sys.argv[1:]
    try:
        {'sub': cmd_sub, 'mine': cmd_mine, 'shared': cmd_shared, 'add': cmd_add, 'remix': cmd_remix,
         'design': cmd_design, 'create': cmd_create, 'tts': cmd_tts}[c](*a)
    except Refused as e:
        print(json.dumps({'refused': True, 'cmd': c, 'status': e.status, 'detail': e.detail})); sys.exit(3)
