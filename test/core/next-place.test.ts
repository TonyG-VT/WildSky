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
