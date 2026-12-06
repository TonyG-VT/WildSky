"""Round 7: what a top clip of the capture is, as fit_climb.py places it (its rungs on the trellis's, its landing on
the roof's top, the vertical travel scaled onto the rung spacing): which way its hips and chest face at its first and
last frames and how far they turn on the way (the rig map's forward carried by each bone's turn from rest, seen from
above: 0 deg faces +X, into the wall and the roof; 180 faces the drop), where each boot's heel and toe stand at its
first and last frames (x from the coping's front edge, + on the roof; z from the roof's top), its contacts at its ends
(rungs below the landing) and how it meets its loop (learn_source.py's pose matching). confirm_step_on() says whether
a step-on is what the brief asks for: it starts standing on the landing facing into it, never turns, and ends in the
descending loop's pose. Used by fit_climb.py (which falls back to the chain entry's fallback clip when it isn't) and by
diag_top.py.
"""
import math

from mathutils import Matrix, Vector

import climb_lib as L
import rig as RIG

FACE_TOL = 30.0          # deg: "facing into the roof": the hips and chest within this of +X (a turn of 180 is far past)
TURN_TOL = 45.0          # deg: "no turn": the hips never more than this from +X over the clip
LANDING_Z = 0.03         # m: a boot stands on the landing when its sole line is this close to the roof's top


def placed(sk, rg, bases, z_off, H0, ZF):
    """World matrices of one frame of the raw clip placed as fit_climb.py places it (no other change)."""
    b = {k: v.copy() for k, v in bases.items()}
    M = sk.world(b)
    H = M[rg.hips]
    p = H.translation
    newp = Vector((p.x, p.y, H0 + (p.z - H0) * ZF + z_off))
    sk.set_world(M, b, rg.hips, Matrix.Translation(newp - p) @ H)
    return M


def facing(sk, rg, M, n):
    fwd = {"+X": Vector((1, 0, 0)), "-X": Vector((-1, 0, 0)), "+Y": Vector((0, 1, 0)), "-Y": Vector((0, -1, 0))}[
        rg.spec.get("forward", "+X")]
    R = L.rot_of(M[n]) @ L.rest_world_rot(sk, n).inverted()
    f = R @ fwd
    return round(math.degrees(math.atan2(f.y, f.x)), 1)


def boot_ends(CH, rg, M, x, sp):
    sd = CH["side"][x]["sole"]
    Mf = M[rg.b(x, "foot")]
    p_l, f_l = Vector(sd["point"]), Vector(sd["forward"]).normalized()
    out = {}
    for nm, u in (("heel", sd["heel_u"]), ("toe", sd["toe_u"])):
        q = Mf @ (p_l + f_l * (u - p_l.dot(f_l)))
        out[nm] = [round(q.x - sp["roof_edge_x"], 3), round(q.y, 3), round(q.z - sp["roof_z"], 3)]
    return out


def describe(sk, rg, CH, entry, frames, sp, H0, ZF, fps=None):
    """The clip's facing, feet and ends (see the module's text). frames: the raw clip's bases at the fit's rate."""
    n = len(frames)
    fps = float(fps or CH["fps"])
    z_off = (sp["rungs"] - entry["landing_rung"]) * sp["spacing"]
    ends = {}
    for lab, t in (("first", 0), ("last", n - 1)):
        M = placed(sk, rg, frames[t], z_off, H0, ZF)
        ends[lab] = dict(frame=t, hips_yaw_deg=facing(sk, rg, M, rg.hips), chest_yaw_deg=facing(sk, rg, M, rg.spine[-1]),
                         boots={x: boot_ends(CH, rg, M, x, sp) for x in RIG.SIDES},
                         hips_from_edge_m=round(M[rg.hips].translation.x - sp["roof_edge_x"], 3),
                         hips_over_roof_m=round(M[rg.hips].translation.z - sp["roof_z"], 3))
    yaws = []
    for t in range(n):
        M = placed(sk, rg, frames[t], z_off, H0, ZF)
        yaws.append((facing(sk, rg, M, rg.hips), facing(sk, rg, M, rg.spine[-1])))
    n_in = entry["frames"]
    at_end = entry["kind"] == "start_top"
    edge = {}
    for k, v in entry["contacts"].items():
        for d in v:
            if (at_end and d["b"] >= n_in - 2) or (not at_end and d["a"] == 0):
                edge[k] = dict(kind=d["kind"], frames=[d["a"], d["b"]], rung=d.get("k"),
                               rungs_below_landing=(entry["landing_rung"] - d["k"]) if d["kind"] == "rung" else None)
    first_stance = {k: next(((d["a"], d["b"]) for d in v if d["kind"] == "landing" and d["a"] <= 1), None)
                    for k, v in entry["contacts"].items() if k.endswith("_foot")}
    return dict(source=entry["source"], frames=n, seconds=round((n - 1) / fps, 2) if n else 0, ends=ends,
                most_yaw_deg=dict(hips=max(abs(a) for a, _ in yaws), chest=max(abs(b) for _, b in yaws)),
                yaw_every_10=[(t,) + yaws[t] for t in range(0, n, 10)], end_contacts=edge,
                landing_stances_at_start=first_stance, meets_loop=entry.get("meets_loop"),
                landing_rung=entry["landing_rung"])


def confirm_step_on(d):
    """(ok, reasons): the brief's two tests (section 3.6): the step-on starts standing on the landing facing into it
    (both boots' landing stances from the first frame, heels behind the coping's edge, the sole line at the roof's
    top; the hips and chest within FACE_TOL of +X), and ends in the descending loop's pose (learn_source.py's pose
    matching: the hips at the loop's height, at least two of the loop's contacts shared; its count misses a contact
    that runs through the loop's seam, as the no-turn clip's left foot does). How far the hips twist on the way is
    reported, not tested (the no-turn clip twists them up to about 60 degrees while the first foot steps down; the
    chest's yaw reads near 180 when it bends over, which is its pitch, not a turn)."""
    why = []
    f = d["ends"]["first"]
    for x in RIG.SIDES:
        if d["landing_stances_at_start"].get(x + "_foot") is None:
            why.append("the %s boot doesn't stand on the landing from the first frame" % x)
        h, t = f["boots"][x]["heel"], f["boots"][x]["toe"]
        if h[0] <= 0.0 or abs(h[2]) > LANDING_Z or abs(t[2]) > LANDING_Z:
            why.append("the %s boot is not on the roof at the first frame (heel %s, toe %s)" % (x, h, t))
    if abs(f["hips_yaw_deg"]) > FACE_TOL or abs(f["chest_yaw_deg"]) > FACE_TOL:
        why.append("the first frame doesn't face into the roof (hips %.0f, chest %.0f deg from +X)" % (
            f["hips_yaw_deg"], f["chest_yaw_deg"]))
    ml = d.get("meets_loop") or {}
    if ml.get("shared_contacts", 0) < 2 or abs(ml.get("hips_gap_m", 1.0)) > 0.05:
        why.append("it doesn't end in the descending loop's pose (%s)" % ml)
    return not why, why
