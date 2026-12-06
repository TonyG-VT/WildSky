"""What run_all.py does after its steps, as a step of its own (for runs where each step was started by hand, as
round 4 had to: Devin's safety check refused run_all.py). Runs nothing itself.

Writes <out>/run-summary[-TAG].json/.md: each step's time (from its log's "done in" line), the builder's verdict
(climb-check[-TAG].json) and the referee's (local/out/clearance-<character>[-TAG].json, its deepest run from the
runs' deepest_mm). With --final also copies the character's final files to the usual names in local/out/, each with
the character in its name (round 8: <character>-climb.glb, <character>-climb-prejoin.json, <character>-test-trellis.glb,
<character>-climb-check.json/.md, <character>-climb-fit.json, the two videos <character>-climb-side.mp4 and
<character>-climb-threequarter.mp4), keeping whatever was at those names first in local/out/earlier/<its date and
time>/; the referee is then run on them untagged by its own command:
  clearance_check.py -- --renders 12 --clips local/out/<character>-climb.glb --trellis local/out/<character>-test-trellis.glb
Run: Blender -b --python-exit-code 1 --python tools/anim/publish_final.py -- --character CHAR.glb [--tag T] [--final]
"""
import json
import os
import re
import shutil
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

C.setup()
A = C.args()
TAG = C.opt("--tag", "")
FINAL = "--final" in A or "--force-final" in A
FORCE = "--force-final" in A
log = C.Log("publish_final" + ("_" + TAG if TAG else ""))
STEM = os.path.splitext(os.path.basename(C.CHAR))[0]
OUT = C.out()
sfx = ("_" + TAG) if TAG else ""
SFX = ("-" + TAG) if TAG else ""          # round 7: a tagged run's files carry the tag in their names
steps = []
# (round 7, Grok round 6 S3: the logs of the run it publishes, render_climb's under its tagged name)
for name, logname in (("measure_character", "measure_character"), ("learn_source", "learn_source"),
                      ("retarget_arp", "retarget_arp"), ("grip_probe", "grip_probe"),
                      ("fit_climb", "fit_climb" + sfx), ("climb_check", "climb_check" + sfx),
                      ("render_climb", "render_climb_all" + sfx)):
    p = os.path.join(OUT, "logs", logname + ".log")
    sec, when = None, None
    if os.path.exists(p):
        with open(p) as f:
            txt = f.read()
        m = re.findall(r"done in ([0-9.]+) s", txt)
        sec = float(m[-1]) if m else None
        when = time.strftime("%Y-%m-%d %H:%M", time.localtime(os.path.getmtime(p)))
    steps.append(dict(step=name, seconds=sec, log=C.rel(p) if os.path.exists(p) else None, finished=when))
summary = dict(character=STEM, tag=TAG, out=C.rel(OUT), steps=steps, started_by="run_all.py or individual Blender commands")
failed = []
cc = os.path.join(OUT, "climb-check" + ("-" + TAG if TAG else "") + ".json")
if os.path.exists(cc):
    res = C.read_json(cc)
    summary["climb_check"] = dict(passed=res.get("passed"), fails=res.get("fails"), worst={
        k: v["value"] for k, v in res.get("worst", {}).items() if not k.startswith("inside|")})
    if not res.get("passed"):
        failed.append("climb_check")
ref_tag = STEM + ("-" + TAG if TAG else "")
cl = C.out_root("clearance-%s.json" % ref_tag)
if os.path.exists(cl):
    res = C.read_json(cl)
    summary["clearance_check"] = dict(result=res.get("result"), runs=len(res.get("runs", [])),
                                      deepest_mm=max([r.get("deepest_mm", 0) for r in res.get("runs", [])] or [0]),
                                      seams_mm=res.get("seams_mm"), joins_mm=res.get("joins_mm"))
    if res.get("result") != "pass":
        failed.append("clearance_check")
# round 5 (Grok S2): a check whose file is missing counts as failed, and the step exits 1 (it wrote FAIL and exited 0)
missing = [nm for nm, p in (("climb_check", cc), ("clearance_check", cl)) if not os.path.exists(p)]
summary["failed_checks"] = failed
summary["missing_checks"] = missing
if FINAL and (failed or missing) and not FORCE:
    # round 7 (Grok round 6 S3): the usual names are not overwritten with a run whose checks fail (--force-final
    # copies anyway, and says so)
    log("not copied to the usual names: the checks fail (%s; --force-final copies anyway)" % (failed + missing))
    summary["usual_names"] = dict(copied=[], why="the checks fail: %s" % (failed + missing))
    FINAL = False
if FINAL:
    # round 8 (Grok round 7): the character in every name copied (<character>-test-trellis.glb,
    # <character>-climb-check.md and so on), so publishing one character no longer replaces the other's copies; the
    # files before round 8's names (test-trellis.glb, climb-check.json ...) are left where they are
    srcs = {"%s-climb.glb" % STEM: "%s-climb%s.glb" % (STEM, SFX),
            "%s-climb-prejoin.json" % STEM: "%s-climb-prejoin%s.json" % (STEM, SFX),
            "%s-test-trellis.glb" % STEM: "test-trellis%s.glb" % SFX,
            "%s-climb-side.mp4" % STEM: "climb-side%s.mp4" % SFX,
            "%s-climb-threequarter.mp4" % STEM: "climb-threequarter%s.mp4" % SFX,
            "%s-climb-fit.json" % STEM: "climb-fit%s.json" % SFX,
            "%s-climb-check.json" % STEM: "climb-check%s.json" % SFX,
            "%s-climb-check.md" % STEM: "climb-check%s.md" % SFX}
    there = [fn for fn in srcs if os.path.exists(C.out_root(fn))]
    kept = None
    if there:
        stamp = time.strftime("%Y%m%d-%H%M%S", time.localtime(os.path.getmtime(C.out_root(there[0]))))
        kept = C.out_root("earlier", stamp, "x")[:-1]
        for fn in there:
            if not os.path.exists(os.path.join(kept, fn)):
                shutil.copy2(C.out_root(fn), os.path.join(kept, fn))
    copied = []
    for fn, src_name in srcs.items():
        src_ = os.path.join(OUT, src_name)
        if os.path.exists(src_):
            shutil.copy2(src_, C.out_root(fn))
            copied.append(fn)
    summary["usual_names"] = dict(copied=copied, earlier_kept_in=C.rel(kept) if kept else None,
                                  referee="run untagged on them by its own command (clearance.json/.md)")
name = "run-summary" + ("-" + TAG if TAG else "")
C.write_json(os.path.join(OUT, name + ".json"), summary)
md = ["# %s: run summary%s" % (STEM, " (" + TAG + ")" if TAG else ""), "",
      "Step logs come from this tagged run, started by run_all.py or by individual Blender commands.", "",
      "| Step | Seconds | Finished | Log |", "|---|---|---|---|"] + [
    "| %s | %s | %s | %s |" % (s["step"], s["seconds"], s["finished"], s["log"]) for s in steps]
if "climb_check" in summary:
    md += ["", "Builder's check: %s" % ("pass" if summary["climb_check"]["passed"] else
                                        "FAIL: %s" % "; ".join(summary["climb_check"]["fails"]))]
if "clearance_check" in summary:
    s = summary["clearance_check"]
    md += ["", "Referee (clearance_check.py): %s, %d runs over the tolerance, deepest %.1f mm" % (
        s["result"], s["runs"], s["deepest_mm"])]
if FINAL:
    md += ["", "Copied to the usual names in local/out/: %s (earlier files kept in %s)." % (
        ", ".join(summary["usual_names"]["copied"]), summary["usual_names"]["earlier_kept_in"])]
if missing:
    md += ["", "Missing check files (counted as failed): %s" % ", ".join(missing)]
with open(os.path.join(OUT, name + ".md"), "w") as f:
    f.write("\n".join(md) + "\n")
log("summary", json.dumps(summary)[:1500])
log.done()
if failed or missing:
    sys.exit(1)
