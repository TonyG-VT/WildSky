import { describe, expect, it } from 'vitest';
import { ceiling, markers } from '../../tools/direction/markers.mjs';

describe('the markers on run.json parts with no beat sheet yet', () => {
    it('can only ever cover the 17 parts that had no sheet on 17 Dec 2026', () => {
        // The marker list only shrinks. Taking a part off the ceiling needs no change here; adding one does.
        const original = [
            'pick', 'way-in', 'town', 'roost', 'bakery-1', 'mill-1', 'bakery-2', 'bea-1', 'bridge',
            'card-next-day', 'mill-2', 'bea-2', 'card-week-later', 'mill-3', 'bea-3', 'dock', 'ending'
        ];
        expect(ceiling.filter(id => !original.includes(id))).toEqual([]);
    });

    it('reports a marked first-stretch part to its own section', () => {
        const general: string[] = [];
        const firstStretch: string[] = [];
        const run = { parts: [{ id: 'town', marker: { row: 'row', stop: 'stop' } }, { id: 'dock', marker: { row: 'row', stop: 'stop' } }] };
        markers(() => run, (message: string) => general.push(message), (message: string) => firstStretch.push(message));
        expect(firstStretch).toEqual(['markers-first-stretch: town is still marked']);
        expect(general.filter(message => message.includes('still marked'))).toEqual([]);
    });
});
