"""Download each voice's public preview mp3 (no key needed) into ../previews/ID.mp3.
  fetch_previews.py VOICES.json      (a dict of voice records with preview_url)"""
import json, os, sys, urllib.request, concurrent.futures as cf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import dnsfix  # noqa: F401
B = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
d = json.load(open(sys.argv[1]))
def one(v):
    out = os.path.join(B, 'previews', v['voice_id'] + '.mp3')
    if os.path.exists(out) or not v.get('preview_url'): return 0
    try:
        with urllib.request.urlopen(v['preview_url'], timeout=60) as r: data = r.read()
        open(out, 'wb').write(data); return 1
    except Exception as e:
        print('fail', v['voice_id'], str(e)[:80]); return 0
with cf.ThreadPoolExecutor(8) as p: n = sum(p.map(one, d.values()))
print('downloaded', n)
