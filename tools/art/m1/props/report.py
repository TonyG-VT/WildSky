"""Write art/3d/m1/props/props.json, the shared props' manifest, measured from the exported files themselves (the
.glb files as an engine reads them: glTF axes, metres, +Y up), with every file's size as it is, Brotli-compressed
(quality 11, the brotli tool) and gzip-compressed (level 9), and each prop's known flaws.

  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/props/report.py

Plain Python 3 + numpy (Blender's bundled Python has both) and /opt/homebrew/bin/brotli. Run checks.py first:
the manifest carries checks.json's counts.
"""
import gzip
import json
import os
import shutil
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbcheck as G  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "props")
BROTLI = shutil.which("brotli") or "/opt/homebrew/bin/brotli"
BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python"

PROPS = {
    "roost-frame": {
        "what": "The roost frame: two wooden posts on stone footings with two beams between them, brass plates, rope "
                "wraps, a pennant and a lantern; the ten perches stand on its beams at perch-spot.01 to .10.",
        "script": "tools/art/m1/props/roost_frame.py",
        "known_flaws": [
            "Tripo's frame was re-fitted by script to the perch layout: the span between the posts, the plain post "
            "between the beams and the footings are stretched or squashed (the footings to 0.14 m tall), so their "
            "wood texture is stretched there.",
            "Its collision is seven boxes (footings, posts, beams, pennant and lantern): they stand slightly proud of "
            "the round rope wraps and the brass plates.",
            "147 open edges in the visible mesh, all Tripo's own (its source model has the same 147).",
            "Tripo's textures shrunk to 2048 px; the metallic-roughness map is a 4.9 MB PNG.",
        ]},
    "perch": {
        "what": "The one shared perch: a square wooden pad 0.44 m x 0.44 m on a brass base plate with brass corner caps, "
                "made by script from tex.wood and tex.brass. Every build places one at each of the roost frame's ten "
                "perch spots.",
        "script": "tools/art/m1/props/perch.py",
        "known_flaws": []},
    "chalk-board": {
        "what": "Rafi's chalk board, blank: a slate in an oak frame hung from a rope bar on one post, a chalk tray "
                "made to his chalk clips, a tin bucket on a hook, a stone footing.",
        "script": "tools/art/m1/props/chalk_board.py",
        "known_flaws": [
            "The tray is a new block (the clips' exact tray) in Poly Haven's weathered planks tinted to the frame's "
            "colour, so its grain is cleaner than Tripo's frame around it; its back corners tuck 1 to 2 cm into the "
            "frame's stiles.",
            "The rope bar and the bucket's hook have no collision; the collision is four boxes (footing, post, board, "
            "bucket).",
            "129 open edges in Tripo's part of the mesh (its source model has 130).",
            "Tripo's textures shrunk to 2048 px; the metallic-roughness map is a 4.9 MB PNG.",
        ]},
    "trellis": {
        "what": "The brass-rung trellis, built exactly to the motion proof's trellis spec (17 rungs 0.21064 m apart, "
                "30 mm rungs and rails, rails 0.5 m apart running 0.737 m past the roof's top), turned so the climber "
                "stands on its +Z side. It stands at the bakery's trellis.mount.",
        "script": "tools/art/m1/props/trellis.py",
        "known_flaws": [
            "Its collision is one solid box from the rungs' front to the wall's face, from the ground to the roof "
            "slab's underside, plus a thin box round each rail above that: not the rungs and rails one by one.",
        ]},
    "barrel": {
        "what": "The barrel Nugget hides in: an old open-topped oak barrel with iron hoops and a rope looped round its "
                "middle, 0.95 m tall, its cavity 0.47 m deep. It moves in play (pushed, tipped over).",
        "script": "tools/art/m1/props/barrel.py",
        "known_flaws": [
            "The inner wall's texture is stretched about 2.6 times below the rim, where the cavity was deepened.",
            "Thin light lines show where the cavity's floor meets its wall in close views from above (Tripo's own "
            "painted edge).",
            "The collision is a 12-sided ring of wall pieces and a bottom: up to about 14 mm proud of the staves "
            "between its corners, and the rope loop and hoops stand 4 to 6 cm outside it at the loop.",
            "Tripo's textures shrunk to 2048 px; the metallic-roughness map is a 4.6 MB PNG.",
        ]},
    "dock": {
        "what": "The sky-dock: a short pier of weathered planks on timber posts and stone piers, three stairs up from the "
                "land end, low kerbs, mooring posts with brass caps, a lamp post with a brass lantern, a hand-cranked "
                "cargo crane at its far end, a crate, two sacks and a coil of rope. It stands at the island's edge, "
                "reaching out over it along +Z; the barrel stands at spot.barrel.",
        "script": "tools/art/m1/props/dock.py",
        "known_flaws": [
            "A few small Tripo shards poke up through the deck boards by the crane's foot and the land-end mooring "
            "posts, and two small lumps at the second sack's foot.",
            "Tripo's edge beams outside the kerbs (8 to 16 cm strips along both sides) have no collision; nor do the "
            "timber braces and the hanging bracket under the deck.",
            "The stone piers hang 0.76 m below the stairs' foot: they are meant to go down over the island's edge.",
            "The collision hulls of what stands on the deck (posts, crane, lamp, crate, sacks, coil) start 14 mm above "
            "the deck's top.",
            "The deck boards are Poly Haven planks tinted to Tripo's deck colour: cleaner than the rest of the dock.",
            "Stairs: each tread's collision starts where its top is flat, so the rounded nosings (the front 2 to 6 cm "
            "of each tread) have none; the upper treads' tops reach 2 to 4 cm past their collision at the ends, and "
            "slots of 1 to 3 cm stay there between the treads' collision and the stringers'.",
            "The stringers' collision (strips 8 cm long, each a hull) stands up to about 0.2 m over the stringers' "
            "uneven visible tops beside the second and third treads; someone walking up the very edge of the stairs "
            "could step onto it.",
            "332 open edges in Tripo's part of the mesh: 139 are Tripo's own, the rest where the rope railing's ropes "
            "were cut out.",
            "Tripo's textures shrunk to 2048 px; the metallic-roughness map is a 5.7 MB PNG.",
        ]},
    "collision-post": {
        "what": "The collision post: a plain wooden post 0.3 m across and 1.5 m high (64 sides), a test fixture for the "
                "first-play check.",
        "script": "tools/art/m1/props/collision_post.py",
        "known_flaws": []},
    "bakery": {
        "what": "Plum's bakery, walkable: build C (build A's code-built shell and one room with the oven, the counter, "
                "shelves, a table, sacks and a barrel, with Tripo's oven, sign, awning and chimney top), plus its "
                "yard in front of the door, closed by a low stone wall with one 1.5 m gate gap, and the trellis wing "
                "whose flat stone top is the roof's walkable part. The hinged door opens inward.",
        "script": "tools/art/m1/props/bakery/build_c.py (with bakery/build_a.py, common.py and m1.py)",
        "known_flaws": [
            "The main roof can be walked on: a step of 5 to 9 cm from the stone top's back-right corner (3.61 m up) "
            "gets onto it, and its collision's tile courses slope 23.5 degrees with steps of 4.6 cm between them, its "
            "slabs 30 degrees and its ridge stones and chimney top are flat, all under the 35 degree walkable limit (the "
            "roof's overall pitch is 30 degrees). The ground's wall.collision stands 9.5 m high so that no jump from it "
            "carries over the walls (art/3d/m1/world/README.md).",
            "The yard wall is 0.8 m high, inside the auto-mantle range (0.5 to 1.3 m): a player can climb over it as "
            "well as walk through the gate.",
            "The pivot is on the gate's outer face line; spot.yard_gate is 0.2 m inside it, on the paving.",
            "The roof slab's back 0.1 m runs into the gable and may show about 1 cm.",
            "The front-right corner post stands out 0.12 m beside the trellis wing.",
            "The door is exported closed; the build opens it (+88 degrees about its hinge node's +Y, inward).",
            "The doorway is a round-headed arch, its collision boxes: the arch's two upper corners (from 1.85 m up, "
            "beside the frames) have no collision, and the box over the door closes the arch's crown above 2.3 m.",
            "The grey stone top is a grey copy of the wall's stone texture.",
            "A 3 cm lip where the paving meets the ground at the gate; the paving is a slab with a 5 cm footing below "
            "the ground.",
            "No collision on the hanging sign (from 2.0 m up, outside the yard), the lantern, the awning, the pendant "
            "lamps and the small loaves.",
            "The trellis wing's face is 2.5 m wide; the motion proof's test scene's wall is 3.2 m (the climb clips "
            "use only the rungs, the wall's face and the roof slab, which match it).",
            "bakery.glb's materials glow_beads and lamp_glow use KHR_materials_emissive_strength (10 and 2.5); after "
            "import, check their emissive strength and set it to 10 and 2.5 if your importer dropped it. The extension is "
            "optional (not in extensionsRequired), so an importer without it still loads the file and draws them 10 and "
            "2.5 times dimmer.",
            "Rebuilding it needs two Tripo files outside the repo: ~/ai-runs/buildings-research/round2/tripo/"
            "t1b-texture/model.glb (108 MB) and ~/ai-runs/buildings-research/tripo/t3-interior/model/tripo-out/"
            "br-t3-interior-model-aa3e6c90/model.glb (87 MB).",
        ]},
}

TEXTURES = {
    "tex.brass": {"files": ["tex.brass_basecolor.png", "tex.brass_metallic-roughness.png", "tex.brass_normal.png"],
                  "what": "brushed brass with sparse darker patina, a tiling 1024 px PBR set made by script from noise "
                          "(metallic-roughness: G roughness, B metal; normal: OpenGL, green up, as glTF wants)"},
    "tex.wood": {"files": ["tex.wood_basecolor.png", "tex.wood_metallic-roughness.png", "tex.wood_normal.png"],
                 "what": "wood, a tiling 1024 px PBR set: Poly Haven's plywood (CC0) maps as they come, saved as PNG "
                         "(metallic-roughness: Poly Haven's ARM map, R occlusion, G roughness, B metal; normal: OpenGL)"},
    "tex.chalk": {"files": ["tex.chalk.png", "tex.chalk.json"],
                  "what": "one chalk stroke, white on a transparent background; the .json says how it is laid out"},
    "tex.chalk-digits": {"files": ["tex.chalk-digits.png", "tex.chalk-digits.json"],
                         "what": "chalk digits 0 to 9 in one image; the .json gives each digit's rectangle in pixels and UVs"},
    "tex.grass-blade": {"files": ["tex.grass-blade.png", "tex.grass-blade.json"],
                        "what": "one grass blade on a transparent background; the .json says how it is laid out"},
}


def sizes(path, compress=True):
    out = {"bytes": os.path.getsize(path)}
    if compress:
        data = open(path, "rb").read()
        out["gzip9_bytes"] = len(gzip.compress(data, compresslevel=9, mtime=0))
        if os.path.exists(BROTLI):
            r = subprocess.run([BROTLI, "-q", "11", "-c", path], capture_output=True, check=True)
            out["brotli_q11_bytes"] = len(r.stdout)
    return out


def rel(path):
    return os.path.relpath(path, OUT)


def file_entry(path, role, compress=True):
    e = {"path": rel(path), "role": role}
    e.update(sizes(path, compress))
    return e


def rnd(v, n=5):
    return [round(float(x), n) for x in v]


def parents(js):
    p = {}
    for i, n in enumerate(js["nodes"]):
        for c in n.get("children", []):
            p[c] = i
    return p


def prop_entry(pid, info):
    folder = os.path.join(OUT, pid)
    glb = os.path.join(folder, pid + ".glb")
    s = G.summary(glb)
    js, bn = G.load(glb)
    W = G.world_nodes(js)
    par = parents(js)
    root_name = s["root_nodes"][0]
    files = [file_entry(glb, "model: plain glTF 2.0 binary, what the engines load")]
    files.append(file_entry(os.path.join(folder, pid + ".blend"), "source: Blender 5.2 file the .glb was exported from",
                            compress=False))
    rdir = os.path.join(folder, "renders")
    for f in sorted(os.listdir(rdir)):
        if f.endswith(".png"):
            files.append(file_entry(os.path.join(rdir, f), "render for review (beside the Skywright)", compress=False))
    # every visible vertex, for the footprint
    vis = [G.mesh_tris(js, bn, js["nodes"][i]["mesh"], M)[0] for name, (i, M) in W.items()
           if "mesh" in js["nodes"][i] and not name.endswith(".collision")]
    allp = np.concatenate(vis)
    markers = []
    for name, m in s["markers"].items():
        if name == root_name:
            continue
        i = W[name][0]
        n = js["nodes"][i]
        markers.append({"name": name, "position_m": m["position"], "rotation_xyzw": m["rotation_xyzw"],
                        "plus_z_points": m["local_plus_z_points"],
                        "parent": js["nodes"][par[i]].get("name") if i in par else None,
                        "local_translation_m": rnd(n.get("translation", [0, 0, 0])),
                        "local_rotation_xyzw": rnd(n.get("rotation", [0, 0, 0, 1]), 6),
                        "extras": m["extras"]})
    moving = []
    for name, (i, M) in W.items():
        n = js["nodes"][i]
        kids = [js["nodes"][c].get("name", "") for c in n.get("children", [])]
        if "mesh" in n and any(k.endswith(".collision") for k in kids) and not name.endswith(".collision"):
            q = G.mat_to_quat(M[:3, :3])
            moving.append({"name": name, "position_m": rnd(M[:3, 3]), "rotation_xyzw": rnd(q, 6),
                           "collision_child": [k for k in kids if k.endswith(".collision")], "extras": n.get("extras", {})})
    col = [{"name": k, "triangles": v["triangles"], "closed": v["closed"], "bbox_min_m": rnd(v["bbox_min"], 4),
            "bbox_max_m": rnd(v["bbox_max"], 4)} for k, v in sorted(s["collision"].items())]
    ex = dict(s["root_extras"])
    groups = ex.pop("collision_groups", None)
    ex.pop("collision_nodes", None)
    lo, hi = np.array(s["bbox_min"]), np.array(s["bbox_max"])
    return {
        "id": pid,
        "what": info["what"],
        "files": files,
        "root_node": root_name,
        "pivot": ex.pop("pivot", "the middle of its footprint, on the floor"),
        "front": "+Z (glTF)",
        "bbox_m": {"min": rnd(lo, 4), "max": rnd(hi, 4)},
        "size_m": rnd(hi - lo, 4),
        "footprint_m": {"x": rnd([allp[:, 0].min(), allp[:, 0].max()], 4), "z": rnd([allp[:, 2].min(), allp[:, 2].max()], 4),
                        "what": "the visible meshes seen from above (glTF x and z, from the pivot)"},
        "markers": sorted(markers, key=lambda m: m["name"]),
        "nodes_that_move": moving,
        "collision": {"nodes": col, "groups": groups,
                      "what": "every collision shape is a closed convex mesh in its own node whose name ends in "
                              "'.collision'; engines hide these nodes and make static colliders of them (the door's "
                              "turns with its node; the barrel's move with the barrel)"},
        "triangles": {"visible": s["triangles_visible"], "collision": int(sum(c["triangles"] for c in col))},
        "materials": s["materials"],
        "textures_embedded": s["textures"],
        "gltf_extensions_used": s["extensions_used"],
        "extras": ex,
        "source": ex.get("source", "made by script (no Tripo source)"),
        "script": info["script"],
        "remake": "%s %s" % (BLENDER, info["script"].split(" ")[0]),
        "known_flaws": info["known_flaws"],
    }


def texture_entry(tid, info):
    files = []
    for f in info["files"]:
        p = os.path.join(OUT, "textures", f)
        e = file_entry(p, "texture" if f.endswith(".png") else "layout data")
        if f.endswith(".png"):
            b = open(p, "rb").read(32)
            e["size_px"] = [int.from_bytes(b[16:20], "big"), int.from_bytes(b[20:24], "big")]
        else:
            e["data"] = json.load(open(p))
        files.append(e)
    return {"id": tid, "what": info["what"], "files": files}


def main():
    checks = json.load(open(os.path.join(OUT, "checks.json")))
    per = {}
    for c in checks:
        d = per.setdefault(c["prop"], {"checks": 0, "failed": 0})
        d["checks"] += 1
        d["failed"] += 0 if c["ok"] else 1
    ph = os.path.join(OUT, "textures", "polyhaven")
    poly = [file_entry(os.path.join(ph, "SOURCE.txt"), "where these came from (Poly Haven, CC0)", compress=False)]
    for d in sorted(os.listdir(ph)):
        if os.path.isdir(os.path.join(ph, d)):
            for f in sorted(os.listdir(os.path.join(ph, d))):
                poly.append(file_entry(os.path.join(ph, d, f), "Poly Haven map the props' materials use (already "
                                       "inside the .glb files that use it)"))
    man = {
        "about": "The M1 shared props and the walkable bakery as game-ready files, for the five engine teams. Measured "
                 "from the exported .glb files by tools/art/m1/props/report.py; checked by checks.py (checks.json).",
        "made": "2026-11-06",
        "conventions": {
            "units": "metres", "up": "+Y (glTF)", "front": "+Z (glTF)",
            "pivot": "the glTF scene origin; on the floor at the middle of the footprint unless the prop's pivot says otherwise",
            "format": "plain glTF 2.0 binary (.glb): no Draco, no meshopt, no KTX2; PNG or JPEG textures; PBR metallic-roughness",
            "collision": "closed convex meshes, each in a node whose name ends in '.collision'",
            "markers": "empty nodes with exact names; position and rotation in the prop's frame (from its pivot) and local to their parent",
            "walkable": "every walkable collision top lies within 2 mm of the visible surface (checks.py measures it)",
            "real_size": "against the 1.25 m Skywright (art/3d/characters/skywright.glb, hands fix 5's final7, used only for the renders)",
        },
        "sizes": "bytes: the file as it is; brotli_q11_bytes: brotli -q 11 (the build server serves files Brotli "
                 "compressed; it picks its own quality); gzip9_bytes: gzip -9. The .blend files and renders are not "
                 "shipped to builds, so only their bytes are given.",
        "checks": {"file": "checks.json", "total": len(checks), "failed": sum(d["failed"] for d in per.values()),
                   "per_prop": per},
        "props": [prop_entry(pid, info) for pid, info in PROPS.items()],
        "textures": [texture_entry(tid, info) for tid, info in TEXTURES.items()],
        "polyhaven_sets": {"what": "the CC0 Poly Haven maps the bakery, the chalk board's tray and the dock's deck "
                                   "and kerbs use (1K, as downloaded, plus one grey copy made by textures.py)",
                           "files": poly},
        "dropped": {"tex.key-outline": "not made: ruling M13 drops it"},
    }
    with open(os.path.join(OUT, "props.json"), "w") as f:
        json.dump(man, f, indent=1)
    for p in man["props"]:
        g = p["files"][0]
        print("%-15s glb %9d bytes (brotli %9d, gzip %9d)  tris %6d visible, %5d collision in %3d nodes, %2d markers, %d flaws"
              % (p["id"], g["bytes"], g.get("brotli_q11_bytes", -1), g["gzip9_bytes"], p["triangles"]["visible"],
                 p["triangles"]["collision"], len(p["collision"]["nodes"]), len(p["markers"]), len(p["known_flaws"])))
    print("wrote", os.path.join(OUT, "props.json"))


if __name__ == "__main__":
    main()
