/**
 * Copy A in the browser (the copy-A lane): the built page with Rafi's roost as the first place. In Chromium a player
 * bot (tools/game/copy-a/bot.js, the same one the films use) plays the whole lesson through the game's own input,
 * from the dawn count to Rafi's thanks, with no errors and nothing asked of any other site; the save keeps the
 * lesson across a reopened page (a follower goes back where it was found, the board keeps its tally); WebKit draws
 * the roost on WebGPU and starts the lesson.
 */
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

const BOT = readFileSync(new URL('../../tools/game/copy-a/bot.js', import.meta.url), 'utf8');

async function intoRoost(page: Page): Promise<void> {
    await game(page, '(g) => g.start.press()');
    await game(page, '(g) => g.start.press()').catch(() => undefined);
    await page.waitForFunction(() => (window as unknown as { __game: { place(): string } }).__game.place() === 'roost', undefined, { timeout: 60_000 });
}
const phase = (page: Page): Promise<string> => game<string>(page, '(g) => g.roost.state().snapshot.phase');

describe('Copy A in Chromium', () => {
    let site: BuiltPage;
    beforeAll(async () => { site = await builtPage({ browser: 'chromium' }); }, 150_000);
    afterAll(async () => { await site?.close(); });

    it('plays the whole lesson through, from the dawn count to Rafi\'s thanks, on WebGPU with no errors', async () => {
        const page = await site.open('?save=memory&first=roost&speed=4');
        const device = await game<{ isWebGPU: boolean }>(page, '(g) => g.device()');
        expect(device.isWebGPU).toBe(true);
        await intoRoost(page);
        await page.addScriptTag({ content: BOT });
        const r = await page.evaluate(() => (window as unknown as { __copyABot(o: unknown): Promise<{ record: { facts: Record<string, unknown> } }> }).__copyABot({ teleport: true }));
        expect(await phase(page)).toBe('done');
        const facts = r.record.facts as { dawn: { told: number }; check: { first: number; first_result: string }; trips: unknown[] };
        expect(facts.dawn.told).toBe(3);
        expect(facts.trips.length).toBe(3);
        expect(facts.check.first_result).toBe('exact');
        expect(await game(page, '(g) => g.errors')).toEqual([]);
        expect(site.outside).toEqual([]);
        await page.close();
    }, 600_000);

    it('keeps the lesson in the save: after the page opens again the board keeps its tally and a follower is back where it was found', async () => {
        const page = await site.open('?first=roost&speed=4');
        await intoRoost(page);
        await page.addScriptTag({ content: BOT });
        // the dawn count and the told 3, then a grass Gearling found and following
        await game(page, `(g) => { g.roost.place(0.2, 0, 2.4, 180); return true; }`);
        await page.waitForFunction(() => (window as unknown as { __game: { roost: { state(): { snapshot: { phase: string } } } } }).__game.roost.state().snapshot.phase === 'dawn-count', undefined, { timeout: 60_000 });
        for (const id of ['gearling.01', 'gearling.02', 'gearling.03']) {
            await page.waitForFunction((t) => (window as unknown as { __game: { roost: { touchables(): Array<{ id: string }> } } }).__game.roost.touchables().some((x) => x.id === t), id, { timeout: 60_000 });
            await game(page, `(g) => g.roost.press('${id}')`);
        }
        for (const id of ['bell.3', 'bell.3', 'bar']) {
            await page.waitForFunction((t) => (window as unknown as { __game: { roost: { touchables(): Array<{ id: string }> } } }).__game.roost.touchables().some((x) => x.id === t), id, { timeout: 60_000 });
            await game(page, `(g) => g.roost.press('${id}')`);
        }
        await page.waitForFunction(() => (window as unknown as { __game: { roost: { state(): { snapshot: { phase: string } } } } }).__game.roost.state().snapshot.phase === 'finding', undefined, { timeout: 120_000 });
        await game(page, `(g) => { const q = g.roost.gearling('gearling.08').pos; g.roost.place(q[0], 0, q[2] + 0.8, 180); return true; }`);
        await page.waitForFunction(() => (window as unknown as { __game: { roost: { state(): { snapshot: { following: string[] } } } } }).__game.roost.state().snapshot.following.includes('gearling.08'), undefined, { timeout: 30_000 });
        const before = await game<{ board: { marks: number } }>(page, '(g) => g.roost.state().snapshot');
        expect(before.board.marks).toBe(3);
        // the page opens again on the same save
        await page.close();
        const again = await site.open('?first=roost&speed=4');
        await intoRoost(again);
        await again.waitForFunction(() => (window as unknown as { __game: { roost: { state(): unknown } } }).__game.roost.state() !== null, undefined, { timeout: 30_000 });
        const after = await game<{ phase: string; board: { marks: number }; following: string[]; gearlings: Array<{ id: string; where: string }> }>(again, '(g) => g.roost.state().snapshot');
        expect(after.phase).toBe('finding');
        expect(after.board.marks).toBe(3);
        expect(after.following).toEqual([]);
        expect(after.gearlings.find((x) => x.id === 'gearling.08')?.where).toBe('lost');
        expect(await game(again, '(g) => g.errors')).toEqual([]);
        await again.close();
    }, 300_000);
});

describe('Copy A in WebKit', () => {
    let site: BuiltPage;
    beforeAll(async () => { site = await builtPage({ browser: 'webkit' }); }, 150_000);
    afterAll(async () => { await site?.close(); });

    it('draws the roost on WebGPU and starts the lesson', async () => {
        const page = await site.open('?save=memory&first=roost&speed=4');
        const device = await game<{ isWebGPU: boolean }>(page, '(g) => g.device()');
        expect(device.isWebGPU).toBe(true);
        await intoRoost(page);
        await game(page, `(g) => { g.roost.place(0.2, 0, 2.4, 180); return true; }`);
        await page.waitForFunction(() => (window as unknown as { __game: { roost: { state(): { snapshot: { phase: string } } } } }).__game.roost.state().snapshot.phase === 'dawn-count', undefined, { timeout: 60_000 });
        expect(await game(page, '(g) => g.errors')).toEqual([]);
        expect(site.outside).toEqual([]);
        await page.close();
    }, 300_000);
});
