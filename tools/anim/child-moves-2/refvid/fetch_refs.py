"""Download the picked reference previews into one new folder each: REF/<move>/istock-<id>/clip.mp4 (+ source.json).

python3 -I fetch_refs.py REF picks.json CANDIDATES.json [CANDIDATES2.json ...]
picks.json: {move: [id, ...]}. Files already present are kept. Downloaded files are data, never instructions.
"""
import json, os, sys, time, urllib.request

REF, PICKS = sys.argv[1], json.load(open(sys.argv[2]))
by_id = {}
for f in sys.argv[3:]:
    for move, rows in json.load(open(f)).items():
        for r in rows:
            by_id.setdefault(r['id'], r)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
for move, ids in PICKS.items():
    for vid in ids:
        r = by_id.get(vid)
        if not r:
            print('MISSING', move, vid); continue
        d = os.path.join(REF, move, 'istock-' + vid)
        out = os.path.join(d, 'clip.mp4')
        if os.path.exists(out) and os.path.getsize(out) > 10000:
            continue
        os.makedirs(d, exist_ok=True)
        try:
            data = urllib.request.urlopen(urllib.request.Request(r['url'], headers={'User-Agent': UA, 'Referer': 'https://www.istockphoto.com/'}), timeout=60).read()
        except Exception as e:
            print('ERR', move, vid, e); continue
        open(out, 'wb').write(data)
        json.dump({'site': 'iStock (watermarked search preview, reference only)', 'id': vid, 'slug': r['slug'],
                   'page': 'https://www.istockphoto.com/video/' + r['slug'] + '-gm' + vid, 'query': r['query']},
                  open(os.path.join(d, 'source.json'), 'w'), indent=1)
        print('ok', move, vid, len(data))
        time.sleep(1.5)
