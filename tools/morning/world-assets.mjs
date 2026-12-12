// Use the selected island tier and keep the other places on their current files. A production build is self-contained.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, createReadStream } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { displayFiles } from '../../engine-tests/greybox/src/world-pieces.mjs';
import { browserModel } from './browser-model.mjs';
const grey = fileURLToPath(new URL('../../engine-tests/greybox/', import.meta.url));
const lock = JSON.parse(readFileSync(resolve(grey, 'library.lock.json')));
const registry = process.env.AW_STUDIO_LIBRARY ?? resolve(homedir(), 'Code/nerdy-games/library');
const castLock = JSON.parse(readFileSync(resolve(grey, '../walkin-device/library.lock.json')));
const skywright = castLock.entries['aw-skywright'].files[0];
const cast = {
    'aw-skywright': skywright,
    'aw-tassel': {
        path: 'library/aw-tassel/tassel.glb',
        from: 'studio:aetherwild/art/3d/m1/characters/tassel.glb',
        sha256: '1f916242114e36d0646052690858e6a8aec46dadbcc66b796c7d204eb3d67f72',
    },
};
const island = 'aw-haven-island-v25';
const terrain = displayFiles(island, lock.entries[island].files.map(f => f.path));
if (!terrain.low) throw new Error('Haven needs both island tiers');
// Keep island.glb for the default tier and the companion film tool.
const models = {
    child: 'aw-skywright',
    tassel: 'aw-tassel',
    mill: 'aw-haven-windmill-v2',
    square: 'aw-haven-square-v16',
    island,
    'island-low': island,
    water: 'aw-haven-water-v10',
    tower: 'aw-haven-clock-tower',
    houses: 'aw-haven-houses-v19',
    tree: 'aw-haven-spring-tree',
    bakery: 'aw-haven-bakery-v6',
    wayIn: 'aw-haven-way-in',
};
async function source(key) {
    const id = models[key];
    const files = lock.entries[id]?.files;
    const entry = id === island
        ? files.find(f => f.path === (key === 'island-low' ? terrain.low : terrain.high))
        : cast[id] ?? files.find(f => f.path.endsWith('-low.glb')) ?? files.find(f => f.path.endsWith('.glb'));
    return browserModel(lockedFile(id, entry), entry.sha256, resolve(grey, '../../node_modules/.cache/morning'));
}
function lockedFile(id, entry) {
    const installed = resolve(grey, entry.path);
    const file = existsSync(installed)
        ? installed
        : entry.from.startsWith('library:')
          ? resolve(registry, entry.from.slice(8))
          : entry.from.startsWith('studio:')
            ? resolve(registry, '..', entry.from.slice(7))
            : entry.from.slice(4);
    if (createHash('sha256').update(readFileSync(file)).digest('hex') !== entry.sha256)
        throw new Error('Restore the locked world file for ' + id);
    return file;
}
function grassData() {
    const read = name => {
        const entry = lock.entries[models.island].files.find(f => f.path.endsWith('/' + name));
        return JSON.parse(readFileSync(lockedFile(models.island, entry)));
    };
    return JSON.stringify({ colours: read('grass-colours.json'), porches: read('porches-v19.json') });
}
export function morningAssets() {
    return {
        name: 'haven-morning-assets',
        configureServer(server) {
            const paths = new Map();
            server.middlewares.use('/morning-assets', async (req, res, next) => {
                const key = req.url
                    ?.split('?')[0]
                    .slice(1)
                    .replace(/\.glb$/, '');
                if (key === 'grass.json') {
                    res.setHeader('Content-Type', 'application/json');
                    res.end(grassData());
                    return;
                }
                if (!Object.hasOwn(models, key)) return next();
                if (!paths.has(key)) paths.set(key, source(key));
                res.setHeader('Content-Type', 'model/gltf-binary');
                createReadStream(await paths.get(key))
                    .on('error', next)
                    .pipe(res);
            });
        },
        async generateBundle() {
            this.emitFile({ type: 'asset', fileName: 'morning-assets/grass.json', source: grassData() });
            for (const key of Object.keys(models))
                this.emitFile({
                    type: 'asset',
                    fileName: 'morning-assets/' + key + '.glb',
                    source: readFileSync(await source(key)),
                });
        },
    };
}
