// Resolve the same locked files for a local visit and a self-contained build.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { existsSync, readFileSync, createReadStream } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { displayFiles } from '../../engine-tests/greybox/src/world-pieces.mjs';
import { verifyWorldFile, worldFileMessage } from '../game/check-world-files.mjs';
import { browserModel } from './browser-model.mjs';
const grey = fileURLToPath(new URL('../../engine-tests/greybox/', import.meta.url));
const lock = JSON.parse(readFileSync(resolve(grey, 'library.lock.json')));
// The cove and stone finish replaces only the display meshes. Keep the studio
// copies and their collision/placement files pinned to their original records.
const groundModels = JSON.parse(readFileSync(resolve(grey, 'data/ground-models.json')));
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
const assets = new Map();
const cache = resolve(grey, '../../node_modules/.cache/morning');
const built = JSON.parse(readFileSync(resolve(grey, 'data/built-pieces.json')));
function model(name, id, entry, limit = 512) {
    const replacement = groundModels[entry.path];
    if (replacement) entry = { ...replacement, path: '../../' + replacement.path };
    assets.set(name + '.glb', () => browserModel(lockedFile(id, entry), entry.sha256, cache, limit));
}
function displays(name, id, limit = 512) {
    const files = lock.entries[id].files;
    const { high, low } = displayFiles(id, files.map(f => f.path));
    if (name !== 'tree' && !low) throw new Error('Missing low tier for ' + id);
    model(name, id, files.find(f => f.path === high), limit);
    if (low) model(name + '-low', id, files.find(f => f.path === low));
}
function sidecar(id, name, output = name) {
    const entry = lock.entries[id].files.find(f => f.path.endsWith('/' + name));
    if (!entry) throw new Error('Missing ' + name + ' for ' + id);
    assets.set(output, () => lockedFile(id, entry));
}
const island = 'aw-haven-island-v25';
const plants = 'aw-haven-plants';
const houses = 'aw-haven-houses-v19';
const water = 'aw-haven-water-v10';
model('child', 'aw-skywright', cast['aw-skywright']);
// The tail the owner passed, with its strands. It is already in its game form, so it is served as it is.
assets.set('tassel.glb', () => lockedFile('tassel-strands', {
    path: '../../art/3d/tassel-strands/tassel-strands.glb',
    sha256: 'af6b32cca6ec4e006df62448a58c17c5b2204a6b1d7028536eb9579e2228f957',
}));
displays('island', island);
displays('houses', houses);
displays('plants', plants);
displays('river-stones', water);
// Keep both packed tiers and their matching per-vertex flow data together.
for (const [name, sha256] of Object.entries({
    'water-game-v13.glb': 'd1f997b33d36c7ace303406d4d9bdf613ea5e412c0565485a4e8f1a5670a779b',
    'water-game-lite-v13.glb': '2e9de88ca20697f09bf84092571a69333c009e1e213b27a0874e81d804fd70b6',
    'water-pieces-v13.json': '8bc3080b521e93916b3f4eac06ebe960eec00ddeae858b6e0912086b76dc87e1',
})) {
    assets.set(name, () => lockedFile('water-v13', { path: '../../art/3d/greybox/water-v13/' + name, sha256 }));
}
displays('tree', 'aw-haven-spring-tree');
displays('mill', 'aw-haven-windmill-v2');
displays('tower', 'aw-haven-clock-tower');
displays('square', 'aw-haven-square-v16', 2048);
displays('map-room', 'aw-haven-map-room', 2048);
sidecar('aw-haven-square-v16', 'square-v38-walk.json');
displays('bakery', 'aw-haven-bakery-v6');
displays('wayIn', 'aw-haven-way-in');
// These two models are already web-ready. Stage.initDecoders handles both
// meshopt and KTX2 with the local static Basis worker.
assets.set('roost.glb', () => resolve(grey, '../../art/3d/roost/roost-high.glb'));
assets.set('roost-low.glb', () => resolve(grey, '../../art/3d/roost/roost-low.glb'));
sidecar(houses, 'path-lamp-v37.bin', 'path-lamp-v37.glb');
sidecar(houses, 'path-lamp-seats.json');
for (const entry of lock.entries[plants].files) {
    const name = entry.path.split('/').pop();
    if (name.endsWith('.json')) sidecar(plants, name);
    if (name.startsWith('plants-kit-')) model(name.slice(0, -4), plants, entry);
}
for (const { scatterHeights } of Object.values(built.collision.islandTiers)) {
    assets.set(scatterHeights.file, () => lockedFile(plants, {
        ...scatterHeights, path: '../../art/3d/greybox/' + scatterHeights.file,
    }));
}
function lockedFile(id, entry) {
    let installed = resolve(grey, entry.path);
    // The cast has its own provenance outside the greybox lock. A self-contained
    // checkout can keep those two originals with the converted morning models.
    if (cast[id] && !existsSync(installed)) installed = resolve(cache, entry.path);
    const file = existsSync(installed)
        ? installed
        : entry.from?.startsWith('library:')
          ? resolve(registry, entry.from.slice(8))
          : entry.from?.startsWith('studio:')
            ? resolve(registry, '..', entry.from.slice(7))
            : entry.from?.slice(4);
    verifyWorldFile(installed, file, entry.sha256);
    return file;
}
function grassData() {
    const read = name => {
        const entry = lock.entries[island].files.find(f => f.path.endsWith('/' + name));
        return JSON.parse(readFileSync(lockedFile(island, entry)));
    };
    return JSON.stringify({ colours: read('grass-colours.json'), porches: read('porches-v19.json') });
}
// A web host sends model files as they are, so the build packs them; the page unpacks them (src/stage/download.ts).
// The two characters' files stay plain: packing saves little there, and checks open them straight from dist/.
const plain = ['child.glb', 'tassel.glb'];
const packed = (bytes) => promisify(gzip)(bytes, { level: 9 });
export function morningAssets() {
    // Each bake has its own Bullet heap. Share the result between visits
    // on a dev server, and regenerate both tiers on every production build.
    const routes = new Map();
    function returnGrid(tier) {
        if (!routes.has(tier)) {
            const script = resolve(grey, '../../tools/morning/return-grid.mjs');
            routes.set(tier, promisify(execFile)(process.execPath, [script, tier], {
                encoding: 'buffer', maxBuffer: 2 ** 21,
            }).then(({ stdout }) => stdout));
        }
        return routes.get(tier);
    }
    return {
        name: 'haven-morning-assets',
        configureServer(server) {
            const paths = new Map();
            server.middlewares.use('/morning-assets', async (req, res, next) => {
                const key = req.url?.split('?')[0].slice(1);
                const asset = assets.get(key);
                const tier = /^return-(high|low)\.bin$/.exec(key)?.[1];
                function failed(error) {
                    if (tier) routes.delete(tier);
                    paths.delete(key);
                    const message = worldFileMessage(error);
                    if (!message || res.headersSent) return next(error);
                    server.config.logger.error(message);
                    res.statusCode = 500;
                    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
                    res.end(message);
                }
                try {
                    if (key === 'grass.json') {
                        res.setHeader('Content-Type', 'application/json');
                        res.end(grassData());
                        return;
                    }
                    if (!asset && !tier) return next();
                    if (tier) {
                        res.setHeader('Content-Type', 'application/octet-stream');
                        res.end(await returnGrid(tier));
                        return;
                    }
                    if (!paths.has(key)) paths.set(key, asset());
                    const mime = key.endsWith('.glb') ? 'model/gltf-binary'
                        : key.endsWith('.json') ? 'application/json' : 'application/octet-stream';
                    res.setHeader('Content-Type', mime);
                    createReadStream(await paths.get(key)).on('error', failed).pipe(res);
                } catch (error) {
                    failed(error);
                }
            });
        },
        async generateBundle(_, bundle) {
            // A standalone loading page has no movement world to query.
            if ([...this.getModuleIds()].some(id => id.endsWith('/game/morning/movement-world.ts'))) {
                await Promise.all(['high', 'low'].map(async tier => {
                    const source = await returnGrid(tier);
                    this.emitFile({ type: 'asset', fileName: 'morning-assets/return-' + tier + '.bin', source });
                }));
            }
            this.emitFile({ type: 'asset', fileName: 'morning-assets/grass.json', source: grassData() });
            await Promise.all([...assets].map(async ([name, file]) => {
                const bytes = readFileSync(await file());
                this.emitFile({ type: 'asset', fileName: 'morning-assets/' + name, source: name.endsWith('.glb') && !plain.includes(name) ? await packed(bytes) : bytes });
            }));
            for (const file of Object.values(bundle))
                if (/haven-collision.*\.bin$/.test(file.fileName)) file.source = await packed(file.source);
        },
    };
}
