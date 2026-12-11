import { expect, it } from 'vitest';
import { hasArrived, type NextPlace } from '../../../src/core/next-place.ts';
import { createArrival, createStarHold, STAR_HOLD_S } from '../../../src/game/morning/arrival.ts';
import { destinationOf, destinationRules } from '../../../src/game/morning/destination.ts';
import { playMorning } from '../../../src/game/morning/play.ts';

const rack: NextPlace = { id: 'rack', label: 'rack', pos: [-92.3, 0, -43.3], radius: 2.65 };
const rail: NextPlace = { id: 'rail', label: 'rail', pos: [-89.65, 0, -42.8], radius: 2.65 };
const wayIn = [-2.5, 0.02, 3.4] as const;

it('starts fresh on reset, on a new scene, and once the child is well away', () => {
    const first = createArrival();
    expect(first.reached(rack, -92.3, 0, -43.3)).toBe(true);
    // Still beside the stop: inside the radius plus 4 m, so the star stays off.
    expect(first.reached(rack, -92.3 + 6, 0, -43.3)).toBe(true);
    // The way-in is about 101 m away. Walking there, or being moved there, brings the star back.
    expect(first.reached(rack, ...wayIn)).toBe(false);
    expect(first.reached(rack, -92.3, 0, -43.3)).toBe(true);
    first.reset();
    expect(first.reached(rack, -92.3 + 6, 0, -43.3)).toBe(false);

    const second = createArrival();
    expect(second.reached(rack, ...wayIn)).toBe(false);
    expect(first.reached(rail, -89.65, 0, -42.8)).toBe(true);
    expect(first.reached(rack, ...wayIn)).toBe(false);
});

it('stays reached out to weight stand 5 and comes back 35 m away', () => {
    const weights: NextPlace = { id: 'weights', label: 'weights', pos: [-60.1, 1, 9.1], radius: 2.65 };
    const arrival = createArrival();
    expect(arrival.reached(weights, -60.1, 1, 9.1)).toBe(true);
    // Weight stand 5 is 9.46 m out. A reach past it is about 10 m. Both stay inside 13 m.
    expect(arrival.reached(weights, -56, 1, 17.63)).toBe(true);
    expect(arrival.reached(weights, -56.37, 1, 18.41)).toBe(true);
    // Story progress uses the radius, not this outer ring.
    expect(hasArrived(weights, -56, 1, 17.63)).toBe(false);
    expect(arrival.reached(weights, -60.1 + 35, 1, 9.1)).toBe(false);
    expect(hasArrived(weights, -60.1 + 35, 1, 9.1)).toBe(false);
});

it('does not count the mill brake until the child stands on its deck', () => {
    const brake: NextPlace = { id: 'brake', label: 'Mill brake', pos: [-92.2, 15, -46.3], radius: 1.65 };
    const arrival = createArrival();
    // The live climb, inside the 3D sphere and still on the ladder.
    expect(arrival.reached(brake, -92, 14.014, -45, 'climb')).toBe(false);
    expect(arrival.reached(brake, -92, 15, -45, 'climb')).toBe(false);
    // Halfway up and back down never latches, including the stairs in ground mode.
    expect(arrival.reached(brake, -92, 13.5, -45, 'climb')).toBe(false);
    expect(arrival.reached(brake, -92, 12.51, -45, 'ground')).toBe(false);
    expect(arrival.reached(brake, -92, 12.2, -45, 'ground')).toBe(false);
    // Standing on the deck latches. A later climb nearby stays latched until the outer ring.
    expect(arrival.reached(brake, -92, 15.004, -45.768, 'ground')).toBe(true);
    expect(arrival.reached(brake, -92, 14.2, -45, 'climb')).toBe(true);
});

it('stays reached on the spring mound slope and clears past the outer ring', () => {
    const mound: NextPlace = { id: 'mound', label: 'mound', pos: [-89.75, 4, -71.4], radius: 2.65 };
    const arrival = createArrival();
    expect(arrival.reached(mound, -89.75, 4, -71.4)).toBe(true);
    // The slope Gemini measured, 1.18 m down and still inside the flat radius.
    expect(arrival.reached(mound, -90.46, 4 - 1.18, -68.92)).toBe(true);
    expect(hasArrived(mound, -90.46, 4 - 1.18, -68.92)).toBe(true);
    expect(arrival.reached(mound, -89.75 + 9, 4, -71.4)).toBe(false);
});

it('keeps the star on the rail through a brief empty hand', () => {
    const hold = createStarHold();
    const rules = 'plan';
    expect(hold.shown('rail', 0, 'spare:ash', rules)).toBe('rail');
    expect(hold.shown('rack', 0.11, '', rules)).toBe('rail');
    expect(hold.shown('rail', 0.22, 'spare:ash', rules)).toBe('rail');
});

it('follows a pick-up on the same call, and still holds a brief empty hand', () => {
    const hold = createStarHold();
    expect(hold.shown('rack', 0, '', 'plan')).toBe('rack');
    // Picking up a spare points at the rail at once. The rules string does not change.
    expect(hold.shown('rail', 0.05, 'spare:ash', 'plan')).toBe('rail');
    // Putting it straight back down still waits, so tapping align does not blink the star.
    expect(hold.shown('rack', 0.1, '', 'plan')).toBe('rail');
    expect(hold.shown('rail', 0.2, 'spare:ash', 'plan')).toBe('rail');
});

it('follows a real put-down once the empty hand lasts', () => {
    const hold = createStarHold();
    hold.shown('rail', 0, 'spare:ash', 'plan');
    expect(hold.shown('rack', 0.11, '', 'plan')).toBe('rail');
    expect(hold.shown('rack', 0.11 + STAR_HOLD_S - 0.01, '', 'plan')).toBe('rail');
    expect(hold.shown('rack', 0.11 + STAR_HOLD_S, '', 'plan')).toBe('rack');
});

it('follows a new stop at once when the round changes, and a new scene starts clear', () => {
    const hold = createStarHold();
    hold.shown('rail', 0, 'spare:ash', 'placing');
    expect(hold.shown('rack', 0.05, '', 'next-round')).toBe('rack');
    const next = createStarHold();
    expect(next.shown('pier', 0.05, '', 'next-round')).toBe('pier');
    hold.reset();
    expect(hold.shown('pier', 0.05, '', 'placing')).toBe('pier');
});

it('keeps the rule string still when a spare is only put down', () => {
    const effects = { change() {}, sound() {}, close() {} };
    const mill = playMorning('mill-morning', 51, effects);
    mill.hands().introduced = true;
    mill.actions().find((a) => a.id === 'watch')!.act();
    mill.completeShow();
    mill.actions().find((a) => a.id === 'next')!.act();
    mill.hands().introduced = true;
    mill.hands().hand = { kind: 'spare', id: 'ash' };
    const rules = destinationRules(mill);
    expect(destinationOf(mill)).toBe('rail');
    mill.hands().hand = null;
    expect(destinationRules(mill)).toBe(rules);
    expect(destinationOf(mill)).toBe('rack');
    mill.hands().order = ['ash'];
    expect(destinationRules(mill)).not.toBe(rules);
});
