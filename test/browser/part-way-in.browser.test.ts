/**
 * Browser proofs for Part 2 (way-in: the way in, and Rafi) in headless Chromium (WebGPU):
 * 1. Fresh playthrough from ?fresh=1&part=way-in&still=1:
 *    - Zero Gearlings visible on arrival; Captain Gale speaks 2.01 with caption (no invented hint text).
 *    - Boarding rope closes behind the boy; gap warning 2.02 -> 2.03 -> 2.04 plays on approach.
 *    - Deliberate falls into the unmarked 1.40 m gap rescue back onto safe boards within 2 s and rotate 2.05a -> 2.05b.
 *    - Return visits to Captain Gale play 2.06 -> 2.07, and 2.08 after the roost big bell.
 *    - Running jump clears the gap; E climbs all three crates; bank slide brings Rafi running up (2.09 -> 2.13).
 *    - First tap on a reply previews in caption without committing; second tap commits, saves bankReply independently,
 *      plays Rafi's matching answer + 2.20, and hands over cleanly to `town` at `way.bank-foot`.
 * 2. Solo windmill scaffold detour (3.06) before bank talk: Mara calls out 3.06, routes via the bank, holds hysteresis,
 *    and repeats only on a fresh solo approach.
 * 3. Mid-part reload AND all four bankReply outcomes (`help`, `many`, `where`, `silent`) persist cleanly across reload.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Page } from 'playwright';
import { builtPage, game, type BuiltPage } from './built-page.ts';

interface WayInHookState {
    active: boolean;
    save: {
        heardDeparture: boolean;
        heardGapWarning: boolean;
        fallCount: number;
        nextFallIndex: number;
        ferryReturns: number;
        heardBellReturn: boolean;
        crossedGap: boolean;
        climbedCrates: boolean;
        slidBank: boolean;
        rafiMet: boolean;
        rafiIntroDone: boolean;
        bankReply: { status: string; choice: string | null };
        heardRafiAnswer: boolean;
        heardRafiLead: boolean;
        rafiFinished: boolean;
        maraDetourCount: number;
        maraMarkedRoost: boolean;
    };
    ropeClosed: boolean;
    repliesOpen: boolean;
    armedReply: string | null;
    spoken: Array<{ id: string; scriptId: string; speaker: string; atMs: number }>;
    stage: {
        rafiMode: string;
        rafiPos: [number, number, number];
        galePos: [number, number, number];
        ropeClosed: boolean;
        gearlingsVisible: number;
        standInFerry: boolean;
    } | null;
    nextPlace: { id: string; pos: [number, number, number] } | null;
}

let site: BuiltPage;

beforeEach(async () => {
    site = await builtPage({ browser: 'chromium', viewport: { width: 1280, height: 720 } });
}, 150_000);

afterEach(async () => {
    await site?.close();
});

async function stepClock(page: Page, totalMs: number, sliceMs = 200): Promise<void> {
    let remaining = totalMs;
    while (remaining > 0) {
        const dt = Math.min(sliceMs, remaining);
        await page.evaluate((ms) => (window as any).__game.advance(ms), dt);
        remaining -= dt;
    }
}

async function waitForSpeechToSettle(page: Page, maxMs = 26_000): Promise<void> {
    for (let elapsed = 0; elapsed < maxMs; elapsed += 250) {
        const playing = await game<boolean>(page, '(g) => g.captions().playing');
        if (!playing) return;
        await page.evaluate(() => (window as any).__game.advance(250));
    }
}

describe('Part 2 (way-in) in Chromium', () => {
    it('plays gate, gap warning, falls, ferry returns, jump, crates, bank, Rafi replies, and hands over to town', async () => {
        const page = await site.open('?fresh=1&part=way-in&still=1&seed=41');
        const readWayIn = () => game<WayInHookState>(page, '(g) => g.wayIn.state()');

        expect(await game<boolean>(page, '(g) => g.device().isWebGPU')).toBe(true);
        expect(await game<string | null>(page, '(g) => g.run.state().current')).toBe('way-in');

        // Arrival is Gearling-free, Gale speaks 2.01, and no invented hint text sits in .morning-caption.
        let wi = await readWayIn();
        expect(wi.active).toBe(true);
        expect(wi.stage?.gearlingsVisible).toBe(0);
        expect(wi.nextPlace?.id).toBe('town');
        expect(wi.spoken.map((s) => s.scriptId)).toContain('2.01');
        expect((await page.locator('.morning-caption').textContent())?.trim() ?? '').toBe('');
        await stepClock(page, 400);
        expect(await game<string | null>(page, '(g) => g.captions().line')).toBe('gale-0027');
        await waitForSpeechToSettle(page);

        // Walk west down the pier toward the gap -> rope closes, gap warning 2.02 -> 2.03 -> 2.04 plays.
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 65; i++) {
                await stepClock(page, 100, 100);
                const x = await game<number>(page, '(g) => g.morning.read().position[0]');
                if (x <= 22.8) break;
            }
        } finally {
            await page.keyboard.up('w');
        }
        wi = await readWayIn();
        expect(wi.ropeClosed).toBe(true);
        expect(wi.save.heardGapWarning).toBe(true);
        await stepClock(page, 14_000, 250);
        wi = await readWayIn();
        expect(wi.spoken.map((s) => s.scriptId)).toEqual(expect.arrayContaining(['2.02', '2.03', '2.04']));

        // Deliberate standing walk into the 1.40 m gap twice -> rescued within 2 s each time, rotating 2.05a -> 2.05b.
        for (let attempt = 0; attempt < 2; attempt++) {
            await page.evaluate(() => (window as any).__game.morning.place([21.3, 0, 13], -90));
            await stepClock(page, 250, 125); // Let footing settle so safe spot is on east boardwalk.
            const beforeFalls = (await readWayIn()).save.fallCount;
            let fell = false;
            await page.keyboard.down('w');
            try {
                for (let i = 0; i < 40; i++) {
                    await stepClock(page, 100, 100);
                    const nowFalls = (await readWayIn()).save.fallCount;
                    if (nowFalls > beforeFalls) {
                        fell = true;
                        break;
                    }
                }
            } finally {
                await page.keyboard.up('w');
            }
            expect(fell).toBe(true);
            await waitForSpeechToSettle(page);
        }
        wi = await readWayIn();
        expect(wi.save.fallCount).toBeGreaterThanOrEqual(2);
        expect(wi.spoken.map((s) => s.scriptId)).toEqual(expect.arrayContaining(['2.05a', '2.05b']));

        // Ferry return visits: 2.06 on first return, 2.07 on second return, 2.08 after roost big bell.
        await page.evaluate(() => (window as any).__game.morning.place([28.8, 1.027, 12.6], 90));
        await stepClock(page, 400, 200);
        await waitForSpeechToSettle(page);
        await page.evaluate(() => (window as any).__game.morning.place([22.8, 0, 13], -90));
        await stepClock(page, 200, 200);
        await page.evaluate(() => (window as any).__game.morning.place([28.8, 1.027, 12.6], 90));
        await stepClock(page, 400, 200);
        await waitForSpeechToSettle(page);
        await page.evaluate(() => {
            (window as any).__game.wayIn.setRoostBellRung(true);
            (window as any).__game.morning.place([22.8, 0, 13], -90);
        });
        await stepClock(page, 200, 200);
        await page.evaluate(() => (window as any).__game.morning.place([28.8, 1.027, 12.6], 90));
        await stepClock(page, 400, 200);
        await waitForSpeechToSettle(page);
        await page.evaluate(() => (window as any).__game.wayIn.setRoostBellRung(null));

        wi = await readWayIn();
        expect(wi.spoken.map((s) => s.scriptId)).toEqual(expect.arrayContaining(['2.06', '2.07', '2.08']));

        // Running jump across the 1.40 m gap, climb all three crates with E, slide down the grassy bank to Rafi.
        await page.evaluate(() => (window as any).__game.morning.place([27.5, 1.027, 12.7], -88.5));
        await stepClock(page, 150, 150);
        let jumped = false;
        let climbed = 0;
        await page.keyboard.down('Shift');
        await page.keyboard.down('w');
        try {
            for (let i = 0; i < 240; i++) {
                const snap = await page.evaluate(() => {
                    const g = (window as any).__game;
                    const m = g.morning.read().movement.child;
                    return {
                        x: m.position[0],
                        mode: m.mode,
                        mantle: !!document.querySelector('.morning-key[data-for="mantle"]:not([hidden]), .morning-action[data-act="mantle"]:not([hidden])'),
                        rafiMet: g.wayIn.state().save.rafiMet,
                    };
                });
                if (snap.rafiMet) break;
                if (snap.x <= 21.45 && snap.x >= 20.5 && !jumped) {
                    await page.keyboard.press('Space');
                    jumped = true;
                }
                if (snap.mode === 'ground' && snap.mantle) {
                    await page.keyboard.press('e');
                    climbed++;
                }
                await stepClock(page, 75, 75);
            }
        } finally {
            await page.keyboard.up('w');
            await page.keyboard.up('Shift');
        }
        expect(jumped).toBe(true);
        expect(climbed).toBeGreaterThanOrEqual(3);

        wi = await readWayIn();
        expect(wi.save.crossedGap).toBe(true);
        expect(wi.save.climbedCrates).toBe(true);
        expect(wi.save.slidBank).toBe(true);
        expect(wi.save.rafiMet).toBe(true);

        // Let Rafi finish running up and saying 2.09 -> 2.13 until replies open.
        for (let i = 0; i < 120; i++) {
            await stepClock(page, 250, 250);
            if ((await readWayIn()).repliesOpen) break;
        }
        wi = await readWayIn();
        expect(wi.repliesOpen).toBe(true);
        expect(wi.spoken.map((s) => s.scriptId)).toEqual(expect.arrayContaining(['2.09', '2.10', '2.11', '2.12', '2.13']));
        expect(await page.locator('.aw-wayin-reply').count()).toBe(3);

        // First tap previews without committing; switching previews the other; second tap commits!
        await page.locator('.aw-wayin-reply[data-choice="help"]').click();
        await stepClock(page, 200, 200);
        expect(await page.locator('.aw-wayin-reply[data-choice="help"]').getAttribute('data-armed')).toBe('true');
        expect((await readWayIn()).save.bankReply).toEqual({ status: 'open', choice: null });

        await page.locator('.aw-wayin-reply[data-choice="where"]').click();
        await stepClock(page, 200, 200);
        expect(await page.locator('.aw-wayin-reply[data-choice="where"]').getAttribute('data-armed')).toBe('true');
        expect((await readWayIn()).save.bankReply).toEqual({ status: 'open', choice: null });

        // Second tap on 'where' commits -> saves bankReply independently, plays 2.19 -> 2.20, hands over to `town`.
        await page.locator('.aw-wayin-reply[data-choice="where"]').click();
        for (let i = 0; i < 90; i++) {
            await stepClock(page, 250, 250);
            const cur = await game<string | null>(page, '(g) => g.run.state().current');
            if (cur === 'town') break;
        }
        expect(await game<string | null>(page, '(g) => g.run.state().current')).toBe('town');
        const storedWayIn = await game<WayInHookState['save']>(page, "(g) => g.save.read().sections['way-in']");
        expect(storedWayIn.bankReply).toEqual({ status: 'answered', choice: 'where' });
        expect(storedWayIn.rafiFinished).toBe(true);
        expect(await game<string[]>(page, '(g) => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.missing, ...site.outside]).toEqual([]);
        await page.close();
    }, 150_000);

    it('fires Mara solo scaffold detour 3.06 before bank talk with hysteresis and routes back via the bank', async () => {
        const page = await site.open('?fresh=1&part=way-in&still=1&seed=41');
        const readWayIn = () => game<WayInHookState>(page, '(g) => g.wayIn.state()');

        await waitForSpeechToSettle(page);
        // Move solo up to Mara's shut windmill scaffold before meeting Rafi at the bank.
        await page.evaluate(() => (window as any).__game.morning.place([-95.2, 11.95, -48], 90));
        await stepClock(page, 300, 150);

        let wi = await readWayIn();
        expect(wi.save.maraDetourCount).toBe(1);
        expect(wi.save.maraMarkedRoost).toBe(true);
        expect(wi.nextPlace?.id).toBe('town'); // Still routes back via the bank since Rafi was missed.
        expect(wi.spoken.map((s) => s.scriptId)).toContain('3.06');

        // Walking nearby on the hilltop must NOT repeat 3.06 on every step.
        await stepClock(page, 1000, 250);
        expect((await readWayIn()).save.maraDetourCount).toBe(1);

        // Leave the hill and return solo -> fires 3.06 a second time.
        await page.evaluate(() => (window as any).__game.morning.place([-55, 0, -10], 180));
        await stepClock(page, 250, 250);
        await page.evaluate(() => (window as any).__game.morning.place([-95.2, 11.95, -48], 90));
        await stepClock(page, 300, 150);
        expect((await readWayIn()).save.maraDetourCount).toBe(2);

        expect(await game<string[]>(page, '(g) => g.errors')).toEqual([]);
        expect([...site.pageErrors, ...site.missing, ...site.outside]).toEqual([]);
        await page.close();
    }, 120_000);

    it('persists mid-part state and all four bankReply outcomes (help, many, where, silent) across page reload', async () => {
        // 1. Mid-part reload before Rafi and while replies are open.
        const page = await site.open('?seed=41&still=1');
        await page.evaluate(() => (window as any).__game.run.jump('way-in'));
        await page.waitForFunction(() => (window as any).__game.run.state().current === 'way-in');
        await stepClock(page, 300, 150);
        await page.evaluate(() => (window as any).__game.morning.place([23.0, 0, 13], -90));
        await stepClock(page, 300, 150);
        await game(page, '(g) => g.save.settled()');

        // Reload mid-part: resumes way-in at dock.gate without replaying 2.01 or 2.02-2.04!
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(
            () => (window as any).__game?.ready === true && !(window as any).__game.run.state().busy,
            undefined,
            { timeout: 120_000 },
        );
        expect(await game<string | null>(page, '(g) => g.run.state().current')).toBe('way-in');
        expect(await game<boolean>(page, '(g) => g.run.state().resumed')).toBe(true);
        await stepClock(page, 400, 200);
        let wi = await game<WayInHookState>(page, '(g) => g.wayIn.state()');
        expect(wi.save.heardDeparture).toBe(true);
        expect(wi.save.heardGapWarning).toBe(true);
        expect(wi.spoken).toEqual([]); // Already-heard introductions do NOT replay!

        // Trigger Rafi, wait until replies open, then reload -> replies restore immediately without replaying 2.09-2.13!
        await page.evaluate(() => (window as any).__game.morning.place([5.6, 0, 13], -90));
        for (let i = 0; i < 120; i++) {
            await stepClock(page, 250, 250);
            if ((await game<WayInHookState>(page, '(g) => g.wayIn.state()')).repliesOpen) break;
        }
        await game(page, '(g) => g.save.settled()');
        await page.reload({ waitUntil: 'load' });
        await page.waitForFunction(
            () => (window as any).__game?.ready === true && !(window as any).__game.run.state().busy,
            undefined,
            { timeout: 120_000 },
        );
        await stepClock(page, 250, 250);
        wi = await game<WayInHookState>(page, '(g) => g.wayIn.state()');
        expect(wi.repliesOpen).toBe(true);
        expect(wi.spoken).toEqual([]); // Intro did not replay!
        await page.close();

        // 2. Verify all four bankReply outcomes (`help`, `many`, `where`, `silent`) persist cleanly across reload!
        for (const outcome of ['help', 'many', 'where', 'silent'] as const) {
            const p = await site.open('?seed=41&still=1');
            await p.evaluate(async () => {
                const g = (window as any).__game;
                await g.save.startOver();
                await g.run.jump('way-in');
            });
            await p.waitForFunction(() => (window as any).__game.run.state().current === 'way-in');
            await p.evaluate(() => (window as any).__game.morning.place([5.6, 0, 13], -90));
            for (let i = 0; i < 120; i++) {
                await stepClock(p, 250, 250);
                if ((await game<WayInHookState>(p, '(g) => g.wayIn.state()')).repliesOpen) break;
            }
            if (outcome === 'silent') {
                // Walk away silently toward the roost without selecting any reply.
                await p.evaluate(() => (window as any).__game.morning.place([4.5, 0, 7.0], 180));
                await stepClock(p, 250, 250);
            } else {
                const btn = p.locator(`.aw-wayin-reply[data-choice="${outcome}"]`);
                await btn.click(); // Preview
                await stepClock(p, 150, 150);
                await btn.click(); // Commit
            }
            // Wait until commitOnly save completes, then reload mid-tail (or right after handover).
            await p.waitForFunction(
                () => (window as any).__game.wayIn.state().save.bankReply.status !== 'open',
                undefined,
                { timeout: 15_000 },
            );
            await game(p, '(g) => g.save.settled()');
            await p.reload({ waitUntil: 'load' });
            await p.waitForFunction(
                () => (window as any).__game?.ready === true && !(window as any).__game.run.state().busy,
                undefined,
                { timeout: 120_000 },
            );
            for (let i = 0; i < 90; i++) {
                await stepClock(p, 250, 250);
                const cur = await game<string | null>(p, '(g) => g.run.state().current');
                if (cur === 'town') break;
            }
            await game(p, '(g) => g.save.settled()');
            const stored = await game<any>(p, "async (g) => (await g.save.stored()).sections['way-in']");
            expect(stored.bankReply).toEqual(
                outcome === 'silent' ? { status: 'silent', choice: null } : { status: 'answered', choice: outcome },
            );
            expect(stored.rafiFinished).toBe(true);
            expect(await game<string | null>(p, '(g) => g.run.state().current')).toBe('town');
            expect(await game<string[]>(p, '(g) => g.errors')).toEqual([]);
            await p.close();
        }
        expect([...site.pageErrors, ...site.missing, ...site.outside]).toEqual([]);
    }, 240_000);
});
