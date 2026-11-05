"""Measure legal wrist poses at fixed along-rung placements on frames from an existing fit."""
import json
import os

FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fit_climb.py")
with open(FIT) as f:
    source = f.read()
ns = {"__file__": FIT, "__name__": "diag_wrist_setup"}
exec(compile(source.split("HAND_DELTA, STUDY = {}, {}", 1)[0], FIT, "exec"), ns)

C = ns["C"]
L = ns["L"]
Vector = ns["Vector"]
fit_tag = C.opt("--fit-tag", "lead8")
fit = C.read_json(C.out("climb-fit-%s.json" % fit_tag))
requests = [("climb_up", 15, "R"), ("climb_up", 36, "L"), ("climb_down", 26, "R"),
            ("climb_on_bottom", 46, "L"), ("climb_off_bottom", 17, "R")]
plans = {}
out = []
for name, t, x in requests:
    if name not in plans:
        pl = ns["capture_plan"](name, -2)
        ns["link_seam"](pl)
        ns["contact_targets"](pl)
        ns["seam_targets"](pl)
        rows = fit["clips"][name]["rows"]
        pl.dx = [r["dx"] for r in rows]
        pl.dz = [r["dz"] for r in rows]
        pl.lean = [ns["math"].radians(r["lean"]) for r in rows]
        if name == "climb_off_bottom":
            saved = fit["clips"][name]["contacts"]["R_hand"][-1]
            pl.con["R_hand"].append(dict(kind="rung", k=saved["rung"], a=saved["frames"][0], b=saved["frames"][1]))
            ns["contact_targets"](pl)
        plans[name] = pl
    pl = plans[name]
    c = pl.active(x + "_hand", t)
    M, b = pl.base(t)
    k, y0 = c["tgt"]
    for dy in (-0.08, -0.06, -0.04, -0.02, 0.0, 0.02, 0.04, 0.06, 0.08):
        c["tgt"] = (k, y0 + dy)
        best = None
        for phi in (-3.1, -2.3, -1.55, -0.8, 0.0, 0.8, 1.55, 2.3, 3.1):
            for elev in (-1.2, -0.9, -0.6, -0.3, 0.0, 0.3, 0.6, 0.9, 1.2):
                b2 = {kk: v.copy() for kk, v in b.items()}
                M2 = {kk: v.copy() for kk, v in M.items()}
                pos, rot = ns["grip_target"](x, c, M, elev, t=t)
                ratio, miss = ns["solve"](M2, b2, x, "hand", pos, rot, ns["elbow_pole"](M2, x, pos, phi))
                tw, ext, side = L.wrist_angles(ns["sk"], M2, ns["rg"], x, ns["HINGE"][x])
                vals = dict(turn=abs(tw), extension=max(0.0, ext), flexion=max(0.0, -ext),
                            radial=max(0.0, side), ulnar=max(0.0, -side))
                share = max(vals[q] / ns["WRIST_LIM"][q] for q in vals)
                fore = ns["SU"].forearm_angle(M2, ns["rg"], x, Vector((0.0, 1.0, 0.0)))
                cost = ns["wrist_cost"](M2, x)[0]
                row = (share, cost, phi, elev, tw, ext, side, fore, ratio, miss)
                if best is None or row < best:
                    best = row
        out.append(dict(clip=name, frame=t, hand=x, rung=k, y0=round(y0, 5), dy=dy,
                        wrist_share=round(best[0], 4), cost=round(best[1], 3), phi=best[2], roll=best[3],
                        twist=round(best[4], 2), extension=round(best[5], 2), side=round(best[6], 2),
                        forearm=round(best[7], 2), reach=round(best[8], 4), miss_mm=round(1000 * best[9], 3)))
        print(out[-1], flush=True)
C.write_json(C.out("wrist-placement-%s.json" % fit_tag), out)
