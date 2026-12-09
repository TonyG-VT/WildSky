// Lead-side WebGPU capture. Each screenshot advances exactly one animation sample, regardless of render speed.
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { openDir } from '../../studio-skills/build-checks/scripts/serve_dir.mjs';
import { parseGlb, Reference } from '../characters/page/lib/gltf.js';
import { gripWindow, rigidError } from './portable-grip.mjs';

const { values } = parseArgs({ options: {
    out: { type: 'string' }, look: { type: 'string', default: 'face' },
    move: { type: 'string', default: 'all' }, camera: { type: 'string', default: 'whole' }
} });
if (!values.out) throw new Error('Pass --out <new folder> for the films and measurements.');
if (!['all', 'body', 'face'].includes(values.look)) throw new Error('Use --look all, body or face.');
if (!['whole', 'side', 'left', 'right', 'feet'].includes(values.camera)) throw new Error('Unknown camera.');
const built = resolve(import.meta.dirname, 'dist');
const out = resolve(values.out);
const manifest = JSON.parse(await readFile(resolve(built, 'child-moves-2/moves.json'), 'utf8'));
const selected = manifest.clips.filter(c => values.move === 'all' || c.id === values.move);
if (!selected.length) throw new Error('No matching clip in moves.json.');
const bytes = await readFile(resolve(built, 'child-moves-2/child-moves.glb'));
const reference = new Reference(parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)));
for (const clip of selected) {
    if (!/^[a-z0-9-]+$/.test(clip.id)) throw new Error('Invalid filename in manifest.');
    const anim = reference.anims.get(clip.id);
    if (!anim || anim.channels.some(c => c.path !== 'weights' && !['LINEAR', 'STEP'].includes(c.interp))) {
        throw new Error(`${clip.id} cannot be sampled by the independent GLB reference`);
    }
}
const shakeProgram = '/Users/tony.guillaro/.claude/skills/build-checks/scripts/shake.py';
const python = '/Users/tony.guillaro/.local/opt/coacd-1.0.14/bin/python';
const ffmpeg = '/opt/homebrew/bin/ffmpeg';
await Promise.all([shakeProgram, python, ffmpeg].map(file => access(file)));
await mkdir(out); // This run owns a fresh folder and streams frames straight to the encoder.
const site = await openDir({
    dir: built, width: 1120, height: 848, channel: 'chrome', args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal']
});
const report = [];
const captions = [];

try {
    const models = values.look === 'all' ? ['face', 'body'] : [values.look];
    const url = new URLSearchParams({ film: '1', look: models[0], move: selected[0].id, camera: values.camera });
    const page = await site.open(`/?${url}`, { waitFor: '() => window.childMoves?.ready || window.childMoves?.error' });
    const start = await page.evaluate(() => ({ error: window.childMoves.error, webgpu: window.childMoves.webgpu }));
    if (start.error || !start.webgpu) throw new Error(start.error || 'WebGPU did not start.');
    for (const look of models) {
        for (const clip of selected) {
            await page.evaluate(([id, body]) => window.childMoves.select(id, body), [clip.id, look]);
            const name = `${look}-${clip.id}-${values.camera}`;
            const film = resolve(out, name + '.mp4');
            let worst = { metres: 0, frame: 1, node: '' };
            let maxBodyTravel = 0;
            const hold = gripWindow(clip);
            const socketProp = hold ? { framesHeld: 0, maxPositionErrorMm: 0, maxRotationErrorDeg: 0 } : null;
            async function* frames() {
                let first;
                for (let i = 0; i < clip.frames; i++) {
                    const { positions, portable } = await page.evaluate(n => window.childMoves.at(n), i);
                    first ??= positions;
                    const worlds = reference.worlds(clip.id, i / manifest.fps);
                    if (hold) {
                        const attached = i >= hold.first && i <= hold.last;
                        if (portable?.group !== hold.group || portable.attached !== attached) throw new Error('Incorrect visible prop parent on frame ' + (i + 1));
                        const expected = worlds[reference.graph.byName.get(hold.group).index];
                        const difference = rigidError(portable.matrix, expected);
                        if (!Number.isFinite(difference.metres + difference.degrees)) throw new Error('Non-finite portable prop');
                        socketProp.framesHeld += Number(attached);
                        socketProp.maxPositionErrorMm = Math.max(socketProp.maxPositionErrorMm, difference.metres * 1000);
                        socketProp.maxRotationErrorDeg = Math.max(socketProp.maxRotationErrorDeg, difference.degrees);
                    } else if (portable) throw new Error('Unexpected hand attachment on ' + clip.id);
                    for (const [node, actual] of Object.entries(positions)) {
                        const index = reference.graph.byName.get(node)?.index;
                        if (index === undefined) throw new Error('Missing reference node ' + node);
                        const matrix = worlds[index];
                        const err = Math.hypot(...actual.map((v, j) => v - matrix[12 + j]));
                        if (!Number.isFinite(err)) throw new Error(`Non-finite position: ${node}, frame ${i + 1}`);
                        if (err > worst.metres) worst = { metres: err, frame: i + 1, node };
                        if (node !== 'MoveProp') maxBodyTravel = Math.max(maxBodyTravel, Math.hypot(...actual.map((v, j) => v - first[node][j])));
                    }
                    // Wait for Chrome to present the WebGPU frame before capturing its surface.
                    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
                    yield await page.screenshot({ type: 'jpeg', quality: 88, animations: 'allow' });
                }
            }
            const encoder = spawn(ffmpeg, ['-n', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(manifest.fps),
                '-c:v', 'mjpeg', '-i', 'pipe:0', '-vf', 'scale=in_range=full:out_range=limited,format=yuv420p',
                '-c:v', 'libx264', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', film], { stdio: ['pipe', 'ignore', 'inherit'] });
            try {
                const [, [code]] = await Promise.all([pipeline(Readable.from(frames()), encoder.stdin), once(encoder, 'close')]);
                if (code !== 0) throw new Error('ffmpeg failed for ' + name);
            } finally {
                if (encoder.exitCode === null && encoder.signalCode === null) encoder.kill();
            }
            const check = spawnSync(python, ['-I', shakeProgram, film, '--json'], { encoding: 'utf8' });
            let shake;
            try { [shake] = JSON.parse(check.stdout); } catch { shake = { verdict: 'ERROR', why: [String(check.stderr || check.error)] }; }
            const passed = Math.abs(shake.fps - manifest.fps) < .01 &&
                shake.frames === clip.frames && worst.metres <= .001 && maxBodyTravel > .001 &&
                (!socketProp || (socketProp.maxPositionErrorMm <= 1 && socketProp.maxRotationErrorDeg <= .25));
            report.push({ look, clip: clip.id, view: values.camera, frames: clip.frames, fps: manifest.fps, webgpu: true, worstPositionError: worst, socketProp, maxBodyTravel, shake, passed });
            captions.push(`- ${name}.mp4 — ${clip.label}, ${look === 'face' ? 'Look 1 with the rigged face' : 'Look 1 body rig'}, ${values.camera} view.`);
            await writeFile(resolve(out, 'checks.json'), JSON.stringify(report, null, 2) + '\n');
            await writeFile(resolve(out, 'captions.md'), captions.join('\n') + '\n');
            console.log(`engine ${passed ? 'PASS' : 'REVIEW'} ${name} · raw film ${shake?.verdict} · maximum node error ${(worst.metres * 1000).toFixed(3)} mm`);
            if (!passed) process.exitCode = 1;
        }
    }
    const browser = { missing: site.missing, external: site.external, pageErrors: site.pageErrors, consoleErrors: site.consoleErrors };
    await writeFile(resolve(out, 'browser.json'), JSON.stringify(browser, null, 2) + '\n');
    if (Object.values(browser).some(values => values.length)) throw new Error('Browser reported errors; see browser.json.');
} finally {
    await site.close();
}
