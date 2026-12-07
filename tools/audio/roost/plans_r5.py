"""Round 5's blind-round plans, run twice with different shuffles (the listener has changed its mind between rounds, so a
pick must pass both): softer walk, shuffle and wheels rows (round 4 heard the first ones as hard, bright and scratchy)
and the new float loops (ElevenLabs takes of a silk handkerchief, and two made in code by float_code.py).
  /opt/homebrew/bin/python3 -I plans_r5.py SOUNDS_DIR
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
C = lambda n: os.path.join(S, 'r5cand', 'scenes', f'{n}.wav')
TW = " Here: the loop played twice in a row (the join is in the middle)."
p = plan(
 {"gearling-walk": {"want": MV["legs"] + " Here: a dozen steps in a row, the way the game plays them.", "takes": {n: C(n) for n in ('walkA', 'walkB')}},
  "gearling-shuffle": {"want": MV["shuffle"] + " Here: a short run of it, the way the game plays it.", "takes": {n: C(n) for n in ('shuffleA', 'shuffleB', 'shuffleC', 'shuffleD')}},
  "gearling-wheels": {"want": MV["wheels"] + TW, "loop": True, "takes": {n: C(n) for n in ('wheelsA', 'wheelsB', 'wheelsC', 'wheelsD')}},
  "gearling-float": {"want": MV["float"] + TW, "loop": True, "takes": {n: C(n) for n in ('float18', 'float19', 'floatcodea', 'floatcodeb')}}},
 {"toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
  "toy-trot": {"want": MV["legs"], "file": os.path.join(S, 'controls', 'ctl-legs-hum.wav')},
  "toy-scuff": {"want": MV["shuffle"], "file": T("ctl-brick", 1)},
  "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)},
  "toy-drift": {"want": MV["float"] + TW, "loop": True, "file": T("ctl-flag", 1)},
  "toy-sail": {"want": MV["float"] + TW, "loop": True, "file": os.path.join(S, 'scenes', 'seq-float.wav')}})
for name in ("r5-a", "r5-b"):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
print('r5', sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls, two passes')
