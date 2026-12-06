import { expect, it } from 'vitest';
import { hookUpRoost } from '../../packages/roost-lesson/examples/hookup.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';
import { memoryStore } from '../../src/core/save.ts';

it.each(['checkpoint', 'recovery retry'] as const)(
    "keeps the outgoing roost's %s off the new player while its place is still leaving",
    async (lateWrite) => {
        const disk = memoryStore();
        let failNextWrite = false;
        const save = await openKeeper({
            ...disk,
            write(data, expected) {
                if (failNextWrite) {
                    failNextWrite = false;
                    return Promise.reject(new Error('disk unavailable during roost recovery'));
                }
                return disk.write(data, expected);
            }
        });
        if (lateWrite === 'recovery retry') {
            await save.setSection('roost', { damaged: true });
            failNextWrite = true;
        }
        const shell = { save, clock: { now: 0 }, sound: { off: () => false }, grownUpFacts() {} };
        const outgoing = hookUpRoost(shell, { play() {} });
        await save.settled();
        expect(Boolean(outgoing.unreadable)).toBe(lateWrite === 'recovery retry');
        expect(save.report().failed).toBe(lateWrite === 'recovery retry' ? 1 : 0);

        const places = createPlaces();
        places.add({ id: START_PLACE });
        places.add({
            id: 'roost',
            async leave() {
                expect(places.current()).toBe('roost');
                expect(outgoing.lesson.reachRoost().ok).toBe(true);
                expect(outgoing.lesson.follow('gearling.06').ok).toBe(true);
                expect(outgoing.lesson.arrive().ok).toBe(true);
                await save.settled();
            }
        });
        await places.go('roost');
        const oldPlayer = save.current().player;
        const reset = await save.startOver();
        expect(reset.player).not.toBe(oldPlayer);
        await places.go(START_PLACE);
        expect(await disk.read()).toEqual(reset);
        expect(save.current()).toEqual(reset);

        const next = hookUpRoost(shell, { play() {} });
        expect(next.lesson.reachRoost().ok).toBe(true);
        expect(next.lesson.follow('gearling.07').ok).toBe(true);
        expect(next.lesson.arrive().ok).toBe(true);
        await save.settled();
        expect(await disk.read()).toMatchObject({ player: reset.player, sections: { roost: next.lesson.save() } });
    }
);
