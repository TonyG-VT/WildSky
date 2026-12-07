// Copy A's model copies for the browser: every built piece Copy A draws, from the library's own files (`library use`
// put them in art/3d/lib/<id>/, recorded in library.lock.json) and Rafi's stand-in (art/3d/standins/rafi/), written
// to art/3d/game/ with every texture larger than 2048 pixels scaled down to 2048 (gltf-transform resize, Lanczos3);
// nothing else in a file changes (nodes, names, extras, clips and collision stay as built). Why: the built
// Skywright and Rafi carry 8192- and 4096-pixel textures (the direction lists "textures too big for the web" among
// their fixes); the export tool's KTX2 copies wait for the pieces the studio builds itself. Same cap as the
// frame-time proof (engine-tests/frametime/prep.mjs). A copy newer than its source is kept.
//
//   node tools/game/copy-a-models.mjs          (from the repo's root)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'art', '3d', 'game');
const CAP = 2048;
const CLI = join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');

/** Where each copy comes from: the library's files, and the stand-ins made for Copy A. */
const SOURCES = [];
for (const id of readdirSync(join(ROOT, 'art', '3d', 'lib')).sort()) {
    for (const name of readdirSync(join(ROOT, 'art', '3d', 'lib', id))) if (name.endsWith('.glb')) SOURCES.push({ id, src: join(ROOT, 'art', '3d', 'lib', id, name), name });
}
SOURCES.push({ id: 'standin-rafi', src: join(ROOT, 'art', '3d', 'standins', 'rafi', 'rafi.glb'), name: 'rafi.glb' });
SOURCES.push({ id: 'standin-chalk-stick', src: join(ROOT, 'art', '3d', 'standins', 'chalk-stick', 'chalk-stick.glb'), name: 'chalk-stick.glb' });

function imageSizes(file) {
    const b = readFileSync(file);
    const jl = b.readUInt32LE(12);
    const j = JSON.parse(b.subarray(20, 20 + jl).toString());
    const bin = 20 + jl + 8;
    return (j.images || []).map((im) => {
        const bv = j.bufferViews[im.bufferView];
        const s = b.subarray(bin + (bv.byteOffset || 0), bin + (bv.byteOffset || 0) + bv.byteLength);
        if (s[0] === 0x89) return [s.readUInt32BE(16), s.readUInt32BE(20)];
        let i = 2;
        while (i < s.length) {
            if (s[i] !== 0xff) { i++; continue; }
            const m = s[i + 1];
            if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [s.readUInt16BE(i + 7), s.readUInt16BE(i + 5)];
            i += 2 + s.readUInt16BE(i + 2);
        }
        return [0, 0];
    });
}

mkdirSync(OUT, { recursive: true });
const report = [];
for (const { id, src, name } of SOURCES) {
    const dst = join(OUT, name);
    const before = imageSizes(src);
    const big = before.filter(([w, h]) => Math.max(w, h) > CAP).length;
    if (!(existsSync(dst) && statSync(dst).mtimeMs >= statSync(src).mtimeMs)) {
        if (big > 0) execFileSync(process.execPath, [CLI, 'resize', src, dst, '--width', String(CAP), '--height', String(CAP)], { stdio: ['ignore', 'ignore', 'inherit'] });
        else copyFileSync(src, dst);
    }
    const after = imageSizes(dst);
    report.push({ id, file: `art/3d/game/${name}`, from: src.slice(ROOT.length + 1), images: before.length, scaled: big, largest_before: Math.max(0, ...before.flat()), largest_after: Math.max(0, ...after.flat()), bytes: statSync(dst).size });
}
writeFileSync(join(OUT, 'copies.json'), JSON.stringify({ about: 'Made by tools/game/copy-a-models.mjs: textures over 2048 px scaled to 2048, nothing else changed.', cap_px: CAP, files: report }, null, 2) + '\n');
for (const r of report) console.log(`${r.file.padEnd(34)} images ${String(r.images).padStart(2)}  scaled ${r.scaled}  ${(r.bytes / 1e6).toFixed(1)} MB`);
