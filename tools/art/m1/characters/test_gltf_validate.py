"""Proves gltf_validate.py catches what it says it checks: it breaks copies of good files one way at a time and
expects an error each time (and none for the untouched copy).

Usage: /opt/homebrew/bin/python3 -I test_gltf_validate.py NODE_ANIMATED.glb SKINNED.glb WORK_DIR
  NODE_ANIMATED.glb  a valid file whose animations move nodes (a Gearling)
  SKINNED.glb        a valid file with a skin (Tassel or a person)
  WORK_DIR           where the broken copies are written (a scratch folder)
"""

import copy
import math
import os
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltf_io  # noqa: E402
import gltf_validate  # noqa: E402


def set_float(binc, js, acc_index, element_component, value):
    a = js["accessors"][acc_index]
    bv = js["bufferViews"][a["bufferView"]]
    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0) + 4 * element_component
    struct.pack_into("<f", binc, off, value)


def case_list(node_file, skin_file):
    cases = []

    def add(name, src, fn, raw=None):
        cases.append((name, src, fn, raw))

    def nan_in_anim(js, binc):
        s = js["animations"][0]["samplers"][0]
        set_float(binc, js, s["output"], 0, float("nan"))

    def bad_target(js, binc):
        js["animations"][0]["channels"][0]["target"]["node"] = len(js["nodes"]) + 5

    def bad_max(js, binc):
        p = js["meshes"][0]["primitives"][0]["attributes"]["POSITION"]
        js["accessors"][p]["max"][1] += 0.5

    def bad_quat(js, binc):
        for n in js["nodes"]:
            if "rotation" in n or "mesh" in n:
                n["rotation"] = [0.0, 0.0, 0.0, 2.0]
                return

    def times_back(js, binc):
        for an in js["animations"]:
            for s in an["samplers"]:
                a = js["accessors"][s["input"]]
                if a["count"] > 3:
                    set_float(binc, js, s["input"], 2, 0.0)  # the third key before the second (min stays 0)
                    return
        raise SystemExit("no sampler with more than 3 keys to break")

    def dup_channel(js, binc):
        ch = js["animations"][0]["channels"]
        ch.append(copy.deepcopy(ch[0]))

    def bad_weights(js, binc):
        for m in js["meshes"]:
            for p in m["primitives"]:
                if "WEIGHTS_0" in p["attributes"]:
                    a = js["accessors"][p["attributes"]["WEIGHTS_0"]]
                    if a["componentType"] == 5126:
                        set_float(binc, js, p["attributes"]["WEIGHTS_0"], 0, 0.3)
                        return

    def bad_joint_index(js, binc):
        for m in js["meshes"]:
            for p in m["primitives"]:
                if "JOINTS_0" in p["attributes"]:
                    a = js["accessors"][p["attributes"]["JOINTS_0"]]
                    bv = js["bufferViews"][a["bufferView"]]
                    off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
                    if a["componentType"] == 5121:
                        binc[off] = 250
                    else:
                        struct.pack_into("<H", binc, off, 4000)
                    return

    def index_out_of_range(js, binc):
        p = js["meshes"][0]["primitives"][0]
        a = js["accessors"][p["indices"]]
        bv = js["bufferViews"][a["bufferView"]]
        off = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        fmt = {5121: "<B", 5123: "<H", 5125: "<I"}[a["componentType"]]
        struct.pack_into(fmt, binc, off, {5121: 254, 5123: 65534, 5125: 10 ** 9}[a["componentType"]])

    def two_parents(js, binc):
        roots = js["scenes"][0]["nodes"]
        kids = js["nodes"][roots[0]].get("children", [])
        other = [i for i, n in enumerate(js["nodes"]) if n.get("children") and i != roots[0]]
        if kids and other:
            js["nodes"][other[0]]["children"].append(kids[0])

    def bad_ibm_count(js, binc):
        s = js["skins"][0]
        js["accessors"][s["inverseBindMatrices"]]["count"] -= 1

    add("untouched", node_file, None)
    add("NaN in an animation output", node_file, nan_in_anim)
    add("channel pointing at a node that doesn't exist", node_file, bad_target)
    add("POSITION max differs from the data", node_file, bad_max)
    add("node rotation not a unit quaternion", node_file, bad_quat)
    add("key times not increasing", node_file, times_back)
    add("node and path animated twice", node_file, dup_channel)
    add("index past the vertex count", node_file, index_out_of_range)
    add("node with two parents", node_file, two_parents)
    add("untouched skinned", skin_file, None)
    add("weights not summing to 1", skin_file, bad_weights)
    add("joint index past the skin's joints", skin_file, bad_joint_index)
    add("fewer inverse bind matrices than joints", skin_file, bad_ibm_count)
    add("GLB header length wrong", node_file, None, raw="length")
    return cases


def main():
    node_file, skin_file, work = sys.argv[1:4]
    os.makedirs(work, exist_ok=True)
    failures = 0
    for name, src, fn, raw in case_list(node_file, skin_file):
        g = gltf_io.GLB(src)
        js = copy.deepcopy(g.json)
        binc = bytearray(g.bin)
        if fn:
            fn(js, binc)
        path = os.path.join(work, name.replace(" ", "_").replace("'", "") + ".glb")
        gltf_io.write_glb(path, js, binc)
        if raw == "length":
            with open(path, "r+b") as f:
                f.seek(8)
                f.write(struct.pack("<I", os.path.getsize(path) + 4))
        rep = gltf_validate.validate(path)
        expect_ok = name.startswith("untouched")
        ok = (not rep.errors) if expect_ok else bool(rep.errors)
        failures += not ok
        print(f"{'PASS' if ok else 'FAIL'} {name}: {len(rep.errors)} errors" + (f" (first: {rep.errors[0]})" if rep.errors else ""))
    print("ALL PASS" if not failures else f"{failures} FAILED")
    sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
