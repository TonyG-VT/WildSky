"""One command for one character: rebuilds every output from the inputs (the source pack, the character's GLB, the
trellis spec), runs both checks, makes the renders, writes a short summary, and exits with 1 when a check fails.

Each step runs as its own Blender process (this same Blender, with the environment this one was started with, so
the studio's settings and Auto-Rig Pro stay on), in this order:
  measure_character  the character's skeleton and body (character.json)
  learn_source       the source pack's ladder, actor and clips (source/)
  retarget_arp       Auto-Rig Pro Quick Rig + Remap onto the character (work/retargeted.blend)
  grip_probe         the character's grip bar and flat press (grip_fit.json)
  fit_climb          the climb fitted to the trellis (<character>-climb.glb, test-trellis.glb, climb-fit.json)
  climb_check        the builder's check (climb-check[-TAG].json/.md)
  clearance_check    the lead's referee, unchanged (local/out/clearance-<character>[-TAG].json/.md and close-ups)
  render_climb       close-ups, contact sheets, the two videos
Everything goes into the character's own folder, local/out/<character>/ (or --out), so one character's run never
touches another's; nothing one character leaves behind is read by another's run.
With --final the character's final files are also copied, inside local/out/, to the usual names there
(<character>-climb.glb, test-trellis.glb, climb-check.json/.md, the two videos) and the referee is run there untagged
(local/out/clearance.json/.md); files already at those names are kept once in local/out/earlier/ first.
--from STEP starts at that step (the earlier steps' outputs in the character's folder are used as they are).
Run: Blender -b --python-exit-code 1 --python tools/anim/run_all.py -- --character CHAR.glb [--source NAME]
     [--tag T] [--final] [--from STEP] [--no-renders]
"""
import json
import os
import shutil
import subprocess
import sys
import time

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

C.setup()
A = C.args()
TAG = C.opt("--tag", "")
SRC = C.opt("--source")
FINAL = "--final" in A
RENDERS = "--no-renders" not in A
FROM = C.opt("--from")
log = C.Log("run_all" + ("_" + TAG if TAG else ""))
BL = bpy.app.binary_path
HERE = os.path.dirname(os.path.abspath(__file__))
STEM = os.path.splitext(os.path.basename(C.CHAR))[0]
OUT = C.out()
base = ["--character", C.CHAR, "--out", OUT]
tag = ["--tag", TAG] if TAG else []
SFX = ("-" + TAG) if TAG else ""          # round 7: a tagged fit writes tagged names only; every step reads those
ref_tag = STEM + ("-" + TAG if TAG else "")
STEPS = [("measure_character", base, True),
         ("learn_source", base + (["--source", SRC] if SRC else []), True),
         ("retarget_arp", base + (["--source", SRC] if SRC else []), True),
         ("grip_probe", base, True),
         ("fit_climb", base + tag + (["--source", SRC] if SRC else []), True),
         ("climb_check", base + tag, False),
         ("clearance_check", ["--clips", os.path.join(OUT, "%s-climb%s.glb" % (STEM, SFX)),
                              "--trellis", os.path.join(OUT, "test-trellis%s.glb" % SFX), "--tag", ref_tag,
                              "--renders", "12"], False)]
if RENDERS:
    STEPS.append(("render_climb", base + tag + ["all"], True))
if FROM:
    names = [s[0] for s in STEPS]
    if FROM not in names:
        raise SystemExit("--from: no step %r (steps: %s)" % (FROM, ", ".join(names)))
    STEPS = STEPS[names.index(FROM):]


def run(name, args):
    cmd = [BL, "-b", "--python-exit-code", "1", "--python", os.path.join(HERE, name + ".py"), "--"] + args
    t0 = time.time()
    with open(os.path.join(OUT, "logs", "run_all_%s.out" % name), "w") as f:
        r = subprocess.run(cmd, stdout=f, stderr=subprocess.STDOUT, env=dict(os.environ))
    return r.returncode, round(time.time() - t0, 1)


os.makedirs(os.path.join(OUT, "logs"), exist_ok=True)
done, failed_build, failed_checks = [], None, []
for name, args, is_build in STEPS:
    log("step", name)
    rc, sec = run(name, args)
    done.append(dict(step=name, exit=rc, seconds=sec))
    log("  exit", rc, "in", sec, "s")
    if rc != 0 and is_build:
        failed_build = name
        break
    if rc != 0:
        failed_checks.append(name)

# the checks' own verdicts, from what they wrote
summary = dict(character=STEM, tag=TAG, out=C.rel(OUT), steps=done, failed_build=failed_build)
cc = os.path.join(OUT, "climb-check" + ("-" + TAG if TAG else "") + ".json")
if os.path.exists(cc):
    res = C.read_json(cc)
    summary["climb_check"] = dict(passed=res.get("passed"), fails=res.get("fails"), worst={
        k: v["value"] for k, v in res.get("worst", {}).items() if not k.startswith("inside|")})
    if res.get("passed") is False and "climb_check" not in failed_checks:
        failed_checks.append("climb_check")
cl = C.out_root("clearance-%s.json" % ref_tag)
if os.path.exists(cl):
    res = C.read_json(cl)
    summary["clearance_check"] = dict(result=res.get("result"), runs=len(res.get("runs", [])),
                                      deepest_mm=max([r.get("deepest_mm", 0) for r in res.get("runs", [])] or [0]),
                                      seams_mm=res.get("seams_mm"), joins_mm=res.get("joins_mm"))
    if res.get("result") != "pass" and "clearance_check" not in failed_checks:
        failed_checks.append("clearance_check")
summary["failed_checks"] = failed_checks

if FINAL and failed_build is None:
    # the files already at the usual names are kept first, every time, in local/out/earlier/<their date and time>/
    # (round 3 kept them only the first time, so a second --final overwrote what the first had put there)
    names = ("%s-climb.glb" % STEM, "test-trellis.glb", "climb-check.json", "climb-check.md", "clearance.json",
             "clearance.md", "climb-side.mp4", "climb-threequarter.mp4", "climb-fit.json", "trellis.json")
    there = [fn for fn in names if os.path.exists(C.out_root(fn))]
    if there:
        stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(os.path.getmtime(C.out_root(there[0]))))
        keep = C.out_root("earlier", stamp, "x")[:-1]
        for fn in there:
            if not os.path.exists(os.path.join(keep, fn)):
                shutil.copy2(C.out_root(fn), os.path.join(keep, fn))
    for fn in ("%s-climb.glb" % STEM, "test-trellis.glb", "climb-fit.json"):
        src = os.path.join(OUT, fn.replace(".", SFX + ".", 1) if SFX else fn)
        if os.path.exists(src):
            shutil.copy2(src, C.out_root(fn))
    for ext in ("json", "md"):
        src = os.path.join(OUT, "climb-check" + ("-" + TAG if TAG else "") + "." + ext)
        if os.path.exists(src):
            shutil.copy2(src, C.out_root("climb-check." + ext))
    rc, sec = run("clearance_check", ["--renders", "12", "--clips", C.out_root("%s-climb.glb" % STEM),
                                      "--trellis", C.out_root("test-trellis.glb")])
    summary["usual_names"] = dict(files=["%s-climb.glb" % STEM, "test-trellis.glb", "climb-check.json", "climb-check.md",
                                       "clearance.json", "clearance.md"], referee_exit=rc, seconds=sec)
    for fn in ("climb-side.mp4", "climb-threequarter.mp4"):
        src = os.path.join(OUT, fn.replace(".mp4", SFX + ".mp4"))
        if os.path.exists(src):
            shutil.copy2(src, C.out_root(fn))

name = "run-summary" + ("-" + TAG if TAG else "")
C.write_json(os.path.join(OUT, name + ".json"), summary)
md = ["# %s: run summary%s" % (STEM, " (" + TAG + ")" if TAG else ""), "",
      "| Step | Exit | Seconds |", "|---|---|---|"] + ["| %s | %s | %s |" % (d["step"], d["exit"], d["seconds"]) for d in done]
if "climb_check" in summary:
    md += ["", "Builder's check: %s" % ("pass" if summary["climb_check"]["passed"] else "FAIL: %s" % summary["climb_check"]["fails"])]
if "clearance_check" in summary:
    s = summary["clearance_check"]
    md += ["", "Referee (clearance_check.py): %s, %d runs over the tolerance, deepest %.1f mm" % (s["result"], s["runs"], s["deepest_mm"])]
if failed_build:
    md += ["", "Stopped: the step %s failed (see logs/run_all_%s.out)." % (failed_build, failed_build)]
with open(os.path.join(OUT, name + ".md"), "w") as f:
    f.write("\n".join(md) + "\n")
log("summary", json.dumps(summary)[:2000])
log.done()
if failed_build or failed_checks:
    sys.exit(1)
