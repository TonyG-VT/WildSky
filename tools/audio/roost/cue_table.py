"""The roost sounds' cue table: which lesson or movement event plays which finished sound, at what gain and when.
For the lane that plays them (copy-A, the lesson hookup): code fires the cue; the sound ids are audio/manifest.yaml's.

  /opt/homebrew/bin/python3 -I cue_table.py OUT.json      writes the table as JSON (cue-table.json)

GAINS are linear, for the effects bus, relative to the counting chimes at 1.0 (the chimes' loudest 400 ms is about
-12.8 LUFS; chime 5 and 10 about -8.9 with their bells). The finished files sit at the voices-and-sounds skill's
targets (one-shots: loudest 400 ms at -18 LUFS momentary or the -1.5 dBTP cap, so short peaky ones sit lower; loops
-23 LUFS integrated), and these gains put them where they belong around the chimes: the landing about 8 dB under a
chime, Rafi's chalk about 12 dB under, the Gearlings' moving sounds about 14 to 16 dB under (before distance), the help
offer about 6 dB under. Set by ear in the moment round (round 3) and meant to be tuned in play.
"""
import json
import sys

GAINS = {
    'chime': 1.0,              # the counting chimes, as they are (for the scenes only)
    'bed.wind': 1.0,           # the meadow wind bed at its file level (for the scenes only)
    'perch.land': 1.2,
    'chalk.mark': 0.45,
    'chalk.cross': 0.45,
    'chalk.number': 1.1,
    'chalk.circle': 0.45,
    'chalk.rub': 0.4,
    'chalk.canvas': 0.5,
    'gearling.step': 0.8,
    'gearling.shuffle': 0.66,
    'gearling.rock': 0.47,
    'gearling.spring': 0.63,
    'gearling.wheels': 0.5,
    'gearling.float': 0.5,
    'help.offer': 0.9,
}

CUES = [
    {'cue': 'perch.land', 'when': "the lesson's `land` event (a Gearling lands on its perch): at the landing, in the same "
                                  "frame as that perch's counting chime",
     'files': 'audio/game/roost/perch/land-01..03.wav', 'pick': 'random, never the same twice in a row',
     'pitch': [0.97, 1.03], 'level_db': [-1.5, 0], 'gain': GAINS['perch.land'], 'bus': 'effects',
     'note': 'also for a hop that bumps, peeks at a gap or finds no perch: there is no landing, so no landing sound'},
    {'cue': 'chalk.mark', 'when': "Rafi's chalk_mark_01..04 and 06..09 clips: at the clip's chalk_touch_s (0.433 to 0.500 s "
                                  "in), so the stroke ends at chalk_lift_s; the stroke files are 0.30 s",
     'files': 'audio/game/roost/chalk/mark-01..04.wav', 'pick': 'random, never the same twice in a row',
     'pitch': [0.97, 1.03], 'level_db': [-1.5, 0], 'gain': GAINS['chalk.mark'], 'bus': 'effects'},
    {'cue': 'chalk.cross', 'when': "Rafi's chalk_mark_05 and _10 (the crosses): at chalk_touch_s; the files are 0.34 s "
                                   "(the cross strokes last 0.33 s)",
     'files': 'audio/game/roost/chalk/cross-01..02.wav', 'pick': 'cross-01 for 5, cross-02 for 10',
     'pitch': [1.0, 1.0], 'level_db': [0, 0], 'gain': GAINS['chalk.cross'], 'bus': 'effects'},
    {'cue': 'chalk.number', 'when': 'only where Rafi writes a number with a motion (the dawn 3, once he has a writing clip): '
                                    'at the first stroke. The board\'s number that code redraws after each mark plays nothing',
     'files': 'audio/game/roost/chalk/number-01..03.wav', 'pick': 'random', 'pitch': [0.98, 1.02], 'level_db': [-1, 0],
     'gain': GAINS['chalk.number'], 'bus': 'effects'},
    {'cue': 'chalk.circle', 'when': 'only if the yellow circle is drawn as a stroke (the design has it appear at once, '
                                    'with no reach: then nothing plays)',
     'files': 'audio/game/roost/chalk/circle-01.wav', 'gain': GAINS['chalk.circle'], 'bus': 'effects'},
    {'cue': 'chalk.rub', 'when': "Rafi rubs out the circle (his sleeve wipe): at the wipe's start",
     'files': 'audio/game/roost/chalk/rub-01.wav', 'gain': GAINS['chalk.rub'], 'bus': 'effects'},
    {'cue': 'chalk.canvas', 'when': 'Rafi chalks 5 on the cover (the gust, beat 5): at his first stroke on the canvas',
     'files': 'audio/game/roost/chalk/canvas-01..02.wav', 'pick': 'canvas-01 the first time; canvas-02 if the 5 is chalked again',
     'gain': GAINS['chalk.canvas'], 'bus': 'effects'},
    {'cue': 'gearling.step', 'family': 'legs (Yawn, Wag, Hike)',
     'when': 'each foot that lands (code moves the rigid legs, so it knows): one step per foot',
     'files': 'audio/game/roost/gearling/step-01..09.wav', 'pick': 'random, never the same twice in a row; two calls '
     'within 0.06 s of each other play once', 'pitch': [0.96, 1.04], 'level_db': [-1.5, 0], 'gain': GAINS['gearling.step'],
     'bus': 'effects', 'note': 'silent while anything is counted (the Gearlings hold still then anyway)'},
    {'cue': 'gearling.shuffle', 'family': 'shuffle-and-float (Dandy), on the ground',
     'when': 'loop while it shuffles (its steps are too quick to fire one by one: round 5 heard cut single steps as hard '
             'clacks and the loop as a soft patter); playback rate follows its speed (0.9 to 1.1), fade in over 0.1 s, out '
             'over 0.2 s', 'files': 'audio/game/roost/gearling/shuffle-loop.wav', 'loop': True,
     'gain': GAINS['gearling.shuffle'], 'bus': 'effects'},
    {'cue': 'gearling.float', 'family': 'shuffle-and-float (Dandy), floating down',
     'when': 'loop while it floats; fade in over 0.2 s as the canopy opens, out over 0.3 s as it lands',
     'files': 'audio/game/roost/gearling/float-loop.wav', 'loop': True, 'gain': GAINS['gearling.float'], 'bus': 'effects'},
    {'cue': 'gearling.rock', 'family': 'rocking (Champ, Nugget)',
     'when': 'each forward rock as it comes down (Nugget: the same at 0.6 of the gain, a soft wool egg)',
     'files': 'audio/game/roost/gearling/rock-01..05.wav', 'pick': 'random, never the same twice in a row',
     'pitch': [0.97, 1.03], 'level_db': [-1.5, 0], 'gain': GAINS['gearling.rock'], 'bus': 'effects'},
    {'cue': 'gearling.spring', 'family': 'spring hop (Boing)',
     'when': 'each landing of a hop (one bounce per rung coming down the trellis too)',
     'files': 'audio/game/roost/gearling/spring-01..06.wav', 'pick': 'random, never the same twice in a row',
     'pitch': [0.97, 1.03], 'level_db': [-1.5, 0], 'gain': GAINS['gearling.spring'], 'bus': 'effects'},
    {'cue': 'gearling.wheels', 'family': 'wheels (Cubby, Zoom, Tock)',
     'when': 'loop while it rolls; playback rate follows its speed (0.85 at a slow roll to 1.15 at a run), level fades '
             'in over 0.15 s as it starts and out over 0.25 s as it stops',
     'files': 'audio/game/roost/gearling/wheels-loop.wav', 'loop': True, 'gain': GAINS['gearling.wheels'], 'bus': 'effects'},
    {'cue': 'help.offer', 'when': "the lesson's tassel event with do: 'offer' (stuck: 20 s with no progress or two misses "
                                  "in a row): with the tail flick. One sound, the same every time, so a child learns it",
     'files': 'audio/game/roost/help/offer.wav', 'gain': GAINS['help.offer'], 'bus': 'effects',
     'note': 'never during a count, a jump, a climb or Rafi talking (the lesson already keeps Tassel quiet then)'},
]


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else 'cue-table.json'
    json.dump({'about': __doc__.strip().split('\n\n')[0], 'gains_relative_to': 'the counting chimes at 1.0, effects bus',
               'cues': CUES}, open(out, 'w'), indent=1)
    print(out, len(CUES), 'cues')


if __name__ == '__main__':
    main()
