// The two boards of Orin's clock tower redrawn 30 m tall (the clock-tower-30m job, 2026-12-06). They replace boards 23
// and 24 of the passed village pictures (10a-clock-tower, 10b-clock-tower-views, kept as they are) and go to the user
// on their own sheet. Read by boards_island.mjs, pass_tower30.mjs and collect_tower30.mjs.
//
// The user (docs/decisions.md, 2026-12-06, about 7:25 PM): "But the clock \"Tower\" looks tiny / I mean it has the word
// tower in its name"; asked "Should the clock tower be about 30 m tall and slim, with its clocks up high?", they
// answered "Yes, make it 30 m".
import os from 'node:os';
import path from 'node:path';

const OUT = process.env.ISLAND_OUT ?? path.join(os.homedir(), 'ai-runs/aetherwild-demo/look/island-refs');
const T = path.join(OUT, 'work', 'tower30');
const CX = (f) => path.join(T, 'codex-clocktower30', 'out', f);

export const boards = [
  { group: 10, name: '10a-clock-tower-30m', short: 'The tower from the square', kind: 'concept',
    pic: path.join(T, 'picked', '10-clock-tower-30m.png'),
    title: 'Orin\'s clock tower, now 30 m tall', sub: 'The clock tower on the square, redrawn tall and slim: its clocks high up and stuck, Orin\'s workshop at its foot.',
    picTitle: 'From the square', picSub: 'about four times as tall as the houses round it; the tiny child by the cart at its foot is 1.25 m tall',
    forLine: 'The clock tower from outside, for the people who build it: now tall enough to rise over the whole town. Its door stays shut in this demo.',
    yourWords: ['But the clock "Tower" looks tiny / I mean it has the word tower in its name', 'Yes, make it 30 m'],
    planWords: ['Orin\'s clock tower stutters and can\'t strike', 'the clock tower (brass rungs, hands and bells)'],
    kept: ['Clock faces with marks only, one hand hanging crooked.', 'The bell loft with empty hooks between the bells.', 'Orin\'s cart of spare bells, the brass rungs up one corner, the workshop at its foot.'],
    calls: ['About 5 m wide, so it is six times as tall as it is wide.', 'Clock faces about 3 m across, their middles about 20 m up, just under the bell loft.', 'The child is there only to show the size.'],
    words: 'A slim square tower 30 m tall to the tip of its roof and about 5 m wide, of honey-and-grey stone and dark oak, about four times as tall as the houses round the square. High up, a clock face on each side; above them the open bell loft; a steep red tile spire with a gear-shaped weathervane; brass rungs up one corner. At its foot, Orin\'s workshop with a lit window full of clocks and gear wheels.',
    oneLine: 'How the tower looks now: 30 m tall and slim, its clocks high up, beside the square\'s houses and a child.' },
  { group: 10, name: '10b-clock-tower-30m-views', short: 'The tower from every side', kind: 'views',
    title: 'Orin\'s clock tower, 30 m: from every side', sub: 'Flat views of the same tower with the 1.25 m child for size, its height beside two of the town\'s houses, and its parts close up, for the people who model it.',
    rows: [5, 5], rowsH: [0.64, 0.36],
    tiles: [
      { file: CX('front.png'), t: 'From the front', sm: 'the child at the left, for size', wt: 0.85 },
      { file: CX('right_side.png'), t: 'The workshop side', sm: '', wt: 0.85 },
      { file: CX('back.png'), t: 'From behind', sm: '', wt: 0.85 },
      { file: CX('left_side.png'), t: 'The left side', sm: '', wt: 0.85 },
      { file: CX('with_houses.png'), t: 'Beside two of the houses', sm: 'at one scale: 30 m against about 8.5 m', wt: 1.6 },
      { file: CX('top.png'), t: 'From above', sm: '' },
      { file: CX('clock_face.png'), t: 'A clock face', sm: 'one hand crooked' },
      { file: CX('bell_loft.png'), t: 'The bell loft', sm: 'five bells, three empty hooks' },
      { file: CX('workshop.png'), t: 'The workshop', sm: 'and the cart of spare bells' },
      { file: CX('hero.png'), t: 'The whole tower', sm: '' },
    ],
    oneLine: 'The drawings to build from: the tower from every side, beside two houses and a child, with its parts close up.' },
];
