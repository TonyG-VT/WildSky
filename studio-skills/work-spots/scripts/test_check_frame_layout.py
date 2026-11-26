#!/usr/bin/env python3
"""Offline self-test for check_frame_layout.py. Run:
  /opt/homebrew/bin/python3 -I test_check_frame_layout.py
It writes small layout files to a temporary folder, runs the checker on each and checks the
flags and exit codes. It prints "selftest passed" and exits 0, or names the first failure and exits 1.
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
CHECKER = os.path.join(HERE, "check_frame_layout.py")


def run(tmp, data, *args):
    path = os.path.join(tmp, "layout.json")
    with open(path, "w", encoding="utf-8") as f:
        f.write(data if isinstance(data, str) else json.dumps(data))
    out = os.path.join(tmp, "report.json")
    if os.path.exists(out):
        os.remove(out)
    p = subprocess.run([sys.executable, "-I", CHECKER, path, "--out", out, *args], capture_output=True, text=True)
    report = None
    if os.path.exists(out):
        with open(out, encoding="utf-8") as f:
            report = json.load(f)
    return p.returncode, report, p.stdout + p.stderr


def flags(report, frame=0):
    return sorted((fl["flag"], fl["thing"], fl.get("and", fl.get("by", ""))) for fl in report["frames"][frame]["flags"])


def expect(cond, what, detail=""):
    if not cond:
        print("FAILED: %s\n%s" % (what, detail))
        sys.exit(1)


def main():
    with tempfile.TemporaryDirectory() as tmp:
        caption = {"left": 600, "top": 960, "right": 1320, "bottom": 1050}

        # 1. A clean frame: three spaced things, well inside, clear of the caption.
        clean = {"width": 1920, "height": 1080, "frames": [{"name": "clean", "covers": {"caption": caption},
                 "things": {"a.1": {"x": 400, "y": 400, "r": 40}, "a.2": {"x": 600, "y": 400, "r": 40},
                            "slate": {"left": 900, "top": 300, "right": 1200, "bottom": 500}}}]}
        code, rep, text = run(tmp, clean)
        expect(code == 0 and rep["counts"] == {}, "a clean frame passes", text)

        # 2. One frame with every kind of fault.
        bad = {"width": 1920, "height": 1080, "frames": [{"name": "bad", "covers": {"caption": caption},
               "safe": {"left": 0.05, "top": 0.08, "right": 0.95, "bottom": 0.85},
               "things": {
                   "edge": {"x": 1900, "y": 500, "r": 40},          # partly off the right edge
                   "under": {"x": 960, "y": 1000, "r": 30},         # on the caption card
                   "p.1": {"x": 300, "y": 300, "r": 40},            # p.1 and p.2 overlap
                   "p.2": {"x": 350, "y": 300, "r": 40},
                   "tiny": {"x": 1200, "y": 300, "r": 8},           # too small with --min-r 20
                   "gone": None}}]}                                   # no screen spot
        code, rep, text = run(tmp, bad, "--min-r", "20")
        got = flags(rep)
        expect(code == 1, "a bad frame exits 1", text)
        for want in [("off", "edge", ""), ("covered", "under", "caption"), ("close", "p.1", "p.2"),
                     ("small", "tiny", ""), ("missing", "gone", ""), ("unsafe", "edge", ""), ("unsafe", "under", "")]:
            expect(want in got, "flag %s" % (want,), json.dumps(got))
        expect(("off", "p.1", "") not in got and ("covered", "p.1", "caption") not in got, "no false flags on p.1", json.dumps(got))

        # 3. --centre judges only the middle: "edge" has its middle on the picture, so it isn't off.
        code, rep, text = run(tmp, bad, "--centre")
        got = flags(rep)
        expect(("off", "edge", "") not in got and ("covered", "under", "caption") in got, "--centre judges the middle", json.dumps(got))

        # 4. --min-gap: 120 px apart edge to edge passes at 100 and fails at 150.
        pair = {"frames": [{"name": "pair", "things": {"q.1": {"x": 100, "y": 100, "r": 40}, "q.2": {"x": 300, "y": 100, "r": 40}}}]}
        code100, _, t1 = run(tmp, pair, "--min-gap", "100")
        code150, rep150, t2 = run(tmp, pair, "--min-gap", "150")
        expect(code100 == 0 and code150 == 1 and ("close", "q.1", "q.2") in flags(rep150), "--min-gap bar", t1 + t2)

        # 5. --spacing group compares only things of one kind; boxes and circles mix.
        mixed = {"frames": [{"name": "mixed", "things": {"rider.1": {"x": 500, "y": 500, "r": 40},
                 "seat.1": {"left": 480, "top": 480, "right": 560, "bottom": 560}}}]}
        code_all, rep_all, t3 = run(tmp, mixed)
        code_grp, _, t4 = run(tmp, mixed, "--spacing", "group")
        expect(code_all == 1 and ("close", "rider.1", "seat.1") in flags(rep_all) and code_grp == 0, "--spacing group", t3 + t4)

        # 6. --cover-min lets a sliver through: 10% of the circle under the caption.
        sliver = {"frames": [{"name": "sliver", "covers": {"caption": caption}, "things": {"s.1": {"x": 960, "y": 935, "r": 40}}}]}
        code0, rep0, t5 = run(tmp, sliver)
        code25, _, t6 = run(tmp, sliver, "--cover-min", "0.25")
        share = rep0["frames"][0]["flags"][0]["share"] if rep0 and rep0["frames"][0]["flags"] else None
        expect(code0 == 1 and code25 == 0 and share is not None and 0.05 < share < 0.25, "--cover-min", t5 + t6)

        # 7. Riverheart's settled-walk log: its caption box becomes a cover; entries without a layout are skipped.
        walk = {"log": [{"ask": "walk.quay", "layout": None},
                        {"ask": "x.1", "picture": "07.png", "layout": {"things": {
                            "pebble.0": {"x": 832, "y": 357, "r": 39, "off": False, "underCaption": False},
                            "rider.1": {"x": 960, "y": 1000, "r": 30, "off": False, "underCaption": True}},
                            "caption": caption}}]}
        code, rep, text = run(tmp, walk, "--centre")
        expect(code == 1 and len(rep["frames"]) == 1 and flags(rep) == [("covered", "rider.1", "caption")], "settled-walk format", text)

        # 8. Bad input exits 2.
        code, _, text = run(tmp, "{not json")
        expect(code == 2, "bad JSON exits 2", text)
        code, _, text = run(tmp, {"frames": [{"things": {"a": {"x": 1}}}]})
        expect(code == 2, "a spot without y exits 2", text)

    print("selftest passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
