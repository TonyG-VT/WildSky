"""Round 4's blind-round plans: new float loops (round 3 heard the first one as a big tarp in a gale: mostly rumble), and
the landing and Gearling rows judged again with only movement and landing controls (round 3's batches with them were
void because the chalk controls in them went unheard there; a batch's controls now match its sounds).
  /opt/homebrew/bin/python3 -I plans_r4.py SOUNDS_DIR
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
T, plan, LAND, MV = r1.T, r1.plan, r1.LAND, r1.MV
SC = lambda n: os.path.join(S, 'scenes', n)
C = lambda n: os.path.join(S, 'r4cand', n)
FLOAT = MV["float"] + " Here: the loop played twice in a row (the join is in the middle)."
floatp = plan({"gearling-float": {"want": FLOAT, "loop": True,
                                  "takes": {n: C(f'float/float-{n}-twice.wav') for n in ('t10', 't12', 't16', 't17', 't9-hp')}}},
              {"toy-drift": {"want": FLOAT, "loop": True, "file": T("ctl-flag", 1)},
               "toy-sail": {"want": FLOAT, "loop": True, "file": SC('seq-float.wav')},
               "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)}})
moves = plan(
 {"perch-land": {"want": LAND, "takes": {n: C(f'land/land-{n}.wav') for n in ('t8', 't10', 't17', 't18', 't19', 't20')}},
  "gearling-walk": {"want": MV["legs"] + " Here: a dozen steps in a row, the way the game plays them.", "takes": {'seq': SC('seq-legs.wav')}},
  "gearling-shuffle": {"want": MV["shuffle"] + " Here: a short run of steps, the way the game plays them.", "takes": {'seq': SC('seq-shuffle.wav')}},
  "gearling-rock": {"want": MV["rock"] + " Here: five rocks in a row, the way the game plays them.", "takes": {'seq': SC('seq-rock.wav')}},
  "gearling-spring": {"want": MV["spring"] + " Here: four hops in a row, the way the game plays them.", "takes": {'seq': SC('seq-spring.wav')}},
  "gearling-wheels": {"want": MV["wheels"] + " Here: the loop played twice in a row; the join is at 3.75 s.", "loop": True, "takes": {'seq': SC('seq-wheels.wav')}}},
 {"perch-thump": {"want": LAND, "file": T("ctl-landing-crate", 1)},
  "perch-drop": {"want": LAND, "file": T("ctl-landing-clang", 1)},
  "toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
  "toy-trot": {"want": MV["legs"], "file": os.path.join(S, 'controls', 'ctl-legs-hum.wav')},
  "toy-hop": {"want": MV["spring"], "file": T("ctl-pogo", 1)},
  "toy-rock": {"want": MV["rock"], "file": T("ctl-rocking-chair", 1)},
  "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)}})
for name, p in (("r4-float", floatp), ("r4-moves", moves)):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
    print(name, sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls')
