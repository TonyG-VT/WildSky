// Repack only the embedded textures. The shell's CSP forbids the Basis worker's generated JS.
import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { readKtx2 } from './read-ktx2.mjs';

const pad = (n) => (4 - (n % 4)) % 4;
export async function browserModel(file, hash, cache, textureLimit = 512) {
    mkdirSync(cache, { recursive: true });
    const target = join(cache, hash + '-png' + textureLimit + '-v2.glb');
    if (existsSync(target)) return target;
    const source = readFileSync(file),
        jsonLength = source.readUInt32LE(12);
    const gltf = JSON.parse(source.subarray(20, 20 + jsonLength));
    // The places' slim files (KHR_meshopt_compression) are served as they are: the shell's own Basis worker reads their KTX2.
    if (!gltf.extensionsUsed?.includes('KHR_texture_basisu') || gltf.extensionsUsed.includes('KHR_meshopt_compression')) return file;
    const bin = source.subarray(28 + jsonLength),
        parts = [],
        ranges = [];
    let length = 0,
        cursor = 0;
    const convertedViews = new Set();
    for (const image of [...gltf.images]
        .filter((i) => i.mimeType === 'image/ktx2')
        .sort((a, b) => gltf.bufferViews[a.bufferView].byteOffset - gltf.bufferViews[b.bufferView].byteOffset)) {
        // A second named image can refer to the same byte range.
        if (convertedViews.has(image.bufferView)) {
            image.mimeType = 'image/png';
            continue;
        }
        convertedViews.add(image.bufferView);
        const view = gltf.bufferViews[image.bufferView],
            start = view.byteOffset ?? 0,
            end = start + view.byteLength;
        const input = bin.subarray(start, end),
            width = input.readUInt32LE(20),
            height = input.readUInt32LE(24);
        const raw = spawnSync('ktx', ['extract', '--transcode', 'rgba8', '--raw', '-', '-'], {
            input,
            maxBuffer: width * height * 4 + 65536,
        });
        const missing = raw.error?.code === 'ENOENT';
        if (raw.status !== 0 && !missing) throw new Error('ktx extract: ' + (raw.error ?? raw.stderr));
        const png = await sharp(missing ? await readKtx2(input) : raw.stdout, { raw: { width, height, channels: 4 } })
            .resize({ width: textureLimit, height: textureLimit, fit: 'inside', withoutEnlargement: true })
            .png()
            .toBuffer();
        parts.push(bin.subarray(cursor, start));
        length += start - cursor;
        const originalSize = end - start + pad(end);
        parts.push(png, Buffer.alloc(pad(png.length)));
        length += png.length + pad(png.length);
        cursor = start + originalSize;
        ranges.push({ after: cursor, delta: length - cursor });
        image.mimeType = 'image/png';
        view.byteLength = png.length;
    }
    parts.push(bin.subarray(cursor));
    function adjust(v) {
        if (!v || v.buffer !== 0) return;
        const old = v.byteOffset ?? 0;
        v.byteOffset = old + (ranges.findLast((r) => r.after <= old)?.delta ?? 0);
    }
    for (const v of gltf.bufferViews) {
        adjust(v);
        adjust(v.extensions?.EXT_meshopt_compression);
    }
    for (const t of gltf.textures) {
        const ext = t.extensions?.KHR_texture_basisu;
        if (ext) {
            t.source = ext.source;
            delete t.extensions.KHR_texture_basisu;
            if (!Object.keys(t.extensions).length) delete t.extensions;
        }
    }
    for (const k of ['extensionsRequired', 'extensionsUsed'])
        if (gltf[k]) gltf[k] = gltf[k].filter((v) => v !== 'KHR_texture_basisu');
    const packed = Buffer.concat(parts);
    gltf.buffers[0].byteLength = packed.length;
    const json = Buffer.from(JSON.stringify(gltf)),
        jlen = json.length + pad(json.length);
    const header = Buffer.from(source.subarray(0, 20)),
        binHead = Buffer.from(source.subarray(20 + jsonLength, 28 + jsonLength));
    header.writeUInt32LE(28 + jlen + packed.length, 8);
    header.writeUInt32LE(jlen, 12);
    binHead.writeUInt32LE(packed.length, 0);
    const tmp = target + '.' + process.pid;
    writeFileSync(tmp, Buffer.concat([header, json, Buffer.alloc(pad(json.length), 32), binHead, packed]));
    renameSync(tmp, target);
    return target;
}
