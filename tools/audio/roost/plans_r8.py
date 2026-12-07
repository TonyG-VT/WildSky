"""Round 8's blind-round plans, two shuffled passes: the wheels loops with their harsh top cut (2.5 and 3.2 kHz:
rounds 3 to 7 kept hearing a metallic ratchet in it), and the float as two real takes laid together (layer_float.py).
A pick must pass both.
  /opt/homebrew/bin/python3 -I plans_r8.py SOUNDS_DIR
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
T, plan, MV = r1.T, r1.plan, r1.MV
C = lambda n: os.path.join(S, 'r8cand', 'scenes', f'{n}.wav')
TW = " Here: the loop played twice in a row (the join is in the middle)."
p = plan(
 {"gearling-wheels": {"want": MV["wheels"] + TW, "loop": True, "takes": {n: C(n) for n in ('wheels-t1-lp25', 'wheels-t5-lp25', 'wheels-t1-lp32', 'wheels-t14-lp25')}},
  "gearling-float": {"want": MV["float"] + TW, "loop": True, "takes": {n: C(n) for n in ('float-layer-a', 'float-layer-b', 'float-t26-lp4')}}},
 {"toy-roll": {"want": MV["wheels"] + TW, "loop": True, "file": T("ctl-car", 1)},
  "toy-roll-2": {"want": MV["wheels"] + TW, "loop": True, "file": os.path.join(S, 'controls', 'ctl-wheels-clip2.wav')},
  "toy-drift": {"want": MV["float"] + TW, "loop": True, "file": T("ctl-flag", 1)},
  "toy-sail": {"want": MV["float"] + TW, "loop": True, "file": os.path.join(S, 'scenes', 'seq-float.wav')}})
for name in ("r8-a", "r8-b"):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
print('r8', sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls, two passes')
