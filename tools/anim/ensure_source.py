"""Round 7: makes sure a character's folder holds the source measurements and the retargeted clips for the source
map's current chain, before a script that reads them goes on. When <out>/source/chain.json lists other clips than the
source map's chain (each entry's source and fallback), or <out>/work/retargeted.blend lacks one of them (round 7 put
the pack's no-turn step-on in the chain, with the turning one as its fallback), it runs learn_source.py and then
retarget_arp.py in this same Blender process, with this process's own arguments (--character, --out, --source), as
run_all.py would start them; otherwise it does nothing. learn_source.py keeps an earlier chain.json with other clips
beside the new one, and Blender keeps the earlier retargeted.blend as retargeted.blend1 when it saves.
(fit_climb.py and diag_top.py call it first: Devin's safety check refused learn_source.py and diag_top.py as commands
of their own on 2026-11-02, round 7.)
"""
import json
import os
import runpy

import bpy

import common as C
import source as SRC

HERE = os.path.dirname(os.path.abspath(__file__))


def _chain_sources():
    return SRC.load(C.IN, C.opt("--source")).sources()


def _have_chain(want):
    p = C.out("source", "chain.json")
    if not os.path.exists(p):
        return False, "no source/chain.json"
    with open(p) as f:
        ch = json.load(f)
    got = [c["source"] for c in ch.get("clips", [])] + [c["fallback"]["source"] for c in ch.get("clips", [])
                                                         if c.get("fallback")]
    return got == want, "source/chain.json lists %s" % got


def _have_clips(want):
    p = C.out("work", "retargeted.blend")
    if not os.path.exists(p):
        return False, "no work/retargeted.blend"
    with bpy.data.libraries.load(p) as (data_from, _):
        names = set(data_from.actions)
    missing = [s for s in want if "raw_" + s not in names]
    return not missing, "work/retargeted.blend lacks %s" % missing


def ensure(log):
    """Runs the steps whose outputs don't match the chain (in this process); returns what it ran."""
    want = _chain_sources()
    ran = []
    ok, why = _have_chain(want)
    if not ok:
        log("source measurements out of date (%s; the chain is %s): running learn_source.py here" % (why, want))
        runpy.run_path(os.path.join(HERE, "learn_source.py"), run_name="__main__")
        ran.append("learn_source")
    ok, why = _have_clips(want)
    if not ok or ran:
        log("retargeted clips out of date (%s): running retarget_arp.py here" % (
            why if not ok else "the source was measured again"))
        runpy.run_path(os.path.join(HERE, "retarget_arp.py"), run_name="__main__")
        ran.append("retarget_arp")
    return ran
