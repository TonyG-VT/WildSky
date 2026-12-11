import { afterEach, expect, it } from 'vitest';
import { getNextPlace, hasArrived, onNextPlaceChange, setNextPlace, type NextPlace } from '../../src/core/next-place.ts';
import { destinationOf } from '../../src/game/morning/destination.ts';
import { playMorning } from '../../src/game/morning/play.ts';

afterEach(() => setNextPlace(null));

it('announces a pending destination, arrival and a later return trip once each', () => {
    const deck: NextPlace = { id: 'brake', label: 'Mill brake', pos: [-92.2, 15, -46.3], radius: 1.65 };
    const seen: (NextPlace | null)[] = [];
    const off = onNextPlaceChange(place => seen.push(place));
    setNextPlace(deck);
    setNextPlace(deck);
    expect(getNextPlace()).toBe(deck);
    expect(hasArrived(deck, -92.2, 12.1, -46.3)).toBe(false);
    expect(hasArrived(deck, -92.2, 15, -45.5)).toBe(true);
    setNextPlace(null);
    setNextPlace(deck);
    off();
    setNextPlace(null);
    expect(seen).toEqual([deck, null, deck]);
});

it('measures a small rise on the flat and forgets nothing between calls', () => {
    // The spring mound's floor is 18.644 m. The steepest feet inside its radius stand at 16.775 m,
    // 1.87 m down: past the radius in 3D, inside it on the flat.
    const mound: NextPlace = { id: 'mound', label: 'Spring mound', pos: [-89.75, 18.644, -71.4], radius: 2.65 };
    expect(Math.hypot(0.35, 2.6, 1.869)).toBeGreaterThan(mound.radius);
    expect(hasArrived(mound, -89.4, 16.775, -68.8)).toBe(true);
    // The slope Gemini stood on, 1.24 m down, is the same kind of ground.
    expect(hasArrived(mound, -90.46, 17.405, -68.92)).toBe(true);
    // Nine metres is outside the radius. An earlier arrival must not keep this true.
    expect(hasArrived(mound, -89.75 + 9, 18.644, -71.4)).toBe(false);

    const rack: NextPlace = { id: 'rack', label: "Mara's rack", pos: [-92.3, 0, -43.3], radius: 2.65 };
    expect(hasArrived(rack, -92.3, 0, -43.3)).toBe(true);
    // The way-in is about 101 m from the rack. Clearing the announced place must not matter.
    expect(hasArrived(rack, -2.5, 0.02, 3.4)).toBe(false);
    setNextPlace(null);
    expect(hasArrived(rack, -2.5, 0.02, 3.4)).toBe(false);

    const deck: NextPlace = { id: 'brake', label: 'Mill brake', pos: [-92.2, 15, -46.3], radius: 1.65 };
    expect(hasArrived(deck, -92.2, 12.1, -46.3)).toBe(false);
    // Still on the stairs, 2.49 m below the deck. The flat distance is inside the radius; the 3D distance is not.
    expect(hasArrived(deck, -92.0, 12.51, -45.0)).toBe(false);
    // The morning climb turns the star off here when the brake is measured on the flat: 1.96 m below the deck.
    expect(hasArrived(deck, -92, 13.04, -45)).toBe(false);
    // The 3D sphere reaches this rung (about 14.00 m). The child is still under the deck, so it does not count.
    expect(hasArrived(deck, -92, 13.9, -45)).toBe(false);
    expect(hasArrived(deck, -92, 14.014, -45)).toBe(false);
    expect(hasArrived(deck, -92, 14.05, -45)).toBe(false);
    expect(hasArrived(deck, -92, 14.05, -45, 'climb')).toBe(false);
    // The top of the climb is at deck height and still a climb, before the feet are on the planks.
    expect(hasArrived(deck, -92, 15, -45, 'climb')).toBe(false);
    expect(hasArrived(deck, -92, 15, -45.768, 'mantle')).toBe(false);
    // Standing on the deck. The stairs stay out, in ground mode.
    expect(hasArrived(deck, -92, 12.51, -45, 'ground')).toBe(false);
    expect(hasArrived(deck, -92, 15.004, -45.768, 'ground')).toBe(true);
    expect(hasArrived(deck, -92.2, 15.004, -46.3)).toBe(true);
    // A climb does not change any other stop. The mound's slope is still the same ground.
    expect(hasArrived(mound, -90.46, 17.405, -68.92, 'climb')).toBe(true);
    expect(hasArrived(deck, -92.2, 15, -45.5)).toBe(true);
    // Five metres along the deck is outside the radius.
    expect(hasArrived(deck, -92.2, 15, -40)).toBe(false);
});

it('sends each first visit to its speaker and keeps physical handling separate from arriving', () => {
    const effects = { change() {}, sound() {}, close() {} };
    const mill = playMorning('mill-morning', 51, effects);
    expect(destinationOf(mill)).toBe('rack');
    expect(mill.hands().introduced).toBe(false);
    mill.hands().introduced = true;
    expect(mill.hands().hand).toBeNull();
    mill.actions().find(a => a.id === 'watch')!.act();
    mill.completeShow();
    expect(destinationOf(mill)).toBe('rail');
    mill.actions().find(a => a.id === 'next')!.act();
    expect(destinationOf(mill)).toBe('rack');
    expect(mill.hands().introduced).toBe(false);

    const bea = playMorning('bea-weights', 51, effects);
    expect(destinationOf(bea)).toBe('scale');
    bea.hands().introduced = true;
    bea.actions().find(a => a.id === 'watch')!.act();
    bea.completeShow();
    bea.actions().find(a => a.id === 'next')!.act();
    bea.hands().introduced = true;
    expect(destinationOf(bea)).toBe('weights');
    bea.actions().find(a => a.id === 'weight-0')!.act();
    expect(destinationOf(bea)).toBe('scale');
    expect(bea.hands().hand).toEqual({ kind: 'weight', index: 0 });
});
