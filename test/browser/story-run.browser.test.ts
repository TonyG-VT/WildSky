/**
 * Story run in headless Chromium (WebGPU):
 * - Opens with ?standins=1 from the title screen, clicks Start, and plays every part in
 *   content/story/run.json order through the installed scenes, remaining stand-ins, and
 *   both time-passage cards ("The next day", "A week later") with captions,
 *   to the ending and back to the title.
 * - Quits to the title in the middle (at roost), reloads the page, clicks Keep playing, and verifies
 *   roost reopens with resumed=true.
 * - Verifies direct URL jump (?part=mill-1) and hook jump (window.__game.run.jump('bea-1')) open
 *   their real 3D places without ?standins=1.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Page } from 'playwright';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseRunManifest, type RunState } from '../../src/core/story-run.ts';
import { builtPage, game, type BuiltPage } from './built-page.ts';

const manifest = parseRunManifest(
    JSON.parse(readFileSync(fileURLToPath(new URL('../../content/story/run.json', import.meta.url)), 'utf8')) as unknown
);

let site: BuiltPage;

beforeEach(async () => {
    site = await builtPage({ browser: 'chromium' });
}, 150_000);

afterEach(async () => {
    await site?.close();
});

// The runner publishes the new id before the island and its controls have loaded.
async function waitForPart(page: Page, id: string) {
    await page.waitForFunction(expected => {
        const state = (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state();
        return state.current === expected && !state.busy;
    }, id, { timeout: 60_000 });
}

async function expectFerry(page: Page) {
    await waitForPart(page, 'ferry');
    expect(await game(page, 'g => g.place()')).toBe('part.ferry');
    if (await game(page, 'g => !!g.ferry')) {
        expect(await game(page, 'g => g.ferry.read()')).toBeTruthy();
        await page.locator('.ferry-ui').waitFor({ state: 'attached' });
    } else {
        await page.locator('.aw-standin[data-part="ferry"]').waitFor();
    }
}

async function expectResumedRoost(page: Page) {
    expect(await game(page, 'g => g.run.state().resumed')).toBe(true);
    if (await game(page, 'g => !!g.roost')) {
        expect(await game(page, 'g => g.place()')).toBe('part.island');
        expect(await game(page, 'g => g.roost.read()')).toBeTruthy();
        await page.locator('.rs-controls').waitFor({ state: 'attached' });
    } else {
        expect(await page.locator('.aw-standin[data-part="roost"][data-resumed="true"]').isVisible()).toBe(true);
    }
}

async function expectMill(page: Page) {
    if (await game(page, 'g => !!g.mill')) {
        expect(await game(page, 'g => g.place()')).toBe('part.island');
        // The close work view hides the map.
        await page.locator('.mill-work[data-phase="guess"]').waitFor({ state: 'attached' });
        expect(await game(page, 'g => g.mill.read().state.phase')).toBe('guess');
    } else {
        expect(await game(page, 'g => g.place()')).toBe('mill-morning');
        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
        expect(await page.locator('.morning-ui[data-round="rack-show"]').isVisible()).toBe(true);
    }
}

async function answerRafi(page: Page) {
    // The accelerated game clock plays Rafi's five lines before offering the replies.
    const reply = page.locator('.aw-wayin-reply[data-choice="help"]');
    await reply.waitFor({ timeout: 60_000 });
    expect(await page.locator('.aw-wayin-reply').count()).toBe(3);
    expect(await game(page, 'g => g.wayIn.state().repliesOpen')).toBe(true);
    await reply.click();
    expect(await reply.getAttribute('data-armed')).toBe('true');
    expect(await game(page, 'g => g.wayIn.state().save.bankReply')).toEqual({ status: 'open', choice: null });
    await reply.click();
    await waitForPart(page, 'town');
    expect(await game(page, "async g => (await g.save.stored()).sections['way-in']")).toMatchObject({
        bankReply: { status: 'answered', choice: 'help' }, heardRafiAnswer: true, rafiFinished: true
    });
}

describe('the story run in Chromium', () => {
    it('plays from the title through all 18 parts in order (including Quit + reload + Keep playing, mill-1, bea-1, and both cards) and returns to the title', async () => {
        const page = await site.open('?standins=1&speed=8');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
        const ready = (): Promise<unknown> =>
            page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });

        const device = await g<{ isWebGPU: boolean }>('(g) => g.device()');
        expect(device.isWebGPU).toBe(true);
        expect(await g('(g) => g.place()')).toBe('start');
        expect(await g('(g) => g.start.state().mode')).toBe('start');
        expect(await page.textContent('.aw-start-go .aw-start-word')).toBe('Start');
        expect(await page.isVisible('.aw-start-new')).toBe(false);

        // Start a new game from the title screen.
        await page.click('.aw-start-go');

        await expectFerry(page);
        expect(await g('g => g.save.read().look')).toBe('look-1');
        expect(await page.locator('.aw-standin[data-part="pick"]').count()).toBe(0);
        const visited = await g<string[]>('g => g.run.state().done');
        expect(visited).toEqual(['pick']);
        let testedQuitAndReload = false;

        for (const spec of manifest.parts.slice(1)) {
            await waitForPart(page, spec.id);
            visited.push(spec.id);

            if (spec.id === 'roost' && !testedQuitAndReload) {
                testedQuitAndReload = true;
                expect(await g<boolean>('(g) => g.run.state().resumed')).toBe(false);

                // Quit via the real in-game menu.
                await page.keyboard.press('Escape');
                await page.click('.aw-menu-quit');
                await page.waitForFunction(
                    () => {
                        const g = (window as any).__game;
                        return g.place() === 'start' && !g.run.state().busy && g.run.state().current === null;
                    },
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
                await waitForPart(page, 'roost');
                await expectResumedRoost(page);
                if (await g('g => !!g.roost')) {
                    // Rafi enables taps during 4.05, before the count checkpoint is saved.
                    const firstPad = page.locator('.rs-controls [data-roost="pad.1"]');
                    await firstPad.waitFor({ timeout: 60_000 });
                    await expect.poll(() => g('g => g.roost.read().phase'), { timeout: 60_000 }).toBe('count');
                    expect(await firstPad.isEnabled()).toBe(true);
                    await g('g => g.run.finish()');
                    continue;
                }
            }

            if (spec.id === 'ferry' && await g('g => !!g.ferry')) {
                // A joined deck can replace the test card. expectFerry has checked the live controls.
                await g('g => g.run.finish()');
            } else if (spec.id === 'way-in' || spec.id === 'town') {
                // The separate spine bot drives both full walks. Here we check the two arrivals
                // and ensure the entire longer script remains available for the other lanes.
                const next = await g<{ id: string; pos: number[] }>('g => g.morning.read().nextPlace');
                expect(next.id).toBe(spec.id === 'way-in' ? 'town' : 'roost');
                await page.evaluate((pos) => {
                    const g = (window as any).__game;
                    g.morning.place(pos, -90);
                    g.advance(200);
                }, next.pos);
                if (spec.id === 'way-in') {
                    if (await g('g => !!g.wayIn')) await answerRafi(page);
                    else await page.click('.aw-standin[data-part="way-in"] .aw-standin-next');
                }
            } else if (spec.id === 'bakery-1' && await g('g => !!g.bakery1')) {
                expect(await g('g => g.place()')).toBe('part.island');
                const shop = await g<{ id: string; pos: number[] }>('g => g.morning.read().nextPlace');
                expect(shop.id).toBe('bakery-1');
                await page.evaluate(pos => (window as any).__game.morning.place(pos, -90), shop.pos);
                // Use the same arrival checks as the full walk, without driving the long hill here.
                await page.waitForFunction(() => {
                    const g = (window as any).__game, b = g.bakery1.state();
                    return b.heard.includes('plum.after.01') && !b.speaking && g.morning.read().nextPlace?.id === 'mill-1';
                });
                await g('g => g.morning.place([-75, g.morning.ground(-75, -32.7).y, -32.7], -128)');
                await page.waitForFunction(() => {
                    const b = (window as any).__game.bakery1.state();
                    return b.sailPinned && b.heard.includes('mara.after.01') && !b.speaking;
                });
                await g('g => g.morning.place([-95.2, g.morning.ground(-95.2, -48).y, -48], 90)');
                await waitForPart(page, 'mill-1');
                expect(await g("g => g.save.read().sections['bakery-1'].stage")).toBe('done');
            } else if (spec.id === 'mill-1') {
                await expectMill(page);
                await g('(g) => g.waitFrames(3)');
                await g('(g) => g.run.finish()');
            } else if (spec.id === 'bea-1') {
                await page.waitForFunction(
                    () => (window as unknown as { __game: { place(): string } }).__game.place() === 'bea-weights',
                    undefined,
                    { timeout: 60_000 }
                );
                await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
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

        await expectMill(page);
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('mill-1');
        expect(await g<boolean>('(g) => g.run.state().standins')).toBe(false);
        await g("(g) => g.run.jump('bea-1')");
        expect(await g('(g) => g.place()')).toBe('bea-weights');
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('bea-1');
        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });

        expect(await g('(g) => g.errors')).toEqual([]);
        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
        await page.close();
    }, 120_000);

    it('resumes town, the roost and Mara on reload, and asks before a new game', async () => {
        const page = await site.open('?seed=41');
        const g = <T>(fn: string) => game<T>(page, fn);
        const player = await g<string>('g => g.save.read().player');
        for (const id of ['town', 'roost', 'mill-1']) {
            await page.evaluate((id) => (window as any).__game.run.jump(id), id);
            await g('g => g.save.settled()');
            expect(await g('async g => (await g.save.stored()).sections.run.current')).toBe(id);
            await page.reload();
            await page.waitForFunction(() => (window as any).__game?.ready === true);
            expect(await g('g => g.run.state()')).toMatchObject({ current: id, saved: id, resumed: true, busy: false });
            expect(await g('g => g.save.read().player')).toBe(player);
            if (id === 'town') {
                expect(await g('g => g.morning.read().nextPlace.id')).toBe('roost');
                expect(await g("g => g.save.read().sections['mill-morning']")).toBeUndefined();
                expect(await g("g => g.save.read().sections['mill-1']")).toBeUndefined();
            } else if (id === 'roost') {
                await expectResumedRoost(page);
            } else {
                await expectMill(page);
            }
            expect(await g('g => g.errors')).toEqual([]);
        }
        await page.keyboard.press('Escape');
        await page.click('.aw-menu-quit');
        await page.click('.aw-start-new');
        await page.getByRole('button', { name: 'Cancel' }).click();
        expect(await g('g => g.save.read().player')).toBe(player);
        expect(await g('g => g.run.state().saved')).toBe('mill-1');
        await page.click('.aw-start-new');
        await page.getByRole('dialog').getByRole('button', { name: 'Start over' }).click();
        await expectFerry(page);
        expect(await g('g => g.save.read().player')).not.toBe(player);
        expect(await g('g => g.run.state().done')).toEqual(['pick']);
        // Starting over from the end resets the run before the old screen leaves.
        // Its previous completion must never carry into the new player's save.
        await g("g => g.run.jump('mill-1')");
        await g('g => g.run.finish()');
        await page.locator('.aw-ending').waitFor();
        await g('g => g.save.settled()');
        expect(await g('async g => (await g.save.stored()).ended')).toBe(true);
        await page.locator('.aw-ending').getByText('Start over').click();
        await page.getByRole('dialog').getByRole('button', { name: 'Start over' }).click();
        await expectFerry(page);
        await g('g => g.save.settled()');
        expect(await g('async g => g.save.stored()')).toMatchObject({
            look: 'look-1', ended: false, docked: false, sections: { run: { current: 'ferry', done: ['pick'] } }
        });
        expect(await g("async g => (await g.save.stored()).sections['mill-1']")).toBeUndefined();
        expect(await g('g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.missing, ...site.outside]).toEqual([]);
    });

    it('keeps the save notice with Try again across an unrelated write after a failed story save, and lets Try again and card retry move on without reloading', async () => {
        const init = `(() => {
            window.__failPuts = 0;
            const put = IDBObjectStore.prototype.put;
            IDBObjectStore.prototype.put = function (...a) {
                if (window.__failPuts > 0) { window.__failPuts--; this.transaction.abort(); return undefined; }
                return put.apply(this, a);
            };
        })();`;
        const page = await site.open('?standins=1&speed=8', { init });
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
        let reloads = 0;
        page.on('load', () => { reloads++; });

        // 1. Failed ferry handoff -> notice shows Try again, survives unrelated write, Try again advances without reload.
        await page.click('.aw-start-go');
        await expectFerry(page);
        await g('(g) => g.save.settled()');
        await page.evaluate('window.__failPuts = 1');
        if (await g('g => !!g.ferry')) await g('g => g.run.finish()');
        else await page.click('.aw-standin[data-part="ferry"] .aw-standin-next');
        await page.waitForSelector('.aw-save-notice', { state: 'visible', timeout: 10_000 });
        expect(await page.isVisible('.aw-save-notice-again')).toBe(true);
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('ferry');

        // An unrelated section write must NOT clear the notice or advance the story.
        await g('(g) => g.save.write({ sections: { practice: { n: 1 } } })');
        expect(await page.isVisible('.aw-save-notice')).toBe(true);
        expect(await page.isVisible('.aw-save-notice-again')).toBe(true);
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('ferry');

        // Clicking Try again moves once to way-in without reloading the page and hides the notice.
        await page.click('.aw-save-notice-again');
        await page.waitForFunction(
            () => (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state().current === 'way-in',
            undefined,
            { timeout: 15_000 }
        );
        expect(reloads).toBe(0);
        expect(await page.isVisible('.aw-save-notice')).toBe(false);
        expect(await g('(g) => g.save.health().state')).toBe('ok');

        // 2. Failed save on a screen card (card-next-day) -> stays on card, notice offers Try again and survives
        //    an unrelated write, then the card finishes again on the game clock and moves to mill-2.
        await g('(g) => g.pause()');
        await g("(g) => g.run.jump('card-next-day')");
        await page.waitForSelector('.aw-story-card[data-part="card-next-day"]', { state: 'visible', timeout: 15_000 });
        await g('(g) => g.save.settled()');
        await page.evaluate('window.__failPuts = 999');
        await g('(g) => g.resume()');
        await page.waitForSelector('.aw-save-notice', { state: 'visible', timeout: 15_000 });
        expect(await page.isVisible('.aw-save-notice-again')).toBe(true);
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('card-next-day');

        // Hold the clock while verifying that an unrelated section write does not clear the card's notice.
        await g('(g) => g.pause()');
        await page.evaluate('window.__failPuts = 0');
        await g('(g) => g.save.write({ sections: { practice: { n: 2 } } })');
        expect(await page.isVisible('.aw-save-notice')).toBe(true);
        expect(await page.isVisible('.aw-save-notice-again')).toBe(true);
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('card-next-day');

        // Resume the game clock so the card's own retry fires and moves on to mill-2.
        await g('(g) => g.resume()');
        await page.waitForFunction(
            () => (window as unknown as { __game: { run: { state(): RunState } } }).__game.run.state().current === 'mill-2',
            undefined,
            { timeout: 20_000 }
        );
        expect(reloads).toBe(0);
        expect(await page.isVisible('.aw-save-notice')).toBe(false);
        expect(await g('(g) => g.save.health().state')).toBe('ok');
        await page.close();
    }, 120_000);
});
