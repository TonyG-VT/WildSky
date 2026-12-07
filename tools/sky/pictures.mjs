// The sky's pictures, 1920 x 1080, from the game's own page (?place=sky-view), each at a set game time so every
// run gives the same pictures. Run after `npm run build`:
//   node tools/sky/pictures.mjs OUT_DIR [--tier low] [--only NAME,NAME]
// Writes NN-name.png and pictures.json (what each shows, the game time, the device's graphics path, any error).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openGame } from './page.mjs';

const args = process.argv.slice(2);
const out = args[0];
if (!out) { console.error('usage: node tools/sky/pictures.mjs OUT_DIR [--tier low] [--only a,b]'); process.exit(2); }
const tier = args.includes('--tier') ? args[args.indexOf('--tier') + 1] : 'high';
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
mkdirSync(out, { recursive: true });

/** Each picture: a name, what it shows, and the steps that set it up (run in the page on window.__game). */
const PICTURES = [
    { name: 'dawn-on-the-ferry', what: 'Setting off at dawn on the stand-in ferry: the low sun ahead, the cloud sea, far islands, threads', setup: `g.sky.view.at(0)` },
    { name: 'coming-in', what: 'Halfway in to dock: the light turning from dawn to day', setup: `g.sky.view.at(0.55)` },
    { name: 'day-at-the-dock', what: 'Tied up at the dock: day, the measured neutral light', setup: `g.sky.view.at(1)` },
    { name: 'falls-room', what: 'The room kept for the windmill\'s long fall: from off the north rim, rim to clouds (the fall is a stand-in)', setup: `g.sky.view.shot('falls-room'); g.sky.setTimeOfDay(1)` },
    { name: 'north-rim', what: 'From the north rim by the windmill: the fall\'s way down and where it meets the clouds', setup: `g.sky.view.shot('north-rim'); g.sky.setTimeOfDay(1)` },
    { name: 'threads', what: 'Threads of light from the west rim: taut ones lit with beads, slack ones dark and sagging', setup: `g.sky.view.shot('threads'); g.sky.setTimeOfDay(1)` },
    { name: 'far-islands-clear', what: 'The far islands with no cloud round them (veil 0)', setup: `g.sky.view.shot('far-islands'); g.sky.setTimeOfDay(1); g.sky.setVeil(0)` },
    { name: 'far-islands-veiled', what: 'The same, veiled in cloud (veil 1)', setup: `g.sky.view.shot('far-islands'); g.sky.setTimeOfDay(1); g.sky.setVeil(1)` },
    { name: 'roost-view', what: 'Out from the roost by day (what Copy A sees past the rim)', setup: `g.sky.view.shot('roost'); g.sky.setTimeOfDay(1); g.sky.setVeil(0.5)` }
];

const run = await openGame(`?place=sky-view&still=1&save=memory&tier=${tier}`);
const results = [];
try {
    // the loading page and the cover fade out in real time after the game says it's ready
    await run.page.waitForFunction(() => !document.getElementById('aw-loading') && !document.querySelector('.aw-cover'), undefined, { timeout: 30_000 });
    const device = await run.game('(g) => g.device()');
    if (!device.isWebGPU) throw new Error(`not on WebGPU: ${device.type}`);
    let n = 0;
    for (const p of PICTURES) {
        n++;
        if (only && !only.includes(p.name)) continue;
        await run.game(`(g) => { ${p.setup}; }`);
        // let the game clock move a little, so everything has drawn at this moment
        await run.game('(g) => g.advance(500)');
        await run.game('(g) => g.waitFrames(4)');
        const file = `${String(n).padStart(2, '0')}-${p.name}${tier === 'low' ? '-low-tier' : ''}.png`;
        await run.page.screenshot({ path: join(out, file) });
        const state = await run.game('(g) => ({ now: g.now(), sky: g.sky.state(), progress: g.sky.view.progress() })');
        results.push({ file, what: p.what, ...state });
        console.log(file);
    }
    writeFileSync(join(out, 'pictures.json'), JSON.stringify({ tier, device, errors: [...run.errors, ...(await run.game('(g) => g.errors'))], outside: run.outside, pictures: results }, null, 2));
} finally {
    await run.close();
}
