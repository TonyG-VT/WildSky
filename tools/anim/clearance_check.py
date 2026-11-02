"""The lead's clearance check: how far any skin goes inside the trellis. Written apart from climb_check.py, as its referee.

Reads the clips GLB and the trellis GLB. Every solid's shape comes from the trellis meshes themselves: the rungs,
rails and brackets as cylinders along their longest side, everything else (the wall, the roof slab, the ground) as
boxes. For every frame of every clip, the loops at each of their places on the trellis, it finds each run of frames
in which one body part (left or right fingers, hand, arm, leg, foot; the head; the body) sits more than the
tolerance inside one solid, and says how many of those frames the clip's own contacts put that limb on that solid.
Also measures the loop seams and the four joins between the six climb clips, as the largest vertex jump.
Writes local/out/clearance.json and clearance.md (with --tag, clearance-TAG.*); with --renders N, side-view
close-ups of the N worst runs (one per clip, part and kind of solid) in local/out/clearance[-TAG]/, after deleting
that folder's close-ups from an earlier run. Frames are the clips' own (the fps in their extras; 30 if none).
Exits with 1 when any run goes deeper than the tolerance.
Run: Blender -b --python-exit-code 1 --python tools/anim/clearance_check.py -- [--tag T] [--tol-mm 2]
     [--clips local/out/skywright-climb.glb] [--trellis local/out/test-trellis.glb] [--renders 12]
It needs no add-ons (plain Blender with --factory-startup works too) and imports nothing from tools/anim, so a change
to the scripts it checks can't change what it measures.
"""
import json
import os
import re
import sys
import time

import bpy
import numpy as np

class C:
    """The few helpers this check needs, kept here so that it shares no code with the scripts it referees."""
    ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))   # the repo

    @staticmethod
    def args():
        return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []

    @staticmethod
    def out(*parts):
        p = os.path.join(C.ROOT, "local", "out", *parts)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        return p

    class Log:
        def __init__(self, name):
            self.f, self.t0 = open(C.out("logs", name + ".log"), "w"), time.time()

        def __call__(self, *a):
            s = " ".join(str(x) for x in a)
            print(s, flush=True)
            self.f.write(s + "\n")
            self.f.flush()

        def done(self):
            self("done in", round(time.time() - self.t0, 1), "s")
            self.f.close()

    @staticmethod
    def empty_scene(fps):
        bpy.ops.wm.read_homefile(use_empty=True)
        sc = bpy.context.scene
        sc.render.fps, sc.render.fps_base = fps, 1.0
        return sc

    @staticmethod
    def import_glb(path):
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        return [o for o in bpy.data.objects if o not in before]

    @staticmethod
    def write_json(path, data):
        with open(path, "w") as f:
            json.dump(data, f, indent=1)


A = C.args()


def opt(name, default):
    return A[A.index(name) + 1] if name in A else default


TAG = opt("--tag", "")
TOL = float(opt("--tol-mm", 2.0)) / 1000
CLIPS = opt("--clips", C.out("skywright-climb.glb"))
TRELLIS = opt("--trellis", C.out("test-trellis.glb"))
RENDERS = int(opt("--renders", 0))
NAME = "clearance" + ("-" + TAG if TAG else "")
log = C.Log("clearance_check" + ("_" + TAG if TAG else ""))
ORDER = ["climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down", "climb_off_bottom"]
PARTS = (("Thumb|Index|Mid[123]|Ring|Pinky", "fingers"), ("Hand|PalmSocket|PinchSocket", "hand"),
         ("Forearm|Upperarm|Elbow|Clavicle", "arm"), ("Foot|Toe", "foot"), ("Thigh|Calf|Knee", "leg"),
         ("Head|Neck|Facial|Eye", "head"))

raw = open(CLIPS, "rb").read()
gltf = json.loads(raw[20:20 + int.from_bytes(raw[12:16], "little")])
extras = {an["name"]: an.get("extras", {}) for an in gltf.get("animations", [])}
FPSS = sorted({float(e["fps"]) for e in extras.values() if e.get("fps")})
if len(FPSS) > 1:
    raise SystemExit("the clips have different frame rates: %s" % FPSS)
FPS = int(round(FPSS[0])) if FPSS else 30      # the clips' own rate, so a 60 fps export is checked on every frame
sc = C.empty_scene(FPS)
log("fps", FPS)
trellis =[o for o in C.import_glb(TRELLIS) if o.type == "MESH"]
solids = []
for o in trellis:
    w = np.array([tuple(o.matrix_world @ v.co) for v in o.data.vertices])
    lo, hi = w.min(0), w.max(0)
    if o.name.split(".")[0] in ("rung", "rail", "bracket"):
        a = int(np.argmax(hi - lo))
        b, c = [i for i in range(3) if i != a]
        mid = (lo + hi) / 2
        solids.append((o.name, "cyl", (a, b, c, mid[b], mid[c], (hi[b] - lo[b]) / 2, lo[a], hi[a])))
    else:
        solids.append((o.name, "box", (lo, hi)))
rung_z = sorted(p[4] if p[2] == 2 else p[3] for n, k, p in solids if n.startswith("rung."))   # the rungs' heights
spacing = float(np.median(np.diff(rung_z))) if len(rung_z) > 1 else 0.0
log("solids", len(solids), "rungs", len(rung_z), "spacing", round(spacing, 5))


def inside(P, kind, p):
    """How deep each point is inside the solid (negative: outside)."""
    if kind == "cyl":
        a, b, c, mb, mc, r, lo, hi = p
        return np.where((P[:, a] >= lo) & (P[:, a] <= hi), r - np.hypot(P[:, b] - mb, P[:, c] - mc), -1.0)
    lo, hi = p
    ins = np.all((P > lo) & (P < hi), axis=1)
    return np.where(ins, np.minimum((P - lo).min(1), (hi - P).min(1)), -1.0)


before = set(bpy.data.objects)
C.import_glb(CLIPS)
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE")
skin = next(o for o in new if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers))
for o in new:
    if o.type == "MESH" and o is not skin:
        o.hide_render = True                      # socket markers
ad = arm.animation_data
for t in list(ad.nla_tracks):
    ad.nla_tracks.remove(t)
groups = [g.name for g in skin.vertex_groups]
bone = np.array([groups[max(v.groups, key=lambda g: g.weight).group] if len(v.groups) else "-"
                 for v in skin.data.vertices])


def part(b):
    kind = next((p for pat, p in PARTS if re.search(pat, b)), "body")
    return ("%s %s" % (b[0], kind)) if b[:2] in ("L_", "R_") and kind != "body" else kind


label = np.array([part(b) for b in bone])
NV = len(bone)
clips =[c for c in ORDER if c in bpy.data.actions] + sorted(a.name for a in bpy.data.actions if a.name not in ORDER)


def use(name):
    act = bpy.data.actions[name]
    ad.action = act
    if hasattr(ad, "action_slot") and len(act.slots):
        ad.action_slot = act.slots[0]
    return [int(round(x)) for x in act.frame_range]


def points(f):
    sc.frame_set(f)
    ev = skin.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    buf = np.empty(NV * 3)
    me.vertices.foreach_get("co", buf)
    M = np.array(ev.matrix_world)
    ev.to_mesh_clear()
    return buf.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3]


def places(ex):
    if not ex.get("loops"):
        return [0.0]
    return [k * abs(ex.get("rise_per_cycle_m", 0.0)) for k in range(int(ex.get("repeats_on_test_trellis", 1)))]


def on_solid(ex, lab, name, f, place):
    """Do the clip's contacts put this limb on this solid at frame f (at the given place)?"""
    m = re.match(r"([LR]) (fingers|hand|foot)$", lab)
    cj = ex.get("contacts_json") or {}
    cj = json.loads(cj) if isinstance(cj, str) else cj
    if not m:
        return False
    per_cycle = round(abs(ex.get("rise_per_cycle_m", 0.0)) / spacing) if spacing else 0
    for c in cj.get(m.group(1) + ("_foot" if m.group(2) == "foot" else "_hand"), []):
        if c["frames"][0] <= f <= c["frames"][1]:
            if c["kind"] == name or (c["kind"] == "rung" and name == "rung.%02d" % (c["rung"] + per_cycle * place)):
                return True
            if c["kind"] == "rail" and name == "rail.%s" % (c.get("rung") or m.group(1)):   # a rail hold: "rung" is its side
                return True
    return False


runs, seams, ends = [], {}, {}
for clip in clips:
    ex = extras.get(clip, {})
    pl = places(ex)
    f0, f1 = use(clip)
    live, first, last = {}, None, None
    for f in range(f0, f1 + 2):
        hit_now = set()
        if f <= f1:
            P = points(f)
            first = P if first is None else first
            last = P
            for k, dz in enumerate(pl):
                Q = P + (0.0, 0.0, dz)
                for name, kind, prm in solids:
                    d = inside(Q, kind, prm)
                    over = d > TOL
                    if not over.any():
                        continue
                    for lab in np.unique(label[over]):
                        dd = np.where(label == lab, d, -1.0)
                        i = int(dd.argmax())
                        key = (k, lab, name)
                        hit_now.add(key)
                        r = live.setdefault(key, {"clip": clip, "place": k, "part": lab, "solid": name, "start": f,
                                                  "end": f, "frames": 0, "contact_frames": 0, "deepest_mm": 0.0,
                                                  "at": f, "bone": "", "vertex": 0})
                        r["end"] = f
                        r["frames"] += 1
                        r["contact_frames"] += on_solid(ex, lab, name, f, k)
                        if dd[i] * 1000 > r["deepest_mm"]:
                            r.update(deepest_mm=round(float(dd[i]) * 1000, 2), at=f, bone=str(bone[i]), vertex=i)
        for key in [k for k in live if k not in hit_now]:
            runs.append(live.pop(key))
    ends[clip] = (first, last, ex, pl)
    if ex.get("loops"):
        seams[clip] = round(float(np.linalg.norm(last - (first + (0, 0, ex["rise_per_cycle_m"])), axis=1).max()) * 1000, 3)
    log(clip, "frames", f1 - f0 + 1, "places", len(pl), "runs so far", len(runs))

joins = {}
if all(c in ends for c in ORDER):
    up, down = ends["climb_up"], ends["climb_down"]
    rise_up, rise_down = up[2]["rise_per_cycle_m"], down[2]["rise_per_cycle_m"]
    pairs = {
        "climb_on_bottom -> climb_up": (ends["climb_on_bottom"][1], up[0]),
        "climb_up -> climb_off_top": (up[0] + (0, 0, len(up[3]) * rise_up), ends["climb_off_top"][0]),
        "climb_on_top -> climb_down": (ends["climb_on_top"][1], down[0] + (0, 0, -(len(down[3]) - 1) * rise_down)),
        "climb_down -> climb_off_bottom": (down[1], ends["climb_off_bottom"][0]),
    }
    joins = {k: round(float(np.linalg.norm(a - b, axis=1).max()) * 1000, 2) for k, (a, b) in pairs.items()}

runs.sort(key=lambda r: -r["deepest_mm"])
fail = [r for r in runs if r["deepest_mm"] > TOL * 1000]
worst = {}
for r in runs:
    k = (r["clip"], r["part"].split()[-1], re.sub(r"\.\w+$", "", r["solid"]))
    w = worst.setdefault(k, {"deepest_mm": 0.0, "runs": 0, "frames": 0, "contact_frames": 0})
    w["runs"] += 1
    w["frames"] += r["frames"]
    w["contact_frames"] += r["contact_frames"]
    if r["deepest_mm"] > w["deepest_mm"]:
        w.update(deepest_mm=r["deepest_mm"], at="%s f%d" % (r["part"], r["at"]), solid=r["solid"], place=r["place"])

C.write_json(C.out(NAME + ".json"), {"clips": CLIPS, "trellis": TRELLIS, "tolerance_mm": TOL * 1000,
                                       "result": "fail" if fail else "pass", "runs": runs, "seams_mm": seams,
                                       "joins_mm": joins})
md = ["# Clearance check" + (" (" + TAG + ")" if TAG else ""), "",
      "Clips `%s`, trellis `%s`. Tolerance %.1f mm. **%s**: %d runs of frames with skin more than %.1f mm inside a "
      "solid (a run: one body part in one solid, frame after frame; loops counted at each of their places)."
      % (os.path.relpath(CLIPS, C.ROOT), os.path.relpath(TRELLIS, C.ROOT), TOL * 1000, "FAIL" if fail else "PASS",
         len(fail), TOL * 1000), "",
      "## Worst per clip, body part and kind of solid", "",
      "| Clip | Part | Into | Deepest mm | Where | Runs | Frames | Frames on it by contact |", "|---|---|---|---|---|---|---|---|"]
for clip in clips:
    for (c, p, s), w in sorted(((k, w) for k, w in worst.items() if k[0] == clip), key=lambda kw: -kw[1]["deepest_mm"]):
        md.append("| %s | %s | %s | %.1f | %s, %s, place %d | %d | %d | %d |" % (
            c, p, s, w["deepest_mm"], w["at"], w["solid"], w["place"], w["runs"], w["frames"], w["contact_frames"]))
md += ["", "## Seams and joins (largest vertex jump, mm)", ""]
md += ["- %s seam: %s" % (k, v) for k, v in seams.items()] + ["- %s: %s" % (k, v) for k, v in joins.items()]
md += ["", "## Every run deeper than the tolerance, deepest first" + (" (first 80)" if len(fail) > 80 else ""), "",
       "| Clip | Place | Part | Bone | Solid | Frames | Deepest mm | At | Frames on it by contact |",
       "|---|---|---|---|---|---|---|---|---|"]
for r in fail[:80]:
    md.append("| %s | %d | %s | %s | %s | %d-%d | %.1f | %d | %d of %d |" % (
        r["clip"], r["place"], r["part"], r["bone"], r["solid"], r["start"], r["end"], r["deepest_mm"], r["at"],
        r["contact_frames"], r["frames"]))
with open(C.out(NAME + ".md"), "w") as f:
    f.write("\n".join(md) + "\n")
log("result", "fail" if fail else "pass", "runs over", len(fail), "seams", seams, "joins", joins)

RDIR = os.path.dirname(C.out(NAME, "x.png"))
for fn in os.listdir(RDIR):                       # an earlier run's close-ups (only the names this check writes)
    if re.match(r"\d\d_climb_\w+_f\d{3}\.png$", fn):
        os.remove(os.path.join(RDIR, fn))
if not os.listdir(RDIR):
    os.rmdir(RDIR)

if RENDERS:
    sc.render.engine = "BLENDER_WORKBENCH"
    sc.display.shading.light = "STUDIO"
    sc.display.shading.color_type = "TEXTURE"
    sc.render.resolution_x, sc.render.resolution_y = 800, 600
    sc.render.use_stamp = True
    for s in ("date", "time", "render_time", "frame", "frame_range", "memory", "hostname", "camera", "lens",
              "scene", "marker", "filename", "sequencer_strip", "peak_memory", "seed"):
        if hasattr(sc.render, "use_stamp_" + s):
            setattr(sc.render, "use_stamp_" + s, False)
    sc.render.use_stamp_note = True
    sc.render.stamp_font_size = 22
    cam = bpy.data.objects.new("clearance_cam", bpy.data.cameras.new("clearance_cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 0.32
    sc.collection.objects.link(cam)
    sc.camera = cam
    shown, picked = set(), []
    for r in fail:
        k = (r["clip"], r["part"], re.sub(r"\.\w+$", "", r["solid"]))
        if k not in shown:
            shown.add(k)
            picked.append(r)
    z0 = arm.location.z
    for n, r in enumerate(picked[:RENDERS]):
        ex = extras.get(r["clip"], {})
        use(r["clip"])
        arm.location.z = z0 + places(ex)[r["place"]]
        v = points(r["at"])[r["vertex"]]
        side = 1.0 if v[1] >= 0 else -1.0                 # look along the rungs from the part's own side
        cam.location = (v[0] - 0.05, v[1] + side * 1.2, v[2] + 0.02)
        cam.rotation_euler = (np.pi / 2, 0, np.pi if side > 0 else 0)
        hide = r["solid"].startswith("rung.")             # seen along a rung, a rail would cover its end
        for o in trellis:
            if o.name.startswith(("rail.", "bracket.")):
                o.hide_render = hide
        sc.render.stamp_note_text = "%s f%d  %s (%s) %.1f mm into %s  frames %d-%d%s" % (
            r["clip"], r["at"], r["part"], r["bone"], r["deepest_mm"], r["solid"], r["start"], r["end"],
            "  (rails hidden)" if hide else "")
        sc.render.filepath = C.out(NAME, "%02d_%s_f%03d.png" % (n, r["clip"], r["at"]))
        bpy.ops.render.render(write_still=True)
        arm.location.z = z0
    log("renders", min(RENDERS, len(picked)))
log.done()
if fail:
    sys.exit(1)
