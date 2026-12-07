// What the sky costs a frame (the look-and-light skill, step 7: cost every feature, uncapped): the game in
// Chromium with vsync and the frame cap off, 1920 x 1080 at pixel ratio 1, the GPU timer read through the game's
// own sample(); the same view with the sky shown and hidden, each read three times, the quickest kept.
//   node tools/sky/cost.mjs OUT.json [--tier low]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { openGame } from './page.mjs';

const args = process.argv.slice(2);
const out = args[0];
const tier = args.includes('--tier') ? args[args.indexOf('--tier') + 1] : 'high';
const load = () => execFileSync('/usr/sbin/sysctl', ['-n', 'vm.loadavg'], { encoding: 'utf8' }).trim();
const run = await openGame(`?place=sky-view&save=memory&tier=${tier}`, { args: ['--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const results = {};
try {
    await run.page.waitForFunction(() => !document.getElementById('aw-loading') && !document.querySelector('.aw-cover'), undefined, { timeout: 30_000 });
    const views = {
        'dawn, on the ferry (most cloud sea)': `g.sky.view.at(0)`,
        'day, from the roost': `g.sky.view.shot('roost'); g.sky.setTimeOfDay(1)`,
        'day, threads from the west rim': `g.sky.view.shot('threads'); g.sky.setTimeOfDay(1)`
    };
    for (const [name, setup] of Object.entries(views)) {
        const one = {};
        for (const sky of [true, false]) {
            await run.game(`(g) => { ${setup}; }`);
            // only the sky's own drawing goes (its light stays), so the rest of the view is the same
            await run.game(`(g) => g.sky.drawn(${sky})`);
            await run.game('(g) => g.waitFrames(30)');
            const reads = [];
            for (let i = 0; i < 3; i++) reads.push(await run.game('(g) => g.sample(2)'));
            const best = reads.reduce((a, b) => ((a.gpuMsAvg ?? 99) <= (b.gpuMsAvg ?? 99) ? a : b));
            one[sky ? 'with sky' : 'without sky'] = { gpuMs: best.gpuMsAvg, frameMs: best.frameMsAvg, fps: best.fps, cpuMs: best.cpuMsAvg, gpuSamples: best.gpuSamples };
        }
        results[name] = one;
        console.log(name, JSON.stringify(one));
    }
    await run.game('(g) => g.sky.drawn(true)');
    writeFileSync(out, JSON.stringify({ tier, load: load(), size: '1920x1080 at pixel ratio 1', uncapped: true, errors: [...run.errors], results }, null, 2));
} finally {
    await run.close();
}
