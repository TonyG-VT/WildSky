"""poselogs.py DIR: one line per pose log in DIR (log-NAME.txt): both eyes' angles and both lids, and anything the page
   complained about.   /opt/homebrew/bin/python3 -I poselogs.py DIR"""
import glob
import json
import os
import sys

bad = 0
for path in sorted(glob.glob(os.path.join(sys.argv[1], 'log-*.txt'))):
    text = open(path).read()
    name = os.path.basename(path)[4:-4]
    try:
        j, _ = json.JSONDecoder().raw_decode(text[text.index('{'):])
    except ValueError as e:
        print('%-22s NOT READ: %s' % (name, str(e)[:60])); bad += 1; continue
    r = j.get('result') or {}
    eyes = ((r.get('state') or {}).get('eyes')) or {}
    row = []
    for side in ('L', 'R'):
        e = eyes.get(side) or {}
        lids = e.get('lids') or {}
        row.append('%s yaw %+7.3f pitch %+7.3f upper %+7.3f lower %+7.3f' % (
            side, e.get('yaw', float('nan')), e.get('pitch', float('nan')),
            (lids.get('upper_lid') or {}).get('angle', float('nan')),
            (lids.get('lower_lid') or {}).get('angle', float('nan'))))
    trouble = [k for k in ('pageErrors', 'consoleErrors', 'consoleWarnings', 'requestsOutside', 'missing') if j.get(k)]
    bad += bool(trouble)
    print('%-22s %-4s %8d bytes | %s | %s | %s' % (name, j.get('copy'), j.get('fileBytes', 0), row[0], row[1],
                                                   'clean' if not trouble else 'TROUBLE ' + json.dumps({k: j[k] for k in trouble})[:300]))
print('logs with trouble or unread:', bad)
