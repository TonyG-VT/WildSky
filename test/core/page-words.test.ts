// The words index.html shows on its own, before the game's script (the loading page, and the message for a
// game whose files didn't arrive), are the same as the game's own words for them (src/core/words.ts).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { STAND_IN_WORDS } from '../../src/core/words.ts';

const html = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');

describe("index.html's own words", () => {
    it('say the same as the game does', () => {
        expect(html).toContain(`<p class="aw-loading-words" id="aw-loading-words">${STAND_IN_WORDS['loading']}</p>`);
        expect(html).toContain(`<div class="aw-loading-name">${STAND_IN_WORDS['title.name']}</div>`);
        expect(html).toContain(`<p>${STAND_IN_WORDS['problem.load']}</p>`);
        expect(html).toContain(`>${STAND_IN_WORDS['problem.again']}</button>`);
    });
});
