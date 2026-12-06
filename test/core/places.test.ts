// The places: one at a time, each move waits for leaving and entering, moves never overlap, a failed
// move doesn't stop the next one, and the menu isn't there over the title.
import { describe, expect, it } from 'vitest';
import { START_PLACE, createPlaces } from '../../src/core/places.ts';

const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe('the places', () => {
    it('moves play between places, leaving one before entering the next', async () => {
        const places = createPlaces();
        const log: string[] = [];
        places.add({ id: START_PLACE, menu: false, enter: (from) => { log.push(`enter start from ${from}`); }, leave: (to) => { log.push(`leave start for ${to}`); } });
        places.add({ id: 'roost', enter: async () => { await tick(5); log.push('enter roost'); }, leave: () => { log.push('leave roost'); } });
        const changes: string[] = [];
        places.onChange((id) => changes.push(id));
        await places.go(START_PLACE);
        expect(places.menuHere()).toBe(false);
        await places.go('roost');
        expect(places.current()).toBe('roost');
        expect(places.menuHere()).toBe(true);
        await places.go('roost');
        await places.go(START_PLACE);
        expect(log).toEqual(['enter start from null', 'leave start for roost', 'enter roost', 'leave roost', 'enter start from roost']);
        expect(changes).toEqual(['start', 'roost', 'start']);
    });

    it('runs moves one after another, never two at once', async () => {
        const places = createPlaces();
        const log: string[] = [];
        for (const id of ['a', 'b', 'c']) places.add({ id, enter: async () => { log.push(`in ${id}`); await tick(id === 'a' ? 20 : 1); log.push(`done ${id}`); } });
        await Promise.all([places.go('a'), places.go('b'), places.go('c')]);
        expect(log).toEqual(['in a', 'done a', 'in b', 'done b', 'in c', 'done c']);
        expect(places.current()).toBe('c');
    });

    it('refuses a place it does not have, a bad name and a second place with one name; a failed move does not stop the next', async () => {
        const places = createPlaces();
        places.add({ id: 'roost', enter: () => { throw new Error('fell over'); } });
        places.add({ id: 'town' });
        expect(() => places.add({ id: 'roost' })).toThrow(/already there/);
        expect(() => places.add({ id: 'Bad Name' })).toThrow(/isn't a place name/);
        await expect(places.go('nowhere')).rejects.toThrow(/no place called "nowhere"/);
        await expect(places.go('roost')).rejects.toThrow(/fell over/);
        await places.go('town');
        expect(places.current()).toBe('town');
    });

    it('a place that fails to open is never entered: play goes back where it was, and the next try loads it again', async () => {
        const places = createPlaces();
        const log: string[] = [];
        let fails = 1;
        places.add({ id: START_PLACE, menu: false, enter: (from) => { log.push(`enter start from ${from}`); }, leave: (to) => { log.push(`leave start for ${to}`); } });
        places.add({ id: 'roost', enter: async () => { log.push('load roost'); await tick(1); if (fails-- > 0) throw new Error('a model did not load'); }, leave: (to) => { log.push(`leave roost for ${to}`); } });
        const changes: string[] = [];
        places.onChange((id) => changes.push(id));
        await places.go(START_PLACE);
        await expect(places.go('roost')).rejects.toThrow(/did not load/);
        expect(places.current()).toBe(START_PLACE);
        expect(places.going()).toBeNull();
        expect(places.menuHere()).toBe(false);
        await places.go('roost');      // not "already there": the loader runs again
        expect(places.current()).toBe('roost');
        expect(places.menuHere()).toBe(true);
        expect(log).toEqual(['enter start from null', 'leave start for roost', 'load roost', 'leave roost for start', 'enter start from roost',
            'leave start for roost', 'load roost']);
        expect(changes).toEqual(['start', 'roost']);
    });

    it('while a place opens, play is still where it was; a failed first move, or a failed way back, ends at the title', async () => {
        const places = createPlaces();
        const seen: Array<string | null> = [];
        places.add({ id: START_PLACE, menu: false });
        places.add({ id: 'roost', enter: () => { seen.push(places.current()); throw new Error('no roost'); } });
        places.add({ id: 'town', enter: (from) => { if (from === 'roost') throw new Error('town broke on the way back'); } });
        const changes: string[] = [];
        places.onChange((id) => changes.push(id));
        await expect(places.go('roost')).rejects.toThrow(/no roost/);
        expect(seen).toEqual([null]);
        expect(places.current()).toBe(START_PLACE);
        expect(changes).toEqual(['start']);
        await places.go('town');
        await expect(places.go('roost')).rejects.toThrow(/no roost/);
        expect(places.current()).toBe(START_PLACE);
        expect(changes).toEqual(['start', 'town', 'start']);
    });

    it('shows no menu while a move is under way', async () => {
        const places = createPlaces();
        let during = true;
        places.add({ id: 'a' });
        places.add({ id: 'b', enter: () => { during = places.menuHere(); } });
        await places.go('a');
        await places.go('b');
        expect(during).toBe(false);
        expect(places.menuHere()).toBe(true);
    });
});
