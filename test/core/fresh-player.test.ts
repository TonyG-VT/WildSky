import { expect, it } from 'vitest';
import { checkpointBelongsToPlayer, hasPriorSave, startOverAsNewPlayer } from '../../src/core/fresh-player.ts';
import { openKeeper } from '../../src/core/keeper.ts';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';
import { memoryStore, newSave, type SaveData } from '../../src/core/save.ts';

it('sees a saved section even when the run, the place, the look and the name are empty', () => {
    const blank = newSave('child');
    expect(hasPriorSave(blank)).toBe(false);
    expect(hasPriorSave({ ...blank, place: 'mill-morning' })).toBe(true);
    expect(hasPriorSave({ ...blank, look: 'look-1' })).toBe(true);
    expect(hasPriorSave({ ...blank, name: 'name-1' })).toBe(true);
    expect(hasPriorSave({ ...blank, sections: { run: { v: 1 } } })).toBe(true);
    expect(hasPriorSave({ ...blank, sections: { 'mill-morning': { introduced: true } } })).toBe(true);
    expect(hasPriorSave({ ...blank, sections: { 'morning-evidence': { skills: {} } } })).toBe(true);
});

it('keeps a checkpoint only for the player the scene opened for', () => {
    expect(checkpointBelongsToPlayer('old', 'old')).toBe(true);
    expect(checkpointBelongsToPlayer('old', 'new')).toBe(false);
});

it('does not leave the place when the wipe fails', async () => {
    let left = false;
    await expect(startOverAsNewPlayer({
        wipe: async () => { throw new Error('quota'); },
        closeMenu: () => undefined,
        resetRun: async () => undefined,
        leaveOpenPlace: async () => { left = true; },
    })).rejects.toThrow('quota');
    expect(left).toBe(false);
});

it('stores the wipe before the morning closes, and a stop for now still keeps the morning', async () => {
    const disk = memoryStore();
    const save = await openKeeper(disk);
    const places = createPlaces();
    let openedFor = '';
    const morning = { introduced: true, index: 1 };
    places.add({ id: START_PLACE });
    places.add({
        id: 'mill-morning',
        enter() {
            openedFor = save.current().player;
        },
        leave() {
            // The morning scene's close uses the same rule: no checkpoint onto a new player.
            if (!checkpointBelongsToPlayer(openedFor, save.current().player)) return;
            void save.write((prev) => ({
                ...prev,
                sections: {
                    ...prev.sections,
                    'mill-morning': morning,
                    'morning-evidence': { skills: {} },
                },
            }));
        },
    });

    await places.go('mill-morning');
    await places.go(START_PLACE);
    await save.settled();
    expect(save.section('mill-morning')).toEqual(morning);
    expect(hasPriorSave(save.current())).toBe(true);

    await places.go('mill-morning');
    const oldPlayer = save.current().player;
    const order: string[] = [];
    await startOverAsNewPlayer({
        wipe: async () => {
            order.push('wipe');
            await save.startOver();
        },
        closeMenu: () => { order.push('menu'); },
        resetRun: async () => { order.push('reset'); },
        leaveOpenPlace: async () => {
            order.push('leave');
            await places.go(START_PLACE);
        },
    });
    expect(order).toEqual(['wipe', 'menu', 'reset', 'leave']);
    expect(places.current()).toBe(START_PLACE);
    expect(save.current().player).not.toBe(oldPlayer);
    expect(save.current().sections).toEqual({});
    expect(save.current().place).toBeNull();
    expect(hasPriorSave(save.current())).toBe(false);
    await save.settled();
    const stored = (await disk.read()) as SaveData;
    expect(stored.sections).toEqual({});
    expect(stored.player).toBe(save.current().player);
});
