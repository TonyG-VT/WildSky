import { expect, it } from 'vitest';
import {
    MAP_PIN_GAP_PX, MAP_PINNED_STAR_SCALE, MAP_TOWARD_BASE, MAP_TOWARD_STROKE, arrowHeading,
    fullStarRadius, pinRadius, pinnedStarRadius, placeSpot, pointerPastEdge, starPastEdge, starReachPx,
    mapStepCuts, stepMapTurn, viewTarget, wrapDegrees,
} from '../../src/core/small-map-math.ts';

it('folds a turn the short way through 180', () => {
    expect(wrapDegrees(190)).toBe(-170);
    expect(wrapDegrees(-190)).toBe(170);
    expect(wrapDegrees(180)).toBe(-180);
    expect(wrapDegrees(-180)).toBe(-180);
    expect(wrapDegrees(360)).toBe(0);
    expect(wrapDegrees(Number.NaN)).toBe(0);
    // 170 toward -170 is twenty degrees onward, not the long way back through zero
    const step = 1 - Math.exp(-10 / 100);
    expect(stepMapTurn(170, -170, 10, 100, false, true)).toBeCloseTo(170 + 20 * step, 6);
});

it('snaps a respawn in one frame and eases a long running frame', () => {
    // A short fall can put the child back by under 2 m. The flag still snaps that frame.
    expect(mapStepCuts(0.8, true)).toBe(true);
    expect(stepMapTurn(10, 80, 16, 100, true, true)).toBe(80);
    expect(mapStepCuts(0.8, false)).toBe(false);
    expect(mapStepCuts(2, false)).toBe(false);
    expect(mapStepCuts(2.01, false)).toBe(true);
    // Round 2's long frames, split the way the morning clock splits them (one sixtieth at a time).
    const step450 = 1.42 / (0.45 * 60);
    const step700 = 2.3 / (0.7 * 60);
    expect(step450).toBeLessThan(0.06);
    expect(step700).toBeLessThan(0.06);
    expect(mapStepCuts(step450, false)).toBe(false);
    expect(mapStepCuts(step700, false)).toBe(false);
    const eased = stepMapTurn(10, 80, 450, 100, false, true);
    expect(eased).toBeGreaterThan(10);
    expect(eased).toBeLessThan(80);
});

it('snaps on a cut, on the first frame and when the ease is 0, and holds on a zero step', () => {
    expect(stepMapTurn(170, -170, 0, 100, true, true)).toBe(-170);
    expect(stepMapTurn(0, 90, 0, 100, false, false)).toBe(90);
    expect(stepMapTurn(170, -20, 16, 0, false, true)).toBe(-20);
    expect(stepMapTurn(170, -170, 0, 100, false, true)).toBe(170);
});

it('keeps a finite turn when a sample is not a number', () => {
    expect(stepMapTurn(40, Number.NaN, 16, 100, false, true)).toBe(40);
    expect(stepMapTurn(40, Number.POSITIVE_INFINITY, 16, 100, true, true)).toBe(40);
    const eased = stepMapTurn(Number.NaN, 15, 16, 100, false, true);
    expect(Number.isFinite(eased)).toBe(true);
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(15);
    expect(stepMapTurn(Number.NaN, 15, 16, 100, true, true)).toBe(15);
    expect(viewTarget('view', Number.NaN)).toBeNaN();
    expect(viewTarget('north', 90)).toBe(0);
    expect(viewTarget('view', 0)).toBe(-180);
    expect(arrowHeading(Number.NaN, 20)).toBe(0);
    expect(arrowHeading(0, 0)).toBe(-180);
    expect(arrowHeading(90, 0)).toBe(90);
    expect(placeSpot(200, 1, 0, 0, 0, Number.NaN, 0)).toBeNull();
    expect(placeSpot(0, 1, 0, 0, 0, 10, 0)).toBeNull();
});

it('holds a place past the window inside the gold point and grows it onto the map', () => {
    const size = 200;
    const edge = pinRadius(size);
    const held = pinnedStarRadius(size);
    const fitted = fullStarRadius(size);
    expect(edge).toBe(98);
    expect(held).toBeLessThan(edge);
    expect(fitted).toBeLessThan(held);
    expect(starPastEdge(size)).toBe(0);
    expect(pointerPastEdge(size)).toBeGreaterThan(0);
    const pointerInner = size / 2 - (MAP_TOWARD_BASE + MAP_TOWARD_STROKE / 2) / 100 * size;
    expect(pointerInner - (held + starReachPx(size, MAP_PINNED_STAR_SCALE))).toBeCloseTo(MAP_PIN_GAP_PX, 6);

    const far = placeSpot(size, 1, 0, 0, 0, 100, 0);
    expect(far).toMatchObject({ y: 100, pinned: true, bearing: 90, scale: MAP_PINNED_STAR_SCALE });
    expect(far?.x).toBeCloseTo(size / 2 + held, 6);
    const near = placeSpot(size, 1, 0, 0, 0, 10, 0);
    expect(near).toMatchObject({ x: 110, y: 100, pinned: false, scale: 1 });
    const onRim = placeSpot(size, 1, 0, 0, 0, edge, 0);
    expect(onRim).toMatchObject({ pinned: true, scale: MAP_PINNED_STAR_SCALE });
    expect(onRim?.x).toBeCloseTo(size / 2 + held, 6);
    const justPast = placeSpot(size, 1, 0, 0, 0, edge + 0.01, 0);
    expect(justPast?.pinned).toBe(true);
    expect(justPast?.x).toBeCloseTo(size / 2 + held, 5);
    expect(justPast?.scale).toBe(MAP_PINNED_STAR_SCALE);

    const midAway = (edge + fitted) / 2;
    const mid = placeSpot(size, 1, 0, 0, 0, midAway, 0);
    expect(mid).toMatchObject({ pinned: false });
    expect(mid?.scale).toBeCloseTo(0.75, 6);
    expect(mid?.x).toBeCloseTo(size / 2 + (held + fitted) / 2, 6);
    const atFit = placeSpot(size, 1, 0, 0, 0, fitted, 0);
    expect(atFit).toMatchObject({ pinned: false, scale: 1 });
    expect(atFit?.x).toBeCloseTo(size / 2 + fitted, 6);
});
