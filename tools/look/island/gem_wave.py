#!/usr/bin/env python3
"""Run a wave of Gemini picture jobs, at most N at a time, and wait for all of them.

  gem_wave.py JOB_DIR BRIEF_DIR MANIFEST.json REF_DIR [--n 6] [--tries 2] [--suffix concept] [NAME ...]

Each NAME (default: every key of MANIFEST.json) is the brief BRIEF_DIR/NAME.SUFFIX.txt with the reference pictures
MANIFEST[NAME] (file names in REF_DIR). Each job runs tools/look/gem_image.py into JOB_DIR/NAME/ and its pictures land
as JOB_DIR/NAME/NAME-1.jpg, -2.jpg. A job that ends with no picture is started once more (Gemini reports SUCCESS with
no picture when its allowance runs out; count files, not the status). Prints one line per finished job and writes
JOB_DIR/wave.json. Start it detached and poll wave.json: a wave of 13 takes about 10 to 20 minutes.
"""
import json
import os
import subprocess
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
GEM = os.path.join(HERE, "..", "gem_image.py")


def main():
    args = sys.argv[1:]
    opts = {"--n": "6", "--tries": "2", "--suffix": "concept", "--retries": "1"}
    rest = []
    i = 0
    while i < len(args):
        if args[i] in opts:
            opts[args[i]] = args[i + 1]
            i += 2
        else:
            rest.append(args[i])
            i += 1
    job_dir, brief_dir, manifest_file, ref_dir = rest[:4]
    names = rest[4:]
    manifest = json.load(open(manifest_file))
    names = names or list(manifest)
    n = int(opts["--n"])
    env = dict(os.environ, GEM_TRIES=opts["--tries"], GEM_ROLE=os.environ.get("GEM_ROLE", "concept frame painter"))
    queue = [(name, 0) for name in names]
    running = {}
    done = {}
    t0 = time.time()
    while queue or running:
        while queue and len(running) < n:
            name, attempt = queue.pop(0)
            jd = os.path.join(job_dir, name)
            os.makedirs(jd, exist_ok=True)
            brief = os.path.join(brief_dir, f"{name}.{opts['--suffix']}.txt")
            refs = [os.path.join(ref_dir, r) for r in manifest.get(name, [])]
            tag = name if attempt == 0 else f"{name}-r{attempt}"
            log = open(os.path.join(jd, tag + ".log"), "w")
            p = subprocess.Popen([sys.executable, GEM, jd, tag, brief, *refs], stdout=log, stderr=subprocess.STDOUT,
                                 stdin=subprocess.DEVNULL, env=env)
            running[p.pid] = (p, name, attempt, tag, time.time())
            print(f"[{time.time() - t0:6.0f}s] start {tag}", flush=True)
        time.sleep(5)
        for pid, (p, name, attempt, tag, ts) in list(running.items()):
            if p.poll() is None:
                continue
            del running[pid]
            jd = os.path.join(job_dir, name)
            pics = sorted(f for f in os.listdir(jd) if f.startswith(tag + "-") and f.endswith((".jpg", ".png")))
            print(f"[{time.time() - t0:6.0f}s] done  {tag}: exit {p.returncode}, {len(pics)} picture(s), {time.time() - ts:.0f}s", flush=True)
            if not pics and attempt < int(opts["--retries"]):
                queue.append((name, attempt + 1))
            else:
                done.setdefault(name, []).extend(os.path.join(jd, f) for f in pics)
        with open(os.path.join(job_dir, "wave.json"), "w") as f:
            json.dump({"done": done, "running": [v[3] for v in running.values()], "queued": [q[0] for q in queue],
                       "seconds": round(time.time() - t0)}, f, indent=1)
    print("wave finished:", sum(len(v) for v in done.values()), "pictures for", len(done), "jobs", flush=True)


if __name__ == "__main__":
    main()
