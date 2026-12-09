import type { Help, Problem, Slip } from './types.ts';

export const ladder: readonly Help[] = Object.freeze([
  'world',
  'attention',
  'strategy',
  'scaffold',
  'steps',
  'together',
]);
export const credit: Readonly<Record<Help | 'self-corrected', number>> = Object.freeze({
  world: 10,
  'self-corrected': 8,
  attention: 6,
  strategy: 4,
  scaffold: 3,
  steps: 2,
  together: 1,
});

// Directions for the presenter. None supplies a size, a weight, a call or a dial setting.
const cues = {
  rack: [
    'Look at the ends.',
    'Where could the bottoms meet?',
    'Mark a common starting line.',
    'Line up the bottoms, then compare the tops.',
    'Point along each spare while the child moves it.',
  ],
  fit: [
    'Look at both bolts.',
    'Does the spare reach the far bolt?',
    'Outline the space between the bolts.',
    'Hold an end at the near bolt, then look where the other end lands.',
    'Point to each bolt while the child holds the spare in place.',
  ],
  brace: [
    'Look at the bolts.',
    'Where should the stick begin and end?',
    'Outline the bolt where the span starts.',
    'Match the ends, then carry the measure to the rack.',
    'Point at each bolt while the child matches the spare.',
  ],
  cut: [
    'Look at the slot’s start.',
    'Can light get through?',
    'Chalk a line at the start.',
    'Lay the blocks, count them, then set the dial.',
    'Point while the child lays and counts each block.',
  ],
  board: [
    'Look at the order.',
    'What length does this order ask for?',
    'Outline the order beside the dial.',
    'Read the order, then set the dial.',
    'Point from the order to the dial while the child sets it.',
  ],
  numbers: [
    'Look at the number order.',
    'Which length comes first in the order?',
    'Underline the numerals on the order.',
    'Compare the lengths, then arrange the order.',
    'Point along the order while the child sets the numerals.',
  ],
  gauge: [
    'Look at the rotor.',
    'Which braces are on now?',
    'Outline the braces already in place.',
    'Start with the braces in place, then count on.',
    'Point to the braces while the child counts.',
  ],
  sack: [
    'Look at the sack’s pan.',
    'What shares the pan with the sack?',
    'Outline the sack and the weights beside it.',
    'Compare the pans, then choose weights for the sack.',
    'Point to each pan while the child fills the sack.',
  ],
  pans: [
    'Look at both pans.',
    'What does each side hold?',
    'Outline each side of the balance.',
    'Work out each side, then compare them.',
    'Point to each side while the child compares the amounts.',
  ],
} as const;

export function helpAt(p: Problem, level: Help): string | null {
  if (level === 'world') return null;
  const kind =
    p.kind === 'balance'
      ? (p.mode === 'sack' ? 'sack' : 'pans')
      : p.mode === 'numeral-order'
        ? 'numbers'
        : p.mode === 'order'
          ? 'rack'
          : p.mode === 'blocks'
            ? 'cut'
            : p.mode === 'fit'
              ? 'fit'
              : p.mode === 'stick'
                ? 'brace'
                : p.mode === 'gauge'
                  ? 'gauge'
                  : 'board';
  return cues[kind][ladder.indexOf(level) - 1]!;
}
export const slipHint: Readonly<Record<Slip, string>> = Object.freeze({
  'ends-not-lined-up': 'Where do the bottoms meet?',
  'stick-off-bolt': 'Where did the stick start?',
  gap: 'Can light get through?',
  overlap: 'Are any blocks on top of each other?',
  middle: 'Where does the slot begin?',
  wavy: 'Do the blocks follow the edge?',
  'mixed-units': 'Are the measuring blocks the same size?',
  'counting-slip': 'Touch each block as you count.',
  'counted-the-start': 'Which brace came after the starting group?',
  'answer-comes-next': 'Both sides need to match.',
  'total-first': 'What does each side hold?',
  'too-short': 'Look at the far end.',
  'too-long': 'Where does the piece end?',
  unknown: 'Look at what happened.',
});
