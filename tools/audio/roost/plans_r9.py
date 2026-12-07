"""Round 9's blind-round plans, two shuffled passes: Dandy's float led by its key's quiet whirl. Rounds 3 to 8 heard every
cloth flutter as a flag or tarp in wind; a small canopy in calm air is close to silent, so the float's sound is the
key whirling on top (the Gearling designs: its key turns "in a fast whirl as it floats"), alone or with a trace of cloth
18 dB under it. The want says so, the same for the takes and the controls.
  /opt/homebrew/bin/python3 -I plans_r9.py SOUNDS_DIR
"""
import importlib.util
import json
import os
import sys

S = sys.argv[1]
spec = importlib.util.spec_from_file_location('r1', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plans_r1.py'))
sys.argv = [sys.argv[0], S]
r1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r1)
T, plan = r1.T, r1.plan
C = lambda n: os.path.join(S, 'r9cand', 'scenes', f'{n}.wav')
FLOAT = ("A knee-high wind-up toy floats slowly down from a rooftop under a wide waxed-canvas canopy, like a small umbrella, "
         "in calm air. In calm air the canopy is almost silent: what you hear is the faint, smooth whirl of the small "
         "wooden key spinning on top of it, perhaps with the faintest touch of cloth. It loops for as long as the toy "
         "floats. Here: the loop played twice in a row (the join is in the middle).")
p = plan({"gearling-float": {"want": FLOAT, "loop": True, "takes": {n: C(n) for n in ('float-whirl2', 'float-whirl1', 'float-whirl-cloth')}}},
         {"toy-drift": {"want": FLOAT, "loop": True, "file": T("ctl-flag", 1)},
          "toy-sail": {"want": FLOAT, "loop": True, "file": os.path.join(S, 'scenes', 'seq-float.wav')},
          "toy-spin": {"want": FLOAT, "loop": True, "file": T("ctl-car", 1)},
          "toy-whirl": {"want": FLOAT, "loop": True, "file": os.path.join(S, 'controls', 'ctl-wheels-clip2.wav')}})
for name in ("r9-a", "r9-b"):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
print('r9', sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls, two passes')
