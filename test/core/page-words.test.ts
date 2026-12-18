// The words index.html shows on its own, before the game's script (the loading page, and the message for a
// game whose files didn't arrive), are the same as the game's own words for them (src/core/words.ts).
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { build, type Plugin } from 'vite';
import { STAND_IN_WORDS, wordsFor } from '../../src/core/words.ts';
import settings from '../../vite.config.ts';

const html = readFileSync(fileURLToPath(new URL('../../index.html', import.meta.url)), 'utf8');

describe("index.html's own words", () => {
    it('say the same as the game does', () => {
        expect(html).not.toContain('stand-in · labels');
        expect(html).toContain(`data-aw-word="loading" class="aw-loading-words" id="aw-loading-words">${STAND_IN_WORDS['loading']}</p>`);
        expect(html).toContain(`data-aw-word="title.name" class="aw-loading-name">${STAND_IN_WORDS['title.name']}</div>`);
        expect(html).toContain(`data-aw-word="problem.load">${STAND_IN_WORDS['problem.load']}</p>`);
        expect(html).toContain(`>${STAND_IN_WORDS['problem.again']}</button>`);
    });
});

describe('the joined story-room screen words', () => {
    it('uses the authored IDs for menu, gate, facts and failure labels and preserves the numbered challenge', () => {
        const authored = {
            'screen.menu.captions': 'Words on screen', 'screen.menu.captions-big': 'Bigger words',
            'screen.menu.grown-ups': 'For adults', 'screen.gate.page': 'What your child did',
            'screen.gate.skip': "Skip ahead to Rafi's roost", 'screen.grownup.copy': 'This is copy {copy}.',
            'screen.gate.question': 'Type "windmill".', 'screen.graphics-failed': 'The picture stopped working.'
        };
        expect(wordsFor('menu.captions', authored)).toBe('Words on screen');
        expect(wordsFor('menu.big-captions', authored)).toBe('Bigger words');
        expect(wordsFor('menu.grownups', authored)).toBe('For adults');
        expect(wordsFor('grownups.page', authored)).toBe('What your child did');
        expect(wordsFor('grownups.roost', authored)).toBe("Skip ahead to Rafi's roost");
        expect(wordsFor('grownups.page.copy', authored, { copy: 'A' })).toBe('This is copy A.');
        expect(wordsFor('problem.graphics', authored)).toBe('The picture stopped working.');
        expect(wordsFor('grownups.ask', authored, { number: 'four' })).toBe('Tap the number four.');
        expect(wordsFor('grownups.ask', { 'screen.gate.question': 'Find {number}.' }, { number: 'four' })).toBe('Find four.');
    });

    it('keeps loading neutral until the save opens and uses the authored error and retry text', async () => {
        const root = mkdtempSync(join(tmpdir(), 'aw-page-words-'));
        try {
            mkdirSync(join(root, 'content/lines'), { recursive: true });
            writeFileSync(join(root, 'content/lines/screen.json'), JSON.stringify({ texts: [
                { id: 'screen.loading', text: 'Getting the ferry ready' },
                { id: 'screen.load-failed', text: 'The ferry <couldn’t> load.' },
                { id: 'screen.try-again', text: 'Try once more' }
            ] }));
            writeFileSync(join(root, 'index.html'), html.replace('src="/src/main.ts"', 'src="./main.js"'));
            writeFileSync(join(root, 'main.js'), '');
            // The loading-page fixture needs the real HTML transform, but has no island assets to package.
            const plugins = (settings.plugins as Plugin[]).filter(({ name }) => name === 'authored-loading-words');
            expect(plugins).toHaveLength(1);
            const output = await build({ root, configFile: false, base: settings.base!, plugins, logLevel: 'silent', build: { write: false } });
            const built = (Array.isArray(output) ? output[0] : output);
            if (!built || !('output' in built)) throw new Error('Vite produced no bundle');
            const page = built.output.find((item) => item.type === 'asset' && item.fileName === 'index.html');
            if (!page || page.type !== 'asset') throw new Error('Vite produced no index.html');
            expect(page.source).toContain(`>${STAND_IN_WORDS.loading}</p>`);
            expect(page.source).not.toContain('Getting the ferry ready');
            expect(page.source).toContain('>The ferry &lt;couldn’t&gt; load.</p>');
            expect(page.source).toContain('>Try once more</button>');
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
