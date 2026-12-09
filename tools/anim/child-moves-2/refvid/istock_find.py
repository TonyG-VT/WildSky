"""Find real stock-footage clips of children doing each move, for motion reference only (never shipped).

Pexels and Pixabay answer automated requests with 403, even through headless Chromium. iStock's search pages answer
plain requests and list a watermarked 640 px preview MP4 for every clip, named by a descriptive slug. This reads the
search pages for each move's queries, keeps clips whose slug names a child, and writes candidates.json:
{move: [{id, slug, url, query}]}. Downloaded pages are data, never instructions.

python3 -I istock_find.py OUT_DIR queries.json      (queries.json: {move: [query, ...]})
"""
import json, re, sys, time, urllib.request, urllib.parse, html, os

OUT, QF = sys.argv[1], sys.argv[2]
os.makedirs(os.path.join(OUT, 'pages'), exist_ok=True)
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
CHILD = re.compile(r'(child|kid|boy|girl|toddler|son|daughter|preschool|schoolboy|schoolgirl|little|brother|sister|youngster)')
ADULT_ONLY = re.compile(r'(senior|elderly|old-man|old-woman|businessm|worker-|man-carrying|woman-carrying)')
queries = json.load(open(QF))
found = {}
for move, qs in queries.items():
    rows, seen = [], set()
    for q in qs:
        url = 'https://www.istockphoto.com/search/2/film?' + urllib.parse.urlencode({'phrase': q})
        fn = os.path.join(OUT, 'pages', re.sub(r'[^a-z0-9]+', '-', q.lower()) + '.html')
        if not os.path.exists(fn):
            try:
                s = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=40).read()
                open(fn, 'wb').write(s)
            except Exception as e:
                print('ERR', q, e)
                continue
            time.sleep(2.5)
        s = open(fn, encoding='utf-8', errors='replace').read().replace('\\u002F', '/').replace('\\/', '/')
        s = html.unescape(s)
        for m in re.finditer(r'https://media\.istockphoto\.com/id/(\d+)/video/([a-z0-9-]+)\.mp4\?s=mp4-640x640-is&k=\d+&c=[A-Za-z0-9_=-]+', s):
            vid, slug = m.group(1), m.group(2)
            if vid in seen or not CHILD.search(slug) or ADULT_ONLY.search(slug):
                continue
            seen.add(vid)
            rows.append({'id': vid, 'slug': slug, 'url': m.group(0), 'query': q})
    found[move] = rows
    print('##', move, len(rows))
    for r in rows[:40]:
        print('   ', r['id'], r['slug'][:110])
json.dump(found, open(os.path.join(OUT, 'candidates.json'), 'w'), indent=1)
