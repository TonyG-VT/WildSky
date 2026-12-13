// BUILD-LIST 1.3: one piece across every demo place; the title, the chooser, the look pick and the time cards are silent.
import { describe, expect, it } from 'vitest';
import { musicArea } from '../../src/audio/music-places.ts';

describe('where the score plays', () => {
    it('plays in every visit and story part, and is silent on the title, the chooser, the look pick and the cards', () => {
        for (const id of ['mill-morning', 'bea-weights', 'roost', 'part.ferry', 'part.town', 'part.bakery-1', 'part.bridge', 'part.dock', 'part.ending'])
            expect(musicArea(id), id).toBe('visit');
        expect(musicArea('start')).toBe('menu');
        expect(musicArea('shell-view')).toBe('menu');
        for (const id of ['part.pick', 'part.card-next-day', 'part.card-week-later', 'somewhere-else']) expect(musicArea(id), id).toBe('other');
    });
});
