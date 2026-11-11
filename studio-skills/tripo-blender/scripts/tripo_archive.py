#!/usr/bin/env python3
"""Keep a local copy of every Tripo API job in one archive folder.

From 2026-12-01 Tripo keeps API results for at most seven days. After that a task id can't
download or process them. This script makes one folder hold every successful job's files.

  python3 tripo_archive.py sync    copy or download every successful job not archived yet
  python3 tripo_archive.py check   only list the jobs not archived yet (exit 1 if any)
  --since 2026-10-01               how far back to look (default: the last 40 days)
  --archive DIR                    archive folder (default: ~/Code/nerdy-games/tripo-archive)

Jobs come from Tripo's server (GET /v3/account/usage/history, through the tripo CLI's own
client, so the key is never printed) plus the CLI's local history (~/.tripo/history.jsonl),
which adds the names. A job whose files are already somewhere on this Mac is cloned into the
archive (an APFS clone takes no extra space until one of the two copies changes). The rest
are downloaded with `tripo task get ID --download`. Nothing outside the archive is changed.
"""
import argparse
import concurrent.futures
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys

HOME = os.path.expanduser("~")
DEFAULT_ARCHIVE = os.path.join(HOME, "Code/nerdy-games/tripo-archive")
FNM = os.path.join(HOME, ".local/share/fnm/node-versions/v22.18.0/installation")
NODE = os.path.join(FNM, "bin/node")
CLI = os.path.join(FNM, "lib/node_modules/tripo-cli/dist/cli.js")
SERVER_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tripo_server_tasks.mjs")
HISTORY = os.path.join(HOME, ".tripo/history.jsonl")
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
PRUNE = {"node_modules", ".git", "Library", ".Trash", ".npm", ".cache"}
ENV = dict(os.environ, TRIPO_ANALYTICS_ENABLED="0")
# A file's first bytes must match its kind. Pictures accept any picture format, because the
# tripo CLI names some JPEGs "preview.png" (the 4-view picture jobs).
IMAGES = (b"\x89PNG", b"\xff\xd8\xff", b"RIFF", b"GIF8")
MAGIC = {".glb": (b"glTF",), ".fbx": (b"Kaydara", b"; FBX"),
         ".png": IMAGES, ".jpg": IMAGES, ".jpeg": IMAGES, ".webp": IMAGES}


def server_tasks(since):
    """Successful tasks on the account since `since`, from Tripo's server."""
    out = subprocess.run([NODE, SERVER_SCRIPT, since.isoformat()], env=ENV,
                         capture_output=True, text=True, timeout=600)
    if out.returncode != 0:
        raise RuntimeError(out.stderr.strip().splitlines()[-1] if out.stderr.strip() else "no output")
    return {t["task_id"]: t for t in json.loads(out.stdout)}


def local_history():
    """The tripo CLI's local history, one merged record per task (it appends updates)."""
    tasks = {}
    if not os.path.isfile(HISTORY):
        return tasks
    with open(HISTORY) as f:
        for line in f:
            if not line.strip():
                continue
            try:
                r = json.loads(line)
            except ValueError:
                continue
            t = tasks.setdefault(r.get("task_id"), {})
            t.update({k: v for k, v in r.items() if v not in (None, "")})
    tasks.pop(None, None)
    return tasks


def slug(text):
    s = re.sub(r"[^a-z0-9._-]+", "-", (text or "").lower()).strip("-.")
    return s[:48].rstrip("-.") or "task"


def problems(folder, task_id):
    """What's wrong with folder as a copy of this job: an empty list means complete."""
    try:
        with open(os.path.join(folder, "task.json")) as f:
            d = json.load(f)
    except (OSError, ValueError):
        return ["no readable task.json"]
    if d.get("task_id") != task_id:
        return ["task.json is another job's"]
    bad = []
    for name in d.get("files") or []:
        p = os.path.join(folder, os.path.basename(name))
        if not os.path.isfile(p) or os.path.getsize(p) == 0:
            bad.append(f"{os.path.basename(name)} missing or empty")
            continue
        magic = MAGIC.get(os.path.splitext(p)[1].lower())
        if magic:
            with open(p, "rb") as f:
                head = f.read(16)
            if not any(head.startswith(m) for m in magic):
                bad.append(f"{os.path.basename(name)} isn't the kind of file its name says")
    return bad


def complete(folder, task_id):
    return not problems(folder, task_id)


def read_task_json(folder):
    try:
        with open(os.path.join(folder, "task.json")) as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def archived(archive):
    """task id -> archive folder, for every complete job already in the archive."""
    found = {}
    root = os.path.join(archive, "tasks")
    if not os.path.isdir(root):
        return found
    for day in sorted(os.listdir(root)):
        dpath = os.path.join(root, day)
        if not os.path.isdir(dpath):
            continue
        for name in os.listdir(dpath):
            folder = os.path.join(dpath, name)
            tid = read_task_json(folder).get("task_id")
            if tid and complete(folder, tid):
                found[tid] = folder
    return found


def find_copies(needed, history, archive):
    """task id -> a folder elsewhere on this Mac that holds a complete copy of that job."""
    copies = {}
    for tid in needed:  # where tripo_make / the CLI first saved it
        folder = history.get(tid, {}).get("output_dir")
        if folder and complete(folder, tid):
            copies[tid] = folder
    left = set(needed) - set(copies)
    if not left:
        return copies
    candidates = {}
    archive = os.path.realpath(archive)
    for top in (HOME, "/private/tmp"):
        for dirpath, dirnames, filenames in os.walk(top):
            dirnames[:] = [d for d in dirnames if d not in PRUNE
                           and os.path.realpath(os.path.join(dirpath, d)) != archive]
            if "task.json" not in filenames:
                continue
            tid = read_task_json(dirpath).get("task_id")
            if tid in left and complete(dirpath, tid):
                candidates.setdefault(tid, []).append(dirpath)
    for tid, folders in candidates.items():  # the oldest copy is the likeliest untouched original
        copies[tid] = min(folders, key=lambda p: os.path.getmtime(os.path.join(p, "task.json")))
    return copies


def clone_into(src, dst, task_id):
    os.makedirs(dst, exist_ok=True)
    names = [os.path.basename(n) for n in read_task_json(src).get("files") or []] + ["task.json"]
    for name in names:
        s, d = os.path.join(src, name), os.path.join(dst, name)
        if os.path.exists(d):
            os.remove(d)
        if subprocess.run(["/bin/cp", "-c", s, d], capture_output=True).returncode != 0:
            shutil.copy2(s, d)  # not on the same APFS volume: a plain copy
    return complete(dst, task_id)


def download_into(task_id, dst):
    os.makedirs(dst, exist_ok=True)
    try:
        out = subprocess.run([NODE, CLI, "task", "get", task_id, "--download", "-o", dst,
                              "--json", "--quiet", "--no-open"],
                             env=ENV, capture_output=True, text=True, timeout=1800)
    except subprocess.TimeoutExpired:
        return "the download timed out after 30 minutes"
    bad = problems(dst, task_id)
    if not bad:
        return None
    if out.returncode != 0:  # the CLI's own error, such as a task id Tripo no longer has
        err = (out.stderr or out.stdout).strip()
        return f"tripo exit {out.returncode}: " + (err.splitlines()[-1][:300] if err else "no message")
    return "downloaded, but " + "; ".join(bad)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("mode", nargs="?", default="sync", choices=["sync", "check"])
    ap.add_argument("--since", help="YYYY-MM-DD (default: 40 days ago)")
    ap.add_argument("--archive", default=DEFAULT_ARCHIVE)
    args = ap.parse_args()
    now = dt.datetime.now(dt.timezone.utc)
    since = (dt.datetime.fromisoformat(args.since).replace(tzinfo=dt.timezone.utc)
             if args.since else now - dt.timedelta(days=40))
    archive = os.path.abspath(args.archive)

    history = local_history()
    try:
        server = server_tasks(since)
        server_note = f"{len(server)} finished jobs on Tripo's server"
    except Exception as e:  # offline or signed out: fall back to the local history
        server = {}
        server_note = f"Tripo's server list failed ({e}); using the local history only"
    jobs = {}
    for tid, t in server.items():
        jobs[tid] = dict(t)
    for tid, r in history.items():
        if r.get("created_at", "") < since.isoformat()[:19]:
            continue
        if tid in jobs or r.get("status") == "success":
            j = jobs.setdefault(tid, {"task_id": tid, "type": r.get("type"), "created_at": r.get("created_at")})
            j["name"] = r.get("name")
            j.setdefault("credits_consumed", r.get("credits_consumed"))

    def folder_for(j):
        return os.path.join(archive, "tasks", (j.get("created_at") or "unknown")[:10],
                            f"{slug(j.get('name') or j.get('type'))}-{j['task_id'][:8]}")

    have = archived(archive)
    need = sorted((t for t in jobs if t not in have), key=lambda t: jobs[t].get("created_at") or "")
    print(f"{server_note}; {len(jobs)} successful jobs since {since.date()}; "
          f"{len(have)} already in the archive; {len(need)} not yet.")

    if args.mode == "check":
        for tid in need:
            j = jobs[tid]
            age = (now - dt.datetime.fromisoformat(j["created_at"].replace("Z", "+00:00"))).days \
                if j.get("created_at") else "?"
            print(f"  NOT SAVED  {tid}  {j.get('type')}  {j.get('name') or '-'}  {age} days old")
        sys.exit(1 if need else 0)

    copies = find_copies(need, history, archive)
    cloned, downloaded, failed = [], [], []
    for tid, src in copies.items():
        (cloned if clone_into(src, folder_for(jobs[tid]), tid) else failed).append(tid)
    to_get = [t for t in need if t not in copies or t in failed]
    failed = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        results = pool.map(lambda t: (t, download_into(t, folder_for(jobs[t]))), to_get)
        for tid, err in results:
            if err is None:
                downloaded.append(tid)
            else:
                failed.append((tid, err))
                dst = folder_for(jobs[tid])
                if os.path.isdir(dst) and not complete(dst, tid):
                    shutil.rmtree(dst)  # only a folder this run made, so the next run retries cleanly

    # The index: one entry per archived job, oldest first.
    index_path = os.path.join(archive, "index.json")
    try:
        with open(index_path) as f:
            old = {e["task_id"]: e for e in json.load(f)}
    except (OSError, ValueError):
        old = {}
    entries = dict(old)
    for tid, folder in archived(archive).items():
        d = read_task_json(folder)
        inp = d.get("input") or {}
        parents = sorted({v for k, v in inp.items() if isinstance(v, str) and UUID.match(v)})
        j = jobs.get(tid, {})
        e = entries.get(tid, {})
        e.update({
            "task_id": tid,
            "created_at": d.get("created_at") or j.get("created_at"),
            "type": d.get("type") or j.get("type"),
            "name": j.get("name") or e.get("name"),
            "credits": d.get("credits_consumed", j.get("credits_consumed")),
            "folder": os.path.relpath(folder, archive),
            "files": [os.path.basename(n) for n in d.get("files") or []],
            "made_from": parents,
        })
        if tid in copies and tid in cloned:
            e["first_saved_at"] = copies[tid]
        entries[tid] = e
    os.makedirs(archive, exist_ok=True)
    with open(index_path + ".tmp", "w") as f:
        json.dump(sorted(entries.values(), key=lambda e: e.get("created_at") or ""), f, indent=1)
    os.replace(index_path + ".tmp", index_path)

    print(f"Cloned from copies already on this Mac: {len(cloned)}. Downloaded from Tripo: {len(downloaded)}. "
          f"Failed: {len(failed)}. Archive now holds {len(entries)} jobs: {archive}")
    for tid, err in failed:
        j = jobs[tid]
        print(f"  FAILED  {tid}  {j.get('type')}  {j.get('name') or '-'}  {err}")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
