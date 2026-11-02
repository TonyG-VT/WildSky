"""The character's skeleton map: which bone plays which part (tools/anim/rigs/<name>.json).

A character's map is found by its bone names: the map whose every bone is in the character's file. Every bone in
the file must be named by the map (or listed in its "extra_ok"), so a skeleton the map doesn't know stops the run
with an error instead of being half used. Nothing else in tools/anim names a character's bones.
"""
import glob
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
RIG_DIR = os.path.join(HERE, "rigs")
SIDES = ("L", "R")
FINGERS = ("thumb", "index", "middle", "ring", "pinky")


class RigError(RuntimeError):
    pass


class Rig:
    def __init__(self, spec, path):
        self.spec, self.path, self.name = spec, path, spec["name"]
        s = spec["side"]
        self.side = {x: {k: self._expand(v, x) for k, v in s.items()} for x in SIDES}
        self.root, self.hips, self.pelvis = spec["root"], spec["hips"], spec.get("pelvis")
        self.spine, self.neck, self.head = list(spec["spine"]), list(spec["neck"]), spec["head"]
        sh = spec.get("spine_share")
        if not sh or len(sh) != len(self.spine):
            sh = [1.0] * len(self.spine)
        self.spine_share = [v / float(sum(sh)) for v in sh]        # (round 6: shares of the spine's lean, sum 1)
        self.head_parts, self.eyes = list(spec.get("head_parts", [])), list(spec.get("eyes", []))
        self.hand_poses = dict(spec.get("hand_poses", {}))
        self.extra_ok = list(spec.get("extra_ok", []))
        self.grip_bar_d = float(spec.get("grip_bar_diameter_m", 0.03))

    @staticmethod
    def _expand(v, x):
        if isinstance(v, str):
            return v.replace("{s}", x)
        if isinstance(v, list):
            return [Rig._expand(a, x) for a in v]
        return {k: Rig._expand(a, x) for k, a in v.items()}

    def b(self, x, role):
        """The bone (or bone list) playing role on side x."""
        return self.side[x][role]

    def fingers(self, x):
        return [b for f in FINGERS for b in self.side[x]["fingers"][f]]

    def finger(self, x, f):
        return self.side[x]["fingers"][f]

    def named(self):
        out = [self.root, self.hips] + ([self.pelvis] if self.pelvis else []) + self.spine + self.neck + [self.head]
        out += self.head_parts
        for x in SIDES:
            for k, v in self.side[x].items():
                if isinstance(v, str):
                    out.append(v)
                elif isinstance(v, list):
                    out += v
                else:
                    out += [b for lst in v.values() for b in lst]
        return out

    def part_of(self, bone):
        """'L fingers', 'R leg', 'head', 'body' ...: the body part a bone belongs to (for the reports)."""
        if bone in [self.head] + self.neck + self.head_parts:
            return "head"
        for x in SIDES:
            sd = self.side[x]
            if bone in self.fingers(x):
                return x + " fingers"
            if bone in (sd["hand"], sd.get("palm_socket"), sd.get("pinch_socket")):
                return x + " hand"
            if bone in [sd["clavicle"], sd["upperarm"], sd["forearm"], sd.get("elbow_share")] + \
                    sd.get("upperarm_twist", []) + sd.get("forearm_twist", []):
                return x + " arm"
            if bone in (sd["foot"], sd["toe"]):
                return x + " foot"
            if bone in [sd["thigh"], sd["calf"], sd.get("knee_share")] + sd.get("thigh_twist", []) + \
                    sd.get("calf_twist", []):
                return x + " leg"
        return "body"

    def check(self, bone_names):
        names = set(bone_names)
        missing = [b for b in self.named() if b not in names]
        if missing:
            raise RigError("rig map %s: bones missing from the character: %s" % (self.name, missing))
        known = set(self.named()) | set(self.extra_ok)
        unknown = sorted(n for n in names if n not in known)
        if unknown:
            raise RigError("rig map %s: the character has bones the map doesn't name (add them to the map, or to "
                           "its extra_ok if they only follow their parents): %s" % (self.name, unknown))


def find(bone_names, prefer=None):
    """The rig map for a character with these bones (prefer: a map name or path, from --rig)."""
    paths = sorted(glob.glob(os.path.join(RIG_DIR, "*.json")))
    if prefer:
        paths = [p for p in paths if os.path.splitext(os.path.basename(p))[0] == prefer] or [prefer]
    errors = []
    for p in paths:
        r = Rig(json.load(open(p)), p)
        try:
            r.check(bone_names)
            return r
        except RigError as e:
            errors.append(str(e))
    raise RigError("no rig map in %s fits this character:\n  %s" % (RIG_DIR, "\n  ".join(errors)))
