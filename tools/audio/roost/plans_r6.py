"""Round 6's blind-round plans, two shuffled passes: wheels and float loops (round 5's best of each passed only one of its
two passes). A pick must pass both.
  /opt/homebrew/bin/python3 -I plans_r6.py SOUNDS_DIR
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
C = lambda n: os.path.join(S, 'r6cand', 'scenes', f'{n}.wav')
TW = " Here: the loop played twice in a row (the join is in the middle)."
p = plan(
 {"gearling-wheels": {"want": MV["wheels"] + TW, "loop": True, "takes": {n: C(n) for n in ('wheels-t14lp', 'wheels-t16', 'wheels-t17', 'wheels-t18', 'wheels-t20', 'wheels-t21')}},
  "gearling-float": {"want": MV["float"] + TW, "loop": True, "takes": {n: C(n) for n in ('float-t18lp', 'float-t24', 'float-t25', 'float-t26', 'float-t27')}}},
 {"toy-roll": {"want": MV["wheels"] + TW, "loop": True, "file": T("ctl-car", 1)},
  "toy-roll-2": {"want": MV["wheels"] + TW, "loop": True, "file": os.path.join(S, 'controls', 'ctl-wheels-clip2.wav')},
  "toy-drift": {"want": MV["float"] + TW, "loop": True, "file": T("ctl-flag", 1)},
  "toy-sail": {"want": MV["float"] + TW, "loop": True, "file": os.path.join(S, 'scenes', 'seq-float.wav')}})
for name in ("r6-a", "r6-b"):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
print('r6', sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls, two passes')
