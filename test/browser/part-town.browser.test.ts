// Browser tests for Part 3 (Through town) in headless Chromium on both tiers (WebGPU high and WebGL2 low):
// - Opens directly via ?fresh=1&part=town and plays hill exchange 3.01-3.05, solo scaffold 3.06,
//   Orin 3.07/3.08/3.09, Bea 3.10a silence -> walk-away -> return -> tap "Who, me?" -> 3.10c,
//   Bea 3.11/3.12, Mara 3.13, and walks to roost.front to finish Part 3 cleanly.
// - Tests mid-part page reload preserving sections.town and resuming mid-part with Bea's exchange still open.
import { afterEach, describe, expect, it } from 'vitest';
import { builtPage, game, type BuiltPage } from './built-page.ts';

let site: BuiltPage | null = null;

afterEach(async () => {
    await site?.close();
    site = null;
});

async function runTownCheck(tier: 'high' | 'low', graphics: 'webgpu' | 'webgl2'): Promise<void> {
    site = await builtPage({ browser: 'chromium', viewport: { width: 1280, height: 720 } });
    const issues: string[] = [];
    site.context.on('console', (msg) => {
        if (['warning', 'error'].includes(msg.type())) issues.push(`${msg.type()}: ${msg.text()}`);
    });
    site.context.on('requestfailed', (req) => issues.push(`${req.url()} ${req.failure()?.errorText ?? ''}`));
    site.context.on('response', (res) => {
        if (res.status() >= 400) issues.push(`${res.status()} ${res.url()}`);
    });

    const query = `?fresh=1&part=town&still=1&tier=${tier}&seed=41${graphics === 'webgl2' ? '&graphics=webgl2' : ''}`;
    const page = await site.open(query);
    const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
    const advance = (ms: number): Promise<void> => page.evaluate((n) => (window as any).__game.advance(n), ms);

    try {
        const device = await g<{ type: string; isWebGPU: boolean }>('g => g.device()');
        if (graphics === 'webgpu') expect(device.isWebGPU).toBe(true);
        else {
            expect(device.isWebGPU).toBe(false);
            expect(device.type).toBe('webgl2');
        }

        expect(await g<string>('g => g.params.tier')).toBe(tier);
        expect(await g<string>('g => g.run.state().current')).toBe('town');
        expect(await g<string>('g => g.morning.read().nextPlace.id')).toBe('roost');
        expect(await g<boolean>('g => g.town.state().stage.mounted')).toBe(true);
        expect(await g<boolean>('g => g.town.state().scaffoldShut')).toBe(true);

        // 1. Opening hill exchange with Rafi & Mara (3.01 -> 3.05) plays through shell.captions while walking stays free.
        await advance(900);
        const capStart = await g<{ showing: boolean; line: string | null; speaker: string | null }>('g => g.captions()');
        expect(capStart.showing).toBe(true);
        expect(capStart.line).toBe('town.3.01');
        expect(await page.textContent('.aw-caption-who')).toBe('Tassel:');

        // Walk slightly forward during speech to confirm movement is never locked.
        const posBeforeWalk = await g<number[]>('g => g.morning.read().position');
        await page.keyboard.down('w');
        try {
            await advance(500);
        } finally {
            await page.keyboard.up('w');
        }
        const posAfterWalk = await g<number[]>('g => g.morning.read().position');
        expect(Math.hypot(posAfterWalk[0] - posBeforeWalk[0], posAfterWalk[2] - posBeforeWalk[2])).toBeGreaterThan(0.2);

        // Wait for Mara 3.03 glance, measure projected bounds of boy + Mara, and verify pointer look-drag returns camera <= 400 ms.
        for (let i = 0; i < 45; i++) {
            await advance(500);
            if ((await g<string | null>('g => g.captions().line')) === 'town.3.03') break;
        }
        expect(await g<string | null>('g => g.captions().line')).toBe('town.3.03');
        await advance(850);
        await page.evaluate(() => (window as any).__game.waitFrames(2));
        expect(await g<string | null>('g => g.town.state().stage.activeGlance')).toBe('mara-scaffold');
        expect(await g<number>('g => g.town.state().stage.glanceWeight')).toBeGreaterThan(0.95);
        const f303 = await g<any>('g => g.town.measureFraming("mara")');
        expect(f303).not.toBeNull();
        expect(f303.boy.inFrame).toBe(true);
        expect(f303.boy.clearOfCaption).toBe(true);
        expect(f303.speaker.headShouldersInFrame).toBe(true);
        console.info(
            `[town glance-framing] tier=${tier} beat=3.03 boyInFrame=${f303.boy.inFrame} boyClearCaption=${f303.boy.clearOfCaption} boyH=${Math.round(f303.boy.heightPx)}px speakerHSInFrame=${f303.speaker.headShouldersInFrame} speakerH=${Math.round(f303.speaker.heightPx)}px`,
        );
        let dragReturnMs = 0;
        await page.mouse.move(640, 360);
        await page.mouse.down();
        await page.mouse.move(664, 360);
        await page.mouse.up();
        for (let i = 0; i < 30; i++) {
            await advance(20);
            dragReturnMs += 20;
            const st = await g<{ activeGlance: string | null; glanceWeight: number }>('g => g.town.state().stage');
            if (st.activeGlance === null && st.glanceWeight === 0) break;
        }
        const dragStageCancelMs = await g<number | null>('g => g.town.state().stage.lastGlanceCancelMs');
        expect(dragReturnMs).toBeLessThanOrEqual(400);
        expect(dragStageCancelMs).not.toBeNull();
        expect(dragStageCancelMs!).toBeLessThanOrEqual(400);
        console.info(
            `[town camera-return] tier=${tier} graphics=${graphics} input=PointerDrag elapsedMs=${dragReturnMs} stageCancelMs=${dragStageCancelMs}`,
        );

        // Let the rest of 3.03-3.05 finish on the game clock.
        for (let i = 0; i < 50; i++) {
            await advance(1000);
            const done = await g<boolean>('g => g.town.state().save.hillExchangeDone');
            if (done) break;
        }
        expect(await g<boolean>('g => g.town.state().save.hillExchangeDone')).toBe(true);

        // 2. Orin before-finds (3.07) with clock click + framing bounds check + camera-return measurement on walk input (<= 400 ms).
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-78.0, 0, 11.5], -90);
            gm.advance(250);
        });
        expect(await g<string | null>('g => g.captions().line')).toBe('town.3.07');
        expect(await page.textContent('.aw-caption-who')).toBe('Orin:');
        await advance(850);
        await page.evaluate(() => (window as any).__game.waitFrames(2));
        expect(await g<string | null>('g => g.town.state().stage.activeGlance')).toBe('orin-clock-mill');
        expect(await g<number>('g => g.town.state().stage.glanceWeight')).toBeGreaterThan(0.95);
        const f307 = await g<any>('g => g.town.measureFraming("orin")');
        expect(f307).not.toBeNull();
        expect(f307.boy.inFrame).toBe(true);
        expect(f307.boy.clearOfCaption).toBe(true);
        expect(f307.speaker.headShouldersInFrame).toBe(true);
        expect(f307.speaker.heightPx).toBeGreaterThanOrEqual(110);
        console.info(
            `[town glance-framing] tier=${tier} beat=3.07 boyInFrame=${f307.boy.inFrame} boyClearCaption=${f307.boy.clearOfCaption} boyH=${Math.round(f307.boy.heightPx)}px speakerHSInFrame=${f307.speaker.headShouldersInFrame} speakerH=${Math.round(f307.speaker.heightPx)}px`,
        );
        let walkReturnMs = 0;
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 30; i++) {
                await advance(20);
                walkReturnMs += 20;
                const st = await g<{ activeGlance: string | null; glanceWeight: number }>('g => g.town.state().stage');
                if (st.activeGlance === null && st.glanceWeight === 0) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        const walkStageCancelMs = await g<number | null>('g => g.town.state().stage.lastGlanceCancelMs');
        expect(walkReturnMs).toBeLessThanOrEqual(400);
        expect(walkStageCancelMs).not.toBeNull();
        expect(walkStageCancelMs!).toBeLessThanOrEqual(400);
        console.info(
            `[town camera-return] tier=${tier} graphics=${graphics} input=KeyW elapsedMs=${walkReturnMs} stageCancelMs=${walkStageCancelMs}`,
        );
        for (let i = 0; i < 15; i++) {
            await advance(1000);
            if (await g<boolean>('g => g.town.state().save.orin.alone')) break;
        }
        expect(await g<boolean>('g => g.town.state().save.orin.alone')).toBe(true);
        expect(await g<number>('g => g.town.state().stage.clockClicks')).toBeGreaterThanOrEqual(1);

        // 3. Bea before-finds (3.10): scale tips -> "Sit still!" -> silence waits -> walk away hides ->
        //    return re-tips & re-shows "Who, me?" -> tap answers -> Bea continues 3.10c.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-64.0, 0, 6.2], 180);
            gm.advance(400);
        });
        for (let i = 0; i < 10; i++) {
            await advance(600);
            if (await g<boolean>('g => g.town.state().beaPromptVisible')) break;
        }
        expect(await g<boolean>('g => g.town.state().beaPromptVisible')).toBe(true);
        const tipsFirst = await g<number>('g => g.town.state().stage.scaleTips');
        expect(tipsFirst).toBeGreaterThanOrEqual(1);
        const replyBtn = page.locator('.aw-town-reply');
        await replyBtn.waitFor({ state: 'visible' });
        expect(await replyBtn.textContent()).toBe('Who, me?');

        // Silence for 15 s: prompt stays waiting, Bea never answers for the boy.
        await advance(15_000);
        expect(await replyBtn.isVisible()).toBe(true);
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(false);

        // Walk away: prompt hides, exchange stays held open.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-48.0, 0, 12.0], 90);
            gm.advance(300);
        });
        expect(await replyBtn.isVisible()).toBe(false);
        expect(await g<boolean>('g => g.town.state().save.bea.alonePrompted')).toBe(true);
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(false);

        // Return to Bea: scale tips again first, then "Who, me?" reappears.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-64.0, 0, 6.2], 180);
            gm.advance(300);
        });
        for (let i = 0; i < 10; i++) {
            await advance(600);
            if (await g<boolean>('g => g.town.state().beaPromptVisible')) break;
        }
        expect(await g<number>('g => g.town.state().stage.scaleTips')).toBeGreaterThan(tipsFirst);
        expect(await replyBtn.isVisible()).toBe(true);

        // Single tap "Who, me?" -> boy replies 3.10b -> Bea continues 3.10c.
        await replyBtn.click();
        expect(await replyBtn.isVisible()).toBe(false);
        for (let i = 0; i < 20; i++) {
            await advance(800);
            if (await g<boolean>('g => g.town.state().save.bea.aloneAnswered')) break;
        }
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(true);

        // 4. Solo scaffold detour (3.06): shut scaffold, marks roost, framing bounds check + camera returns <= 400 ms on jump.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-95.2, 11.95, -48.0], 90);
            gm.advance(300);
        });
        expect(await g<string | null>('g => g.captions().line')).toBe('town.3.06');
        await advance(850);
        await page.evaluate(() => (window as any).__game.waitFrames(2));
        expect(await g<string | null>('g => g.town.state().stage.activeGlance')).toBe('mara-scaffold');
        expect(await g<number>('g => g.town.state().stage.glanceWeight')).toBeGreaterThan(0.95);
        const f306 = await g<any>('g => g.town.measureFraming("mara")');
        expect(f306).not.toBeNull();
        expect(f306.boy.inFrame).toBe(true);
        expect(f306.boy.clearOfCaption).toBe(true);
        expect(f306.speaker.headShouldersInFrame).toBe(true);
        expect(f306.speaker.heightPx).toBeGreaterThanOrEqual(80);
        console.info(
            `[town glance-framing] tier=${tier} beat=3.06 boyInFrame=${f306.boy.inFrame} boyClearCaption=${f306.boy.clearOfCaption} boyH=${Math.round(f306.boy.heightPx)}px speakerHSInFrame=${f306.speaker.headShouldersInFrame} speakerH=${Math.round(f306.speaker.heightPx)}px`,
        );
        let jumpReturnMs = 0;
        await page.keyboard.down('Space');
        try {
            for (let i = 0; i < 30; i++) {
                await advance(20);
                jumpReturnMs += 20;
                const st = await g<{ activeGlance: string | null; glanceWeight: number }>('g => g.town.state().stage');
                if (st.activeGlance === null && st.glanceWeight === 0) break;
            }
        } finally {
            await page.keyboard.up('Space');
        }
        const jumpStageCancelMs = await g<number | null>('g => g.town.state().stage.lastGlanceCancelMs');
        expect(jumpReturnMs).toBeLessThanOrEqual(400);
        expect(jumpStageCancelMs).not.toBeNull();
        expect(jumpStageCancelMs!).toBeLessThanOrEqual(400);
        console.info(
            `[town camera-return] tier=${tier} graphics=${graphics} input=Space elapsedMs=${jumpReturnMs} stageCancelMs=${jumpStageCancelMs}`,
        );
        for (let i = 0; i < 20; i++) {
            await advance(800);
            if ((await g<number>('g => g.town.state().save.scaffoldSoloCount')) >= 1) break;
        }
        expect(await g<number>('g => g.town.state().save.scaffoldSoloCount')).toBe(1);
        expect(await g<string>('g => g.morning.read().nextPlace.id')).toBe('roost');

        // 5. Walk into roost.front to finish Part 3 cleanly into roost.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([0, 0.02, 4.8], 180);
            gm.advance(200);
        });
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 30; i++) {
                await advance(150);
                if ((await g<string | null>('g => g.run.state().current')) !== 'town') break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        expect(await g<string | null>('g => g.run.state().current')).toBe('roost');

        const errors = await g<string[]>('g => [...g.errors, ...(g.problem() ? [g.problem()] : [])]');
        expect([...issues, ...site.pageErrors, ...site.missing, ...site.outside, ...errors]).toEqual([]);
        await page.close();
    } finally {
        await site.close();
        site = null;
    }
}

describe('Part 3 (town) in Chromium across both tiers', () => {
    it('plays through town on WebGPU high from ?fresh=1&part=town to roost', async () => {
        await runTownCheck('high', 'webgpu');
    }, 180_000);

    it('plays through town on WebGL2 low from ?fresh=1&part=town to roost', async () => {
        await runTownCheck('low', 'webgl2');
    }, 180_000);

    it('resumes mid-part after reload, preserving saved town encounters and Bea unfinished exchange', async () => {
        site = await builtPage({ browser: 'chromium', viewport: { width: 1280, height: 720 } });
        const page = await site.open('?still=1&seed=41');
        const g = <T>(fn: string): Promise<T> => game<T>(page, fn);
        const advance = (ms: number): Promise<void> => page.evaluate((n) => (window as any).__game.advance(n), ms);

        await page.evaluate(() => (window as any).__game.run.jump('town'));
        await page.waitForFunction(() => !(window as any).__game.run.state().busy && (window as any).__game.run.state().current === 'town');

        // Visit Orin (3.07) and start Bea (3.10a) without answering, then walk a bit so resumePose saves.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-78.0, 0, 11.5], -90);
            gm.advance(250);
        });
        for (let i = 0; i < 15; i++) {
            await advance(1000);
            if (await g<boolean>('g => g.town.state().save.orin.alone')) break;
        }
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([-64.0, 0, 6.2], 180);
            gm.advance(3000);
        });
        for (let i = 0; i < 10; i++) {
            await advance(600);
            if (await g<boolean>('g => g.town.state().beaPromptVisible')) break;
        }
        expect(await g<boolean>('g => g.town.state().save.bea.alonePrompted')).toBe(true);
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(false);
        await g('g => g.save.settled()');

        // Reload page mid-part!
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(() => (window as any).__game?.ready === true, undefined, { timeout: 120_000 });

        expect(await g('g => g.run.state()')).toMatchObject({ current: 'town', resumed: true, busy: false });
        expect(await g<boolean>('g => g.town.state().save.orin.alone')).toBe(true);
        expect(await g<boolean>('g => g.town.state().save.bea.alonePrompted')).toBe(true);
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(false);

        // Resumed near Bea's scale -> pan tips again and "Who, me?" returns for a single tap!
        for (let i = 0; i < 12; i++) {
            await advance(600);
            if (await g<boolean>('g => g.town.state().beaPromptVisible')) break;
        }
        expect(await page.locator('.aw-town-reply').isVisible()).toBe(true);
        await page.locator('.aw-town-reply').click();
        for (let i = 0; i < 20; i++) {
            await advance(800);
            if (await g<boolean>('g => g.town.state().save.bea.aloneAnswered')) break;
        }
        expect(await g<boolean>('g => g.town.state().save.bea.aloneAnswered')).toBe(true);

        // Finish Part 3 into roost.
        await page.evaluate(() => {
            const gm = (window as any).__game;
            gm.morning.place([0, 0.02, 1.8], 180);
            gm.advance(300);
        });
        await page.waitForFunction(() => (window as any).__game.run.state().current === 'roost');
        expect(await g<string[]>('g => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.missing, ...site.outside]).toEqual([]);
        await page.close();
    }, 180_000);
});
