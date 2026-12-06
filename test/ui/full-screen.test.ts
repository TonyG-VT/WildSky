// Full screen keeps track of whether the page was really in it, so a real way out is told once, even when
// the browser's events come late and both read "not full screen" (Playwright's WebKit, 2026-12-06).
import { describe, expect, it } from 'vitest';
import { pageFullScreen } from '../../src/page/full-screen.ts';

function fakeDocument() {
    const handlers: Array<() => void> = [];
    const doc = {
        fullscreenElement: null as object | null,
        documentElement: {
            async requestFullscreen() { doc.fullscreenElement = doc.documentElement; }
        },
        async exitFullscreen() { doc.fullscreenElement = null; },
        addEventListener(name: string, h: () => void) { if (name === 'fullscreenchange') handlers.push(h); },
        removeEventListener() { /* not needed */ },
        fire() { for (const h of handlers) h(); }
    };
    return doc;
}

describe('full screen', () => {
    it('tells a real way out once, when Safari sends its events late', async () => {
        const doc = fakeDocument();
        const fs = pageFullScreen(doc as unknown as Document);
        const seen: Array<[boolean, boolean]> = [];
        fs.onChange((on, left) => seen.push([on, left]));
        expect(await fs.request()).toBe(true);
        // Esc in Safari: out of full screen, then the late "in" event and the "out" event, both reading out
        doc.fullscreenElement = null;
        doc.fire();
        doc.fire();
        expect(seen).toEqual([[false, true], [false, false]]);
    });

    it('tells a way in, and a way out the page asked for', async () => {
        const doc = fakeDocument();
        const fs = pageFullScreen(doc as unknown as Document);
        const seen: Array<[boolean, boolean]> = [];
        fs.onChange((on, left) => seen.push([on, left]));
        await fs.toggle();
        doc.fire();
        expect(fs.isOn()).toBe(true);
        await fs.toggle();
        doc.fire();
        expect(fs.isOn()).toBe(false);
        expect(seen).toEqual([[true, false], [false, true]]);
    });

    it('says no when the browser has no full screen', async () => {
        const doc = { fullscreenElement: null, documentElement: {}, addEventListener() { /* none */ } };
        const fs = pageFullScreen(doc as unknown as Document);
        expect(await fs.request()).toBe(false);
        expect(fs.isOn()).toBe(false);
    });
});
