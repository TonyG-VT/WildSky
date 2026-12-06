"""Cuts the studio foot check's report (tools/art/foot_check.py, run by check_all.sh's feet stage) down to what the
M1 manifest needs: the spec's failure counts by rule, each rule's worst failure, and per clip and foot the planted
sole's pitch, the heel and ball heights while it should be flat, the deepest point, the slide and the loop seam.

The foot check's own foot_check.json keeps every frame (megabytes); this keeps the readings, so characters.json and
the README can quote them. Nothing here judges anything the foot check did not.

Usage: /opt/homebrew/bin/python3 -I -B feet_summary.py --fc WORK/fc_NAME/foot_check.json --tool FOOT_CHECK.py \
           --cmd "the options it ran with" --out art/3d/m1/characters/checks/feet/NAME.json
"""

import argparse
import hashlib
import json
import os


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for blk in iter(lambda: f.read(1 << 20), b""):
            h.update(blk)
    return h.hexdigest()


def worst(fails):
    """The failure with the largest magnitude, for a rule (values are numbers, or a list whose first is)."""
    def mag(f):
        v = f.get("value")
        if isinstance(v, list):
            v = v[0] if v else 0
        try:
            return abs(float(v))
        except (TypeError, ValueError):
            return 0.0
    return max(fails, key=mag)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--fc", required=True)
    p.add_argument("--tool", required=True)
    p.add_argument("--cmd", required=True)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    d = json.load(open(a.fc))
    spec = d.get("spec") or {}
    fails = spec.get("failures", [])
    by_rule = {}
    for f in fails:
        by_rule.setdefault(f["severity"], {}).setdefault(f["rule"], []).append(f)
    rules = {}
    for sev in ("S1", "S2", "S3"):
        for rule, fs in sorted(by_rule.get(sev, {}).items()):
            w = worst(fs)
            rules.setdefault(sev, {})[rule] = {
                "count": len(fs),
                "clips": sorted({f["action"] for f in fs}),
                "worst": {k: w.get(k) for k in ("action", "foot", "frames", "value", "limit", "unit", "note")},
            }
    clips = {}
    for name, act in d["actions"].items():
        feet = {}
        for side, ft in act["feet"].items():
            s = ft.get("summary", {})
            feet[side] = {k: s.get(k) for k in (
                "contact_pct", "touch_pct", "flat_pitch_med", "flat_pitch_worst", "flat_roll_worst", "flat_heel_mm",
                "flat_ball_mm", "deepest_mm", "deepest_frame", "deepest_region", "drift_max_mm", "slide_max_mm",
                "swing_clear_min_mm")}
        seam = act.get("seam") or {}
        clips[name] = {
            "class": act.get("class"),
            "cyclic": act.get("cyclic"),
            "frames": act.get("frames"),
            "travel_speed_mps": act.get("travel_speed_mps"),
            "seam": {k: seam.get(k) for k in ("mm", "deg", "verdict", "worst_point")} if seam else None,
            "feet": feet,
        }
    out = {
        "what": "the studio foot check (tools/art/foot_check.py) on this file, cut down by feet_summary.py",
        "tool": {"path": a.tool, "sha256": sha256(a.tool), "version": d.get("version")},
        "command_options": a.cmd,
        "file": d.get("model"),
        "file_sha256": sha256(d["model"]) if d.get("model") and os.path.exists(d["model"]) else None,
        "height_m": d.get("height_m"),
        "armature_scale": d.get("armature_scale"),
        "fps": d.get("fps"),
        "rest_lowest_mm": d.get("rest_lowest_mm"),
        "feet_at_rest": {side: {k: v for k, v in f.items() if not isinstance(v, (list, dict))}
                         for side, f in (d.get("feet") or {}).items()} if isinstance(d.get("feet"), dict) else None,
        "counts": spec.get("counts"),
        "rules": rules,
        "clips": clips,
        "conventions": "mm at the file's size; pitch + = toe up; heel/ball = the lowest boot point of that region "
                       "above the floor (negative = in the floor) on the frames the sole should be flat; drift = "
                       "how far a planted boot moves within one stance, after the clip's steady travel is taken out",
    }
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w") as f:
        json.dump(out, f, indent=1)
    c = spec.get("counts") or {}
    print(f"feet_summary {os.path.basename(a.out)}: S1 {c.get('S1')} / S2 {c.get('S2')} / S3 {c.get('S3')}, "
          f"{len(clips)} clips")


if __name__ == "__main__":
    main()
