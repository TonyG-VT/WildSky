// node engine-tests/gearlings/hopper-proof/jump.mjs WORK
// Put the output of measure.mjs in WORK/measure.json before recording.
// This uses the same no-port page, clock, model and shake check as the kit.
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPage } from '../run.mjs';
import { measure } from '../library/rh-camera-motion/camera-motion.mjs';
import { fps, contactTolerance } from './geometry.mjs';

const work = resolve(process.argv[2]);
const modelDir = join(work, 'model');
const here = dirname(fileURLToPath(import.meta.url));
const outfit = join(work, '../stage/library/char-child-outfit');
const media = join(work, 'media');
const films = join(media, 'films');
const stills = join(work, '../pictures');
const source = join(work, 'jump-frames');
const proof = JSON.parse(readFileSync(join(work, 'measure.json')));
const { pad, frames, apex, touchdown, compression } = proof.landing;
const bytes = readFileSync(join(modelDir, 'hopper.glb'));
assert.equal(proof.webSha256, createHash('sha256').update(bytes).digest('hex'));
for (const dir of [films, stills, source]) mkdirSync(dir, { recursive: true });
// Keep the support post clear of the legs. Include the next two pads for scale.
const cam = { target: [.42, .41, 0], yaw: -4, pitch: 7, fov: 21, distance: 3.25 };
// Leave room for the boy's boots and head and the upper row at 1.20 m.
const scaleCam = { target: [.18, .61, 0], yaw: 12, pitch: 8, fov: 19, distance: 4.65 };
const session = await openPage({ model: 'hopper', modelDir, copy: 'web', studio: true });
const { page, state, missing, outside, consoleErrors } = session;
const save = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
const report = async () => ({
    device: state.device, pageErrors: await page.evaluate(() => window.__gt.errors),
    consoleWarnings: await page.evaluate(() => window.__gt.warnings),
    consoleErrors, missing, requestsOutside: outside, copy: 'web', fileBytes: bytes.length
});
const contacts = {}, poses = [], readback = [];
try {
    assert.ok(state.ready && state.device.isWebGPU, JSON.stringify(state));
    // Serve only the named local files. All other URLs retain the kit's routes.
    for (const [name, base] of [['stage.mjs', here], ['geometry.mjs', here],
        ['child-clothed-rigged.glb', outfit], ['filter-fabric16c.mjs', outfit], ['pose-clothing.mjs', outfit]]) {
        await page.route('http://localhost/fixture/' + name, route => route.fulfill({
            path: join(base, name), contentType: name.endsWith('glb') ? 'model/gltf-binary' : 'text/javascript'
        }));
    }
    await page.evaluate(async () => { window.fixture = await import('/fixture/stage.mjs'); });
    const step = (frame, camera) => page.evaluate(([f, c]) => window.fixture.step(f, c), [frame, camera]);
    const picture = async (name, r) => {
        await page.screenshot({ path: join(stills, name + '.png') });
        save(join(stills, 'log-' + name + '.txt'), { ...await report(), result: r });
    };
    await step(0, cam);
    for (const expected of frames) {
        const f = expected.frame;
        const r = await step(f, cam);
        const [layer] = r.state.layers;
        assert.equal(layer.name, 'jump');
        assert.ok(Math.abs(layer.t - expected.clipTime) < .001 && layer.weight === 1, 'Wrong pose at ' + f);
        const floor = f > apex ? pad.top : 0;
        assert.equal(r.closed, expected.closed);
        assert.ok(Math.abs(expected.coreY - r.coreY) < contactTolerance, 'Body height at ' + f);
        assert.ok(Math.abs(expected.y - r.offset) < contactTolerance, 'Parent placement at ' + f);
        const gaps = {};
        for (const [name, y] of Object.entries(r.raw.low)) {
            assert.ok(Math.abs(y - expected.raw.low[name]) < contactTolerance, name + ' file vs engine at ' + f);
            const gap = gaps[name] = y + r.offset - floor;
            assert.ok(gap >= -1e-7, name + ' through support at ' + f);
            if (f >= touchdown) assert.ok(gap <= contactTolerance, name + ' floating at ' + f);
            if (f > apex && gap <= contactTolerance) contacts[name] ??= f;
        }
        assert.ok(r.raw.other + r.offset > floor, 'Body contact at ' + f);
        if (r.closed > 0) assert.ok(r.raw.min + r.offset >= pad.top - 1e-7, 'Leaf contact on ascent');
        readback.push({ f, clipTime: expected.clipTime, engineTime: r.T, gaps, offset: r.offset, coreY: r.coreY,
            closed: r.closed, supportY: floor, minBodyY: r.raw.other + r.offset,
            soleClearanceAboveTop: r.raw.min + r.offset - pad.top });
        poses.push(r.pose);
        await page.screenshot({ path: join(source, String(f).padStart(3, '0') + '.png') });
        if (f === apex) await picture('jump', r);
        if (f === compression) await picture('landing', r);
    }
    assert.equal(Object.keys(contacts).length, 4);
    assert.ok(Object.values(contacts).every(f => f === touchdown));
    await page.evaluate(() => window.fixture.addBoy());
    await step(apex, scaleCam);
    await picture('jump-scale', await step(apex, scaleCam));
    await picture('landing-scale', await step(compression, scaleCam));
    await picture('counted', await page.evaluate(c => window.fixture.counted(c), scaleCam));
    const status = await report();
    save(join(media, 'jump-engine.json'), { ...status, contacts, readback });
    for (const key of ['pageErrors', 'consoleErrors', 'missing', 'requestsOutside']) assert.deepEqual(status[key], []);
    save(join(films, 'jump-camera.json'), poses);
    const film = join(films, 'jump.mp4');
    const encode = spawnSync('/opt/homebrew/bin/ffmpeg', ['-nostdin', '-loglevel', 'error', '-y',
        '-framerate', String(fps), '-i', join(source, '%03d.png'), '-frames:v', String(poses.length),
        '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', film],
    { encoding: 'utf8' });
    assert.equal(encode.status, 0, encode.stderr);
    const test = spawnSync(join(homedir(), '.local/opt/coacd-1.0.14/bin/python'),
        ['-I', join(homedir(), '.claude/skills/build-checks/scripts/shake.py'), film, '--json'], { encoding: 'utf8' });
    const [shake] = JSON.parse(test.stdout);
    const result = { film, frames: poses.length, seconds: poses.length / fps, shake, shakeExit: test.status,
        shakePass: test.status === 0, camera: measure(poses).worst, contacts, webSha256: proof.webSha256 };
    save(join(media, 'film-jump.json'), { ...status, result });
    console.log(JSON.stringify({ contacts, shake }));
    assert.equal(test.status, 0, test.stderr || 'Shake check failed');
} finally {
    await session.browser.close();
}
