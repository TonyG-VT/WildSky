#!/usr/bin/env node
// Front and side pictures of each folded body, 1920 by 1080, on the lessons test page.
// The page is only read. Pictures are written to --out. No port: Playwright serves the page.
//
//   node engine-tests/gearlings/stick-row/shoot.mjs --out DIR

import fs from 'node:fs';
import path from 'node:path';
import { openPage, runPart } from '/Users/tony.guillaro/Code/nerdy-games/.helpers/aetherwild-gearlings-lessons/engine-tests/gearlings/run.mjs';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const ROOT = path.resolve(HERE, '..', '..', '..');

function args(argv) {
    let out = null;
    for (let i = 0; i < argv.length; i++) {
        if (argv[i] === '--out') out = path.resolve(argv[++i]);
        else throw new Error(`unknown argument ${argv[i]}`);
    }
    if (!out) throw new Error('pass --out DIR');
    return out;
}

const out = args(process.argv.slice(2));
const specs = JSON.parse(fs.readFileSync(path.join(HERE, 'bodies.json'), 'utf8'));
fs.mkdirSync(out, { recursive: true });
const log = [];

for (const spec of specs) {
    const glb = path.isAbsolute(spec.glb) ? spec.glb : path.join(ROOT, spec.glb);
    const modelDir = path.dirname(glb);
    const s = await openPage({ model: spec.id, copy: 'web', width: 1920, height: 1080, modelDir });
    try {
        if (!s.state.ready) throw new Error(`${spec.id} did not start: ${JSON.stringify(s.state.errors)}`);
        if (s.state.device?.isWebGPU !== true) throw new Error(`${spec.id} device is not WebGPU: ${JSON.stringify(s.state.device)}`);
        for (const camera of ['front', 'side']) {
            await runPart(s.page, 'pose', { fold: 1, camera, still: true });
            for (let i = 0; i < 3; i++) await s.page.evaluate(() => window.__gt.frame());
            const file = path.join(out, `${String(specs.indexOf(spec) + 1).padStart(2, '0')}-${spec.id}-${camera}.png`);
            fs.writeFileSync(file, await s.page.screenshot({ type: 'png' }));
            log.push({ id: spec.id, camera, file, bytes: fs.statSync(file).size });
            console.log(`${spec.id} ${camera} ${file}`);
        }
        const after = await s.page.evaluate(() => ({ errors: window.__gt.errors, device: window.__gt.device }));
        if (after.errors?.length) throw new Error(`${spec.id} page errors: ${JSON.stringify(after.errors)}`);
        if (s.consoleErrors.length) throw new Error(`${spec.id} console errors: ${JSON.stringify(s.consoleErrors)}`);
        if (s.outside.length) throw new Error(`${spec.id} outside requests: ${JSON.stringify(s.outside)}`);
        log[log.length - 1].device = after.device;
    } finally {
        await s.browser.close();
    }
}
fs.writeFileSync(path.join(out, 'shoot.json'), JSON.stringify(log, null, 1) + '\n');
console.log(`wrote ${log.length} pictures`);
