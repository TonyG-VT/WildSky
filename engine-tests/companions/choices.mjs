import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import sharp from 'sharp';
import { StubWorld } from './src/stub-world.mjs';
import { runWalk } from './src/scenarios.mjs';
import { RideFrame } from '../movement/src/frames.mjs';
import { STEP, distanceH, toWorld } from '../../src/companions/math.mjs';

const out = resolve(process.argv[2] ?? '/Users/tony.guillaro/ai-runs/aetherwild-demo/fix-2026-12-10/companions/choices');
mkdirSync(out, { recursive: true });
const colors = ['#247ba0', '#70c1b3', '#b2db8a', '#f25f5c'];
const kinds = ['wheel', 'hopper', 'crawler', 'tractor'];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);
const svgFile = (file, width, height, body) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#f7f8f5"/>${body}</svg>`)).png().toFile(file);
const text = (x, y, value, size = 16, color = '#26323a', weight = 400) => `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" font-weight="${weight}" fill="${color}">${esc(value)}</text>`;
const pathLine = (points, color, width, map) => `<polyline points="${points.filter((_, i) => i % 4 === 0).map((p) => map(p).map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

async function rampChoice() {
    const world = new StubWorld();
    const flight = world.addStepFlight({ risers: [0.08, 0.196, 0.258], tread: 0.55 });
    const run = runWalk({
        world, count: 4, kinds, frames: 1500, seed: 'choice-ramp', steps: 'ramp', ladders: 'wait',
        script: (frame) => ({ speed: frame >= 60 && frame < 420 ? 1.2 : 0 }),
    });
    const end = run.log.at(-1);
    for (const g of end.gearlings) {
        assert.ok(Math.abs(g.pos[1] - flight.top) < 0.05, `${g.kind} did not reach ramp top`);
        assert.ok(distanceH(g.pos, g.target) < 1, `${g.kind} did not settle`);
    }
    const map = (p) => [85 + (p[0] + 3) * 95, 760 - p[2] * 75];
    const side = (p) => [830 + p[2] * 42, 760 - p[1] * 500];
    const body = [
        text(60, 45, 'Ramp beside the steps — each Gearling takes the side slope', 26, '#182028', 700),
        text(60, 70, 'Stub world only; no island ramp was added. Fixed 60 Hz, four kinds.', 15, '#52606b'),
    ];
    for (let i = 0; i < 3; i++) {
        const z0 = 2 + i * 0.55, z1 = 3.65;
        const a = map([-1, 0, z0]), b = map([1, 0, z1]);
        body.push(`<rect x="${a[0]}" y="${b[1]}" width="${b[0] - a[0]}" height="${a[1] - b[1]}" fill="${['#d8d0c2', '#bcb1a0', '#998873'][i]}" stroke="#776752"/>`);
    }
    const rampA = map([1.35, 0, 1.6]), rampB = map([1.35, 0, 4.05]);
    body.push(`<line x1="${rampA[0]}" y1="${rampA[1]}" x2="${rampB[0]}" y2="${rampB[1]}" stroke="#5f9e58" stroke-width="24" opacity="0.55"/>`);
    body.push(text(68, 110, 'stone steps', 16), text(480, 110, 'side ramp', 16, '#42753e'));
    body.push(pathLine(run.log.map((f) => f.child.pos), '#222222', 5, map));
    run.log[0].gearlings.forEach((g, i) => {
        body.push(pathLine(run.log.map((f) => f.gearlings[i].pos), colors[i], 3, map));
        const endPoint = map(end.gearlings[i].pos);
        body.push(`<circle cx="${endPoint[0]}" cy="${endPoint[1]}" r="7" fill="${colors[i]}"/>`, text(endPoint[0] + 10, endPoint[1] - 8, kinds[i], 15, colors[i], 700));
        body.push(pathLine(run.log.map((f) => f.gearlings[i].pos), colors[i], 2, side));
    });
    body.push(text(60, 810, 'Top-down: the steps are on the left, the green ramp is beside them.', 15, '#52606b'));
    body.push(text(830, 110, 'Height', 18, '#182028', 700), text(830, 790, '0 m', 13, '#52606b'), text(830, 285, '0.534 m', 13, '#52606b'));
    const file = join(out, 'ramp-beside-steps.png');
    await svgFile(file, 1200, 850, body.join(''));
    return { file, end: end.gearlings.map((g) => ({ kind: g.kind, pos: g.pos, gap: distanceH(g.pos, g.target) })) };
}

async function ladderChoice(mode) {
    const world = new StubWorld();
    const hoist = new RideFrame('hoist', (t) => ({ pos: [0, Math.max(0, t - 9) * 0.35, 3], rot: [0, 0, 0, 1] }), { minX: -3, maxX: 3, minZ: -2, maxZ: 2 });
    hoist.update(0); hoist.update(0);
    world.addDeck(hoist, { minX: -3, maxX: 3, minZ: -2, maxZ: 2 });
    const run = runWalk({
        world, count: 3, seed: `choice-ladder-${mode}`, steps: 'ramp', ladders: mode, frames: 961,
        script: (frame) => {
            hoist.update(frame * STEP);
            const climbing = frame >= 120;
            return {
                pos: climbing ? toWorld(hoist.pose, [0, 0, 0]) : [0, 0, 0],
                context: climbing ? { ladder: { foot: [0, 0, -1], top: [0, 3, -1], hoist: { frame: hoist } } } : {},
            };
        },
    });
    const end = run.log.at(-1);
    if (mode === 'wait') assert.ok(end.gearlings.every((g) => g.pos[1] < 0.02), 'Wait mode rose off the foot');
    else assert.ok(end.gearlings.every((g) => g.pos[1] > 0.8 && g.frame === 'hoist'), 'Hoist mode did not ride the frame');
    const map = (p) => [450 + p[0] * 100, 690 - p[1] * 135];
    const title = mode === 'hoist' ? 'At the ladder — Gearlings ride the hoist' : 'At the ladder — Gearlings wait at the foot';
    const body = [
        text(60, 48, title, 27, '#182028', 700),
        text(60, 74, 'Stub world with a real moving RideFrame. The child climbs; the machines do not teleport.', 15, '#52606b'),
        `<line x1="420" y1="150" x2="420" y2="690" stroke="#7d6a50" stroke-width="22"/>`,
    ];
    for (let y = 0; y <= 2.5; y += 0.5) {
        body.push(`<line x1="405" y1="${690 - y * 135}" x2="435" y2="${690 - y * 135}" stroke="#d2b987" stroke-width="8"/>`);
        body.push(text(330, 696 - y * 135, `${y.toFixed(1)} m`, 14, '#52606b'));
    }
    const platformY = hoist.pose.pos[1];
    body.push(`<rect x="390" y="${690 - platformY * 135 - 10}" width="220" height="20" rx="5" fill="#75919a"/>`);
    body.push(text(620, 700 - platformY * 135, 'hoist platform', 15, '#425d66'));
    const childPoint = map(end.child.pos);
    body.push(`<circle cx="${childPoint[0]}" cy="${childPoint[1]}" r="12" fill="#222222"/>`, text(childPoint[0] + 18, childPoint[1] - 12, 'child', 16, '#222222', 700));
    end.gearlings.forEach((g, i) => {
        const p = map(g.pos);
        body.push(`<circle cx="${p[0]}" cy="${p[1]}" r="10" fill="${colors[i]}"/>`, text(p[0] + 16, p[1] - 10, kinds[i], 15, colors[i], 700));
    });
    body.push(text(60, 790, mode === 'hoist' ? 'All three stand on the moving platform and keep their deck-local places.' : 'All three remain on the ground at the ladder foot while the child rises.', 16, '#52606b'));
    const file = join(out, `ladder-${mode}.png`);
    await svgFile(file, 1000, 850, body.join(''));
    return { file, end: end.gearlings.map((g) => ({ kind: g.kind, pos: g.pos, frame: g.frame })), platformY };
}

const report = {
    ramp: await rampChoice(),
    ladderHoist: await ladderChoice('hoist'),
    ladderWait: await ladderChoice('wait'),
};
writeFileSync(join(out, 'choices-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
