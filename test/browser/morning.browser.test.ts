import { expect, it } from 'vitest';
import { builtPage, game } from './built-page.ts';
import { screenPlayer } from '../../tools/morning/screen-player.mjs';
import type { JobSave } from '../../packages/jobs/depth/index.ts';

// Allow for the trips from the roost, around the mill and back to Bea under player control.
it('self-check plays the full mill and Bea through tablet touch, reopens a correction and replays a finished visit', async () => {
    const world = await builtPage({ viewport: { width: 1024, height: 768 }, touch: true });
    try {
        const page = await world.open('?still=1');
        const step = (ms: number) => page.evaluate((n) => (window as any).__game.advance(n), ms);
        await page.locator('.aw-start-go').click();
        await page.getByRole('button', { name: 'Mara’s windmill' }).tap();
        await page.locator('.aw-small-map').waitFor();
        const baseSize = await page
            .locator('.morning-caption')
            .evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
        await page.locator('.aw-menu-button').tap();
        expect(await page.locator('.aw-menu-safe-spot').isVisible()).toBe(true);
        await page.locator('.aw-menu-big-captions').tap();
        await page.locator('.aw-menu-big-captions').tap();
        expect(
            await page.locator('.morning-caption').evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
        ).toBeGreaterThan(baseSize);
        await page.keyboard.press('Escape');
        const firstSeed = await game<string>(page, "g=>g.save.read().sections['mill-morning'].rules.seed");
        const bot = screenPlayer(page, step, async (name: string) => {
            const picture = await game<{
                lamps: number;
                clear: boolean;
                minHeight: number;
                weightGaps: number[];
            }>(page, 'g=>g.morning.read().picture');
            expect(picture.clear).toBe(true);
            expect(picture.minHeight).toBeGreaterThan(0.21);
            expect(picture.weightGaps.every((gap) => gap < 0.012)).toBe(true);
            if (name === 'brake') expect(picture.lamps).toBe(7);
        });
        expect(await game(page, 'g=>g.morning.read().nextPlace.id')).toBe('rack');
        await bot.go('Mara’s rack', -0.65, 0.25);
        expect(await game(page, 'g=>g.morning.read().nextPlace')).toBeNull();
        expect(await page.locator('.morning-hit:visible').first().boundingBox()).toMatchObject({
            width: 78,
            height: 78,
        });
        expect(await page.getByText('Skip the rack', { exact: true }).count()).toBe(0);
        await bot.mill();
        await bot.tap('exit');
        await page.locator('.morning-ui[data-round="seven-balances"]').waitFor();
        const ledger = () => game<JobSave['ledger']>(page, "g=>g.save.read().sections['morning-evidence']");
        expect((await ledger()).skills.ME1!.rows.length).toBeGreaterThan(0);
        const hint = await page.locator('.morning-hint').boundingBox(),
            menu = await page.locator('.aw-menu-button').boundingBox();
        expect(hint!.y).toBeGreaterThan(menu!.y + menu!.height);
        const save = () => game<JobSave>(page, "g=>g.save.read().sections['bea-weights'].rules");
        await bot.bea('alone', 1);
        await bot.go('Weight stand 5', -0.28, 0.88);
        await bot.tap('weight-4');
        await bot.walk(-63.55, 5.24);
        await bot.wait(300);
        await bot.tap('pan');
        await bot.tap('releaseScale');
        const first = (await save()).attempt.first;
        expect(first?.result.correct).toBe(false);
        await bot.tap('help');
        await bot.tap('help');
        expect(await page.locator('.morning-caption').innerText()).toBe('Both sides need to match.');
        await bot.tap('return');
        await game(page, 'g=>g.save.settled()');
        const before = await save();
        await page.reload();
        await page.locator('.aw-start-go').click();
        await page.locator('.morning-ui[data-phase="return"]').waitFor();
        expect((await save()).attempt.first).toEqual(first);
        await bot.go('Weight baskets', -0.2, 0.8);
        await bot.tap('retry');
        expect((await save()).sitting.realMs).toBeGreaterThan(before.sitting.realMs);
        expect((await save()).sitting.session).toBeGreaterThan(before.sitting.session);
        const replay = await world.open('?place=mill-morning&still=1');
        await replay.locator('.morning-ui[data-round="rack-show"]').waitFor();
        expect(await game(replay, "g=>g.save.read().sections['mill-morning'].rules.index")).toBe(0);
        expect(Number(await game(replay, "g=>g.save.read().sections['mill-morning'].rules.seed"))).toBe(
            Number(firstSeed) + 1,
        );
        expect(
            (await game<JobSave['ledger']>(replay, "g=>g.save.read().sections['morning-evidence']")).skills.ME1,
        ).toEqual((await ledger()).skills.ME1);
        expect(await game(page, 'g=>g.errors')).toEqual([]);
        expect([...world.pageErrors, ...world.outside, ...world.missing]).toEqual([]);
    } finally {
        await world.close();
    }
}, 480_000);
