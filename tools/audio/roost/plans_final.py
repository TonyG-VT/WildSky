"""The last blind round: exactly what ships (audio/game/roost/, made from finish-spec-final.json), played the way the game
plays it, two shuffled passes, each batch with controls that match its own sounds. A sound ships only if it passes both.
  /opt/homebrew/bin/python3 -I plans_final.py SOUNDS_DIR
"""
import importlib.util
import json
import os
import sys

S = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('r1', os.path.join(here, 'plans_r1.py'))
sys.argv = [sys.argv[0], S]
r1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r1)
spec3 = importlib.util.spec_from_file_location('r3', os.path.join(here, 'plans_r3.py'))
r3 = importlib.util.module_from_spec(spec3)
spec3.loader.exec_module(r3)   # (writes round 3's plans again, unchanged) for its texts
T, plan, CH, LAND, MV, Q, KEEP, ABOUT = r1.T, r1.plan, r1.CH, r1.LAND, r1.MV, r1.Q, r1.KEEP, r1.ABOUT
F = lambda *p: os.path.join(S, 'final', *p)
SC = lambda n: os.path.join(S, 'scenes', n)
C = lambda n: os.path.join(S, 'controls', n)

chalk = plan(
 {"chalk-strokes": {"want": r3.STROKE, "takes": {n: F('chalk', f'{n}.wav') for n in ('mark-01', 'mark-02', 'mark-03', 'mark-04', 'cross-01', 'cross-02')}},
  "chalk-five": {"want": "A child chalks a count of five on a slate chalkboard outdoors: four quick upright tally marks about a second and a half apart, then a fifth longer stroke across them. Soft dry gritty scrapes.", "takes": {'seq': SC('seq-chalk-five.wav')}},
  "chalk-number": {"want": CH["number"], "takes": {n: F('chalk', f'{n}.wav') for n in ('number-01', 'number-02', 'number-03')}},
  "chalk-circle": {"want": CH["circle"], "takes": {'circle-01': F('chalk', 'circle-01.wav')}},
  "chalk-rub": {"want": CH["rub"], "takes": {'rub-01': F('chalk', 'rub-01.wav')}},
  "chalk-canvas": {"want": CH["canvas"], "takes": {n: F('chalk', f'{n}.wav') for n in ('canvas-01', 'canvas-02')}}},
 {"chalk-tally": {"want": r3.STROKE, "file": T("ctl-chalk-squeal", 1)},
  "chalk-line": {"want": r3.STROKE, "file": C('ctl-chalk-hum2.wav')},
  "chalk-digit": {"want": CH["number"], "file": T("ctl-pencil", 1)},
  "chalk-stroke": {"want": CH["cross"], "file": T("ctl-brick", 1)}})

moves = plan(
 {"perch-land": {"want": LAND, "takes": {n: F('perch', f'{n}.wav') for n in ('land-01', 'land-02', 'land-03')}},
  "roost-moment": {"want": r3.MOMENT, "takes": {'mix': SC('moment-three-land.wav')}},
  "gearling-walk": {"want": MV["legs"] + " Here: a dozen steps in a row, the way the game plays them.", "takes": {'seq': SC('seq-legs.wav')}},
  "gearling-shuffle": {"want": MV["shuffle"] + " Here: a short run of it, the way the game plays it.", "takes": {'seq': SC('seq-shuffle.wav')}},
  "gearling-rock": {"want": MV["rock"] + " Here: five rocks in a row, the way the game plays them.", "takes": {'seq': SC('seq-rock.wav')}},
  "gearling-spring": {"want": MV["spring"] + " Here: four hops in a row, the way the game plays them.", "takes": {'seq': SC('seq-spring.wav')}},
  "gearling-wheels": {"want": MV["wheels"] + " Here: the loop played twice in a row (the join is in the middle).", "loop": True, "takes": {'seq': SC('seq-wheels.wav')}}},
 {"perch-thump": {"want": LAND, "file": T("ctl-landing-crate", 1)},
  "roost-evening": {"want": r3.MOMENT, "file": SC('control-moment-loud.wav')},
  "toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
  "toy-scuff": {"want": MV["shuffle"], "file": T("ctl-brick", 1)},
  "toy-rock": {"want": MV["rock"], "file": T("ctl-rocking-chair", 1)},
  "toy-hop": {"want": MV["spring"], "file": T("ctl-cartoon-boing", 1)},
  "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)}})

helpp = dict(json.load(open(os.path.join(S, 'rounds', 'r3-help-a.plan.json'))))
helpp['sounds'] = {"help-offer": {"want": r3.HELPM, "takes": {'offer': SC('moment-help-offer.wav'), 'alt': SC('moment-help-alt.wav')}}}
for name, p in (("rf-chalk", chalk), ("rf-moves", moves), ("rf-help", helpp)):
    for pas in ('a', 'b'):
        json.dump(p, open(os.path.join(S, 'rounds', f'{name}-{pas}.plan.json'), 'w'), indent=1)
    print(name, sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls, two passes')
