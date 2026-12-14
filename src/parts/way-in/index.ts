import { summaryCard } from '../card.ts';
import { walkPart } from '../walk.ts';

const rafi = summaryCard('way-in',
    'Rafi runs up to you at the foot of the hill. The wind blew her little machines, the Gearlings, all over town. She asks you to help find them.', true);

let pointer: MediaQueryList | undefined;

export const part = walkPart('way-in', 'town', ({ position: [x] }) => {
    pointer ??= matchMedia('(pointer: coarse)');
    const touch = pointer.matches;
    if (x > 20) return touch
        ? 'Run to the gap. Tap Jump at the edge.'
        : 'Hold Shift and W to run. Press Space at the edge to jump.';
    if (x > 13) return touch
        ? 'Walk up to each crate and tap the hand to climb.'
        : 'Walk up to each crate and press E to climb.';
    return 'Go down the hill to meet Rafi.';
}, rafi);
