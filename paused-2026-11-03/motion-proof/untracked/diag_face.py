"""Measure bottom-clip face clearance against fixed along-rung hold placements."""
import os

FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fit_climb.py")
with open(FIT) as f:
    source = f.read()
ns = {"__file__": FIT, "__name__": "diag_face_setup"}
exec(compile(source.split("HAND_DELTA, STUDY = {}, {}", 1)[0], FIT, "exec"), ns)

C = ns["C"]
L = ns["L"]
fit_tag = C.opt("--fit-tag", "lead8")
fit = C.read_json(C.out("climb-fit-%s.json" % fit_tag))
requests = [("climb_on_bottom", (18, 21, 23, 28)), ("climb_off_bottom", (14, 16, 20, 28))]
out = []
for name, frames in requests:
    fam = ns["chain"][name]["family"]
    pl = ns["capture_plan"](name, fit["reach_study"]["chosen"][fam])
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
    c0 = next(c for c in pl.con["L_hand"] if c["kind"] == "rung" and c["a"] <= 23 <= c["b"])
    k, y0 = c0["tgt"]
    for dy in (-0.04, -0.02, 0.0, 0.02, 0.04, 0.06, 0.08, 0.10):
        c0["tgt"] = (k, y0 + dy)
        for t in frames:
            pl.wrist_pick, pl.wrist_smooth, pl.prev_tw = {}, {}, {}
            M, b, info = ns["solve_frame"](pl, t)
            P = ns["skin"].points(M)
            fc = ns["SU"].face_clearance(ns["BODY"], ns["sp"], P, (0.0,))
            nearest = min([fc["rung"][0], fc["rail"][0]] + [v[0] for v in fc["hand"].values()])
            ok, det, _, _ = ns["MEAS"].claimed("L_hand", "rung", k, P, M, ns["rg"], ns["TOPO"].normals(P))
            row = dict(clip=name, frame=t, rung=k, y0=round(y0, 5), dy=dy,
                       face_mm=round(1000 * nearest, 2), face_to_hand_mm=round(1000 * fc["hand"]["L"][0], 2),
                       face_to_rung_mm=round(1000 * fc["rung"][0], 2),
                       wrist=[round(v, 2) for v in info["L_wrist"]], grip_ok=ok,
                       grip={q: det.get(q) for q in ("wrist", "wrist_worst", "wrist_worst_deg", "forearm_deg",
                                                    "seat_mm", "skin_in_mm")})
            out.append(row)
            print(row, flush=True)
C.write_json(C.out("face-placement-%s.json" % fit_tag), out)
