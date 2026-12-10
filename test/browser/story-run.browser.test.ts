/**
 * Story run in headless Chromium (WebGPU):
 * - Opens with ?standins=1 from the title screen, clicks New game, and plays every part in
 *   content/story/run.json order through stand-ins, both real morning places (mill-1 -> mill-morning,
 *   bea-1 -> bea-weights), and both time-passage cards ("The next day", "A week later") with captions,
 *   to the ending and back to the title.
 * - Quits to the title in the middle (at roost), reloads the page, clicks Keep playing, and verifies
 *   roost reopens with resumed=true.
 * - Verifies direct URL jump (?part=mill-1) and hook jump (window.__game.run.jump('bea-1')) open
 *   their real 3D places without ?standins=1.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseRunManifest, type RunState } from '../../src/core/story-run.ts';
import { builtPage, game, type BuiltPage } from './built-page.ts';

const manifest = parseRunManifest(
    JSON.parse(readFileSync(fileURLToPath(new URL('../../content/story/run.json', import.meta.url)), 'utf8')) as unknown
);

let site: BuiltPage;

beforeAll(async () => {
    site = await builtPage({ browser: 'chromium' });
}, 150_000);

afterAll(async () => {
    await site?.close();
});

describe('the story run in Chromium', () => {
    it('plays from the title through all 18 parts in order (including Quit + reload + Keep playing, mill-1, bea-1, and both cards) and returns to the title', async () => {
        const page = await site.open('?standins=1&speed=8');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
        const ready = (): Promise<unknown> =>
            page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });

        const device = await g<{ isWebGPU: boolean }>('(g) => g.device()');
        expect(device.isWebGPU).toBe(true);
        expect(await g('(g) => g.place()')).toBe('start');
        expect(await g('(g) => g.start.state().mode')).toBe('new');
        expect(await page.textContent('.aw-start-go .aw-start-word')).toBe('New game');
        expect(await page.isVisible('.aw-start-new')).toBe(false);

        // Start a new game from the title screen.
        await page.click('.aw-start-go');

        const visited: string[] = [];
        let testedQuitAndReload = false;

        for (const spec of manifest.parts) {
            await page.waitForFunction(
                (expectedId) => (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state().current === expectedId,
                spec.id,
                { timeout: 30_000 }
            );
            visited.push(spec.id);

            if (spec.id === 'roost' && !testedQuitAndReload) {
                testedQuitAndReload = true;
                expect(await g<boolean>('(g) => g.run.state().resumed')).toBe(false);

                // Quit via the real in-game menu.
                await page.keyboard.press('Escape');
                await page.click('.aw-menu-quit');
                await page.click('.aw-menu-quit');
                await page.waitForFunction(
                    () => (window as unknown as { __game: { place(): string } }).__game.place() === 'start',
                    undefined,
                    { timeout: 15_000 }
                );
                await g('(g) => g.save.settled()');
                expect(await g<string | null>('(g) => g.run.state().current')).toBeNull();
                expect(await g<string | null>('(g) => g.run.state().saved')).toBe('roost');
                expect(await g('(g) => g.start.state().mode')).toBe('continue');
                expect(await page.textContent('.aw-start-go .aw-start-word')).toBe('Keep playing');
                expect(await page.isVisible('.aw-start-new')).toBe(true);

                // Reload the page and click Keep playing: must reopen roost with resumed=true.
                await page.reload({ waitUntil: 'load' });
                await ready();
                expect(await g('(g) => g.place()')).toBe('start');
                expect(await g('(g) => g.start.state().mode')).toBe('continue');
                expect(await page.textContent('.aw-start-go .aw-start-word')).toBe('Keep playing');
                await page.click('.aw-start-go');
                await page.waitForFunction(
                    () => (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state().current === 'roost',
                    undefined,
                    { timeout: 15_000 }
                );
                expect(await g<boolean>('(g) => g.run.state().resumed')).toBe(true);
                expect(await page.getAttribute('.aw-standin[data-part="roost"]', 'data-resumed')).toBe('true');
            }

            if (spec.id === 'mill-1') {
                await page.waitForFunction(
                    () => (window as unknown as { __game: { place(): string } }).__game.place() === 'mill-morning',
                    undefined,
                    { timeout: 60_000 }
                );
                await page.locator('.morning-map').waitFor({ timeout: 30_000 });
                await g('(g) => g.waitFrames(3)');
                await g('(g) => g.run.finish()');
            } else if (spec.id === 'bea-1') {
                await page.waitForFunction(
                    () => (window as unknown as { __game: { place(): string } }).__game.place() === 'bea-weights',
                    undefined,
                    { timeout: 60_000 }
                );
                await page.locator('.morning-map').waitFor({ timeout: 30_000 });
                await g('(g) => g.waitFrames(3)');
                await g('(g) => g.run.finish()');
            } else if (spec.card) {
                const selector = `.aw-story-card[data-part="${spec.id}"]`;
                await page.waitForSelector(selector, { state: 'visible', timeout: 15_000 });
                expect(await page.textContent(`${selector} .aw-story-card-text`)).toBe(spec.card.text);
                // Caption plays on the game clock and auto-advances to the next part.
                await page.waitForFunction(
                    (cardId) => (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state().current !== cardId,
                    spec.id,
                    { timeout: 20_000 }
                );
            } else {
                const selector = `.aw-standin[data-part="${spec.id}"]`;
                await page.waitForSelector(selector, { state: 'visible', timeout: 15_000 });
                expect(await page.textContent(`${selector} .aw-standin-heading`)).toBe(spec.heading);
                await page.click(`${selector} .aw-standin-next`);
            }
        }

        // After the last part (ending), play returns to the title screen.
        await page.waitForFunction(
            () => (window as unknown as { __game: { place(): string } }).__game.place() === 'start',
            undefined,
            { timeout: 15_000 }
        );
        const endState = await g<RunState>('(g) => g.run.state()');
        expect(visited).toEqual(manifest.parts.map((p) => p.id));
        expect(endState.current).toBeNull();
        expect(endState.saved).toBeNull();
        expect(endState.done).toEqual(manifest.parts.map((p) => p.id));
        expect(await g('(g) => g.start.state().mode')).toBe('new');
        expect(await g('(g) => g.errors')).toEqual([]);
        await page.close();
    }, 180_000);

    it('opens mill-1 and bea-1 directly via ?part= and window.__game.run.jump without ?standins=1', async () => {
        const page = await site.open('?save=memory&part=mill-1');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);

        expect(await g('(g) => g.place()')).toBe('mill-morning');
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('mill-1');
        expect(await g<boolean>('(g) => g.run.state().standins')).toBe(false);
        await page.locator('.morning-map').waitFor({ timeout: 30_000 });

        await g("(g) => g.run.jump('bea-1')");
        expect(await g('(g) => g.place()')).toBe('bea-weights');
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('bea-1');
        await page.locator('.morning-map').waitFor({ timeout: 30_000 });

        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
        await page.close();
    }, 120_000);
});
