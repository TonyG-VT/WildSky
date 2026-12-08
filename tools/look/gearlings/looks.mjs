// What goes on each Gearling look's page: which of the image tool's pictures each part comes from, which
// figure in that picture (0 is the left-hand one), and the page's words. board_gearlings.mjs lays it out.
//
// Optional per figure: `top` (the picture row that counts as the top of the body, where wings, a boom or
// antennae rise above it), `box` ([x0, y0, x1, y1], when the figure is not found cleanly by itself) and
// `flip` (mirror the cut-out). A fold's `cuts` split its four steps where no empty column stands between
// two of them: each is a column, or [columnAbove, columnBelow, row] for a line that steps sideways at
// that row. A block's `clasp`, `socket` and `face` say where the close-up's labels point,
// as shares of the block's box, and `edge` what share of that box's height its upright edge is. A plank's
// `row` gives the row's own two ends (the outer sides of the first and last block) in the picture's own
// pixels, so the ruler under it starts and stops at the blocks. A look's `h40` is how many page pixels
// stand for 40 cm in the bodies band (420 unless given) and `head` how much room a row leaves above
// that line (220 unless given). Read rows and columns off a picture with grid_view.mjs.

// The ten skills, the same in every look and in the same order, with each one's colour.
export const SKILLS = [
  ['Climbs', 'leaf green'], ['Digs', 'burnt orange'], ['Hauls', 'plum purple'], ['Carries light', 'mustard yellow'],
  ['Jumps', 'midnight blue'], ['Grips', 'poppy red'], ['Carries loads', 'charcoal grey'], ['Swims', 'sea blue'],
  ['Flies', 'rose pink'], ['Lifts', 'cream white'],
];

export const BLOCK_CM = 20; // the block's edge
export const BODY_CM = 40; // a working body's height
export const RAFI_CM = 110;
export const WHEEL_CM = 103; // ten 20 cm blocks in a ring, inner corners touching: 1.03 m over the corners

export const LOOKS = {
  A: {
    line: 'Clockwork animals: each Gearling is a real animal built in brass and painted steel, and curls up into its block.',
    bodies: [
      { body: 'gecko', file: 'A/A-pair-1-1.jpg', at: 0 },
      { body: 'mole', file: 'A/A-pair-1-1.jpg', at: 1 },
      { body: 'rhinoceros beetle', file: 'A/A-pair-2-1.jpg', at: 0 },
      { body: 'firefly', file: 'A/A-pair-2-1.jpg', at: 1 },
      { body: 'cricket', file: 'A/A-pair-3-1.jpg', at: 0 },
      { body: 'crab', file: 'A/A-pair-3-1.jpg', at: 1 },
      { body: 'armadillo', file: 'A/A-pair-4b-1.jpg', at: 0 },
      { body: 'sea turtle', file: 'A/A-pair-4b-1.jpg', at: 1 },
      { body: 'dragonfly', file: 'A/A-pair-5-1.jpg', at: 0 },
      { body: 'praying mantis', file: 'A/A-pair-5-1.jpg', at: 1, top: 152 }, // its head is the top of its body
    ],
    fold: {
      file: 'A/A-fold-2.jpg',
      head: 'The one fold: the digger tucks into its block',
      steps: ['Working body', 'Crouches, paws tucked in', 'Legs under, shell closing', 'The block'],
    },
    block: { file: 'A/A-block-1.jpg', clasp: [0.18, 0.58], socket: [0.49, 0.09], face: [0.74, 0.56] },
    wheel: { file: 'A/A-wheel-1.jpg' },
    plank: { file: 'A/A-plank-1.jpg', row: [180, 1164] }, // the end clasps stick out past the row
  },
  B: {
    line: 'Block bodies: each Gearling is its block all the time, with animal legs and one big tool that unfold from it.',
    h40: 520, // these bodies are a cube on legs, so they are drawn larger to show the cube's parts
    bodies: [
      { body: 'gecko feet and tail', file: 'B/B-pair-1b-1.jpg', at: 0 },
      { body: 'mole paws', file: 'B/B-pair-1b-1.jpg', at: 1 },
      { body: 'beetle horn and tow hook', file: 'B/B-pair-2-1.jpg', at: 0 },
      { body: 'firefly lantern', file: 'B/B-pair-2-1.jpg', at: 1 },
      { body: 'cricket spring legs', file: 'B/B-pair-3-1.jpg', at: 0 },
      { body: 'crab pincers', file: 'B/B-pair-3-1.jpg', at: 1 },
      // the cube's own top is the top of the body: the hood, the wings and the crane arms stand above it
      { body: 'armadillo hood and rack', file: 'B/B-pair-4-1.jpg', at: 0, top: 164 },
      { body: 'turtle flippers and propeller', file: 'B/B-pair-4-1.jpg', at: 1 },
      { body: 'dragonfly wings', file: 'B/B-pair-5-1.jpg', at: 0, top: 222 },
      { body: 'mantis crane arms', file: 'B/B-pair-5-1.jpg', at: 1, top: 218 },
    ],
    fold: {
      file: 'B/B-fold-1.jpg',
      head: 'The one fold: the digger packs its legs and paws away',
      steps: ['Working body', 'Sinks down, paws swing in', 'Legs and paws slide inside', 'The block'],
    },
    block: { file: 'B/B-block-1.jpg', clasp: [0.18, 0.51], socket: [0.53, 0.09], face: [0.9, 0.5], edge: 0.8 },
    wheel: { file: 'B/B-wheel-2.jpg' },
    plank: { file: 'B/B-plank-1.jpg', row: [185, 1158] },
  },
  C: {
    line: 'Little machines: each Gearling is a working machine (digger, crane, rover) that packs itself down into its block.',
    // the top of the painted cowl is the top of the body: booms, arms, a lamp and rotors stand above it,
    // so these bodies are drawn a little smaller and with more room over the 40 cm line
    h40: 370,
    head: 280,
    bodies: [
      { body: 'rock crawler with a winch', file: 'C/C-pair-1b-1.jpg', at: 0 },
      { body: 'mini digger', file: 'C/C-pair-1b-1.jpg', at: 1, top: 302 },
      { body: 'tow tractor', file: 'C/C-pair-2-1.jpg', at: 0 },
      { body: 'lamp carrier', file: 'C/C-pair-2-2.jpg', at: 1 },
      { body: 'spring-legged hopper', file: 'C/C-pair-3b-1.jpg', at: 0 },
      { body: 'grabber cart', file: 'C/C-pair-3b-1.jpg', at: 1, top: 327 },
      { body: 'six-wheeled rover', file: 'C/C-pair-4-1.jpg', at: 0 },
      { body: 'paddle boat', file: 'C/C-pair-4-1.jpg', at: 1 },
      { body: 'two-rotor flyer', file: 'C/C-pair-5-1.jpg', at: 0, top: 318 },
      { body: 'crane', file: 'C/C-pair-5-1.jpg', at: 1, top: 327 },
    ],
    fold: {
      file: 'C/C-fold-2.jpg',
      head: 'The one fold: the digger packs itself down',
      steps: ['Working body', 'Boom folds flat along its back', 'Tracks swing up, cowl closes square', 'The block'],
      flip: [false, false, false, true], // the block was drawn facing the other way
      // step 1's raised bucket reaches over step 2's track, so the first cut steps sideways at row 447
      cuts: [[422.5, 404, 447], 738, 1051],
    },
    block: { file: 'C/C-block-2.jpg', clasp: [0.18, 0.53], socket: [0.5, 0.1], face: [0.92, 0.53], edge: 0.75 },
    wheel: { file: 'C/C-wheel-c-1.jpg' }, // C-wheel-2 with one block's eyes made to match
    plank: { file: 'C/C-plank-1.jpg', row: [187, 1158] },
  },
};
