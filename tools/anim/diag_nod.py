"""Measure body-back room for climb_off_bottom's independent nod and early high-hand release."""
import os

FIT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fit_climb.py")
with open(FIT) as f:
    source = f.read()
ns = {"__file__": FIT, "__name__": "diag_nod_setup"}
exec(compile(source.split("HAND_DELTA, STUDY = {}, {}", 1)[0], FIT, "exec"), ns)

C = ns["C"]
L = ns["L"]
fit_tag = C.opt("--fit-tag", "r8bdev3")
fit = C.read_json(C.out("climb-fit-%s.json" % fit_tag))
name = "climb_off_bottom"
pl = ns["capture_plan"](name, fit["reach_study"]["chosen"]["down"])
ns["contact_targets"](pl)
rows = fit["clips"][name]["rows"]
pl.dz = [r["dz"] for r in rows]
pl.lean = [ns["math"].radians(r["lean"]) for r in rows]
high = next(c for c in pl.con["L_hand"] if c["kind"] == "rung")
high["b"] = 17
move = next(m for m in fit["clips"]["climb_down"]["wrist_target_moves"] if m["hand"] == "L")
high["tgt"] = (high["tgt"][0], move["after_m"])
saved = fit["clips"][name]["contacts"]["R_hand"][-1]
low = dict(kind="rung", k=saved["rung"], a=saved["frames"][0], b=saved["frames"][1])
pl.con["R_hand"].append(low)
ns["contact_targets"](pl)
move = fit["clips"][name]["wrist_target_moves"][0]
low["tgt"] = (low["tgt"][0], move["after_m"])
out = []
for back in (0.0, 0.005, 0.01, 0.015, 0.02, 0.025, 0.03, 0.04):
    pl.dx = [r["dx"] - back for r in rows]
    for t in range(0, 31):
        pl.wrist_pick, pl.wrist_smooth, pl.prev_tw = {}, {}, {}
        M, b, info = ns["solve_frame"](pl, t)
        nod = 15.0 * L.smoother(1.0 - t / 12.0) if t < 12 else 0.0
        if nod:
            ns["tilt_neck"](M, b, ns["math"].radians(nod))
        P = ns["skin"].points(M)
        fc = ns["SU"].face_clearance(ns["BODY"], ns["sp"], P, (0.0,))
        nearest = min([fc["rung"][0], fc["rail"][0]] + [v[0] for v in fc["hand"].values()])
        skin = ns["all_clear"](P)[0]
        row = dict(back_m=back, frame=t, face_mm=round(1000 * nearest, 2), skin_mm=round(1000 * skin, 2),
                   rung=fc["rung"][1], rung_mm=round(1000 * fc["rung"][0], 2),
                   hand_L_mm=round(1000 * fc["hand"]["L"][0], 2), hand_R_mm=round(1000 * fc["hand"]["R"][0], 2),
                   wrist_L=[round(v, 2) for v in info["L_wrist"]], wrist_R=[round(v, 2) for v in info["R_wrist"]])
        out.append(row)
    rr = [r for r in out if r["back_m"] == back]
    print("back", back, "face", min(r["face_mm"] for r in rr), "skin", max(r["skin_mm"] for r in rr),
          "worst frame", min(rr, key=lambda r: r["face_mm"]), flush=True)
C.write_json(C.out("nod-body-%s.json" % fit_tag), out)
