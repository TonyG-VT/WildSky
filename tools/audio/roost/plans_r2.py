"""Round 2's blind-round plans: round 1's passing takes judged again beside round 2's new takes, with stronger controls
(round 1's quiet click in a chalk stroke went unheard, so every chalk batch was void; a pencil, a brick, a hum and a
harder clip replace the weak ones). Same questions as round 1 (plans_r1.py).
  /opt/homebrew/bin/python3 -I plans_r2.py SOUNDS_DIR
"""
import importlib.util
import json
import os
import sys

S = sys.argv[1]
spec = importlib.util.spec_from_file_location('r1', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'plans_r1.py'))
sys.argv = [sys.argv[0], S]
r1 = importlib.util.module_from_spec(spec)
spec.loader.exec_module(r1)   # writes round 1's plans again (unchanged) and gives its texts
T, plan, CH, LAND, MV, HELP = r1.T, r1.plan, r1.CH, r1.LAND, r1.MV, r1.HELP
C = lambda n: os.path.join(S, 'controls', n)
take = lambda sid, nums: {f"t{n}": T(sid, n) for n in nums}

chalk = plan(
 {"chalk-mark": {"want": CH["mark"], "takes": take("chalk-mark", [1, 5, 7, 8, 9, 10, 11, 12])},
  "chalk-number": {"want": CH["number"], "takes": take("chalk-number", [1, 2, 5])},
  "chalk-cross": {"want": CH["cross"], "takes": take("chalk-cross", [2, 4, 5, 6, 7, 8])},
  "chalk-circle": {"want": CH["circle"], "takes": take("chalk-circle", [1, 2, 4])},
  "chalk-rub": {"want": CH["rub"], "takes": take("chalk-rub", [2, 3, 4])},
  "chalk-canvas": {"want": CH["canvas"], "takes": take("chalk-canvas", [1, 3, 4])}},
 {"chalk-tally": {"want": CH["mark"], "file": T("ctl-chalk-squeal", 1)},
  "chalk-digit": {"want": CH["number"], "file": T("ctl-pencil", 1)},
  "chalk-stroke": {"want": CH["cross"], "file": T("ctl-brick", 1)},
  "chalk-line": {"want": CH["mark"], "file": C("ctl-chalk-hum.wav")}})

land = plan(
 {"perch-land": {"want": LAND, "takes": take("perch-land", [5, 8, 9, 10, 11, 12, 13, 14, 15, 16])}},
 {"perch-thump": {"want": LAND, "file": T("ctl-landing-crate", 1)},
  "perch-drop": {"want": LAND, "file": T("ctl-landing-clang", 1)},
  "perch-hop": {"want": LAND, "file": T("ctl-plastic", 1)},
  "perch-step": {"want": LAND, "file": C("ctl-land-hiss.wav")}})

SPRING_LAND = ("One landing of a knee-high clockwork toy that hops on one stiff coil spring with a round brass foot, on grass "
               "and packed earth outdoors: a soft padded thump and a short dull rattle of the coil. Not a cartoon boing.")
moves = plan(
 {"move-wheels": {"want": MV["wheels"], "loop": True, "takes": take("move-wheels", [1, 2, 5, 7, 8, 9])},
  "move-legs": {"want": MV["legs"], "takes": take("move-legs", [2, 7, 8, 9, 10])},
  "move-rock": {"want": MV["rock"], "takes": take("move-rock", [2, 3, 6, 7, 8, 9])},
  "move-spring": {"want": MV["spring"], "takes": take("move-spring", [7, 8, 9, 10, 11, 12])},
  "move-spring-land": {"want": SPRING_LAND, "takes": take("move-spring-land", [1, 2, 3, 4])},
  "move-shuffle": {"want": MV["shuffle"], "takes": take("move-shuffle", [2, 7, 8, 9])},
  "move-float": {"want": MV["float"], "loop": True, "takes": take("move-float", [5, 7, 8, 9])}},
 {"toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)},
  "toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
  "toy-trot": {"want": MV["legs"], "file": T("ctl-horse", 1)},
  "toy-rock": {"want": MV["rock"], "file": T("ctl-rocking-chair", 1)},
  "toy-drift": {"want": MV["float"], "loop": True, "file": T("ctl-flag", 1)},
  "toy-hop": {"want": MV["spring"], "file": T("ctl-cartoon-boing", 1)},
  "toy-bounce": {"want": MV["spring"], "file": T("ctl-pogo", 1)},
  "toy-roll-2": {"want": MV["wheels"], "loop": True, "file": C("ctl-wheels-clip2.wav")}})

CODE = os.path.join(S, 'code', 'help-chime')
helpc = plan(
 {"help-offer": {"want": HELP, "takes": take("help-chime", [9, 10, 11, 12, 13, 14, 15, 16, 17, 18])},
  "tail-chime": {"want": HELP, "takes": {n: os.path.join(CODE, f"{n}.wav") for n in ("hc-a1", "hc-b1", "hc-e1", "hc-e2", "hc-f1", "hc-f2")}}},
 {"thread-chime": {"want": HELP, "file": os.path.join(r1.AW, 'chime-04.wav')},
  "thread-ding": {"want": HELP, "file": T("ctl-phone-ding", 1)},
  "thread-bell": {"want": HELP, "file": T("ctl-doorbell", 1)},
  "thread-sparkle": {"want": HELP, "file": T("ctl-wand", 1)},
  "thread-note": {"want": HELP, "file": T("ctl-xylophone", 1)}})

for name, p in (("r2-chalk", chalk), ("r2-land", land), ("r2-moves", moves), ("r2-help", helpc)):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
    print(name, sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls')
