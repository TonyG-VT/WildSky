// The registered PlayCanvas app lets us inspect the real loaded assets, mesh buffers and upload calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';

export async function checkWorldDrawResources(page, tier) {
    const entry = JSON.parse(fs.readFileSync(new URL('../library.lock.json', import.meta.url))).entries['aw-haven-plants'];
    const display = entry.files.filter(file => file.path.includes('/plants-game-web-'));
    const low = display.find(file => file.path.includes('-low-')), high = display.find(file => !file.path.includes('-low-'));
    assert.ok(low && high && low.bytes < high.bytes, 'low must have a smaller placed-plant export');
    const expected = tier === 'low' ? low : high;

    const report = await page.evaluate(async () => {
        const app = globalThis.greyApp, game = window.__grey;
        const asset = app.assets.getByUrl(game.drawn.find(piece => piece.lane === 'plants').url);
        const loads = performance.getEntriesByType('resource').filter(r => r.name.includes('/plants-game-web-'));
        const runtime = app.assets.getByUrl('/art/3d/greybox/haven-runtime.glb');
        const oldUrl = '/art/3d/greybox/haven-greybox.glb';
        const greyAtBoot = performance.getEntriesByType('resource').some(r => r.name.endsWith(oldUrl));
        const survivorNames = runtime.resource.data.gltf.nodes.filter(n => n.mesh !== undefined).map(n => n.name).sort();
        const masonry = app.root.findByName('bridge.footing.masonry');
        const stone = masonry.render.meshInstances[0].material;
        const stoneFinish = {
            color: stone.diffuseMap?.name, relief: stone.normalMap?.name, variation: stone.diffuseVertexColor
        };
        const planted = asset.resource.data.gltf.nodes.map(n => n.name);

        // Exercise the costing toggle as well as the normal boot. Hold mesh references across the swap so
        // merely detaching an entity without releasing its render-asset/GPU references fails the test.
        await game.hideNow('drawn', true);
        const greyFootingShown = !masonry.enabled && app.root.findByName('bridge.footing').render.enabled;
        const comparison = app.assets.getByUrl(oldUrl);
        const oldMeshes = comparison.resource.renders.flatMap(a => a.resource.meshes);
        const oldChildren = [...comparison.resource.renders, ...comparison.resource.materials];
        await game.hideNow('drawn', false);
        const released = oldMeshes.every(m => !m.vertexBuffer && !m.indexBuffer.length) &&
            oldChildren.every(a => !a.resource && !app.assets.get(a.id)) && !app.assets.getByUrl(oldUrl);
        const survivors = runtime.resource.renders.flatMap(a => a.resource.meshes);
        const survivorsAlive = survivors.every(m => m.vertexBuffer && m.indexBuffer.length);
        const retainedBufferBytes = survivors.reduce((sum, m) => sum + m.vertexBuffer.numBytes +
            m.indexBuffer.reduce((total, buffer) => total + buffer.numBytes, 0), 0);

        const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
        const batch = app.root.findByName('mist.batch').render.meshInstances[0];
        const { mesh, material } = batch;
        const meshUpdate = mesh.update, materialUpdate = material.update;
        let uploads = 0, rebuilds = 0;
        mesh.update = function (...args) { uploads++; return meshUpdate.apply(this, args); };
        material.update = function (...args) { rebuilds++; return materialUpdate.apply(this, args); };
        const sample = async (frames, advance = false) => {
            uploads = 0; rebuilds = 0;
            for (let i = 0; i < frames; i++) { if (advance) game.step(1000 / 60); await frame(); }
            return { uploads, rebuilds, tint: [material.emissive.r, material.emissive.g, material.emissive.b] };
        };
        try {
            game.shot('eye-hill'); await sample(4);
            const still = await sample(12), moving = await sample(60, true);
            game.shot('island-from-above');
            const pan = await sample(4);
            game.setTime('dawn');
            const dawn = await sample(5), settledDawn = await sample(5);
            game.setTime('midday'); await sample(3);
            return { stoneFinish, greyFootingShown, masonryRestored: masonry.enabled, loads: loads.map(r => ({ path: new URL(r.name).pathname, bytes: r.decodedBodySize })),
                fullTree: planted.includes('AWP_Tree_L01_Wood'), mediumTree: planted.includes('AWP_Tree_L01_Wood_L1'),
                far: planted.includes('AWP_Far_11'), greyAtBoot, survivorNames, oldMeshes: oldMeshes.length,
                released, survivorsAlive, retainedBufferBytes, still, moving, pan, dawn, settledDawn };
        } finally { mesh.update = meshUpdate; material.update = materialUpdate; }
    });

    assert.deepEqual(report.loads, [{path: '/engine-tests/greybox/' + expected.path, bytes: expected.bytes}]);
    assert.equal(report.fullTree, tier === 'high');
    assert.ok(report.mediumTree && report.far);
    assert.equal(report.greyAtBoot, false);
    assert.deepEqual(report.survivorNames, ['bridge.footing.masonry', 'islet.rock', 'islet.top']);
    assert.ok(report.stoneFinish.color && report.stoneFinish.relief && report.stoneFinish.variation);
    assert.ok(report.greyFootingShown && report.masonryRestored);
    assert.ok(report.oldMeshes > 0 && report.released && report.survivorsAlive);
    assert.equal(report.still.uploads, 0);
    assert.equal(report.still.rebuilds, 0);
    const hz = tier === 'low' ? 20 : 30;
    assert.ok(report.moving.uploads >= hz - 1 && report.moving.uploads <= hz + 1, JSON.stringify(report.moving));
    assert.equal(report.moving.rebuilds, 0);
    assert.equal(report.pan.uploads, 1);
    assert.equal(report.dawn.uploads, 0);
    assert.ok(report.dawn.rebuilds > 0);
    assert.notDeepEqual(report.dawn.tint, report.still.tint);
    assert.equal(report.settledDawn.rebuilds, 0);
    return report;
}
