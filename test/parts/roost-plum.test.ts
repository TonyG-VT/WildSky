import { afterEach, expect, it } from 'vitest';
import type { Point3 } from '../../src/core/child-pose.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { memoryStore } from '../../src/core/save.ts';
import { getBakeryHuntState, setBakeryHuntState } from '../../src/parts/bakery-1/index.ts';
import { isFarFromPlum, isNearPlum, stepBakery } from '../../src/parts/bakery-1/logic.ts';
import { freshBakerySave, migrateBakerySave, serializeBakerySave } from '../../src/parts/bakery-1/state.ts';
import { openLesson, type Lesson } from '../../src/parts/roost/lesson.ts';
import { shareHuntWithPlum } from '../../src/parts/roost/plum.ts';
import { bakery, distance, trellis, yard } from '../../src/parts/roost/trail.ts';

// The walking proof turns here on entering the yard. The old 5 m trellis
// trigger overlapped Plum's 4.6 m greeting area and restarted his first line.
const gate: Point3 = [-18.7, .05, 0];
const corner: Point3 = [-18.7, .05, -2.6];
const roof: Point3 = [-21.215, 3.617, -2.6];
const empty = { followers: 0, roofCleared: false, allHome: false };
afterEach(() => { setBakeryHuntState(empty); });

// Drive the bakery's background observer with changes from the live lesson.
// Its flag lasts one evaluation, even on a step outside the greeting area.
function visit(lesson: Lesson, saved = freshBakerySave()) {
    const publish = shareHuntWithPlum();
    let wasNearPlum = false;
    function step(pos: Point3, allHome = false) {
        const before = getBakeryHuntState();
        publish(lesson.read(), pos, allHome);
        const hunt = getBakeryHuntState();
        const stateChanged = hunt.followers !== before.followers ||
            hunt.roofCleared !== before.roofCleared || hunt.allHome !== before.allHome;
        const result = stepBakery(saved, {
            partActive: false, pos, facing: -90, grounded: true,
            hunt, speaking: false, wasNearPlum, stateChanged
        });
        saved = result.save;
        wasNearPlum = result.wasNearPlum;
        return result.speak;
    }
    return { step, save: () => migrateBakerySave(serializeBakerySave(saved)) };
}

it('greets once in the overlapping yard and notices the roof pair without a 7 m departure', async () => {
    const lesson = await openLesson(await openKeeper(memoryStore()));
    const walk = visit(lesson);
    expect(distance(gate, trellis)).toBeLessThan(5);
    expect(isNearPlum(gate)).toBe(true);
    expect(walk.step(yard)).toBeNull();
    expect(walk.step(gate)).toBe('plum.alone.01');
    expect(walk.step(gate)).toBeNull();
    for (const pos of [corner, trellis, roof]) {
        expect(isNearPlum(pos)).toBe(false);
        expect(isFarFromPlum(pos)).toBe(false);
        expect(walk.step(pos)).toBeNull();
    }
    await lesson.find('crawler');
    expect(walk.step(roof)).toBeNull();
    await lesson.find('flyer');
    for (const pos of [roof, trellis, corner]) expect(walk.step(pos)).toBeNull();
    expect(walk.step(gate)).toBe('plum.roof.01');
    for (const pos of [gate, bakery, yard, gate]) expect(walk.step(pos)).toBeNull();
    expect(walk.save().heard).toEqual(['plum.alone.01', 'plum.roof.01']);
});

it('greets a follower first and gives the roof pair priority on the return walk', async () => {
    const lesson = await openLesson(await openKeeper(memoryStore()));
    const walk = visit(lesson);
    walk.step(yard);
    await lesson.find('hopper');
    expect(walk.step(yard)).toBeNull();
    expect(getBakeryHuntState().followers).toBe(1);
    expect(walk.step(gate)).toBe('plum.followers.01');
    expect(walk.step(trellis)).toBeNull();
    await lesson.find('flyer');
    await lesson.find('crawler');
    expect(walk.step(roof)).toBeNull();
    expect(walk.step(gate)).toBe('plum.roof.01');
    expect(walk.step(bakery)).toBeNull();
    expect(walk.save().heard).toEqual(['plum.followers.01', 'plum.roof.01']);
});

it('publishes the restored hunt on the first frame at the trellis and remembers a heard greeting', async () => {
    const lesson = await openLesson(await openKeeper(memoryStore()));
    await lesson.find('crawler');
    await lesson.find('flyer');
    const resumed = visit(lesson);
    expect(resumed.step(trellis)).toBeNull();
    expect(getBakeryHuntState()).toEqual({ followers: 2, roofCleared: true, allHome: false });
    expect(resumed.step(gate)).toBe('plum.roof.01');
    setBakeryHuntState(empty);
    const again = visit(lesson, resumed.save());
    expect(again.step(gate)).toBeNull();
    expect(again.save().heard).toEqual(['plum.roof.01']);
});
