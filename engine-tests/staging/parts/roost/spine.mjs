// Standalone proof against the unchanged joined runner. Only the obsolete roost
// card step is replaced. Every other action, assertion and step limit stays intact.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.env.AW_TEST_PORTS = '5620-5623';
const source = new URL('../../../../tools/game/spine.mjs', import.meta.url);
const previous = "await step('Roost', async () => { await card('roost'); await here('bakery-1'); });";
const body = readFileSync(source, 'utf8');
assert.equal(body.split(previous).length, 2, 'Refresh this proof against the joined runner');
const replacement = `await here('roost');
        const stepRoost = async ms => {
            await advance(ms);
            await page.evaluate(() => window.__game.save.settled());
        };
        const recordBeat = async name => {
            if (tier !== 'high') return;
            await read(() => window.__game.waitFrames(3));
            await page.screenshot({ path: join(${JSON.stringify(fileURLToPath(new URL('.', import.meta.url)))}, name + '.jpg'),
                quality: 94, animations: 'disabled' });
        };
        const report = await playRoost(page, stepRoost, recordBeat, { walk: true });
        await here('bakery-1');
        await check();
        console.log(tier, 'Roost', (report.elapsedMs / 60000).toFixed(2), 'game minutes');`;
const program = `import { play as playRoost } from '${new URL('./play.mjs', import.meta.url).href}';\n`
    + body.replace(previous, replacement)
        .replace(/from '(\.\.?\/[^']+)'/g, (_, rel) => "from '" + new URL(rel, source).href + "'")
        .replace('No warnings, errors, dead ends or steps over 60 seconds.',
            'Adapted roost played in full. The other steps kept their 60-second limits.');
await import('data:text/javascript;base64,' + Buffer.from(program).toString('base64'));
