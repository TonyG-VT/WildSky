/** Keep the mill's material channels and named moving pieces in small, independent web files. */
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, weld } from '@gltf-transform/functions';

const mill = path.join(os.homedir(), 'ai-runs/aetherwild-world/windmill');
const source = path.join(mill, 'visit-parts-r1/source-glb');
const target = path.join(mill, 'game/visit-parts-r1');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
for (const file of (await fs.readdir(source)).filter(f => f.endsWith('.glb')).sort()) {
    const doc = await io.read(path.join(source, file));
    await doc.transform(weld(), dedup());
    const root = doc.getRoot();
    const color = new Set(root.listMaterials().map(m => m.getBaseColorTexture()));
    for (const texture of root.listTextures()) {
        if (texture.getSize()[0] <= 256) continue;
        const base = color.has(texture);
        const cap = base ? 512 : 256;
        const raster = sharp(texture.getImage()).resize(cap, cap, { fit: 'inside', withoutEnlargement: true });
        // glTF normals and packed metal/roughness need independent, lossless color channels.
        const encoded = base ? await raster.removeAlpha().jpeg({ quality: 88, chromaSubsampling: '4:4:4' }).toBuffer()
                             : await raster.png({ compressionLevel: 9 }).toBuffer();
        texture.setImage(encoded).setMimeType(base ? 'image/jpeg' : 'image/png');
    }
    await io.write(path.join(target, file), doc);
    console.log(file, (await fs.stat(path.join(target, file))).size);
}
