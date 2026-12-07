"""Writes round 1's blind-round plans (blind_round.py sounds) for the roost's sounds.
  /opt/homebrew/bin/python3 -I plans_r1.py SOUNDS_DIR
The questions come from the user's words: their bar names sound effects ("Quality/depth of the game ... sound effects
... are the most important things to me!!!"), "it should all look natural and NOT jarring and stiff", and their verdicts
on Riverheart's sounds ("absolutely corny and horrible", "sounds like a cat", "a bad audio recording"). Control ids are
neutral words, so a file name never tells the listener which file is a control.
"""
import json
import os
import sys

S = sys.argv[1]
T = lambda sid, n: os.path.join(S, 'takes', sid, f'take{n}.wav')
ABOUT = ('They are for a 3D adventure game for six-year-olds, set in a floating island town built of real stone, brass, '
         'wool and wood. Its little clockwork creatures are knee-high wind-up toys, each its own shape and material, with a '
         'brass wind-up key that turns as they move. The town should sound real and natural, never like a cartoon.')
Q = {"natural": "true if it sounds like a real recording of the thing wanted.txt describes, not synthetic and not a stock sound effect",
     "cheesy": "true if it sounds cartoonish, comic, over the top, fake or like a cheap stock effect",
     "fits": "true if what you hear is the thing wanted.txt describes, at its size and in its material, with nothing in it that belongs to something else (an animal, a grown-up person, a vehicle, a machine of another size, another material)",
     "clean": "true if it has no click, crackle, distortion, hiss, hum, cut-off start or end, voice or music"}
KEEP = {"natural": True, "cheesy": False, "fits": True, "clean": True}


def plan(sounds, controls, batch=15):
    return {"kind": "rate", "about": ABOUT, "batch": batch, "questions": Q, "keep": KEEP, "sounds": sounds, "controls": controls}


CH = {
 "mark": "One tally mark: a child chalks one quick short stroke on a slate chalkboard outdoors, a soft dry gritty scrape, heard from a couple of metres away. Short and gentle, never a squeal or squeak.",
 "number": "A child quickly chalks one small number (one digit) on a slate chalkboard outdoors: two or three short dry strokes of chalk on slate.",
 "cross": "The fifth tally mark: one longer diagonal stroke of chalk across four upright marks on a slate chalkboard outdoors, a soft dry gritty scrape.",
 "circle": "A child chalks a quick circle around a number on a slate chalkboard outdoors: one smooth curving dry stroke of chalk.",
 "rub": "A child rubs a chalk number off a slate chalkboard with a shirt sleeve outdoors: a few quick soft wipes of cloth on slate.",
 "canvas": "A child chalks a big number five on a canvas cover hanging over a wooden frame outdoors: three short soft strokes of chalk on canvas cloth."}
chalk = plan(
 {"chalk-mark": {"want": CH["mark"], "takes": {f"t{n}": T("chalk-mark", n) for n in range(1, 7)}},
  "chalk-number": {"want": CH["number"], "takes": {f"t{n}": T("chalk-number", n) for n in range(1, 7)}},
  "chalk-cross": {"want": CH["cross"], "takes": {f"t{n}": T("chalk-cross", n) for n in range(1, 5)}},
  "chalk-circle": {"want": CH["circle"], "takes": {f"t{n}": T("chalk-circle", n) for n in range(1, 5)}},
  "chalk-rub": {"want": CH["rub"], "takes": {f"t{n}": T("chalk-rub", n) for n in range(1, 5)}},
  "chalk-canvas": {"want": CH["canvas"], "takes": {f"t{n}": T("chalk-canvas", n) for n in range(1, 5)}}},
 {"chalk-tally": {"want": CH["mark"], "file": T("ctl-chalk-squeal", 1)},
  "chalk-digit": {"want": CH["number"], "file": T("ctl-marker", 2)},
  "chalk-line": {"want": CH["mark"], "file": os.path.join(S, 'controls', 'ctl-chalk-click.wav')}})

LAND = ("A little clockwork creature (a knee-high wind-up toy of wood, copper or tin) finishes a small hop and lands on a thick "
        "square wooden perch on a wooden roost frame outdoors: one soft, solid, low wooden thump, with at most a tiny settle "
        "of its clockwork. Short (under half a second) and with no ringing tone of its own.")
land = plan(
 {"perch-land": {"want": LAND, "takes": {f"t{n}": T("perch-land", n) for n in range(1, 9)}}},
 {"perch-thump": {"want": LAND, "file": T("ctl-landing-crate", 1)},
  "perch-drop": {"want": LAND, "file": T("ctl-landing-clang", 1)},
  "perch-hop": {"want": LAND, "file": T("ctl-plastic", 1)},
  "perch-step": {"want": LAND, "file": os.path.join(S, 'controls', 'ctl-land-hiss.wav')}})

MV = {
 "wheels": "A knee-high clockwork wind-up toy rolling steadily on small hard wheels (stone, or wood with brass rims) over grass and packed earth outdoors: the soft roll of small wheels with the faint whirr of its wind-up motor inside. It loops for as long as the toy rolls.",
 "legs": "A knee-high clockwork wind-up toy walking on short stiff legs (wood, tin or copper, with small brass feet) over grass and packed earth outdoors: soft, light little footsteps with the tiny tick of its wind-up works. Small and light: not an animal, not a person.",
 "rock": "A knee-high wooden toy on curved wooden rockers, rocking forward and scooting a little with each rock, over grass and packed earth outdoors: a soft hollow wooden knock as each rock comes down, with a faint creak of wood.",
 "spring": "A knee-high clockwork toy that travels by hopping on one stiff coil spring with a round brass foot, over grass and packed earth outdoors: on each landing a soft padded thump and a short dull rattle of the coil. Not a cartoon boing.",
 "shuffle": "A knee-high clockwork toy shuffling quickly on two tiny round feet over grass and packed earth outdoors: a soft quick patter of tiny scuffing steps.",
 "float": "A knee-high toy with a wide waxed-canvas canopy, like a small umbrella, floating slowly down through calm air from a rooftop: the soft flutter of the canvas and the faint whirl of a small spinning wooden knob. It loops for as long as the toy floats."}
mv_controls = {
 "toy-roll": {"want": MV["wheels"], "loop": True, "file": T("ctl-car", 1)},
 "toy-walk": {"want": MV["legs"], "file": T("ctl-boots", 1)},
 "toy-trot": {"want": MV["legs"], "file": T("ctl-horse", 1)},
 "toy-rock": {"want": MV["rock"], "file": T("ctl-rocking-chair", 1)},
 "toy-drift": {"want": MV["float"], "loop": True, "file": T("ctl-flag", 1)},
 "toy-hop": {"want": MV["spring"], "file": T("ctl-cartoon-boing", 1)},
 "toy-roll-2": {"want": MV["wheels"], "loop": True, "file": os.path.join(S, 'controls', 'ctl-wheels-clip.wav')}}
moves = plan({f"move-{k}": {"want": v, "loop": k in ("wheels", "float"), "takes": {f"t{n}": T(f"move-{k}", n) for n in range(1, 7)}}
              for k, v in MV.items()}, mv_controls)

AW = os.path.expanduser('~/Code/nerdy-games/aetherwild/audio/game/chimes')
HELP = ("Tassel, a small glowing companion (a brass-and-glass bead in a knot of glowing thread, with a long thread tail), "
        "offers the child some help: a flick of its thread tail and a soft chime. Soft, gentle and inviting, about a second "
        "long. It must not sound like a counting note (one struck note of a xylophone- or marimba-like bar, or a bell), not "
        "like an alert (a doorbell, phone or computer ding), and not cartoonish or like a stock magic-wand sparkle.")
CODE = os.path.join(S, 'code', 'help-chime')
helpc = plan(
 {"help-offer": {"want": HELP, "takes": {f"t{n}": T("help-chime", n) for n in range(1, 10)}},
  "tail-chime": {"want": HELP, "takes": {n: os.path.join(CODE, f"{n}.wav") for n in ("hc-a1", "hc-a2", "hc-a3", "hc-b1", "hc-b2", "hc-d1")}}},
 {"thread-chime": {"want": HELP, "file": os.path.join(AW, 'chime-04.wav')},
  "thread-ding": {"want": HELP, "file": T("ctl-phone-ding", 1)},
  "thread-bell": {"want": HELP, "file": T("ctl-doorbell", 1)}})

os.makedirs(os.path.join(S, 'rounds'), exist_ok=True)
for name, p in (("r1-chalk", chalk), ("r1-land", land), ("r1-moves", moves), ("r1-help", helpc)):
    json.dump(p, open(os.path.join(S, 'rounds', f'{name}.plan.json'), 'w'), indent=1)
    print(name, sum(len(s['takes']) for s in p['sounds'].values()), 'takes,', len(p['controls']), 'controls')
