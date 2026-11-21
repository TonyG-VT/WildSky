"""Shared settings for the cleanup scripts. Reads ../config.json, or the file $CLEANUP_CONFIG names."""
import os, json

HERE = os.path.dirname(os.path.abspath(__file__))
CFG_PATH = os.environ.get('CLEANUP_CONFIG') or os.path.join(os.path.dirname(HERE), 'config.json')
C = json.load(open(CFG_PATH))

HOME = os.path.expanduser('~') if C.get('home', '~') == '~' else C['home'].rstrip('/')


def X(p):
    """A config path with ~ meaning the configured home."""
    return HOME + p[1:] if p.startswith('~') else p


AI = X(C['ai_runs']).rstrip('/')
HELP = X(C['helpers']).rstrip('/')
ARCHIVE = X(C['tripo_archive']).rstrip('/') if C.get('tripo_archive') else None
LIVE = set(C.get('live', []))
KEEP_WHOLE = set(C.get('keep_whole', []))
OTHER_WORK = set(C.get('other_work', []))
OTHER_PREFIXES = tuple(C.get('other_work_prefixes', []))
PAUSED = set(C.get('paused', []))
HELP_KEEP = set(C.get('helpers_keep', []))
HELP_PARTS = C.get('helpers_parts', {})
KEEP_DIRS = {X(p).rstrip('/') for p in C.get('keep_dirs', [])}
KEEP_FILES = {X(p) for p in C.get('keep_files', [])}
NOT_INPUTS = {X(p).rstrip('/') for p in C.get('not_inputs', [])}
MANIFESTS = set(C.get('keep_folders_with', []))
TEXT_MAX = C.get('text_max_mb', 10) * 1024 * 1024
OTHER_MAX = C.get('other_max_kb', 256) * 1024
RECENT_DAYS = C.get('changed_within_days', 7)


def group_ai(n):
    """live: in use now, never touched. keep: kept whole. other-work: other projects' material. finished: trimmed."""
    if n in LIVE: return 'live'
    if n in KEEP_WHOLE or n in PAUSED: return 'keep'
    if n in OTHER_WORK or (OTHER_PREFIXES and n.startswith(OTHER_PREFIXES)): return 'other-work'
    return 'finished'


def tops():
    """The run folders and helper copies themselves: a reference to one only names the job, it keeps nothing whole."""
    t = set()
    for root in (AI, HELP):
        t.add(root)
        if os.path.isdir(root):
            t |= {root + '/' + n for n in os.listdir(root)}
    return t


def keep_top_files():
    """Files directly inside the keep_top_files_in folders (for example published clips), not their subfolders."""
    out = set()
    for d in C.get('keep_top_files_in', []):
        d = X(d)
        if os.path.isdir(d):
            out |= {d + '/' + f for f in os.listdir(d) if os.path.isfile(d + '/' + f)}
    return out


_mcache = {}


def in_manifest_folder(p):
    """True when p sits in or below a folder that holds a file list named in keep_folders_with (such as the kit
    harness's intake.json). Tools check such a folder against its list, so removing any one file breaks it."""
    if not MANIFESTS: return False
    d = os.path.dirname(p); seen = []; hit = False
    while len(d) > len(HOME):
        if d in _mcache:
            hit = _mcache[d]; break
        seen.append(d)
        if any(os.path.isfile(os.path.join(d, m)) for m in MANIFESTS):
            hit = True; break
        d = os.path.dirname(d)
    for s in seen: _mcache[s] = hit
    return hit


def under(p, dirs):
    """True when a parent folder of p is in dirs."""
    d = os.path.dirname(p)
    while len(d) > len(HOME):
        if d in dirs: return True
        d = os.path.dirname(d)
    return False


def archived_tasks():
    """Tripo task folders (as first saved in ~/ai-runs) whose copy is in the archive, from its index.json."""
    if not ARCHIVE or not os.path.isfile(ARCHIVE + '/index.json'): return {}
    arch = json.load(open(ARCHIVE + '/index.json'))
    return {t['first_saved_at'].rstrip('/'): t for t in arch if t.get('first_saved_at')}


def tripo_ok(p, size, by_first):
    """A file under a tripo-out task folder may go only when the archive holds the same file at the same size."""
    if '/tripo-out/' not in p or not p.startswith(AI): return True
    tail = p.split('/tripo-out/')[1]
    if '/' not in tail: return False
    task = p.split('/tripo-out/')[0] + '/tripo-out/' + tail.split('/')[0]
    t = by_first.get(task)
    if not t: return False
    a = ARCHIVE + '/' + t['folder'] + '/' + tail.split('/', 1)[1]
    return os.path.isfile(a) and os.path.getsize(a) == size
