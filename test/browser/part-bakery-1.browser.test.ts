/**
 * Browser proof for Part 5 (bakery-1 — Plum's bakery) in headless Chromium:
 * 1. Fresh play from `?fresh=1&part=bakery-1` on WebGPU: shop approach, Plum 5.04 + waiting buns,
 *    cold oven interior visit, uphill walk, Mara 3.13 + sail pin, grounded hand-off to `mill-1`.
 * 2. Live hunt encounters during Haven walk (`partActive = false`): 5.01, 5.02, strict roof priority
 *    5.03 ahead of 5.02, and roof-height guard so climbing the roof never triggers ground speech.
 * 3. Mid-part save and real browser reload resume (persistent IndexedDB) without replaying 5.04.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { BAKERY_LINE_BY_ID, BAKERY_SPOTS } from '../../src/parts/bakery-1/index.ts';
import { screenPlayer } from '../../tools/morning/screen-player.mjs';
import { builtPage, game, type BuiltPage } from './built-page.ts';

interface BakeryHookState {
    readonly partActive: boolean;
    readonly stage: string;
    readonly heard: readonly string[];
    readonly ovenSeen: boolean;
    readonly sailPinned: boolean;
    readonly lastSafe: { readonly position: readonly [number, number, number]; readonly facing: number } | null;
    readonly speaking: string | null;
    readonly hunt: { readonly followers: number; readonly roofCleared: boolean; readonly allHome: boolean };
    readonly props: {
        readonly mounted: boolean;
        readonly plumAt: readonly [number, number, number];
        readonly bunsOutside: number;
        readonly bunsInside: number;
        readonly darkThreadSegments: number;
        readonly maraOnScaffold: boolean;
        readonly sailPinProgress: number;
    } | null;
}

let site: BuiltPage;

beforeEach(async () => {
    site = await builtPage({
        browser: 'chromium',
        touch: true,
        viewport: { width: 1280, height: 720 }
    });
}, 150_000);

afterEach(async () => {
    await site?.close();
});

async function waitReady(page: Page): Promise<void> {
    await page.waitForFunction(
        () => (window as unknown as { __game?: { ready?: boolean } }).__game?.ready === true,
        undefined,
        { timeout: 120_000 }
    );
}

async function advance(page: Page, ms: number): Promise<void> {
    const stepSize = 200;
    let remaining = ms;
    while (remaining > 0) {
        const dt = Math.min(stepSize, remaining);
        await page.evaluate(async (n) => {
            const g = (window as unknown as { __game: { advance(ms: number): void; waitFrames(n: number): Promise<void> } }).__game;
            g.advance(n);
            await g.waitFrames(1);
        }, dt);
        remaining -= dt;
    }
}

describe("Part 5 (bakery-1 — Plum's bakery) in Chromium", () => {
    it('plays ?fresh=1&part=bakery-1 end-to-end on WebGPU with Plum 5.04, cold oven, Mara 3.13, and mill-1 handoff', async () => {
        const page = await site.open('?fresh=1&part=bakery-1&still=1&seed=41');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);

        const device = await g<{ isWebGPU: boolean }>('(g) => g.device()');
        expect(device.isWebGPU).toBe(true);
        expect(await g('(g) => g.place()')).toBe('part.island');
        expect(await g<string | null>('(g) => g.run.state().current')).toBe('bakery-1');

        await page.locator('.aw-small-map').waitFor({ timeout: 30_000 });
        await g('(g) => g.waitFrames(3)');

        const initial = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(initial.partActive).toBe(true);
        expect(initial.stage).toBe('approach');
        expect(initial.heard).toEqual([]);
        expect(initial.props).toMatchObject({
            mounted: true,
            bunsOutside: 6,
            bunsInside: 6,
            darkThreadSegments: 28,
            maraOnScaffold: true,
            sailPinProgress: 0
        });
        expect(await g<string | null>('(g) => g.morning.read().nextPlace?.id ?? null')).toBe('bakery-1');

        const bot = screenPlayer(page, (ms: number) => advance(page, ms));

        // 1. Walk from approach through the bakery yard gate to Plum's bread window -> triggers 5.04
        await bot.walk(BAKERY_SPOTS.yardGate.pos[0], BAKERY_SPOTS.yardGate.pos[2]);
        await bot.walk(BAKERY_SPOTS.shopFront.pos[0], BAKERY_SPOTS.shopFront.pos[2]);
        await advance(page, 400);

        const afterPlum = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(afterPlum.stage).toBe('plum-greeted');
        expect(afterPlum.heard).toContain('plum.after.01');
        expect(await g<string | null>('(g) => g.morning.read().nextPlace?.id ?? null')).toBe('mill-1');

        await page.locator('.aw-caption').waitFor({ state: 'visible', timeout: 10_000 });
        const plumCaption = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
        expect(plumCaption).toContain('Plum');
        expect(plumCaption).toContain("I heard the bell!");

        // Let 5.04 finish cleanly on the game clock
        await advance(page, 13_000);
        expect((await g<BakeryHookState>('(g) => g.bakery1.state()')).speaking).toBeNull();

        // 2. Walk inside Plum's open bakery door to inspect the cold stone oven and waiting buns
        await bot.walk(BAKERY_SPOTS.doorOut.pos[0], BAKERY_SPOTS.doorOut.pos[2]);
        await bot.walk(BAKERY_SPOTS.inside.pos[0], BAKERY_SPOTS.inside.pos[2]);
        await bot.walk(BAKERY_SPOTS.ovenFront.pos[0], BAKERY_SPOTS.ovenFront.pos[2]);
        await advance(page, 400);

        const atOven = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(atOven.ovenSeen).toBe(true);
        expect(atOven.heard).toEqual(['plum.after.01']);

        // 3. Walk back out through the open door and yard gate, then uphill along the village + hill trail
        await bot.walk(BAKERY_SPOTS.inside.pos[0], BAKERY_SPOTS.inside.pos[2]);
        await bot.walk(BAKERY_SPOTS.doorOut.pos[0], BAKERY_SPOTS.doorOut.pos[2]);
        await bot.walk(BAKERY_SPOTS.yardGate.pos[0], BAKERY_SPOTS.yardGate.pos[2]);

        const uphillPath: ReadonlyArray<readonly [number, number]> = [
            [-14.2, 0.3],
            [-14.2, -5.8],
            [-22.0, -8.5],
            [-28.0, -11.5],
            [-34.4, -14.2],
            [-56.0, -14.2],
            [-66.8, -22.2],
            [-69.7, -24.6],
            [-72.0, -29.0],
            [-75.0, -32.7],
            [-82.8, -37.4]
        ];
        for (const [wx, wz] of uphillPath) {
            await bot.walk(wx, wz);
            // If Mara's 3.13 caption just opened at the bottom of the 1280x720 touch viewport,
            // let her line finish before screenPlayer's touchPad probes y = 0.80 * innerHeight.
            const st = await g<BakeryHookState>('(g) => g.bakery1.state()');
            if (st.speaking === 'mara.after.01') {
                await page.locator('.aw-caption').waitFor({ state: 'visible', timeout: 10_000 });
                const maraCaption = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
                expect(maraCaption).toContain('Mara');
                expect(maraCaption).toContain('All ten Gearlings are back home!');
                await advance(page, 13_000);
            }
        }
        await advance(page, 400);

        // Mara spots the child climbing the hill, calls 3.13, and pins the sail
        const afterMara = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(afterMara.stage).toBe('mara-called');
        expect(afterMara.sailPinned).toBe(true);
        expect(afterMara.heard).toContain('mara.after.01');
        expect((afterMara.props?.sailPinProgress ?? 0)).toBeGreaterThan(0);

        if (afterMara.speaking === 'mara.after.01') {
            await page.locator('.aw-caption').waitFor({ state: 'visible', timeout: 10_000 });
            const maraCaption = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
            expect(maraCaption).toContain('Mara');
            expect(maraCaption).toContain('All ten Gearlings are back home!');
            await advance(page, 13_000);
        }

        // Continue around the hilltop to the crest outside the 4 m handoff zone, then step smoothly into mill.scaffold-foot.
        for (const [wx, wz] of [[-88.5, -40.7], [-93.0, -42.5]] as const) {
            await bot.walk(wx, wz);
        }
        // Final approach into mill.scaffold-foot (radius 4.0 m) hands off automatically to mill-1 mid-walk.
        await page.keyboard.down('KeyW');
        try {
            for (let i = 0; i < 60; i++) {
                const cur = await g<string | null>('(g) => g.run.state().current');
                if (cur === 'mill-1') break;
                const move = await g<{ pos: number[]; facing: number } | null>('(g) => { const r = g.morning.read(); return r ? { pos: r.movement.child.position, facing: r.movement.child.facing } : null; }');
                if (!move) break;
                const want = Math.atan2(BAKERY_SPOTS.millScaffoldFoot.pos[0] - move.pos[0], BAKERY_SPOTS.millScaffoldFoot.pos[2] - move.pos[2]) * 180 / Math.PI;
                const err = ((want - move.facing + 540) % 360) - 180;
                if (err > 12) { await page.keyboard.down('KeyA'); await page.keyboard.up('KeyD'); }
                else if (err < -12) { await page.keyboard.down('KeyD'); await page.keyboard.up('KeyA'); }
                else { await page.keyboard.up('KeyA'); await page.keyboard.up('KeyD'); }
                await advance(page, 160);
            }
        } finally {
            await page.keyboard.up('KeyW');
            await page.keyboard.up('KeyA');
            await page.keyboard.up('KeyD');
        }
        await advance(page, 600);

        await page.waitForFunction(
            () => (window as unknown as { __game: { run: { state(): { current: string | null } }; place(): string } }).__game.run.state().current === 'mill-1'
                && (window as unknown as { __game: { place(): string } }).__game.place() === 'mill-morning',
            undefined,
            { timeout: 60_000 }
        );

        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
        expect(await g('(g) => g.errors')).toEqual([]);
        await page.close();
    }, 240_000);

    it('enforces hunt lines 5.01, 5.02, strict roof priority 5.03 over 5.02, and roof-height guard', async () => {
        const page = await site.open('?fresh=1&part=town&still=1&seed=41');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);

        expect(await g('(g) => g.place()')).toBe('part.island');
        expect((await g<BakeryHookState>('(g) => g.bakery1.state()')).partActive).toBe(false);

        // Approach Plum alone before any finds -> 5.01
        await g('(g) => { g.bakery1.resetHunt(); g.morning.place([-18.2, 0.03, 3.95], -90); g.advance(200); }');
        await advance(page, 400);
        let st = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(st.heard).toEqual(['plum.alone.01']);
        const cap501 = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
        expect(cap501).toContain("My oven's stone cold!");
        await advance(page, 13_000);

        // Leave yard, gain 1 follower from pier (roof not cleared), return -> 5.02
        await g('(g) => { g.morning.place([-12.4, 0.03, 2.2], 90); g.advance(200); g.bakery1.setHunt({ followers: 1, roofCleared: false, allHome: false }); }');
        await g('(g) => { g.morning.place([-18.2, 0.03, 3.95], -90); g.advance(200); }');
        await advance(page, 400);
        st = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(st.heard).toEqual(['plum.alone.01', 'plum.followers.01']);
        const cap502 = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
        expect(cap502).toContain("Look who's following you!");
        await advance(page, 11_000);

        // Reset hunt to verify strict roof priority (5.03 beats 5.02) AND roof-height guard
        await g('(g) => { g.bakery1.resetHunt(); g.morning.place([-21.25, 3.611, -2.6], -90); g.bakery1.setHunt({ followers: 2, roofCleared: true, allHome: false }); g.advance(250); }');
        await advance(page, 400);
        st = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(st.heard).toEqual([]); // Must NOT trigger ground speech while on roof!

        // Descend back to shop front -> 5.03 strictly wins over 5.02
        await g('(g) => { g.morning.place([-18.2, 0.03, 3.95], -90); g.advance(200); }');
        await advance(page, 400);
        st = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(st.heard).toEqual(['plum.roof.01']);
        const cap503 = (await page.locator('.aw-caption').innerText()).replace(/\s+/g, ' ').trim();
        expect(cap503).toContain(BAKERY_LINE_BY_ID['plum.roof.01'].text.slice(0, 28));

        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
        expect(await g('(g) => g.errors')).toEqual([]);
        await page.close();
    }, 150_000);

    it('saves mid-part progress and resumes cleanly on browser reload without replaying 5.04', async () => {
        // Open root URL (persistent IndexedDB, no ?fresh=1 and no ?part=) so browser reload takes the real resume path.
        const page = await site.open('?still=1&seed=41');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);

        await g("(g) => g.run.jump('bakery-1')");
        await page.waitForFunction(
            () => (window as unknown as { __game: { place(): string; run: { state(): { current: string | null } } } }).__game.place() === 'part.island'
                && (window as unknown as { __game: { run: { state(): { current: string | null } } } }).__game.run.state().current === 'bakery-1',
            undefined,
            { timeout: 60_000 }
        );
        await advance(page, 300);

        // Hear Plum 5.04, finish line, then move halfway uphill on verified ground and wait for IndexedDB save
        await g('(g) => { g.morning.place([-18.2, 0.03, 3.95], -90); g.advance(200); }');
        await advance(page, 13_000);
        await g('(g) => { const y = g.morning.ground(-56.0, -14.2)?.y ?? 0.4; g.morning.place([-56.0, y, -14.2], -125); g.advance(300); }');
        await advance(page, 400);
        await g('(g) => g.save.settled()');

        const beforeReload = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(beforeReload.stage).toBe('uphill');
        expect(beforeReload.heard).toContain('plum.after.01');
        expect(beforeReload.lastSafe).not.toBeNull();

        // Real browser reload mid-part
        await page.reload({ waitUntil: 'load' });
        await waitReady(page);
        await advance(page, 500);

        expect(await g<string | null>('(g) => g.run.state().current')).toBe('bakery-1');
        expect(await g<boolean>('(g) => g.run.state().resumed')).toBe(true);
        expect(await g('(g) => g.place()')).toBe('part.island');

        const afterReload = await g<BakeryHookState>('(g) => g.bakery1.state()');
        expect(afterReload.stage).toBe('uphill');
        expect(afterReload.heard).toContain('plum.after.01');
        expect(afterReload.speaking).toBeNull(); // 5.04 must NOT replay
        expect(await g<string | null>('(g) => g.morning.read().nextPlace?.id ?? null')).toBe('mill-1');

        const resumedPos = await g<number[]>('(g) => g.morning.read().position');
        expect(Math.hypot(resumedPos[0]! - -56.0, resumedPos[2]! - -14.2)).toBeLessThan(6.0);

        // Continue uphill -> Mara calls 3.13 -> finish at mill.scaffold-foot -> mill-1 opens
        await g('(g) => { const y = g.morning.ground(-75.0, -32.7)?.y ?? 4.9; g.morning.place([-75.0, y, -32.7], -128); g.advance(250); }');
        await advance(page, 13_000);
        expect((await g<BakeryHookState>('(g) => g.bakery1.state()')).heard).toContain('mara.after.01');

        await g('(g) => { const y = g.morning.ground(-95.2, -48.0)?.y ?? 11.9422; g.morning.place([-95.2, y, -48.0], 90); g.advance(300); }');
        await advance(page, 600);
        await page.waitForFunction(
            () => (window as unknown as { __game: { run: { state(): { current: string | null } }; place(): string } }).__game.run.state().current === 'mill-1'
                && (window as unknown as { __game: { place(): string } }).__game.place() === 'mill-morning',
            undefined,
            { timeout: 60_000 }
        );

        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
        expect(await g('(g) => g.errors')).toEqual([]);
        await page.close();
    }, 180_000);
});
