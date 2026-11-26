#!/usr/bin/env python3
"""Check where the things a player must see sit in settled pictures.

What it does
  For each frame (one settled picture per ask), it reads each thing's screen spot and flags:
    missing  a listed thing has no screen spot (behind the camera, or not drawn)
    off      part of it lies outside the picture
    unsafe   part of it lies outside the frame's safe box (when the frame gives one)
    covered  part of it lies under a cover: a caption card, a panel, or any box the game logs
    close    two things are nearer than --min-gap px (0 = touching or overlapping), so they
             can't be told apart, counted or tapped one by one
    small    its radius (or half its shorter side) is under --min-r px (only when given)
  A spot is a circle {"x","y","r"} or a box {"left","top","right","bottom"}, in pixels from the
  picture's top left. With --centre, off and covered judge only the spot's middle, as
  Riverheart's settled walk does.

  It cannot see depth: a cover box drawn over a thing is reported as covering it, even if the
  thing stands in front of what the box marks. Use it for flat covers (captions, panels) and for
  boxes the game already knows are in front.

Input (one JSON file)
  1. generic:
     {"width": 1920, "height": 1080,
      "frames": [{"name": "ask 3", "picture": "03.png",
                  "things": {"pebble.1": {"x": 800, "y": 400, "r": 30}, "slate": {"left": 0, ...}, "gone": null},
                  "covers": {"caption": {"left": 600, "top": 960, "right": 1320, "bottom": 1050}},
                  "safe": {"left": 0.05, "top": 0.08, "right": 0.95, "bottom": 0.85}}]}
     A safe box with every value <= 1 is read as parts of the picture's width and height.
  2. Riverheart's settled-walk log (settled.json, from ~/ai-runs/riverheart/wed/check4/scripts/
     settled-walk.mjs): {"log": [{"ask", "picture", "layout": {"things": {...}, "caption": {...}}}]}.
     Its caption box becomes a cover named "caption". Its r is the tap target (at least 30 px).

Run
  /opt/homebrew/bin/python3 -I check_frame_layout.py LAYOUT.json [--out REPORT.json]
      [--size 1920x1080] [--min-gap 0] [--min-r PX] [--cover-min 0] [--centre]
      [--spacing all|group|off] [--only PREFIX,...] [--ignore PREFIX,...]
  --cover-min  report covered/off/unsafe only when more than this share of the spot is affected (0 to 1).
  --spacing    group: only things of one kind are compared (the id up to its last dot: pebble.3 -> pebble).
  Exit 0: nothing flagged. 1: something flagged (the summary lists it). 2: bad input.

Where it came from
  Written 2026-11-26 for the studio's work-spots skill, after Riverheart's settled walk
  (layout() in ~/ai-runs/riverheart/wed/check4/scripts/settled-walk.mjs) logged only "off the
  page" and "under the caption". Proven by test_check_frame_layout.py (offline) and by a run on a
  copy of check4's settled.json, where --centre gives the walk's own counts.
"""
import argparse
import json
import math
import sys

GRID = 21  # samples per side when measuring how much of a spot lies outside or under something


def spot_of(raw):
    """A spot as ('circle', x, y, r) or ('box', l, t, r, b); None when missing; raises on bad data."""
    if raw is None:
        return None
    if all(k in raw for k in ("left", "top", "right", "bottom")):
        l, t, r, b = (float(raw[k]) for k in ("left", "top", "right", "bottom"))
        if r < l or b < t:
            raise ValueError("box with right < left or bottom < top")
        return ("box", l, t, r, b)
    if all(k in raw for k in ("x", "y")):
        return ("circle", float(raw["x"]), float(raw["y"]), float(raw.get("r") or 0.0))
    raise ValueError("spot needs x and y (and r), or left, top, right and bottom")


def samples(s):
    """Points spread over a spot (its middle alone for a zero-size spot)."""
    if s[0] == "circle":
        _, x, y, r = s
        if r <= 0:
            return [(x, y)]
        pts = []
        for i in range(GRID):
            for j in range(GRID):
                px = x - r + 2 * r * (i + 0.5) / GRID
                py = y - r + 2 * r * (j + 0.5) / GRID
                if (px - x) ** 2 + (py - y) ** 2 <= r * r:
                    pts.append((px, py))
        return pts or [(x, y)]
    _, l, t, r, b = s
    return [(l + (r - l) * (i + 0.5) / GRID, t + (b - t) * (j + 0.5) / GRID) for i in range(GRID) for j in range(GRID)]


def middle(s):
    return (s[1], s[2]) if s[0] == "circle" else ((s[1] + s[3]) / 2, (s[2] + s[4]) / 2)


def inside(p, box):
    l, t, r, b = box
    return l <= p[0] <= r and t <= p[1] <= b


def share_outside(s, box, centre):
    pts = [middle(s)] if centre else samples(s)
    return sum(1 for p in pts if not inside(p, box)) / len(pts)


def share_under(s, box, centre):
    pts = [middle(s)] if centre else samples(s)
    return sum(1 for p in pts if inside(p, box)) / len(pts)


def gap(a, b):
    """Pixels between two spots' edges; negative when they overlap."""
    if a[0] == "circle" and b[0] == "circle":
        return math.hypot(a[1] - b[1], a[2] - b[2]) - a[3] - b[3]
    if a[0] == "box" and b[0] == "box":
        dx = max(b[1] - a[3], a[1] - b[3])
        dy = max(b[2] - a[4], a[2] - b[4])
        if dx < 0 and dy < 0:
            return max(dx, dy)
        return math.hypot(max(dx, 0), max(dy, 0))
    c, bx = (a, b) if a[0] == "circle" else (b, a)
    _, x, y, r = c
    _, l, t, rr, bb = bx
    dx = max(l - x, 0, x - rr)
    dy = max(t - y, 0, y - bb)
    if dx == 0 and dy == 0:
        return -r - min(x - l, rr - x, y - t, bb - y)
    return math.hypot(dx, dy) - r


def size_of(s):
    return s[3] if s[0] == "circle" else min(s[3] - s[1], s[4] - s[2]) / 2


def as_box(raw, width, height):
    s = spot_of(raw)
    if s is None or s[0] != "box":
        raise ValueError("a cover or safe box needs left, top, right and bottom")
    l, t, r, b = s[1:]
    if max(abs(l), abs(t), abs(r), abs(b)) <= 1.0:
        l, r, t, b = l * width, r * width, t * height, b * height
    return (l, t, r, b)


def load_frames(data, size):
    """The frames, the picture's width and height, from either input format."""
    width, height = size
    if isinstance(data, dict) and isinstance(data.get("frames"), list):
        width = int(data.get("width", width))
        height = int(data.get("height", height))
        return data["frames"], width, height
    if isinstance(data, dict) and isinstance(data.get("log"), list):
        frames = []
        for n, entry in enumerate(data["log"]):
            lay = entry.get("layout")
            if not lay or not isinstance(lay.get("things"), dict):
                continue
            covers = {"caption": lay["caption"]} if lay.get("caption") else {}
            frames.append({
                "name": "%s #%d" % (entry.get("ask") or entry.get("step") or "frame", n),
                "picture": entry.get("picture"),
                "things": lay["things"],
                "covers": covers,
            })
        return frames, width, height
    raise ValueError('expected {"frames": [...]} or a settled-walk log {"log": [...]}')


def wanted(thing_id, only, ignore):
    if only and not any(thing_id.startswith(p) for p in only):
        return False
    return not any(thing_id.startswith(p) for p in ignore)


def group_of(thing_id):
    return thing_id.rsplit(".", 1)[0] if "." in thing_id else thing_id


def check(frames, width, height, opts):
    picture = (0.0, 0.0, float(width), float(height))
    report = []
    for frame in frames:
        name = frame.get("name") or frame.get("picture") or "frame"
        flags = []
        covers = {k: as_box(v, width, height) for k, v in (frame.get("covers") or {}).items() if v}
        safe = as_box(frame["safe"], width, height) if frame.get("safe") else None
        spots = {}
        for thing_id, raw in sorted((frame.get("things") or {}).items()):
            if not wanted(thing_id, opts.only, opts.ignore):
                continue
            s = spot_of(raw)
            if s is None:
                flags.append({"flag": "missing", "thing": thing_id})
                continue
            spots[thing_id] = s
            out = share_outside(s, picture, opts.centre)
            if out > opts.cover_min:
                flags.append({"flag": "off", "thing": thing_id, "share": round(out, 3)})
            if safe:
                out_safe = share_outside(s, safe, opts.centre)
                if out_safe > opts.cover_min:
                    flags.append({"flag": "unsafe", "thing": thing_id, "share": round(out_safe, 3)})
            for cover_name, box in sorted(covers.items()):
                under = share_under(s, box, opts.centre)
                if under > opts.cover_min:
                    flags.append({"flag": "covered", "thing": thing_id, "by": cover_name, "share": round(under, 3)})
            if opts.min_r is not None and size_of(s) < opts.min_r:
                flags.append({"flag": "small", "thing": thing_id, "px": round(size_of(s), 1)})
        if opts.spacing != "off":
            ids = sorted(spots)
            for i, a in enumerate(ids):
                for b in ids[i + 1:]:
                    if opts.spacing == "group" and group_of(a) != group_of(b):
                        continue
                    g = gap(spots[a], spots[b])
                    if g < opts.min_gap:
                        flags.append({"flag": "close", "thing": a, "and": b, "gap": round(g, 1)})
        report.append({"frame": name, "picture": frame.get("picture"), "things": len(spots), "flags": flags})
    return report


def main(argv):
    ap = argparse.ArgumentParser(description="Check where the things a player must see sit in settled pictures.")
    ap.add_argument("layout", help="JSON file: generic frames, or Riverheart's settled-walk log")
    ap.add_argument("--out", help="write the full report here as JSON")
    ap.add_argument("--size", default="1920x1080", help="picture size when the file doesn't say (WxH)")
    ap.add_argument("--min-gap", type=float, default=0.0, help="least pixels between two things' edges")
    ap.add_argument("--min-r", type=float, default=None, help="least radius (or half the shorter side), px")
    ap.add_argument("--cover-min", type=float, default=0.0, help="share of a spot that may be off, unsafe or covered")
    ap.add_argument("--centre", action="store_true", help="judge off and covered by the spot's middle only")
    ap.add_argument("--spacing", choices=("all", "group", "off"), default="all")
    ap.add_argument("--only", default="", help="check only ids starting with these (comma separated)")
    ap.add_argument("--ignore", default="", help="skip ids starting with these (comma separated)")
    opts = ap.parse_args(argv)
    opts.only = [p for p in opts.only.split(",") if p]
    opts.ignore = [p for p in opts.ignore.split(",") if p]
    try:
        w, h = (int(v) for v in opts.size.lower().split("x"))
        with open(opts.layout, encoding="utf-8") as f:
            data = json.load(f)
        frames, width, height = load_frames(data, (w, h))
        report = check(frames, width, height, opts)
    except (OSError, ValueError, TypeError, KeyError) as e:
        print("bad input: %s" % e, file=sys.stderr)
        return 2
    counts = {}
    for fr in report:
        for fl in fr["flags"]:
            counts[fl["flag"]] = counts.get(fl["flag"], 0) + 1
    flagged = [fr for fr in report if fr["flags"]]
    if opts.out:
        with open(opts.out, "w", encoding="utf-8") as f:
            json.dump({"frames": report, "counts": counts, "picture": [width, height]}, f, indent=1)
    print("%d frames, %d with flags; %s" % (len(report), len(flagged),
          ", ".join("%s %d" % (k, counts[k]) for k in sorted(counts)) or "nothing flagged"))
    for fr in flagged[:40]:
        kinds = {}
        for fl in fr["flags"]:
            kinds.setdefault(fl["flag"], []).append(fl["thing"] + ("~" + fl["and"] if "and" in fl else ""))
        print("  %s: %s" % (fr["frame"], "; ".join("%s %s" % (k, ", ".join(v[:6]) + (" ..." if len(v) > 6 else "")) for k, v in sorted(kinds.items()))))
    if len(flagged) > 40:
        print("  ... %d more frames with flags (see --out)" % (len(flagged) - 40))
    return 1 if flagged else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
