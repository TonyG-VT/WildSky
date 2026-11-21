#!/usr/bin/env python3
"""Collect every path under the run folder (~/ai-runs) or the helper copies (.helpers) that a live file points to.

Live files: config.json's reference_roots (skills, CLAUDE.md files, memory notes, every repo in ~/Code, the pause
checklists and paused-run scripts...) plus the scripts of the live pipelines. Each reference is a "use" (code or
config that loads it) or a "mention" (a comment, prose, a note, anything under prose_roots).
Usage: refs.py WORK   Writes WORK/refs.json {path: [files that point to it]}, uses.json and missing.json.
"""
import os, re, sys, json, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import C, HOME, AI, HELP, X, LIVE

OUT = sys.argv[1]
TEXT_EXT = {'.md', '.json', '.txt', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.sh', '.zsh', '.bash',
            '.yaml', '.yml', '.toml', '.html', '.css', '.svelte', '.vue', '.gd', '.cs', '.tscn', '.tres', '.cfg',
            '.ini', '.csv', '.tsv', '.xml', '.jsonl', '.env', '.example', '.plist', '.sql', ''}
SKIP_DIRS = {'.git', 'node_modules', '.play', 'dist', 'build', '.next', '.svelte-kit', '.venv', 'venv', '__pycache__',
             'Library', 'Temp', 'Logs', 'obj', '.turbo', '.cache', 'coverage', '.pnpm-store', 'tripo-out',
             os.path.basename(HELP)} | set(C.get('skip_dirs', []))
SCRIPT_EXT = {'.sh', '.py', '.mjs', '.js', '.cjs', '.zsh', '.yaml', '.yml', '.toml'}
MAX = 5 * 1024 * 1024

roots = []
for p, mode in C['reference_roots']:
    roots += [(q, mode) for q in sorted(glob.glob(X(p)))]
# live pipelines: their scripts only (their own reports would protect every test picture they list)
roots += [(AI + '/' + n, 'scripts') for n in sorted(LIVE) if os.path.isdir(AI + '/' + n)]
PROSE_ROOTS = tuple(X(p) for p in C.get('prose_roots', []))

REL_AI, REL_HELP = AI[len(HOME):], HELP[len(HOME):]
CH = r"[^\s\"'`<>|()\[\],;*{}\\]"
PAT = re.compile(rf"(?:~|\$HOME|\$\{{HOME\}}|{re.escape(HOME)})((?:{re.escape(REL_AI)}|{re.escape(REL_HELP)})/{CH}+)"
                 rf"|(?<![\w/~.-])((?:\.\./)*{re.escape(os.path.basename(HELP))}/[A-Za-z0-9._-]+(?:/{CH}*)?)"
                 rf"|(?<=['\"])({re.escape(REL_AI)}/{CH}+)")
PROSE_KEYS = re.compile(r'"(what|note|notes|why|evidence|comment|description|summary|detail|reason|text|label|title|blurb)"\s*:\s*"[^"]*$')
refs, missing, uses = {}, {}, set()


def add(raw, src, use=False):
    p = raw
    if p.startswith(REL_AI + '/') or p.startswith(REL_HELP + '/'):
        p = HOME + p
    else:  # a relative .helpers/... path
        p = os.path.dirname(HELP) + '/' + re.sub(r'^(\.\./)+', '', p)
    p = p.rstrip('.:!?\'"`/')
    parts = p.split('/')
    for i, seg in enumerate(parts):  # placeholders such as <job> or $ID: cut at the first one
        if re.search(r'[<>$%]|^(ID|JOB|BATCH|TEAM|NAME|X+)$', seg):
            p = '/'.join(parts[:i]); break
    tries = [p]; q = p
    while q and q[-1] in '.,:;)':
        q = q[:-1]; tries.append(q)
    for t in tries:
        if os.path.lexists(t):
            refs.setdefault(t, set()).add(src)
            if use: uses.add(t)
            return
    missing.setdefault(p, set()).add(src)


def scan_file(path):
    try:
        if os.path.getsize(path) > MAX: return
        with open(path, 'r', errors='ignore') as f:
            s = f.read()
    except OSError:
        return
    if os.path.basename(AI) not in s and os.path.basename(HELP) not in s: return
    ext = os.path.splitext(path)[1].lower()
    prose_file = ext in ('.md', '.txt', '.log', '.html', '.csv') or bool(PROSE_ROOTS and path.startswith(PROSE_ROOTS))
    for m in PAT.finditer(s):
        line = s[s.rfind('\n', 0, m.start()) + 1:m.start()]
        comment = line.lstrip().startswith(('#', '//', '*', '/*', '<!--', '--', ';')) or ' # ' in line
        prose = bool(PROSE_KEYS.search(line)) or len(line) > 160
        add(m.group(1) or m.group(2) or m.group(3), path, use=not (prose_file or comment or prose))


nfiles = 0
for root, mode in roots:
    if os.path.isfile(root):
        scan_file(root); nfiles += 1; continue
    if mode == 'top':
        for f in os.listdir(root):
            if os.path.isfile(os.path.join(root, f)): scan_file(os.path.join(root, f)); nfiles += 1
        continue
    for r, ds, fs in os.walk(root):
        ds[:] = [d for d in ds if d not in SKIP_DIRS and not (r.endswith('/.claude') and d == 'projects')]
        for f in fs:
            ext = os.path.splitext(f)[1].lower()
            if (mode == 'scripts' and ext not in SCRIPT_EXT) or (mode != 'scripts' and ext not in TEXT_EXT): continue
            scan_file(os.path.join(r, f)); nfiles += 1

json.dump({k: sorted(v) for k, v in refs.items()}, open(OUT + '/refs.json', 'w'), indent=0)
json.dump({k: sorted(v)[:3] for k, v in missing.items()}, open(OUT + '/missing.json', 'w'), indent=0)
json.dump(sorted(uses), open(OUT + '/uses.json', 'w'), indent=0)
print('scanned', nfiles, 'files; existing paths referenced:', len(refs), '(used by code or config:', len(uses),
      '); not found:', len(missing))
