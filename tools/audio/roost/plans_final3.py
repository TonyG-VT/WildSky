"""The wheels, judged alone again, played higher and faster (1.25x, 1.4x, 1.6x: smaller wheels turn faster and sound
higher): every wheels loop judged alone in the last rounds was heard as too big and heavy, like cart wheels. Each
candidate in its own batch, beside the chalk rub and canvas (trusted again), two shuffled passes.
  /opt/homebrew/bin/python3 -I plans_final3.py SOUNDS_DIR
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
T, plan, CH, MV = r1.T, r1.plan, r1.CH, r1.MV
F = lambda *p: os.path.join(S, 'final', *p)
SC = lambda n: os.path.join(S, 'scenes', n)
W = lambda n: os.path.join(S, 'rf3cand', 'scenes', f'{n}.wav')
WANT = MV["wheels"] + " Here: the loop played three times in a row."
FIVE = "A child chalks a count of five on a slate chalkboard outdoors: four quick upright tally marks about a second and a half apart, then a fifth longer stroke across them. Soft dry gritty scrapes."
names = []
for cand in ('w14-p125', 'w14-p140', 'w14-p160', 'w5-p140'):
    p = plan({"gearling-wheels": {"want": WANT, "loop": True, "takes": {cand: W(cand)}},
              "chalk-rub": {"want": CH["rub"], "takes": {'rub-01': F('chalk', 'rub-01.wav')}},
              "chalk-canvas": {"want": CH["canvas"], "takes": {'canvas-01': F('chalk', 'canvas-01.wav')}}},
             {"toy-roll": {"want": WANT, "loop": True, "file": T("ctl-car", 1)},
              "toy-roll-2": {"want": WANT, "loop": True, "file": os.path.join(S, 'controls', 'ctl-wheels-clip2.wav')},
              "chalk-tally": {"want": CH["mark"], "file": T("ctl-chalk-squeal", 1)},
              "chalk-digit": {"want": CH["number"], "file": T("ctl-pencil", 1)}})
    for pas in ('a', 'b'):
        name = f'rf3-{cand}-{pas}'
        json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
        names.append(name)
print(' '.join(names))
