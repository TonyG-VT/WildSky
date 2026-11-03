"""Step 3 on its own: build the test trellis (brass round rungs and rails on a stone wall up to a flat roof edge)
from its numbers and save it as local/out/test-trellis.glb. fit_climb.py does the same at the end of every fit;
this rebuilds it alone, from local/out/trellis.json (written by the fit), or from climb_lib.default_spec() when
there is no fit yet. The numbers ride in the trellis_foot node's extras (trellis_spec), which climb_check.py and
render_climb.py read.
Run: Blender -b --python-exit-code 1 --python tools/anim/build_trellis.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402

log = C.Log("build_trellis")
C.empty_scene(30)
sp = L.load_spec()
log("spec", sp)
coll, objs = L.build_trellis(sp)
L.export_trellis(C.out("test-trellis.glb"), objs, sp)
log("exported", C.out("test-trellis.glb"), len(objs), "objects")
log.done()
