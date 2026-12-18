import type { Page } from 'playwright';
import { expect, it } from 'vitest';
import { loadPlay } from '../../src/direction/play.ts';
import { stretchReach } from './stretch-reach.ts';
import { builtPage, game } from './built-page.ts';

async function beat(page: Page, name: string) {
    await page.waitForFunction(expected => {
        const g = (window as unknown as { __game?: { direction?: { state(): { beat: string } } } }).__game;
        return g?.direction?.state().beat === expected;
    }, name, { timeout: 90000 });
}

it('plays from Start, commits one reply on one press and comes back to the live count after reload', async () => {
    const site = await builtPage({ browser: 'chromium' });
    try {
        const page = await site.open('');
        expect(await game(page, 'g => g.errors')).toEqual([]);
        const preview = 'Stop 2 preview (rough), not a release';
        expect(await page.title()).toBe('WildSky · ' + preview);
        expect(await page.locator('.rough-preview').innerText()).toBe(preview);
        expect(await page.locator('.rough-preview').isVisible()).toBe(true);
        expect(await page.locator('.rough-mark').isVisible()).toBe(true);
        expect(await page.locator('.rough-mark').innerText()).toContain('temporary voice');
        await page.locator('.aw-start-go').click();
        await beat(page,'Dawn');
        expect(await page.locator('.rough-preview').isVisible()).toBe(false);
        // Start fades for 300 ms. Its hidden artwork must stay hidden throughout.
        expect(await page.locator('.aw-start .aw-dawn').evaluate(el => getComputedStyle(el).display)).toBe('none');
        expect(await page.locator('.rough-mark').isVisible()).toBe(false);
        // The title must not switch off the ferry's daylight driver.
        expect(await game(page,'g => g.sky.time()')).toMatchObject({
            followingDocking: true, position: 0, target: 'midday'
        });
        await page.keyboard.press('Escape');
        expect(await game(page,'g => g.paused()')).toBe(true);
        await page.keyboard.press('Escape');
        // Dawn is a view with no speech. Skip must be absent.
        await beat(page,'Stand');
        expect(await page.locator('.rough-stretch button').filter({hasText:'Skip'}).count()).toBe(0);
        expect(await game(page,'g => g.direction.control()')).toBe('player');
        await page.keyboard.press('k');
        expect(await game(page,'g => g.direction.inputs().at(-1)')).toMatchObject({
            code:'KeyK',taken:false,reason:'no binding'
        });
        await page.keyboard.down('w');
        await beat(page,'Step');
        await page.keyboard.up('w');
        await beat(page,'Choose');
        await page.locator('[data-ferry-reply="1.02"]').waitFor();
        const spoken = 'g => g.direction.events().filter(e => e.line && e.kind === "beat.enter").map(e => e.line)';
        expect(await game(page,spoken)).not.toContain('1.02');
        await page.keyboard.press('1');
        await beat(page,'Explore');
        expect(await game(page,'g => g.direction.inputs().findLast(r => r.code === "Digit1")')).toMatchObject({
            action:'thereYet',taken:true,reason:null
        });
        expect(await game(page,'g => g.direction.zones().live')).toContain('bow');
        expect(await game(page,spoken)).toEqual(expect.arrayContaining(['1.02','1.05']));
        expect((await game<string[]>(page,spoken)).filter(x => /^1\.0[2-7]$/.test(x))).toEqual(['1.02','1.05']);
        await game(page,'g => g.save.settled()');
        await game(page,'g => g.save.write({sections:{...g.save.read().sections,[g.direction.saveState().key]:' +
            JSON.stringify(stretchReach('roost.bell/Ready1')) + '}})');
        await page.reload();
        await beat(page,'Ready1');
        expect(await game(page,'g => g.sky.state().timeOfDay')).toBe(1);
        await page.locator('[data-action="pull"]').click();
        await beat(page,'Ready2');
        await game(page,'g => g.save.settled()');
        expect(await game(page,'g => g.save.read().sections[g.direction.saveState().key].scenes["roost.bell"].resume')).toBe('Ready2');
        await page.reload();
        await beat(page,'Ready2');
        expect(await game(page,'g => g.direction.state().count')).toBe(1);
        expect(await game(page,'g => g.direction.saveState()')).toMatchObject({current:'roost.bell',resume:'Ready2'});
        expect(await page.getByText('Getting the ferry ready').count()).toBe(0);
        expect(await game(page,spoken)).toEqual([]);
        await page.locator('[data-action="pull"]').click();
        await beat(page,'Ready3');
        expect(await game(page,spoken)).toEqual(['4.06.n2']);
        expect(await game(page,'g => g.direction.state().count')).toBe(2);
        // A fresh visit opens the title. The temporary question belongs to
        // New game alone, and cancelling must not consume the existing save.
        await game(page,'g => g.save.settled()');
        await page.goto(page.url());
        await beat(page, 'Ready');
        expect(await page.locator('.rough-preview').isVisible()).toBe(true);
        await page.locator('.aw-start-new').click();
        const box = page.getByRole('dialog');
        const question = loadPlay().get('pick/title')!.lines['ui.new-confirm-n'];
        expect(await box.locator('h2').textContent()).toBe(question.text);
        expect(await box.textContent()).not.toContain('stand-in');
        await box.locator('.rough-speaking').first().waitFor();
        expect(await game(page,'g => g.direction.state().line')).toBe(question.caption);
        await box.locator('.aw-secondary').click();
        await page.locator('.aw-start-go').click();
        await beat(page, 'Ready3');
        expect(await game(page,'g => g.direction.state().count')).toBe(2);
        expect(await game(page,spoken)).toEqual([]);
        expect(await game(page,'g => g.errors')).toEqual([]);
        expect(site.pageErrors).toEqual([]);
        expect(site.outside).toEqual([]);
        expect(site.missing).toEqual([]);
    } finally {
        await site.close();
    }
}, 300000);

it('ignores a prior ferry and another preview on this address, then reloads its own checkpoint', async () => {
    const site = await builtPage({ browser:'chromium' });
    try {
        const page = await site.open('');
        const previous = stretchReach('roost.bell/Ready2');
        const old = {
            run:{ format:'aetherwild/story-run-save', v:1, current:'ferry', done:[] },
            roughStretch: previous, 'roughStretch/previous': previous
        };
        await game(page,'g => g.save.write({look:"look-1",sections:'+JSON.stringify(old)+'})');
        await page.reload();
        await page.locator('.aw-start-go').click();
        await beat(page,'Stand');
        await game(page,'g => g.save.settled()');
        const key = await game<string>(page,'g => g.direction.saveState().key');
        expect(key).not.toBe('roughStretch');
        expect(await game(page,'async g => (await g.save.stored()).sections')).toMatchObject({
            ...old, [key]:{current:'ferry.aboard'}
        });
        await page.reload();
        await beat(page,'Stand');
        expect(await game(page,'g => g.direction.state().current')).toBe('ferry.aboard');
        expect(site.pageErrors).toEqual([]);
    } finally { await site.close(); }
},300000);
