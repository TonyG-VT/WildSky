"""The capture source's map (tools/anim/sources/<name>.json): where its files are, which of its actor's bones
plays which part, which bones are deliberately unused, and which clips make the climb. Every bone of the actor
must be mapped or listed as unused, or check() stops the run: a bone nobody mapped is never silently dropped.
"""
import glob
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SRC_DIR = os.path.join(HERE, "sources")


class SourceError(RuntimeError):
    pass


class Source:
    def __init__(self, path, inputs):
        self.path = path
        self.spec = sp = json.load(open(path))
        self.name = sp["name"]
        self.base = os.path.join(inputs, sp["root"])
        self.sides = sp["sides"]
        self.size = sp["size"]
        b = sp["bones"]
        self.hips, self.spine, self.neck, self.head = b["hips"], list(b["spine"]), list(b["neck"]), b["head"]
        self.side = {x: self._expand(b["side"], S) for x, S in self.sides.items()}
        self.unused = [u.replace("{S}", S) for u in sp.get("unused_bones", []) for S in self.sides.values()]
        self.unused = sorted(set(self.unused))
        self.contacts = sp["contacts"]
        self.chain = [dict(c, source=c["source"].replace("{size}", self.size),
                           **({"fallback": c["fallback"].replace("{size}", self.size)} if c.get("fallback") else {}))
                      for c in sp["chain"]]

    def sources(self):
        """Every clip the chain may use: each entry's source and (round 7) its fallback."""
        return [c["source"] for c in self.chain] + [c["fallback"] for c in self.chain if c.get("fallback")]

    @staticmethod
    def _expand(v, S):
        if isinstance(v, str):
            return v.replace("{S}", S)
        if isinstance(v, list):
            return [Source._expand(a, S) for a in v]
        return {k: Source._expand(a, S) for k, a in v.items()}

    def b(self, x, role):
        return self.side[x][role]

    def fingers(self, x):
        return [bn for f in ("thumb", "index", "middle", "ring", "pinky") for bn in self.side[x]["fingers"][f]]

    def mapped(self):
        out = [self.hips] + self.spine + self.neck + [self.head]
        for x in self.sides:
            sd = self.side[x]
            out += [sd[k] for k in ("shoulder", "upperarm", "forearm", "hand", "upleg", "leg", "foot", "toe")]
            out += self.fingers(x)
        return out

    def check(self, bone_names):
        names = set(bone_names)
        mapped = set(self.mapped())
        missing = sorted(m for m in mapped if m not in names)
        if missing:
            raise SourceError("source map %s: mapped bones missing from the actor: %s" % (self.name, missing))
        loose = sorted(n for n in names if n not in mapped and n not in self.unused)
        if loose:
            raise SourceError("source map %s: the actor has bones that are neither mapped nor listed as unused: %s "
                              "(map them in %s, or list them under unused_bones with why)" % (self.name, loose,
                                                                                            self.path))

    def file(self, *parts):
        return os.path.join(self.base, *parts)

    def clip_path(self, clip_name):
        return self.file(self.spec["clips_dir"], clip_name + ".fbx")


def load(inputs, prefer=None):
    paths = sorted(glob.glob(os.path.join(SRC_DIR, "*.json")))
    if prefer:
        paths = [p for p in paths if os.path.splitext(os.path.basename(p))[0] == prefer] or [prefer]
    if len(paths) != 1:
        raise SourceError("pick the capture source with --source (one of %s)" %
                          [os.path.splitext(os.path.basename(p))[0] for p in paths])
    return Source(paths[0], inputs)
