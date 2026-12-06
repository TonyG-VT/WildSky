/**
 * The engine's own time in Chromium (the outside review, 2026-12-06): with ?still=1 the engine is handed no time
 * until a check steps the game clock, then exactly that step, so two pictures at one game time show one pose;
 * in play, the time handed to the engine adds up to the game clock's, a manual advance included. Read through
 * PlayCanvas's own inspector hook: the time each engine update was handed (the app's 'update' event).
 */
import type { Page } from 'playwright';
import { afterEach, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage | null = null;
afterEach(async () => {
    await site?.close();
    site = null;
});

const INIT = `globalThis[Symbol.for('playcanvas.inspector')] = { register(app) { window.__dts = []; app.on('update', (dt) => window.__dts.push(dt)); } };`;
const ready = (page: Page): Promise<unknown> => page.waitForFunction(() => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true, undefined, { timeout: 120_000 });

describe('the engine on the game clock', () => {
    it('with ?still=1 the engine gets no time until the check steps the clock, then exactly that step', async () => {
        site = await builtPage({ browser: 'chromium' });
        const page = await site.open('?still=1&save=memory', { init: INIT });
        await ready(page);
        const idle = await page.evaluate(`(async () => { window.__dts.length = 0; await window.__game.waitFrames(6); return window.__dts.slice(); })()`) as number[];
        expect(idle.length).toBeGreaterThanOrEqual(6);
        expect(idle.every((dt) => dt === 0)).toBe(true);
        const stepped = await page.evaluate(`(async () => { window.__dts.length = 0; const t0 = window.__game.now(); window.__game.advance(500);
            await window.__game.waitFrames(4); return { dts: window.__dts.slice(), moved: window.__game.now() - t0 }; })()`) as { dts: number[]; moved: number };
        expect(stepped.moved).toBe(500);
        expect(stepped.dts.filter((dt) => dt > 0)).toHaveLength(1);
        expect(stepped.dts.reduce((a, b) => a + b, 0)).toBeCloseTo(0.5, 9);
        expect(await game(page, '(g) => g.errors')).toEqual([]);
    });

    it('in play, the time handed to the engine adds up to the game clock\'s, a manual advance included', async () => {
        site = await builtPage({ browser: 'chromium' });
        const page = await site.open('?save=memory', { init: INIT });
        await ready(page);
        const run = await page.evaluate(`(async () => {
            const g = window.__game;
            await g.waitFrames(1);
            window.__dts.length = 0;
            const t0 = g.now();
            await g.waitFrames(20);
            g.advance(1000);
            await g.waitFrames(5);
            return { engine: window.__dts.reduce((a, b) => a + b, 0), clock: (g.now() - t0) / 1000, biggest: Math.max(...window.__dts) };
        })()`) as { engine: number; clock: number; biggest: number };
        expect(run.clock).toBeGreaterThan(1);
        expect(run.engine).toBeCloseTo(run.clock, 6);
        expect(run.biggest).toBeGreaterThanOrEqual(1);
    });
});
