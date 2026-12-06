"""A glTF 2.0 validator for binary files (.glb), written against the glTF 2.0 specification (Khronos, 2.0.1).

Usage:  /opt/homebrew/bin/python3 -I gltf_validate.py FILE.glb [--json OUT.json]

It reads the file with gltf_io.py (standard library only) and checks, as the spec says:

- the GLB container: magic, version 2, total length, the JSON chunk first, a BIN chunk at most once and second,
  chunk lengths multiples of 4, nothing after the last chunk;
- the JSON: asset.version "2.0", every required property, every index in range (scene, scenes, nodes, meshes,
  skins, cameras, materials, textures, samplers, images, accessors, bufferViews, buffers, animations), enums
  (componentType, type, mode, target, interpolation, path, filters, wraps, alphaMode, mimeType);
- the node tree: no node with two parents, no cycles, scene roots are root nodes, matrix and TRS never both,
  rotations unit quaternions, everything finite;
- buffers and bufferViews: ranges inside their buffer, byteStride 4 to 252 and a multiple of 4, the GLB buffer
  within the BIN chunk;
- accessors: fit in their bufferView, aligned to their component size, normalized only on integer types, min and
  max where required (POSITION, animation inputs) and equal to the data's own, no NaN or infinity in any float
  accessor;
- meshes: attribute types and component types allowed for each semantic, equal counts, indices unsigned, in range
  and with no byteStride, triangle counts a multiple of 3, normals unit length, joint indices inside the skin,
  weights summing to 1;
- skins: inverseBindMatrices MAT4 with one matrix per joint and last row 0 0 0 1, joints distinct, `skeleton` a
  common root of the joints, skinned meshes' nodes;
- animations: channels pointing at nodes that exist, no node and path animated twice in one animation, sampler
  inputs float scalars, strictly increasing and not negative, outputs of the right type and count for the path and
  interpolation, rotations unit length, no NaN or infinity;
- materials, textures and images: factors in range, texture references valid, images stored in a bufferView with a
  mimeType that matches their bytes;
- extensions: every required extension is also used (none is implemented here, so any required one is an error).

Errors make the exit code 1. Warnings and notes do not.
"""

import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltf_io  # noqa: E402

ALLOWED_TYPES = set(gltf_io.NCOMP)
ALLOWED_CT = set(gltf_io.COMPONENT)
MODES = {0, 1, 2, 3, 4, 5, 6}
TARGETS = {34962, 34963}
FILTERS_MAG = {9728, 9729}
FILTERS_MIN = {9728, 9729, 9984, 9985, 9986, 9987}
WRAPS = {33071, 33648, 10497}
UNIT_TOL = 1e-3          # unit vectors and quaternions: |len - 1| allowed
WEIGHT_TOL = 2e-3        # weight sums: |sum - 1| allowed (float weights)


class Report:
    def __init__(self, path):
        self.path = path
        self.errors, self.warnings, self.notes = [], [], []
        self.stats = {}

    def err(self, where, msg):
        self.errors.append(f"{where}: {msg}")

    def warn(self, where, msg):
        self.warnings.append(f"{where}: {msg}")

    def note(self, where, msg):
        self.notes.append(f"{where}: {msg}")

    def as_dict(self):
        return {"file": self.path, "valid": not self.errors, "errors": self.errors, "warnings": self.warnings,
                "notes": self.notes, "stats": self.stats}


def finite(vals):
    return all(math.isfinite(v) for v in vals)


def idx_ok(rep, where, js, coll, i):
    if not isinstance(i, int) or i < 0 or i >= len(js.get(coll, [])):
        rep.err(where, f"index {i!r} not in {coll} (length {len(js.get(coll, []))})")
        return False
    return True


def check_container(rep, g):
    if g.magic != gltf_io.GLB_MAGIC:
        rep.err("GLB", "magic is not 'glTF'")
    if g.version != 2:
        rep.err("GLB", f"version {g.version}, not 2")
    if g.length != g.file_size:
        rep.err("GLB", f"header length {g.length} != file size {g.file_size}")
    if not g.chunks or g.chunks[0][0] != gltf_io.CHUNK_JSON:
        rep.err("GLB", "first chunk is not JSON")
    bins = [c for c in g.chunks if c[0] == gltf_io.CHUNK_BIN]
    if len(bins) > 1:
        rep.err("GLB", "more than one BIN chunk")
    if bins and g.chunks.index(bins[0]) != 1:
        rep.err("GLB", "BIN chunk is not the second chunk")
    for ctype, clen, coff in g.chunks:
        if clen % 4:
            rep.err("GLB", f"chunk 0x{ctype:08X} length {clen} not a multiple of 4")
        if coff + clen > g.file_size:
            rep.err("GLB", f"chunk 0x{ctype:08X} runs past the end of the file")
        if ctype not in (gltf_io.CHUNK_JSON, gltf_io.CHUNK_BIN):
            rep.note("GLB", f"unknown chunk type 0x{ctype:08X} (ignored, as the spec allows)")
    if g.trailing:
        rep.err("GLB", f"{g.trailing} bytes after the last chunk")
    if g.json_bytes is not None:
        stripped = g.json_bytes.rstrip(b" ")
        if g.json_bytes[len(stripped):].strip(b" "):
            rep.err("GLB", "JSON chunk padded with something other than spaces")
        if g.json_bytes.startswith(b"\xef\xbb\xbf"):
            rep.err("GLB", "JSON chunk starts with a byte order mark")


def check_asset_and_extensions(rep, js):
    a = js.get("asset")
    if not isinstance(a, dict) or a.get("version") != "2.0":
        rep.err("asset", f"asset.version must be '2.0' (got {a and a.get('version')!r})")
    if a and "minVersion" in a and a["minVersion"] != "2.0":
        rep.warn("asset", f"minVersion {a['minVersion']}")
    used = set(js.get("extensionsUsed", []))
    req = set(js.get("extensionsRequired", []))
    if not req <= used:
        rep.err("extensions", f"required but not used: {sorted(req - used)}")
    if req:
        rep.err("extensions", f"required extensions this validator does not know: {sorted(req)}")
    if used:
        rep.note("extensions", f"extensions used: {sorted(used)}")


def check_buffers_views(rep, g):
    js = g.json
    bufs = js.get("buffers", [])
    for i, b in enumerate(bufs):
        w = f"buffers[{i}]"
        if "byteLength" not in b or b["byteLength"] < 1:
            rep.err(w, "byteLength missing or < 1")
        if "uri" not in b:
            if i != 0:
                rep.err(w, "only buffer 0 may use the GLB BIN chunk")
            elif g.bin is None:
                rep.err(w, "no uri and no BIN chunk")
            else:
                if b.get("byteLength", 0) > len(g.bin):
                    rep.err(w, f"byteLength {b['byteLength']} > BIN chunk {len(g.bin)}")
                elif len(g.bin) - b.get("byteLength", 0) > 3:
                    rep.err(w, f"BIN chunk {len(g.bin)} is more than 3 bytes longer than byteLength {b['byteLength']}")
        else:
            rep.warn(w, "external or data uri buffer (not read)")
    for i, v in enumerate(js.get("bufferViews", [])):
        w = f"bufferViews[{i}]"
        if not idx_ok(rep, w, js, "buffers", v.get("buffer")):
            continue
        bl = v.get("byteLength", 0)
        if bl < 1:
            rep.err(w, "byteLength < 1")
        off = v.get("byteOffset", 0)
        if off < 0 or off + bl > bufs[v["buffer"]].get("byteLength", 0):
            rep.err(w, f"range {off}..{off + bl} outside buffer {v['buffer']}")
        if "byteStride" in v:
            s = v["byteStride"]
            if not (4 <= s <= 252) or s % 4:
                rep.err(w, f"byteStride {s} not 4..252 and a multiple of 4")
        if "target" in v and v["target"] not in TARGETS:
            rep.err(w, f"target {v['target']} invalid")


def accessor_data(rep, g, i):
    try:
        return g.accessor(i)
    except Exception as e:  # noqa: BLE001
        rep.err(f"accessors[{i}]", f"cannot be read: {e}")
        return None, None


def check_accessors(rep, g):
    js = g.json
    views = js.get("bufferViews", [])
    cache = {}
    nonfinite = 0
    for i, a in enumerate(js.get("accessors", [])):
        w = f"accessors[{i}]"
        ct, ty, cnt = a.get("componentType"), a.get("type"), a.get("count")
        if ct not in ALLOWED_CT:
            rep.err(w, f"componentType {ct} invalid")
            continue
        if ty not in ALLOWED_TYPES:
            rep.err(w, f"type {ty} invalid")
            continue
        if not isinstance(cnt, int) or cnt < 1:
            rep.err(w, f"count {cnt} < 1")
            continue
        if a.get("normalized") and ct in (5125, 5126):
            rep.err(w, "normalized on a float or unsigned int accessor")
        csize = gltf_io.COMPONENT[ct][1]
        n = gltf_io.NCOMP[ty]
        elem = csize * n
        if "bufferView" in a:
            if not idx_ok(rep, w, js, "bufferViews", a["bufferView"]):
                continue
            v = views[a["bufferView"]]
            aoff = a.get("byteOffset", 0)
            if aoff % csize:
                rep.err(w, f"byteOffset {aoff} not a multiple of the component size {csize}")
            if (v.get("byteOffset", 0) + aoff) % csize:
                rep.err(w, "bufferView offset + accessor offset not aligned to the component size")
            stride = v.get("byteStride", elem)
            if "byteStride" in v and v["byteStride"] < elem:
                rep.err(w, f"byteStride {v['byteStride']} smaller than the element {elem}")
            need = aoff + stride * (cnt - 1) + elem
            if need > v.get("byteLength", 0):
                rep.err(w, f"needs {need} bytes, bufferView has {v.get('byteLength', 0)}")
                continue
            if ty.startswith("MAT") and csize < 4 and stride == elem:
                rep.warn(w, "matrix of 1- or 2-byte components: column padding rules apply")
        elif "sparse" not in a:
            rep.note(w, "no bufferView and no sparse: all zeros")
        if "sparse" in a:
            sp = a["sparse"]
            if sp.get("count", 0) < 1 or sp["count"] > cnt:
                rep.err(w, "sparse.count out of range")
            if sp.get("indices", {}).get("componentType") not in (5121, 5123, 5125):
                rep.err(w, "sparse.indices.componentType not unsigned")
        vals, nn = accessor_data(rep, g, i)
        if vals is None:
            continue
        cache[i] = (vals, nn)
        if ct == 5126 and not finite(vals):
            bad = sum(1 for v in vals if not math.isfinite(v))
            nonfinite += bad
            rep.err(w, f"{bad} NaN or infinite values")
        if "min" in a or "max" in a:
            for key in ("min", "max"):
                if key in a and len(a[key]) != n:
                    rep.err(w, f"{key} has {len(a[key])} values, type needs {n}")
            if len(a.get("min", [])) == n and len(a.get("max", [])) == n:
                raw = vals if not a.get("normalized") else g.accessor(i, as_float=False)[0]
                for c in range(n):
                    col = raw[c::n]
                    lo, hi = min(col), max(col)
                    tol = 1e-6 * max(1.0, abs(lo), abs(hi)) if ct == 5126 else 0
                    if abs(lo - a["min"][c]) > tol or abs(hi - a["max"][c]) > tol:
                        rep.err(w, f"min/max {a['min'][c]}/{a['max'][c]} differ from the data's {lo}/{hi} (component {c})")
                        break
    rep.stats["nonfinite_values"] = nonfinite
    return cache


def check_nodes_scenes(rep, js):
    nodes = js.get("nodes", [])
    parent = {}
    for i, n in enumerate(nodes):
        w = f"nodes[{i}] {n.get('name', '')!r}"
        for c in n.get("children", []):
            if not idx_ok(rep, w + " child", js, "nodes", c):
                continue
            if c in parent:
                rep.err(w, f"child {c} already has parent {parent[c]}")
            parent[c] = i
            if c == i:
                rep.err(w, "is its own child")
        if "matrix" in n and any(k in n for k in ("translation", "rotation", "scale")):
            rep.err(w, "has both matrix and TRS")
        if "matrix" in n:
            m = n["matrix"]
            if len(m) != 16 or not finite(m):
                rep.err(w, "matrix not 16 finite numbers")
            elif abs(m[3]) + abs(m[7]) + abs(m[11]) > 1e-6 or abs(m[15] - 1) > 1e-6:
                rep.err(w, "matrix last row is not 0 0 0 1 (not a TRS)")
        for key, ln in (("translation", 3), ("rotation", 4), ("scale", 3)):
            if key in n:
                v = n[key]
                if len(v) != ln or not finite(v):
                    rep.err(w, f"{key} not {ln} finite numbers")
                elif key == "rotation":
                    q = math.sqrt(sum(x * x for x in v))
                    if abs(q - 1) > UNIT_TOL:
                        rep.err(w, f"rotation not a unit quaternion (length {q:.6f})")
        if "mesh" in n:
            idx_ok(rep, w, js, "meshes", n["mesh"])
        if "skin" in n:
            idx_ok(rep, w, js, "skins", n["skin"])
            if "mesh" not in n:
                rep.err(w, "has a skin but no mesh")
        if "camera" in n:
            idx_ok(rep, w, js, "cameras", n["camera"])
        if "weights" in n and "mesh" not in n:
            rep.err(w, "has weights but no mesh")
    # cycles
    for i in range(len(nodes)):
        seen, p = set(), i
        while p in parent:
            if p in seen:
                rep.err(f"nodes[{i}]", "is in a cycle")
                break
            seen.add(p)
            p = parent[p]
    scenes = js.get("scenes", [])
    if "scene" in js:
        idx_ok(rep, "scene", js, "scenes", js["scene"])
    for si, s in enumerate(scenes):
        for r in s.get("nodes", []):
            if idx_ok(rep, f"scenes[{si}]", js, "nodes", r) and r in parent:
                rep.err(f"scenes[{si}]", f"node {r} is listed as a root but has a parent")
        if len(set(s.get("nodes", []))) != len(s.get("nodes", [])):
            rep.err(f"scenes[{si}]", "a root node is listed twice")
    names = [n.get("name") for n in nodes if n.get("name")]
    dup = sorted({x for x in names if names.count(x) > 1})
    if dup:
        rep.warn("nodes", f"names used more than once (allowed by the spec, but engines look nodes up by name): {dup}")
    rep.stats["nodes"] = len(nodes)
    return parent


ATTR_RULES = {
    "POSITION": ({"VEC3"}, {5126}),
    "NORMAL": ({"VEC3"}, {5126}),
    "TANGENT": ({"VEC4"}, {5126}),
    "TEXCOORD": ({"VEC2"}, {5126, 5121, 5123}),
    "COLOR": ({"VEC3", "VEC4"}, {5126, 5121, 5123}),
    "JOINTS": ({"VEC4"}, {5121, 5123}),
    "WEIGHTS": ({"VEC4"}, {5126, 5121, 5123}),
}


def check_meshes(rep, g, cache):
    js = g.json
    acc = js.get("accessors", [])
    views = js.get("bufferViews", [])
    tri = 0
    skinned_mesh_nodes = {}
    for ni, n in enumerate(js.get("nodes", [])):
        if "mesh" in n and "skin" in n:
            skinned_mesh_nodes.setdefault(n["mesh"], set()).add(n["skin"])
    for mi, m in enumerate(js.get("meshes", [])):
        prims = m.get("primitives", [])
        if not prims:
            rep.err(f"meshes[{mi}]", "no primitives")
        for pi, p in enumerate(prims):
            w = f"meshes[{mi}].primitives[{pi}]"
            at = p.get("attributes", {})
            if "POSITION" not in at:
                rep.warn(w, "no POSITION")
            counts = set()
            for sem, ai in at.items():
                if not idx_ok(rep, f"{w}.{sem}", js, "accessors", ai):
                    continue
                a = acc[ai]
                counts.add(a["count"])
                base = sem.split("_")[0]
                if base in ATTR_RULES:
                    types, cts = ATTR_RULES[base]
                    if a["type"] not in types or a["componentType"] not in cts:
                        rep.err(f"{w}.{sem}", f"{a['type']}/{a['componentType']} not allowed")
                    if base in ("TEXCOORD", "COLOR", "WEIGHTS") and a["componentType"] in (5121, 5123) and not a.get("normalized"):
                        rep.err(f"{w}.{sem}", "integer data must be normalized")
                elif not sem.startswith("_"):
                    rep.warn(f"{w}.{sem}", "unknown attribute semantic (custom ones should start with _)")
                if "bufferView" in a and views[a["bufferView"]].get("target", 34962) != 34962:
                    rep.err(f"{w}.{sem}", "bufferView target is not ARRAY_BUFFER")
                if sem == "POSITION" and ("min" not in a or "max" not in a):
                    rep.err(f"{w}.POSITION", "min and max are required")
            if len(counts) > 1:
                rep.err(w, f"attribute counts differ: {sorted(counts)}")
            vcount = acc[at["POSITION"]]["count"] if "POSITION" in at and at["POSITION"] < len(acc) else None
            mode = p.get("mode", 4)
            if mode not in MODES:
                rep.err(w, f"mode {mode} invalid")
            if "indices" in p and idx_ok(rep, f"{w}.indices", js, "accessors", p["indices"]):
                a = acc[p["indices"]]
                if a["type"] != "SCALAR" or a["componentType"] not in (5121, 5123, 5125):
                    rep.err(f"{w}.indices", "must be SCALAR unsigned byte/short/int")
                if "bufferView" in a:
                    v = views[a["bufferView"]]
                    if "byteStride" in v:
                        rep.err(f"{w}.indices", "bufferView has a byteStride")
                    if v.get("target", 34963) != 34963:
                        rep.err(f"{w}.indices", "bufferView target is not ELEMENT_ARRAY_BUFFER")
                vals = cache.get(p["indices"], (None,))[0]
                if vals is not None and vcount is not None:
                    mx = max(vals)
                    if mx >= vcount:
                        rep.err(f"{w}.indices", f"index {mx} >= vertex count {vcount}")
                    lim = {5121: 255, 5123: 65535, 5125: 4294967295}[a["componentType"]]
                    if lim in vals:
                        rep.err(f"{w}.indices", "uses the primitive restart value")
                    if mode == 4:
                        if len(vals) % 3:
                            rep.err(f"{w}.indices", "triangle list count not a multiple of 3")
                        tri += len(vals) // 3
                        degen = sum(1 for k in range(0, len(vals) - 2, 3)
                                    if vals[k] == vals[k + 1] or vals[k + 1] == vals[k + 2] or vals[k] == vals[k + 2])
                        if degen:
                            rep.note(f"{w}.indices", f"{degen} degenerate triangles (repeated index)")
            elif mode == 4 and vcount:
                tri += vcount // 3
            if "material" in p:
                idx_ok(rep, f"{w}.material", js, "materials", p["material"])
            # normals
            if "NORMAL" in at and at["NORMAL"] in cache:
                vals = cache[at["NORMAL"]][0]
                worst = max(abs(math.sqrt(vals[k] ** 2 + vals[k + 1] ** 2 + vals[k + 2] ** 2) - 1)
                            for k in range(0, len(vals), 3))
                if worst > UNIT_TOL:
                    rep.err(f"{w}.NORMAL", f"not unit length (worst |len-1| {worst:.5f})")
            # skinning
            sets = sorted({int(s.split("_")[1]) for s in at if s.startswith("JOINTS_")})
            if sets:
                skins = skinned_mesh_nodes.get(mi)
                if not skins:
                    rep.err(w, "has JOINTS but no node uses this mesh with a skin")
                njoints = min(len(js["skins"][s]["joints"]) for s in skins) if skins else None
                tot = None
                for sset in sets:
                    jk, wk = f"JOINTS_{sset}", f"WEIGHTS_{sset}"
                    if wk not in at:
                        rep.err(w, f"{jk} without {wk}")
                        continue
                    J = cache.get(at[jk], (None,))[0]
                    W = cache.get(at[wk], (None,))[0]
                    if J is None or W is None:
                        continue
                    if njoints is not None and J and max(J) >= njoints:
                        rep.err(w, f"{jk} index {max(J)} >= skin joints {njoints}")
                    if tot is None:
                        tot = [0.0] * (len(W) // 4)
                    for k in range(len(W) // 4):
                        tot[k] += W[4 * k] + W[4 * k + 1] + W[4 * k + 2] + W[4 * k + 3]
                    dupj = 0
                    for k in range(len(J) // 4):
                        js4 = [J[4 * k + c] for c in range(4) if W[4 * k + c] > 0]
                        if len(set(js4)) != len(js4):
                            dupj += 1
                    if dupj:
                        rep.err(w, f"{dupj} vertices name the same joint twice with weight > 0")
                    if min(W) < 0:
                        rep.err(w, f"{wk} has negative weights")
                if tot:
                    worst = max(abs(x - 1) for x in tot)
                    if worst > WEIGHT_TOL:
                        rep.err(w, f"weights don't sum to 1 (worst |sum-1| {worst:.5f})")
                    rep.stats.setdefault("weight_sum_worst", 0.0)
                    rep.stats["weight_sum_worst"] = max(rep.stats["weight_sum_worst"], worst)
            for ti, t in enumerate(p.get("targets", [])):
                for sem, ai in t.items():
                    idx_ok(rep, f"{w}.targets[{ti}].{sem}", js, "accessors", ai)
        if "weights" in m and prims and len(m["weights"]) != len(prims[0].get("targets", [])):
            rep.err(f"meshes[{mi}]", "weights count differs from the morph targets")
    rep.stats["triangles"] = tri


def check_skins(rep, g, cache, parent):
    js = g.json
    acc = js.get("accessors", [])
    for si, s in enumerate(js.get("skins", [])):
        w = f"skins[{si}] {s.get('name', '')!r}"
        joints = s.get("joints", [])
        if not joints:
            rep.err(w, "no joints")
            continue
        if len(set(joints)) != len(joints):
            rep.err(w, "a joint is listed twice")
        for j in joints:
            idx_ok(rep, w + " joint", js, "nodes", j)
        if "inverseBindMatrices" in s and idx_ok(rep, w + " IBM", js, "accessors", s["inverseBindMatrices"]):
            a = acc[s["inverseBindMatrices"]]
            if a["type"] != "MAT4" or a["componentType"] != 5126:
                rep.err(w, "inverseBindMatrices not MAT4 float")
            if a["count"] < len(joints):
                rep.err(w, f"inverseBindMatrices count {a['count']} < joints {len(joints)}")
            vals = cache.get(s["inverseBindMatrices"], (None,))[0]
            if vals:
                bad = [k for k in range(len(vals) // 16)
                       if abs(vals[16 * k + 3]) + abs(vals[16 * k + 7]) + abs(vals[16 * k + 11]) > 1e-5
                       or abs(vals[16 * k + 15] - 1) > 1e-5]
                if bad:
                    rep.err(w, f"{len(bad)} inverse bind matrices without last row 0 0 0 1")

        def chain(n):
            c = [n]
            while c[-1] in parent:
                c.append(parent[c[-1]])
            return c
        chains = [chain(j) for j in joints if isinstance(j, int) and j < len(js.get("nodes", []))]
        common = set(chains[0])
        for c in chains[1:]:
            common &= set(c)
        if not common:
            rep.err(w, "joints have no common root")
        if "skeleton" in s:
            if idx_ok(rep, w + " skeleton", js, "nodes", s["skeleton"]) and s["skeleton"] not in common:
                rep.err(w, f"skeleton {s['skeleton']} is not a common root of the joints")


def check_animations(rep, g, cache):
    js = g.json
    acc = js.get("accessors", [])
    nnodes = len(js.get("nodes", []))
    out = []
    for ai, an in enumerate(js.get("animations", [])):
        w = f"animations[{ai}] {an.get('name', '')!r}"
        smps = an.get("samplers", [])
        if not an.get("channels"):
            rep.err(w, "no channels")
        seen = set()
        missing_nodes = 0
        nonfinite = 0
        for ci, ch in enumerate(an.get("channels", [])):
            wc = f"{w}.channels[{ci}]"
            tgt = ch.get("target", {})
            path = tgt.get("path")
            if path not in ("translation", "rotation", "scale", "weights"):
                rep.err(wc, f"path {path!r} invalid")
            if "node" not in tgt:
                rep.warn(wc, "no target node (ignored)")
            elif not (isinstance(tgt["node"], int) and 0 <= tgt["node"] < nnodes):
                missing_nodes += 1
                rep.err(wc, f"target node {tgt['node']} does not exist")
            else:
                key = (tgt["node"], path)
                if key in seen:
                    rep.err(wc, f"node {tgt['node']} {path} animated twice")
                seen.add(key)
                node = js["nodes"][tgt["node"]]
                if "matrix" in node and path != "weights":
                    rep.err(wc, "animates a node that has a matrix")
                if path == "weights" and "mesh" not in node:
                    rep.err(wc, "weights on a node without a mesh")
            si = ch.get("sampler")
            if not (isinstance(si, int) and 0 <= si < len(smps)):
                rep.err(wc, f"sampler {si} not in this animation")
                continue
            s = smps[si]
            interp = s.get("interpolation", "LINEAR")
            if interp not in ("LINEAR", "STEP", "CUBICSPLINE"):
                rep.err(wc, f"interpolation {interp} invalid")
            if not (idx_ok(rep, wc + " input", js, "accessors", s.get("input"))
                    and idx_ok(rep, wc + " output", js, "accessors", s.get("output"))):
                continue
            ia, oa = acc[s["input"]], acc[s["output"]]
            if ia["type"] != "SCALAR" or ia["componentType"] != 5126:
                rep.err(wc, "input not a float SCALAR")
            if "min" not in ia or "max" not in ia:
                rep.err(wc, "input accessor needs min and max")
            times = cache.get(s["input"], (None,))[0]
            vals = cache.get(s["output"], (None,))[0]
            if times is None or vals is None:
                continue
            if not finite(times):
                nonfinite += 1
            if times and times[0] < 0:
                rep.err(wc, "negative key time")
            if any(b <= a for a, b in zip(times, times[1:])):
                rep.err(wc, "key times not strictly increasing")
            want_type = {"translation": "VEC3", "scale": "VEC3", "rotation": "VEC4", "weights": "SCALAR"}.get(path)
            if want_type and oa["type"] != want_type:
                rep.err(wc, f"output type {oa['type']}, path {path} needs {want_type}")
            if path in ("translation", "scale") and oa["componentType"] != 5126:
                rep.err(wc, "translation/scale output must be float")
            if path == "rotation" and oa["componentType"] not in (5126, 5120, 5122):
                rep.err(wc, "rotation output must be float or normalized signed byte/short")
            mult = 3 if interp == "CUBICSPLINE" else 1
            if path != "weights" and oa["count"] != ia["count"] * mult:
                rep.err(wc, f"output count {oa['count']} != input {ia['count']} x {mult}")
            if interp == "CUBICSPLINE" and ia["count"] < 2:
                rep.err(wc, "CUBICSPLINE needs at least 2 keys")
            if not finite(vals):
                nonfinite += 1
                rep.err(wc, "NaN or infinite output values")
            if path == "rotation" and interp != "CUBICSPLINE":
                worst = max(abs(math.sqrt(sum(vals[k + c] ** 2 for c in range(4))) - 1) for k in range(0, len(vals), 4))
                if worst > UNIT_TOL:
                    rep.err(wc, f"rotation keys not unit length (worst |len-1| {worst:.5f})")
        for si, s in enumerate(smps):
            if not any(ch.get("sampler") == si for ch in an.get("channels", [])):
                rep.warn(f"{w}.samplers[{si}]", "not used by any channel")
        out.append({"index": ai, "name": an.get("name"), "channels": len(an.get("channels", [])),
                    "missing_target_nodes": missing_nodes, "nonfinite": nonfinite})
    rep.stats["animations"] = out


def check_materials_textures(rep, g):
    js = g.json
    for mi, m in enumerate(js.get("materials", [])):
        w = f"materials[{mi}] {m.get('name', '')!r}"
        pbr = m.get("pbrMetallicRoughness", {})
        bc = pbr.get("baseColorFactor", [1, 1, 1, 1])
        if len(bc) != 4 or any(not (0 <= x <= 1) for x in bc):
            rep.err(w, f"baseColorFactor {bc} out of 0..1")
        for k in ("metallicFactor", "roughnessFactor"):
            if k in pbr and not (0 <= pbr[k] <= 1):
                rep.err(w, f"{k} {pbr[k]} out of 0..1")
        ef = m.get("emissiveFactor", [0, 0, 0])
        if len(ef) != 3 or any(not (0 <= x <= 1) for x in ef):
            rep.err(w, f"emissiveFactor {ef} out of 0..1")
        if m.get("alphaMode", "OPAQUE") not in ("OPAQUE", "MASK", "BLEND"):
            rep.err(w, f"alphaMode {m.get('alphaMode')} invalid")
        if "alphaCutoff" in m and m.get("alphaMode") != "MASK":
            rep.warn(w, "alphaCutoff set but alphaMode is not MASK")
        refs = [("baseColorTexture", pbr.get("baseColorTexture")), ("metallicRoughnessTexture", pbr.get("metallicRoughnessTexture")),
                ("normalTexture", m.get("normalTexture")), ("occlusionTexture", m.get("occlusionTexture")),
                ("emissiveTexture", m.get("emissiveTexture"))]
        for name, ref in refs:
            if ref is not None:
                idx_ok(rep, f"{w}.{name}", js, "textures", ref.get("index"))
                if "strength" in ref and not (0 <= ref["strength"] <= 1):
                    rep.err(f"{w}.{name}", "strength out of 0..1")
    for ti, t in enumerate(js.get("textures", [])):
        w = f"textures[{ti}]"
        if "sampler" in t:
            idx_ok(rep, w, js, "samplers", t["sampler"])
        if "source" in t:
            idx_ok(rep, w, js, "images", t["source"])
        elif not t.get("extensions"):
            rep.warn(w, "no source")
    for si, s in enumerate(js.get("samplers", [])):
        w = f"samplers[{si}]"
        if "magFilter" in s and s["magFilter"] not in FILTERS_MAG:
            rep.err(w, "magFilter invalid")
        if "minFilter" in s and s["minFilter"] not in FILTERS_MIN:
            rep.err(w, "minFilter invalid")
        for k in ("wrapS", "wrapT"):
            if k in s and s[k] not in WRAPS:
                rep.err(w, f"{k} invalid")
    for ii, im in enumerate(js.get("images", [])):
        w = f"images[{ii}] {im.get('name', '')!r}"
        if "bufferView" in im:
            if "mimeType" not in im:
                rep.err(w, "bufferView image without mimeType")
            if "uri" in im:
                rep.err(w, "has both uri and bufferView")
            if idx_ok(rep, w, js, "bufferViews", im["bufferView"]) and g.bin is not None:
                v = js["bufferViews"][im["bufferView"]]
                head = g.bin[v.get("byteOffset", 0):v.get("byteOffset", 0) + 8]
                mt = im.get("mimeType")
                if mt == "image/png" and head != b"\x89PNG\r\n\x1a\n":
                    rep.err(w, "mimeType image/png but the bytes are not a PNG")
                elif mt == "image/jpeg" and head[:3] != b"\xff\xd8\xff":
                    rep.err(w, "mimeType image/jpeg but the bytes are not a JPEG")
                elif mt not in ("image/png", "image/jpeg"):
                    rep.warn(w, f"mimeType {mt} needs an extension")
        elif "uri" not in im:
            rep.err(w, "neither uri nor bufferView")
        else:
            rep.warn(w, "external image (not read)")


def validate(path):
    rep = Report(path)
    try:
        g = gltf_io.GLB(path)
    except Exception as e:  # noqa: BLE001
        rep.err("GLB", f"cannot be read: {e}")
        return rep
    check_container(rep, g)
    js = g.json
    check_asset_and_extensions(rep, js)
    check_buffers_views(rep, g)
    cache = check_accessors(rep, g)
    parent = check_nodes_scenes(rep, js)
    check_meshes(rep, g, cache)
    check_skins(rep, g, cache, parent)
    check_animations(rep, g, cache)
    check_materials_textures(rep, g)
    rep.stats.update({"bytes": g.file_size, "meshes": len(js.get("meshes", [])), "materials": len(js.get("materials", [])),
                      "images": len(js.get("images", [])), "skins": len(js.get("skins", [])),
                      "accessors": len(js.get("accessors", [])), "generator": js.get("asset", {}).get("generator")})
    return rep


def main():
    args = sys.argv[1:]
    out = None
    if "--json" in args:
        k = args.index("--json")
        out = args[k + 1]
        del args[k:k + 2]
    results = []
    bad = False
    for p in args:
        r = validate(p).as_dict()
        results.append(r)
        bad |= not r["valid"]
        print(f"{'VALID' if r['valid'] else 'INVALID'} {p}: {len(r['errors'])} errors, {len(r['warnings'])} warnings, "
              f"{len(r['notes'])} notes; {r['stats'].get('triangles')} triangles, nonfinite {r['stats'].get('nonfinite_values')}")
        for e in r["errors"][:20]:
            print("  ERROR", e)
        for wv in r["warnings"][:10]:
            print("  warning", wv)
    if out:
        with open(out, "w") as f:
            json.dump(results if len(results) > 1 else results[0], f, indent=1)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
