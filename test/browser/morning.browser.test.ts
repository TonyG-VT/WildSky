import { expect, it } from 'vitest';
import { builtPage, game } from './built-page.ts';
import type { JobSave } from '../../packages/jobs/depth/index.ts';

it('self-check enters through Start, carries a failed load across reopening, and keeps the same first release across visits', async () => {
    const world = await builtPage();
    try {
        const page = await world.open('?still=1');
        const act = (id: string) => page.locator('[data-act="' + id + '"]').click();
        await page.locator('.aw-start-go').click();
        await page.getByRole('button', { name: 'Bea’s scale' }).click();
        await act('watch');
        await game(page, '(g) => g.advance(5000)');
        await act('next');
        await act('releaseScale');
        await game(page, '(g) => g.save.settled()');
        const attempt = () =>
            game<JobSave['attempt']>(page, "(g) => g.save.read().sections['bea-weights'].rules.attempt");
        const first = (await attempt()).first;
        expect(first?.result.correct).toBe(false);
        expect(first?.result.world).toMatchObject({ kind: 'pans', down: 'left' });

        await page.reload();
        await page.locator('.aw-start-go').click();
        await page.locator('[data-act="return"]').waitFor();
        expect((await attempt()).first).toEqual(first);
        await act('return');
        await game(page, '(g) => g.advance(5000)');
        expect(await game(page, '(g) => g.morning.read().at')).toBe('weights');
        expect(await game(page, '(g) => g.morning.read().state.help')).toBe('world');
        await game(page, '(g) => g.save.settled()');
        const ledger = await game<JobSave['ledger']>(page, "(g) => g.save.read().sections['morning-evidence']");
        expect(Object.values(ledger.open).some((row) => row.first?.result.correct === false)).toBe(true);
        await page.close();

        const mill = await world.open('?place=mill-morning&still=1');
        const next = await game<JobSave['ledger']>(mill, '(g) => g.morning.read().evidence');
        expect(next.open).toMatchObject(ledger.open);
        expect(await game(mill, '(g) => g.errors')).toEqual([]);
        expect([...world.pageErrors, ...world.outside, ...world.missing]).toEqual([]);
    } finally {
        await world.close();
    }
});
