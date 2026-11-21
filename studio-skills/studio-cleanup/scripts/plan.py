#!/usr/bin/env python3
"""Work out what can go from the run folder (~/ai-runs) and the helper copies (.helpers). Deletes nothing.

Keeps: every file a live file points to; every folder that code or a config uses (refs.json + uses.json), except a
top-level run folder or helper copy, which a reference only names; config.json's keep_dirs, keep_files and
keep_top_files_in; folders holding a file list from keep_folders_with (tools check them file by file); Tripo files
the archive does not hold at the same size; and, in the run folder, every note, report and script (text up to
text_max_mb) and every small file (up to other_max_kb). Groups live, keep and other-work are not touched at all.
Marks for removal: pictures, videos, sounds, 3D files, archives and builds, node_modules, big logs, other big files.
Helper copies go whole (save their unique work first: landed2.py, save_helpers.py), except protected paths.
Usage: plan.py WORK   (after refs.py WORK)
Writes WORK/plan.json (per-folder sums), manifest-<group>.txt (one path per line), protected-big.json (the biggest
kept folders) and review-mentions.txt (folders a note names that would lose files: review them before deleting).
"""
import os, sys, json, stat, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import (C, HOME, AI, HELP, HELP_KEEP, HELP_PARTS, KEEP_DIRS, KEEP_FILES, NOT_INPUTS, TEXT_MAX, OTHER_MAX,
                    group_ai, tops, keep_top_files, in_manifest_folder, archived_tasks, tripo_ok)

W = sys.argv[1]
refs = json.load(open(W + '/refs.json'))
uses = set(json.load(open(W + '/uses.json')))
TOPS = tops()
ref_files, ref_dirs = set(KEEP_FILES) | keep_top_files(), set(KEEP_DIRS)
mention_dirs = set()
for p in refs:
    if os.path.isdir(p) and not os.path.islink(p):
        q = p.rstrip('/')
        if q in TOPS: continue
        # a folder keeps everything in it only when code or a config uses it; a note that names it keeps its notes
        if p in uses and q not in NOT_INPUTS: ref_dirs.add(q)
        else: mention_dirs.add(q)
    else:
        ref_files.add(p)
by_first = archived_tasks()

TEXT = {'.md', '.json', '.txt', '.log', '.js', '.mjs', '.cjs', '.ts', '.py', '.sh', '.zsh', '.html', '.css', '.csv',
        '.yaml', '.yml', '.toml', '.jsonl', '.xml', '.tsv', '.gd', '.cs', '.tscn', '.tres', '.cfg', '.ini', '.patch',
        '.diff', '.svg', '.srt', '.vtt', '.sb', '.in', '.plist', '.env', '.example', ''}
KINDS = {
    'picture': {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.tga', '.exr', '.hdr', '.tif', '.tiff', '.avif', '.ktx2', '.dds', '.psd', '.ppm'},
    'video': {'.mp4', '.webm', '.mov', '.mkv', '.avi', '.m4v', '.y4m'},
    'sound': {'.wav', '.mp3', '.m4a', '.aiff', '.aif', '.ogg', '.flac', '.opus', '.caf', '.f32'},
    '3d': {'.glb', '.gltf', '.fbx', '.obj', '.blend', '.blend1', '.blend2', '.usd', '.usdz', '.usdc', '.ply', '.stl', '.casc', '.abc', '.bvh', '.vrm', '.bin'},
    'archive/build': {'.zip', '.tar', '.gz', '.tgz', '.xz', '.7z', '.dmg', '.pck', '.wasm', '.data', '.unityweb', '.br'},
    'log': {'.ndjson'},
}


def kind_of(name):
    e = os.path.splitext(name)[1].lower()
    for k, v in KINDS.items():
        if e in v: return k
    return 'text' if e in TEXT else 'other'


def keeper(p):
    """The reason a path is kept whatever its kind, or None."""
    if p in ref_files: return 'referenced'
    d = os.path.dirname(p)
    while len(d) > len(HOME):
        if d in ref_dirs:
            return 'referenced'
        d = os.path.dirname(d)
    if in_manifest_folder(p): return 'in a folder with a file list'
    return None


plan, manifests = [], collections.defaultdict(list)
big_protected = collections.Counter()


def walk(top, helper):
    tot, kinds, why, files, dels = collections.Counter(), collections.Counter(), collections.Counter(), collections.Counter(), []
    for r, ds, fs in os.walk(top):
        for f in fs + [d for d in ds if os.path.islink(os.path.join(r, d))]:
            p = os.path.join(r, f)
            try: st = os.lstat(p)
            except OSError: continue
            size = st.st_blocks * 512
            tot['all'] += size; files['all'] += 1
            k = 'link' if stat.S_ISLNK(st.st_mode) else ('node_modules' if '/node_modules/' in p else kind_of(f))
            reason = keeper(p)
            if reason:
                tot['keep'] += size; why[reason] += size
                d = os.path.dirname(p)
                while len(d) > len(HOME):
                    if d in ref_dirs: big_protected[d] += size; break
                    d = os.path.dirname(d)
                continue
            if '/tripo-out/' in p and p.startswith(AI) and not tripo_ok(p, st.st_size, by_first):
                tot['keep'] += size; why['Tripo file the archive does not hold'] += size; continue
            if not helper:
                if k == 'text' and size <= TEXT_MAX:
                    tot['keep'] += size; why['notes and scripts'] += size; continue
                if k in ('other', 'link') and size <= OTHER_MAX:
                    tot['keep'] += size; why['small files'] += size; continue
                if k == 'text': k = 'big text/log'
            dels.append(p); tot['del'] += size; kinds[k] += size; files['del'] += 1
    return tot, kinds, why, files, dels


def row(p, g, tot, kinds, why, files):
    return {'root': p, 'group': g, 'all': tot['all'], 'del': tot['del'], 'keep': tot['keep'], 'files': files['all'],
            'del_files': files['del'], 'kinds': dict(kinds), 'why': dict(why)}


for n in sorted(os.listdir(AI)):
    p = AI + '/' + n
    if not os.path.isdir(p) or os.path.islink(p): continue
    g = group_ai(n)
    if g in ('live', 'keep', 'other-work'):
        plan.append({'root': p, 'group': g}); continue
    tot, kinds, why, files, dels = walk(p, False)
    manifests[g] += dels
    plan.append(row(p, g, tot, kinds, why, files))

for n in sorted(os.listdir(HELP)) if os.path.isdir(HELP) else []:
    p = HELP + '/' + n
    if not os.path.isdir(p) or os.path.islink(p): continue
    if n in HELP_KEEP:
        plan.append({'root': p, 'group': 'keep'}); continue
    agg = [collections.Counter() for _ in range(4)]
    for q in ([p + '/' + s for s in HELP_PARTS[n]] if n in HELP_PARTS else [p]):
        if not os.path.isdir(q): continue
        tot, kinds, why, files, dels = walk(q, True)
        manifests['helpers'] += dels
        for a, b in zip(agg, (tot, kinds, why, files)): a.update(b)
    plan.append(dict(row(p, 'helpers', *agg), parts=HELP_PARTS.get(n)))

json.dump(plan, open(W + '/plan.json', 'w'), indent=1)
for g, lst in manifests.items():
    with open(W + f'/manifest-{g}.txt', 'w') as f:
        f.write('\n'.join(lst) + '\n')
json.dump(sorted(([d, b] for d, b in big_protected.items()), key=lambda x: -x[1])[:60], open(W + '/protected-big.json', 'w'), indent=0)

# folders a note names (no code or config uses them) that would lose files: a note may say "the pictures are here"
hits = collections.Counter(); kinds_hit = collections.defaultdict(collections.Counter)
for lst in manifests.values():
    for p in lst:
        d = os.path.dirname(p)
        while len(d) > len(HOME):
            if d in mention_dirs:
                hits[d] += 1; kinds_hit[d][kind_of(p)] += 1; break
            d = os.path.dirname(d)
code_root = HOME + '/Code/'
def ranked(d):  # names in a repo's own notes first: those are the likeliest real pointers
    return (not any(s.startswith(code_root) and '/.helpers/' not in s for s in refs[d]), -hits[d])
with open(W + '/review-mentions.txt', 'w') as f:
    f.write('files that would go | folder a note names | kinds | the notes that name it\n')
    for d in sorted(hits, key=ranked):
        f.write(f'{hits[d]:7d} | {d.replace(HOME, "~")} | {dict(kinds_hit[d].most_common(3))} | '
                f'{[s.replace(HOME, "~") for s in refs[d]][:3]}\n')

G = 1024 ** 3
by = collections.defaultdict(lambda: [0, 0, 0])
for x in plan:
    if 'all' in x:
        by[x['group']][0] += x['all']; by[x['group']][1] += x['del']; by[x['group']][2] += x['del_files']
for g, (a, d, nf) in by.items():
    print(f'{g:10s} now {a/G:7.1f} GB   can go {d/G:7.1f} GB ({nf} files)   stays {(a-d)/G:6.1f} GB')
print(f'{len(hits)} folders that notes name would lose files: read {W}/review-mentions.txt before deleting')
