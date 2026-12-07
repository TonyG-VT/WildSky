// Makes the scene's model copies in out/models/ from the library copies (setup.sh puts them in library/):
// every texture larger than 2048 pixels is scaled down to 2048 (gltf-transform resize, Lanczos3), the rest is
// copied as it is. Why: the built Skywright and Rafi carry 8192 and 4096 pixel textures that the game won't
// ship (the direction lists "textures too big for the web" among their fixes, and the drop-in spec has the
// export tool size every texture from its render check). At 2048 pixels, uncompressed on the graphics chip, a
// texture holds the same bytes as the 4096-pixel KTX2 (ASTC 4x4) copy the export tool would make, and it costs
// more to read, so the stand-in errs on the heavy side for frame time. Nothing else in the files changes.
//
//   node engine-tests/frametime/prep.mjs            (from the worktree's root, after setup.sh)
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');
const LIB = join(HERE, 'library');
const OUT = join(HERE, 'out', 'models');
const CAP = 2048;
const CLI = join(ROOT, 'node_modules', '@gltf-transform', 'cli', 'bin', 'cli.js');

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
for (const id of readdirSync(LIB).sort()) {
    const dir = join(LIB, id);
    if (!statSync(dir).isDirectory()) continue;
    for (const name of readdirSync(dir)) {
        if (!name.endsWith('.glb')) continue;
        const src = join(dir, name);
        const dst = join(OUT, name);
        const before = imageSizes(src);
        const big = before.filter(([w, h]) => Math.max(w, h) > CAP).length;
        if (existsSync(dst) && statSync(dst).mtimeMs >= statSync(src).mtimeMs) {
            report.push({ id, file: name, images: before.length, scaled: big, bytes: statSync(dst).size, kept: true });
            continue;
        }
        if (big > 0) {
            execFileSync(process.execPath, [CLI, 'resize', src, dst, '--width', String(CAP), '--height', String(CAP)], { stdio: ['ignore', 'ignore', 'inherit'] });
        } else {
            copyFileSync(src, dst);
        }
        const after = imageSizes(dst);
        report.push({ id, file: name, images: before.length, scaled: big, largest_before: Math.max(0, ...before.flat()), largest_after: Math.max(0, ...after.flat()), bytes: statSync(dst).size });
    }
}
writeFileSync(join(OUT, 'prep.json'), JSON.stringify({ cap_px: CAP, files: report }, null, 2));
for (const r of report) console.log(`${r.file.padEnd(20)} images ${String(r.images).padStart(2)}  scaled ${r.scaled}  ${(r.bytes / 1e6).toFixed(1)} MB${r.kept ? ' (kept)' : ''}`);
