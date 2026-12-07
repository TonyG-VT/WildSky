"""The user's listening file for the roost's sounds: one whole file, and the same four parts as separate short files
(the user, 2026-12-06 7:20 PM, about a listening file: "stop giving them to be all at once / They need to be
separate", so the lead can send one part at a time). Plain names; every sound says who or what it is for.

  /opt/homebrew/bin/python3 -I listen_plan.py SOUNDS_DIR HELP_PICK
then for each plan: ~/.local/opt/coacd-1.0.14/bin/python -I ~/.claude/skills/voices-and-sounds/scripts/listen_file.py
PLAN.json OUT.m4a   (even mode: every clip at one level, announced by the Mac's voice)
HELP_PICK: the help offer's scene name, e.g. el9 (scenes/moment-help-el9.wav).
"""
import json
import os
import sys

S, HELP = sys.argv[1], sys.argv[2]
F = lambda *p: os.path.join(S, 'final', *p)
SC = lambda n: os.path.join(S, 'scenes', n)

parts = {
 'chalk': [
  {"say": "Rafi's chalk. He chalks one tally mark each time a Gearling lands on its perch. Here are three of his marks."},
  {"wav": F('chalk', 'mark-01.wav'), "after": 0.8, "label": "chalk mark 1"},
  {"wav": F('chalk', 'mark-02.wav'), "after": 0.8, "label": "chalk mark 2"},
  {"wav": F('chalk', 'mark-03.wav'), "after": 1.2, "label": "chalk mark 3"},
  {"say": "The fifth mark goes across the other four."},
  {"wav": F('chalk', 'cross-01.wav'), "after": 1.2, "label": "the fifth mark, across"},
  {"say": "A count of five, the way the game plays it: four marks, then the fifth across them."},
  {"wav": SC('seq-chalk-five.wav'), "after": 1.2, "label": "a count of five"},
  {"say": "Rafi writes a number on his board."},
  {"wav": F('chalk', 'number-01.wav'), "after": 1.2, "label": "writing a number"},
  {"say": "Rafi rubs a number off with his sleeve."},
  {"wav": F('chalk', 'rub-01.wav'), "after": 1.2, "label": "rubbing a number off"},
  {"say": "Rafi chalks a five on the canvas cover."},
  {"wav": F('chalk', 'canvas-01.wav'), "after": 1.5, "label": "a five on the canvas cover"},
 ],
 'landing': [
  {"say": "A Gearling lands on its perch. Three versions, so the landings don't all sound the same."},
  {"wav": F('perch', 'land-01.wav'), "after": 0.9, "label": "landing 1"},
  {"wav": F('perch', 'land-02.wav'), "after": 0.9, "label": "landing 2"},
  {"wav": F('perch', 'land-03.wav'), "after": 1.2, "label": "landing 3"},
  {"say": "In the game: three Gearlings come home one after another. Each lands with its counting chime, and Rafi chalks a mark for each, over the wind."},
  {"wav": SC('moment-three-land.wav'), "after": 1.5, "label": "three Gearlings come home"},
 ],
 'moving': [
  {"say": "How the Gearlings sound when they move. Cubby, Zoom and Tock roll on wheels."},
  {"wav": SC('seq-wheels.wav'), "seconds": 6, "after": 1.0, "label": "rolling on wheels (Cubby, Zoom, Tock)"},
  {"say": "Yawn, Wag and Hike walk on little legs."},
  {"wav": SC('seq-legs.wav'), "after": 1.0, "label": "walking on legs (Yawn, Wag, Hike)"},
  {"say": "Champ and Nugget rock along."},
  {"wav": SC('seq-rock.wav'), "after": 1.0, "label": "rocking (Champ, Nugget)"},
  {"say": "Boing hops on its spring."},
  {"wav": SC('seq-spring.wav'), "after": 1.0, "label": "hopping on a spring (Boing)"},
  {"say": "Dandy shuffles on tiny feet, then floats down under its canopy."},
  {"wav": SC('seq-shuffle.wav'), "after": 0.6, "label": "shuffling (Dandy)"},
  {"wav": SC('seq-float.wav'), "seconds": 5, "after": 1.5, "label": "floating down (Dandy)"},
 ],
 'help': [
  {"say": "Tassel offers help when a child is stuck, with a flick of its tail and a soft chime. First you hear a counting chime, then Tassel's offer, so you can hear that they are different."},
  {"wav": SC(f'moment-help-{HELP}.wav'), "after": 1.0, "label": "a counting chime, then Tassel's help offer"},
  {"say": "Tassel's help offer once more, on its own."},
  {"wav": F('help', 'offer.wav'), "after": 1.5, "label": "Tassel's help offer alone"},
 ],
}
titles = {'chalk': "Part one: Rafi's chalk.", 'landing': "Part two: a Gearling lands on its perch.",
          'moving': "Part three: how the Gearlings move.", 'help': "Part four: Tassel's help offer."}
out = os.path.join(S, 'listen')
os.makedirs(out, exist_ok=True)
whole = [{"say": "Rafi's roost: the new sounds, in four parts."}]
for i, (k, steps) in enumerate(parts.items(), 1):
    whole += [{"say": titles[k]}] + steps
    json.dump({"steps": [{"say": titles[k]}] + steps, "sayVoice": "Samantha"}, open(os.path.join(out, f'part{i}-{k}.plan.json'), 'w'), indent=1)
json.dump({"steps": whole, "sayVoice": "Samantha"}, open(os.path.join(out, 'roost-sounds.plan.json'), 'w'), indent=1)
print('plans in', out)
