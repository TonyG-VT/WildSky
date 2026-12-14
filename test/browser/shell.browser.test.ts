/**
 * The shell, played in Chromium from the built page, the way a person would: real clicks and keys, the
 * hooks only to read what the game is doing. It must draw with WebGPU (a run where device.isWebGPU is
 * false fails), ask nothing of any other site, and show the loading page, the title, the menu with its
 * three volumes, captions and their bigger size, full screen, back to safe ground, Quit, the grown-up step
 * and page and the presenter's keys working, each button saying itself on the first tap and doing its work
 * on the second.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { numberWord } from '../../src/core/words.ts';
import { words } from '../../src/ui/words.ts';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage;
let page: Page;

const LINES = {
    lines: [{ id: 'check.one', speaker: 'check', intent: 'talk', everyLevel: { text: 'Here is a line with a few plain words in it for the card.' } }]
};
/** The numeral the grown-up question asks for, read from its words. */
const fromWords = (words: string): number => {
    for (let n = 11; n <= 99; n++) if (numberWord(n) === words) return n;
    throw new Error(`no number is written "${words}"`);
};
const frames = (n: number): Promise<void> => page.evaluate(`window.__game.waitFrames(${n})`) as Promise<void>;
const g = <T>(fn: string): Promise<T> => game<T>(page, fn);

beforeAll(async () => {
    site = await builtPage({ browser: 'chromium' });
    page = await site.open('?save=memory&visits=1');
}, 150_000);

afterAll(async () => {
    await site?.close();
});

describe('the shell in Chromium', () => {
    it("has its loading page in the page itself, drawn before the game's script runs", () => {
        const html = readFileSync(fileURLToPath(new URL('../../dist/index.html', import.meta.url)), 'utf8');
        // the loading page is plain markup and inline style in the page; the game's own script is a module,
        // which runs only after the page is parsed, so the loading page shows first
        expect(html).toMatch(/<div id="aw-loading"/);
        expect(html).toContain('class="aw-loading-name">WildSky</div>');
        expect(html).toMatch(/#aw-loading\s*\{/);
        const scripts = [...html.matchAll(/<script([^>]*)>/g)].map((m) => m[1] ?? '');
        expect(scripts.filter((a) => /src=/.test(a)).every((a) => /type="module"/.test(a))).toBe(true);
        expect(html).toMatch(/Content-Security-Policy/);
    });

    it('draws with WebGPU, is ready with no errors, and asks nothing of any other site', async () => {
        const device = await g<{ type: string; isWebGPU: boolean; adapter: string }>('(g) => g.device()');
        // the job's rule: fail any run where device.isWebGPU is false
        expect(device.isWebGPU, `the game drew with ${device.type}, not WebGPU`).toBe(true);
        expect(device.type).toBe('webgpu');
        expect(await g('(g) => g.ready')).toBe(true);
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(await g('(g) => g.place()')).toBe('start');
        expect(await g('(g) => g.version')).toBe(1);
        await page.waitForFunction(() => !document.getElementById('aw-loading'), undefined, { timeout: 5000 });
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
    });

    it('shows WildSky in the tab and above Start', async () => {
        expect(await page.title()).toBe('WildSky');
        const heading = page.getByRole('heading', { name: 'WildSky', exact: true });
        const start = page.getByRole('button', { name: 'Start', exact: true });
        const titleBox = await heading.boundingBox();
        const startBox = await start.boundingBox();
        expect(titleBox).not.toBeNull();
        expect(startBox).not.toBeNull();
        expect(titleBox!.y + titleBox!.height).toBeLessThanOrEqual(startBox!.y);
    });

    it('shows the title with one Start, and no menu over it', async () => {
        expect(await page.isVisible('.aw-start-go')).toBe(true);
        expect(await page.textContent('.aw-start-name')).toBe('WildSky');
        expect(await page.isVisible('.aw-menu-button')).toBe(false);
        await page.keyboard.press('Escape');
        expect(await g('(g) => g.menu.state().open')).toBe(false);
    });

    it('goes into the game on a real click of Start, and wakes the sound', async () => {
        await page.click('.aw-start-go');
        await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'shell-view', undefined, { timeout: 10_000 });
        await frames(5);
        expect(await g('(g) => g.sound().running')).toBe(true);
        expect(await g('(g) => g.sound().off')).toBe(false);
        expect(await page.isVisible('.aw-menu-button')).toBe(true);
        // the title fades out, then is hidden
        await page.waitForSelector('.aw-start', { state: 'hidden', timeout: 5000 });
    });

    it('opens the menu with Esc, and the game clock waits while it is open', async () => {
        await page.keyboard.press('Escape');
        expect(await g('(g) => g.menu.state().open')).toBe(true);
        const before = await g<number>('(g) => g.now()');
        await frames(10);
        expect(await g<number>('(g) => g.now()')).toBe(before);
        expect(await g('(g) => g.paused()')).toBe(true);
        await page.keyboard.press('Escape');
        expect(await g('(g) => g.menu.state().open')).toBe(false);
        await frames(10);
        expect(await g<number>('(g) => g.now()')).toBeGreaterThan(before);
    });

    it('opens with the corner button; a first tap says a button, a second does it', async () => {
        // the two-tap rule is the reading-aloud rule (the sound plan's BUILD-LIST 1.6): reading off, one tap does it
        await g('(g) => g.settings.set({ readAloud: true })');
        await page.click('.aw-menu-button');
        expect(await g('(g) => g.menu.state().open')).toBe(true);
        expect(await page.textContent('.aw-menu-captions .aw-menu-word')).toBe(words('menu.captions'));
        expect(await page.textContent('.aw-menu-big-captions .aw-menu-word')).toBe(words('menu.big-captions'));
        await page.click('.aw-menu-captions');
        expect(await g('(g) => g.menu.state().armed')).toBe('captions');
        expect(await g('(g) => g.settings.read().captions')).toBe(true);
        const said = await g<Array<{ id: string }>>('(g) => g.sound().said');
        expect(said.at(-1)?.id).toBe('ui.captions.01');
        await page.click('.aw-menu-captions');
        expect(await g('(g) => g.settings.read().captions')).toBe(false);
        expect(await page.getAttribute('html', 'data-aw-captions')).toBe('off');
        expect(await g('(g) => g.menu.state().armed')).toBe(null);
        // a tap on another button says that one instead, and does nothing yet
        await page.click('.aw-menu-sound');
        await page.click('.aw-menu-captions');
        expect(await g('(g) => g.settings.read().sound')).toBe(true);
        expect(await g('(g) => g.menu.state().armed')).toBe('captions');
        await page.click('.aw-menu-captions');
        expect(await g('(g) => g.settings.read().captions')).toBe(true);
    });

    it('turns the whole sound off and on with the Sound switch, and play then uses its sound-off version', async () => {
        await page.click('.aw-menu-sound');
        await page.click('.aw-menu-sound');
        expect(await g('(g) => g.settings.read().sound')).toBe(false);
        expect(await g('(g) => g.sound().muted')).toBe(true);
        expect(await g('(g) => g.sound().off')).toBe(true);
        await page.click('.aw-menu-sound');
        await page.click('.aw-menu-sound');
        expect(await g('(g) => g.sound().muted')).toBe(false);
        expect(await g('(g) => g.sound().off')).toBe(false);
    });

    it('moves the music, voices and sounds volumes with a mouse drag and the arrow keys, and the sound follows', async () => {
        const rail = await page.locator('.aw-slider-music .aw-slider-rail').boundingBox();
        expect(rail).not.toBeNull();
        await page.mouse.move(rail!.x + rail!.width * 0.6, rail!.y + rail!.height / 2);
        await page.mouse.down();
        await page.mouse.move(rail!.x - 40, rail!.y + rail!.height / 2, { steps: 6 });
        await page.mouse.up();
        expect(await g('(g) => g.settings.read().music')).toBe(0);
        expect(await g('(g) => g.sound().music')).toBe(0);
        await page.focus('.aw-slider-voices .aw-slider-track');
        for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
        expect(await g('(g) => g.settings.read().voices')).toBe(0.5);
        await page.focus('.aw-slider-sounds .aw-slider-track');
        await page.keyboard.press('End');
        expect(await g('(g) => g.settings.read().sounds')).toBe(1);
        expect(await g('(g) => g.sound().volumes')).toEqual({ music: 0, voices: 0.5, sounds: 1 });
        // the voices all the way down is sound off for play (the voices carry the instructions)
        await page.keyboard.press('Home');
        await page.focus('.aw-slider-voices .aw-slider-track');
        await page.keyboard.press('Home');
        expect(await g('(g) => g.sound().off')).toBe(true);
        await page.keyboard.press('End');
        expect(await g('(g) => g.sound().off')).toBe(false);
    });

    it('shows a line with its words lit as it is said, and makes the words bigger with Bigger captions', async () => {
        await page.keyboard.press('Escape');
        expect(await g<string[]>(`(g) => g.addLines(${JSON.stringify(LINES)})`)).toEqual([]);
        void page.evaluate(`window.__game.say('check.one')`).catch(() => undefined);
        await page.waitForFunction(() => (window as unknown as { __game: { captions(): { lit: number } } }).__game.captions().lit >= 1, undefined, { timeout: 10_000 });
        const shown = await g<{ showing: boolean; line: string; words: string[]; lit: number }>('(g) => g.captions()');
        expect(shown.showing).toBe(true);
        expect(shown.line).toBe('check.one');
        expect(shown.words.join(' ')).toContain('plain words');
        expect(await page.isVisible('.aw-caption')).toBe(true);
        const small = await page.$eval('.aw-caption-text', (n) => parseFloat(getComputedStyle(n).fontSize));
        await page.click('.aw-menu-button');
        await page.click('.aw-menu-big-captions');
        await page.click('.aw-menu-big-captions');
        expect(await g('(g) => g.settings.read().bigCaptions')).toBe(true);
        const big = await page.$eval('.aw-caption-text', (n) => parseFloat(getComputedStyle(n).fontSize));
        expect(big / small).toBeCloseTo(1.35, 1);
        await page.click('.aw-menu-big-captions');
        await page.click('.aw-menu-big-captions');
        expect(await g('(g) => g.settings.read().bigCaptions')).toBe(false);
    });

    it('goes in and out of full screen', async () => {
        const before = await g<boolean>('(g) => g.menu.state().fullScreen');
        await page.click('.aw-menu-full-screen');
        await page.click('.aw-menu-full-screen');
        await page.waitForFunction((was) => (window as unknown as { __game: { menu: { state(): { fullScreen: boolean } } } }).__game.menu.state().fullScreen !== was, before, { timeout: 5000 });
        expect(await g('(g) => g.menu.state().fullScreen')).toBe(!before);
        await page.click('.aw-menu-full-screen');
        await page.click('.aw-menu-full-screen');
        await page.waitForFunction((was) => (window as unknown as { __game: { menu: { state(): { fullScreen: boolean } } } }).__game.menu.state().fullScreen === was, before, { timeout: 5000 });
        // the rest of the checks run out of full screen: there, a browser without the Keyboard Lock takes Esc to
        // leave it. Leave it the way the browser would, and wait for its event: the menu is open, so it stays so.
        await page.evaluate(() => new Promise<void>((resolve) => {
            if (!document.fullscreenElement) { resolve(); return; }
            document.addEventListener('fullscreenchange', () => resolve(), { once: true });
            void document.exitFullscreen();
        }));
        expect(await g('(g) => g.menu.state().open')).toBe(true);
    });

    it('offers back to safe ground only once the child has a safe spot and a way back, and goes there', async () => {
        expect(await page.isVisible('.aw-menu-safe-spot')).toBe(false);
        await page.keyboard.press('Escape');
        await page.evaluate(`(() => {
            window.__went = null;
            window.__game.safeSpot.onReturn((spot) => { window.__went = spot; });
            window.__game.safeSpot.mark({ place: 'shell-view', x: 1, y: 0, z: -2, yaw: 30 });
        })()`);
        await page.click('.aw-menu-button');
        expect(await page.isVisible('.aw-menu-safe-spot')).toBe(true);
        await page.click('.aw-menu-safe-spot');
        await page.click('.aw-menu-safe-spot');
        await page.waitForFunction(() => (window as unknown as { __went: unknown }).__went !== null, undefined, { timeout: 5000 });
        expect(await page.evaluate('window.__went')).toEqual({ place: 'shell-view', x: 1, y: 0, z: -2, yaw: 30 });
        expect(await g('(g) => g.menu.state().open')).toBe(false);
        expect(await g('(g) => g.safeSpot.returns()')).toBe(1);
    });

    it('asks grown-ups a written question, asks a new one after a wrong pick, then shows their actions and page', async () => {
        await page.click('.aw-menu-button');
        await page.click('.aw-menu-grownups');
        await page.click('.aw-menu-grownups');
        let state = await g<{ view: string; question: { words: string; options: number[] } }>('(g) => g.grownUp.state()');
        expect(state.view).toBe('gate');
        expect(await page.textContent('.aw-grownup-ask')).toContain(state.question.words);
        const wrong = state.question.options.find((n) => n !== fromWords(state.question.words))!;
        await page.click(`.aw-grownup-option[data-value="${wrong}"]`);
        state = await g('(g) => g.grownUp.state()');
        expect(state.view).toBe('gate');
        expect(await g('(g) => g.grownUp.state().misses')).toBe(1);
        await page.click(`.aw-grownup-option[data-value="${fromWords(state.question.words)}"]`);
        expect(await g('(g) => g.grownUp.state().view')).toBe('actions');
        expect(await page.isVisible('.aw-grownup-new-player')).toBe(true);
        expect(await page.isVisible('.aw-grownup-roost')).toBe(false);   // no roost in the shell alone
        expect(await page.textContent('.aw-grownup-key-list')).toContain('Ctrl + Alt + G');
        await page.click('.aw-grownup-page-button');
        expect(await g('(g) => g.grownUp.state().view')).toBe('page');
        const build = await g<{ copy: string; commit: string }>('(g) => g.build');
        expect(await page.textContent('.aw-grownup-copy')).toBe(words('grownups.page.copy', { copy: `${build.copy} (${build.commit})` }));
        await page.click('.aw-grownup-back');
        expect(await g('(g) => g.grownUp.state().view')).toBe('actions');
        await page.click('.aw-grownup-close');
        expect(await g('(g) => g.grownUp.state().open')).toBe(false);
        expect(await g('(g) => g.menu.state().open')).toBe(true);
    });

    it('Quit goes back to the title and keeps the save; Start carries on where the child was', async () => {
        await page.click('.aw-menu-quit');
        await page.click('.aw-menu-quit');
        await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'start', undefined, { timeout: 5000 });
        expect(await g('(g) => g.save.read().place')).toBe('shell-view');
        expect(await page.isVisible('.aw-start-go')).toBe(true);
        expect(await g('(g) => g.paused()')).toBe(false);
        await g('(g) => g.settings.set({ readAloud: false })');
        await page.click('.aw-start-go');
        await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'shell-view', undefined, { timeout: 5000 });
    });

    it('answers the presenter\'s keys: the grown-up page, a new player, and the roost (none here)', async () => {
        await page.keyboard.press('Control+Alt+KeyG');
        await page.waitForFunction(() => (window as unknown as { __game: { grownUp: { state(): { view: string } } } }).__game.grownUp.state().view === 'page', undefined, { timeout: 5000 });
        expect(await g('(g) => g.paused()')).toBe(true);
        await page.click('.aw-grownup-back');
        expect(await g('(g) => g.menu.state().open')).toBe(false);
        expect(await g('(g) => g.paused()')).toBe(false);
        const player = await g<string>('(g) => g.save.read().player');
        await page.keyboard.press('Control+Alt+KeyR');
        await frames(3);
        expect(await g('(g) => g.place()')).toBe('shell-view');
        await page.keyboard.press('Control+Alt+KeyN');
        expect(await g('(g) => g.save.read().player')).toBe(player);
        await page.locator('.aw-restart button:not(.aw-secondary)').click();
        await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'start', undefined, { timeout: 5000 });
        expect(await g('(g) => g.save.read().player')).not.toBe(player);
        expect(await g('(g) => g.save.read().place')).toBe(null);
        expect(await g<string[]>('(g) => g.events()')).toContain('new-player');
        // the settings stay through a new player
        expect(await g('(g) => g.settings.read().music')).toBe(0);
    });

    it('ends with no errors and nothing asked of any other site', async () => {
        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
    });
});
