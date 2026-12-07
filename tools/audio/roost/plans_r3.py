"""Round 3's blind-round plans: the FINISHED sounds as the game plays them (cut, mono, levelled, in a row with the
game's random picks and small pitch and level changes), the roost's landing moment with the counting chimes, and the
help offer heard after a counting chime over the wind, judged twice with different shuffles.
  /opt/homebrew/bin/python3 -I plans_r3.py SOUNDS_DIR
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
T, plan, CH, LAND, MV, Q, KEEP, ABOUT = r1.T, r1.plan, r1.CH, r1.LAND, r1.MV, r1.Q, r1.KEEP, r1.ABOUT
F = lambda *p: os.path.join(S, 'final', *p)
SC = lambda n: os.path.join(S, 'scenes', n)

STROKE = ("One tally mark on Rafi's slate chalkboard outdoors: a child's single quick stroke of chalk, a soft dry gritty "
          "scrape about a third of a second long that stops as the chalk lifts. Short and gentle, never a squeal.")
final = plan(
 {"chalk-strokes": {"want": STROKE, "takes": {n: F('chalk', f'{n}.wav') for n in ('mark-01', 'mark-02', 'mark-03', 'mark-04', 'cross-01', 'cross-02')}},
  "chalk-five": {"want": "A child chalks a count of five on a slate chalkboard outdoors: four quick upright tally marks about a second and a half apart, then a fifth longer stroke across them. Soft dry gritty scrapes.", "takes": {'seq': SC('seq-chalk-five.wav')}},
  "chalk-number": {"want": CH["number"], "takes": {n: F('chalk', f'{n}.wav') for n in ('number-01', 'number-02', 'number-03')}},
  "chalk-circle": {"want": CH["circle"], "takes": {'circle-01': F('chalk', 'circle-01.wav')}},
  "chalk-rub": {"want": CH["rub"], "takes": {'rub-01': F('chalk', 'rub-01.wav')}},
  "chalk-canvas": {"want": CH["canvas"], "takes": {n: F('chalk', f'{n}.wav') for n in ('canvas-01', 'canvas-02')}},
  "perch-land": {"want": LAND, "takes": {n: F('perch', f'{n}.wav') for n in ('land-01', 'land-02', 'land-03')}},
  "gearling-walk": {"want": MV["legs"] + " Here: a dozen steps in a row, the way the game plays them.", "takes": {'seq': SC('seq-legs.wav')}},
  "gearling-shuffle": {"want": MV["shuffle"] + " Here: a short run of steps, the way the game plays them.", "takes": {'seq': SC('seq-shuffle.wav')}},
  "gearling-rock": {"want": MV["rock"] + " Here: five rocks in a row, the way the game plays them.", "takes": {'seq': SC('seq-rock.wav')}},
  "gearling-spring": {"want": MV["spring"] + " Here: four hops in a row, the way the game plays them.", "takes": {'seq': SC('seq-spring.wav')}},
  "gearling-wheels": {"want": MV["wheels"] + " Here: the loop played twice in a row; the join is at 3.75 s.", "loop": True, "takes": {'seq': SC('seq-wheels.wav')}},
  "gearling-float": {"want": MV["float"] + " Here: the loop played twice in a row; the join is at 3.75 s.", "loop": True, "takes": {'seq': SC('seq-float.wav')}}},
 {"chalk-tally": {"want": STROKE, "file": T("ctl-chalk-squeal", 1)},
  "chalk-line": {"want": STROKE, "file": os.path.join(S, 'controls', 'ctl-chalk-hum2.wav')},
  "chalk-digit": {"want": CH["number"], "file": T("ctl-pencil", 1)},
  "perch-thump": {"want": LAND, "file": T("ctl-landing-crate", 1)},
  "toy-hop": {"want": MV["spring"], "file": T("ctl-cartoon-boing", 1)},
  "toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
  "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)}})

MOMENT = ("Rafi's roost: three little clockwork creatures come home to their perches one after another, about a second "
          "and a half apart, while a child counts them. At each landing the perch's counting note rings, with a soft "
          "wooden landing thump; just after, Rafi chalks one tally mark on his board (the second is a longer stroke). A "
          "soft wind blows. The counting notes must stay the clearest sound: the thumps and the chalk sit under them and "
          "never cover them, and everything sounds natural together.")
moments = plan({"roost-moment": {"want": MOMENT, "takes": {'mix': SC('moment-three-land.wav')}}},
               {"roost-evening": {"want": MOMENT, "file": SC('control-moment-loud.wav')},
                "roost-morning": {"want": MOMENT, "file": SC('control-moment-clang.wav')}})

HELPM = ("First a counting note rings (a child is counting little creatures onto their perches). A couple of seconds "
         "later, over a soft wind, Tassel, a small glowing companion made of a brass-and-glass bead in a knot of glowing "
         "thread, offers the child some help: a flick of its thread tail and a soft chime. That second sound must be soft, "
         "gentle and inviting: clearly not another counting note, not an alert, error or 'wrong answer' sound, and not "
         "cartoonish or like a stock magic-wand sparkle.")
QH = dict(Q)
QH["like_count"] = "true if the second sound could pass for another counting note like the first one"
QH["error"] = "true if the second sound sounds like an error, a warning or a 'wrong answer' sound"
KH = dict(KEEP, like_count=False, error=False)
helpp = {"kind": "rate", "about": ABOUT, "batch": 15, "questions": QH, "keep": KH,
         "sounds": {"help-offer": {"want": HELPM, "takes": {n: SC(f'moment-help-{n}.wav') for n in ('el9', 'el10', 'el12', 'el18', 'hc-e2')}}},
         "controls": {"help-note": {"want": HELPM, "file": SC('control-help-note.wav')},
                      "help-ding": {"want": HELPM, "file": SC('control-help-ding.wav')},
                      "help-sparkle": {"want": HELPM, "file": SC('control-help-sparkle.wav')}}}
for name, p in (("r3-final", final), ("r3-moment", moments), ("r3-help-a", helpp), ("r3-help-b", helpp)):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
    print(name, sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls')
