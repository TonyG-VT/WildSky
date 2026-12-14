// Standalone proof against the unchanged joined runner. Only the obsolete roost
// card step is replaced. The default keeps every other action, assertion and limit.
// --continue-slow finishes the walk after a timeout and still fails at the end
// for any shared step over 60 s. --no-pictures preserves the first run's frames.
// In diagnostic mode also collect the four updated views in a separate folder.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.AW_TEST_PORTS = '5620-5623';
const flags = new Set(process.argv.splice(2));
const keepGoing = flags.has('--continue-slow');
const source = new URL('../../../../tools/game/spine.mjs', import.meta.url);
const previous = "await step('Roost', async () => { await card('roost'); await here('bakery-1'); });";
const body = readFileSync(source, 'utf8');
assert.equal(body.split(previous).length, 2, 'Refresh this proof against the joined runner');
const replacement = `await here('roost');
        if (tier === 'high') {
            const player = await read(() => window.__game.save.read().player);
            await page.keyboard.press('Escape');
            await page.click('.aw-menu-quit', {timeout: 10000});
            await page.waitForFunction(() => {
                const g = window.__game;
                return g.place() === 'start' && !g.run.state().busy && g.run.state().current === null;
            });
            assert.equal(await read(() => window.__game.roost.read()), null);
            assert.equal(await page.locator('.rs-controls').count(), 0);
            assert.equal(await read(() => window.__game.run.state().saved), 'roost');
            await page.getByRole('button', {name:'Keep playing', exact:true}).click();
            await here('roost');
            assert.equal(await read(() => window.__game.run.state().resumed), true);
            assert.equal(await read(() => window.__game.save.read().player), player);
            await check();
            console.log(tier, 'Roost Quit and Keep playing passed');
        }
        const stepRoost = async ms => {
            await advance(ms);
            await page.evaluate(() => window.__game.save.settled());
        };
        const recordBeat = async name => {
            if (tier !== 'high') return;
            const revised = ${keepGoing} && ['02a-question', '08a-roll', '20-whistle', '20a-grip'].includes(name);
            if (!revised && ${flags.has('--no-pictures')}) return;
            await read(() => window.__game.waitFrames(3));
            await page.screenshot({ path: join(${JSON.stringify(fileURLToPath(new URL('.', import.meta.url)))},
                revised ? 'recheck' : '', name + '.jpg'),
                quality: 94, animations: 'disabled' });
        };
        const report = await playRoost(page, stepRoost, recordBeat, { walk: true });
        await here('bakery-1');
        await check();
        console.log(tier, 'Roost', (report.elapsedMs / 60000).toFixed(2), 'game minutes');`;
let program = `import { play as playRoost } from '${new URL('./play.mjs', import.meta.url).href}';\n`
    + body.replace(previous, replacement)
        .replace(/from '(\.\.?\/[^']+)'/g, (_, rel) => "from '" + new URL(rel, source).href + "'")
        .replace('No warnings, errors, dead ends or steps over 60 seconds.',
            'Adapted roost played in full. The other steps kept their 60-second limits.');
if (keepGoing) {
    const check = "assert.ok(ms <= 60_000, 'step over 60 seconds');";
    assert.ok(program.includes(check) && program.includes(', 60_000);'));
    program = 'const slow = [];\n' + program
        .replace(', 60_000);', ', 180_000);')
        .replace('dead end or step over 60 seconds', 'dead end or step over 180 seconds')
        .replace(check, 'if (ms > 60_000) slow.push({tier, name, ms});')
        .replace("console.log('PASS WebGPU", "assert.deepEqual(slow, [], 'Steps over 60 seconds');\nconsole.log('PASS WebGPU");
}
await import('data:text/javascript;base64,' + Buffer.from(program).toString('base64'));
