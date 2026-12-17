import type { Page } from 'playwright';
import { expect, it } from 'vitest';
import { GameClock } from '../../library/rh-game-clock/index.ts';
import { loadPlay, play } from '../../src/direction/play.ts';
import type { StretchSave } from '../../src/direction/stretch.ts';
import { builtPage, game } from './built-page.ts';

// Walk the real sheets to the hand on the rope. Only use this to get
// there. Pull, strike, count, disk write and reload all run in Chromium.
function handOnRope() {
    const clock = new GameClock();
    let checkpoint: StretchSave | undefined;
    const player = play(loadPlay(), clock, {
        camera() {}, animation() {}, sound() {}, caption() {}, input() {}
    }, { save(s) { checkpoint = structuredClone(s); }, audible: () => true });
    expect(player.start()).toBe(true);
    for (let n = 0; n < 300; n++) {
        const { run, scene, actions } = player;
        if (player.current === 'roost.bell' && run.beat === 'Ready1') {
            player.destroy();
            return checkpoint!;
        }
        const action = actions.find(k => scene.actions[k].outcome.mode === 'advance');
        const advanced = run.playing ? player.ended(run.event) :
            run.upcoming?.trigger === 'sound.ended' ? player.ended(run.event,'sound.ended') :
            player.needsInput && action ? player.act(action) : player.arrived(run.event);
        if (!advanced) throw Error(player.current + '/' + run.beat);
    }
    throw Error('Did not reach the rope');
}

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
        await page.locator('.aw-start-go').click();
        await beat(page,'Dawn');
        await page.keyboard.press('Escape');
        expect(await game(page,'g => g.paused()')).toBe(true);
        await page.keyboard.press('Escape');
        await page.locator('.rough-stretch button').filter({hasText:'Skip'}).waitFor();
        await page.keyboard.press('k');
        await beat(page,'Stand');
        await page.keyboard.down('w');
        await beat(page,'Step');
        await page.keyboard.up('w');
        await beat(page,'Choose');
        await page.locator('[data-ferry-reply="1.02"]').waitFor();
        const spoken = 'g => g.direction.events().filter(e => e.line && e.kind === "beat.enter").map(e => e.line)';
        expect(await game(page,spoken)).not.toContain('1.02');
        await page.keyboard.press('1');
        await beat(page,'Explore');
        expect(await game(page,spoken)).toEqual(expect.arrayContaining(['1.02','1.05']));
        expect((await game<string[]>(page,spoken)).filter(x => /^1\.0[2-7]$/.test(x))).toEqual(['1.02','1.05']);
        await game(page,'g => g.save.settled()');
        await game(page,'g => g.save.write({sections:{...g.save.read().sections,roughStretch:' +
            JSON.stringify(handOnRope()) + '}})');
        await page.reload();
        await beat(page,'Ready1');
        await page.locator('[data-action="pull"]').click();
        await beat(page,'Ready2');
        await game(page,'g => g.save.settled()');
        expect(await game(page,'g => g.save.read().sections.roughStretch.scenes["roost.bell"].resume')).toBe('Ready2');
        await page.reload();
        await beat(page,'Ready2');
        expect(await game(page,'g => g.direction.state().count')).toBe(1);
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
        await page.locator('.aw-start-new').click();
        const box = page.getByRole('dialog');
        const question = loadPlay().get('pick/title')!.lines['ui.new-confirm-n'];
        expect(await box.locator('h2').textContent()).toBe(question.text);
        expect(await box.textContent()).toContain('stand-in');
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
