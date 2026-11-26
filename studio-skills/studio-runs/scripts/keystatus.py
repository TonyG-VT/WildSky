#!/usr/bin/env python3
"""keystatus.py: what an update on key runs needs, in one short printout: each run's jobs (running,
finished, failed), whether its runner is alive, what finished since the last update (with each job's
summary), the key's spend (since the last update, by model, and in all), and the new pictures, films and
sound files to show the user.

Made general from Riverheart's ~/ai-runs/riverheart/tools/hourly.py (2026-11-24), written for the user's
"I NEED AN UPDATE EVERY HOUR", "if there are results to be shown, DONT HIDE THEM SHOW ME AS THEY COME IN"
and "I just need an update of the spend".

  keystatus.py --out OUT [--out OUT2 ...] --spend-log LOG [--media DIR ...] [--state DIR]
  keystatus.py ... --mark          after the update is sent: mark the listed files as shown, and now as its time
  keystatus.py ... --seen F [F..]  mark files as shown (sent to the user outside the update)
  keystatus.py ... --seed          mark every picture, film and sound file there now as shown (first use)

--media: folders to look in for new .png/.jpg/.mp4/.m4a/.mov/.webm files (recursively; node_modules and
folders named parts are skipped). Files are told apart by content (sha1), so a copy of a shown file
isn't shown again. --state (default: the first OUT's keystatus/ folder) keeps the last update's time,
the shown files and the pending list.
A running job is billed only when it finishes, so the spend since the last update leaves out jobs still running.
Run with /opt/homebrew/bin/python3 -I.
"""
import argparse, hashlib, json, pathlib, subprocess, sys, time

ap = argparse.ArgumentParser()
ap.add_argument('--out', action='append', required=True)
ap.add_argument('--spend-log', required=True)
ap.add_argument('--media', action='append', default=[])
ap.add_argument('--state')
g = ap.add_mutually_exclusive_group()
g.add_argument('--mark', action='store_true')
g.add_argument('--seed', action='store_true')
g.add_argument('--seen', nargs='+')
a = ap.parse_args()

outs = [pathlib.Path(o).expanduser().resolve() for o in a.out]
state = pathlib.Path(a.state).expanduser() if a.state else outs[0] / 'keystatus'
state.mkdir(parents=True, exist_ok=True)
MARK, SEEN, PENDING, CACHE = state / 'last-update.txt', state / 'seen-media.json', state / 'pending-media.json', state / 'hash-cache.json'
seen = set(json.loads(SEEN.read_text())) if SEEN.exists() else set()
cache = json.loads(CACHE.read_text()) if CACHE.exists() else {}
EXT = {'.png', '.jpg', '.jpeg', '.mp4', '.m4a', '.mov', '.webm'}


def sha(p):
    s = p.stat(); k = str(p); c = cache.get(k)
    if c and c[0] == s.st_mtime and c[1] == s.st_size:
        return c[2]
    h = hashlib.sha1(p.read_bytes()).hexdigest(); cache[k] = [s.st_mtime, s.st_size, h]; return h


def save():
    SEEN.write_text(json.dumps(sorted(seen))); CACHE.write_text(json.dumps(cache))


def media(after=0):
    for r in (pathlib.Path(m).expanduser() for m in a.media):
        if r.exists():
            for p in r.rglob('*'):
                if p.is_file() and p.suffix.lower() in EXT and 'node_modules' not in p.parts and 'parts' not in p.parts and p.stat().st_mtime > after:
                    yield p


if a.seed:
    n = 0
    for p in media():
        seen.add(sha(p)); n += 1
    save(); print('marked', n, 'files as shown'); sys.exit()
if a.seen:
    for f in a.seen:
        seen.add(sha(pathlib.Path(f)))
    save(); print('marked', len(a.seen), 'files as shown'); sys.exit()
if a.mark:
    for f in (json.loads(PENDING.read_text()) if PENDING.exists() else []):
        p = pathlib.Path(f)
        if p.exists():
            seen.add(sha(p))
    save(); MARK.write_text(time.strftime('%Y-%m-%d %H:%M:%S')); print('marked'); sys.exit()

since = MARK.read_text().strip() if MARK.exists() else '1970-01-01 00:00:00'
now = time.strftime('%Y-%m-%d %H:%M:%S')
since_t = time.mktime(time.strptime(since, '%Y-%m-%d %H:%M:%S'))
ps = subprocess.run(['/bin/ps', '-axo', 'command='], capture_output=True, text=True).stdout.splitlines()
for out in outs:
    stf = out / 'status.json'
    if not stf.exists():
        print(f'{out}: no status.json yet'); continue
    st = json.loads(stf.read_text())
    alive = any('wfrun.mjs' in c and f'--out {out}' in c and '--dry' not in c for c in ps)
    err = f", ERROR {str(st.get('error'))[:200]}" if st.get('error') else ''
    print(f"{out.name} ({out}) started {st['started']}: runner {'alive' if alive else 'NOT RUNNING'}, finished {st['finished']}{err}")
    for l, v in st['running'].items():
        print(f"  running  {l} on {v['model']} since {v['since']}{' (taken over)' if v.get('adopted') else ''}")
    print('  finished:', ', '.join(st['done']) or 'none', '| failed:', ', '.join(st['failed']) or 'none',
          '| from saved results:', len(st['cached']))
    j = out / 'journal.jsonl'
    for line in (j.read_text().splitlines() if j.exists() else []):
        try:
            d = json.loads(line)
        except Exception:
            continue
        if d['time'] >= since:
            r = d.get('result') or {}
            summ = r.get('summary', '') if isinstance(r, dict) else str(r)
            print(f"  since last update: {d['label']} {'done' if d['ok'] else 'FAILED'} at {d['time']}: {str(summ)[:400]}")
tot = recent = 0.0
by = {}
spend = pathlib.Path(a.spend_log).expanduser()
for line in (open(spend) if spend.exists() else []):
    try:
        d = json.loads(line)
    except Exception:
        continue
    u = d.get('usd', 0) or 0
    tot += u
    t = str(d.get('time', ''))[:19].replace('T', ' ')
    if since <= t <= now:
        recent += u
        by[d.get('model')] = by.get(d.get('model'), 0) + u
print(f"key spend since {since}: ${recent:.2f} {json.dumps({k: round(v, 2) for k, v in by.items()})}; in all in {spend.name}: ${tot:.2f} (a running job is billed when it finishes)")
uniq = {}
for p in media(since_t):
    try:
        h = sha(p)
        if h not in seen:
            uniq.setdefault(h, p)
    except OSError:
        pass
save()
new = sorted(uniq.values(), key=lambda p: (0 if 'contact-sheet' in p.name else 1 if p.suffix.lower() in ('.mp4', '.m4a', '.mov', '.webm') else 2, str(p)))
PENDING.write_text(json.dumps([str(p) for p in new]))
print(f'new pictures, films and sound since {since}: {len(new)}')
for p in new[:60]:
    print(f'  {p}  ({p.stat().st_size // 1024} KB)')
