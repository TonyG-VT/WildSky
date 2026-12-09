// node engine-tests/greybox/test/texture-filtering.mjs
import assert from 'node:assert/strict';
import { FILTER_LINEAR_MIPMAP_LINEAR, FILTER_LINEAR_MIPMAP_NEAREST, SAMPLETYPE_FLOAT } from 'playcanvas';
import { frames, openPage } from '../serve.mjs';
import { checkWorldDrawResources } from './world-draw-resources.mjs';

// WebGPU doesn't expose the descriptor of a sampler or the entries in a bind group after creation.
function inspectWebGPU() {
    performance.setResourceTimingBufferSize(5000);
    globalThis[Symbol.for('playcanvas.inspector')] = { register(app) { globalThis.greyApp = app; } };
    // A rejected shadow pipeline can discard the entire frame while the page still reports ready.
    const errors = globalThis.worldGpuErrors = new Set();
    const requestDevice = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...args) {
        const device = await requestDevice.apply(this, args);
        device.addEventListener('uncapturederror', event => errors.add(event.error.message));
        return device;
    };
    const descriptors = globalThis.gpuDescriptors = new WeakMap();
    for (const method of ['createSampler', 'createBindGroup']) {
        const original = GPUDevice.prototype[method];
        GPUDevice.prototype[method] = function (descriptor) {
            const object = original.call(this, descriptor);
            descriptors.set(object, descriptor);
            return object;
        };
    }
}

for (const tier of ['low', 'high']) {
    const { page, browser, info } = await openPage({
        query: `?still=1&tier=${tier}`, width: 640, height: 360, build: tier === 'low', initScript: inspectWebGPU
    });
    try {
        assert.equal(info.failed, null);
        assert.equal(info.isWebGPU, true);
        const drawReport = await checkWorldDrawResources(page, tier);
        console.log(tier, 'world resources', JSON.stringify(drawReport));
        for (const time of ['golden-hour', 'dusk', 'midday']) {
            await page.evaluate(name => window.__grey.setTime(name), time);
            await frames(page, 4);
            const active = await page.evaluate(async () => {
                const app = globalThis.greyApp;
                await app.graphicsDevice.wgpu.queue.onSubmittedWorkDone();
                const counts = {};
                for (const { id, lane } of window.__grey.drawn) {
                    const piece = app.root.findByName('drawn.' + id);
                    const lit = piece.find(node => node.enabled && node.light?.enabled && node.name.startsWith('evening-light.'));
                    if (lit.length) counts[lane] = lit.length;
                }
                const houses = app.root.findByName('drawn.aw-haven-houses-v19');
                const rooms = houses.find(node => /^(house|outbuilding)\.[^.]+_room$/.test(node.name));
                const roomLight = rooms.flatMap(room => room.findComponents('render')
                    .flatMap(render => render.meshInstances.map(mesh => mesh.material.emissiveIntensity)));
                const bakery = app.root.findByName('drawn.aw-haven-bakery-v6');
                const displayLight = bakery.findByName('evening-light.bakery-display');
                const displayPane = bakery.findComponents('render').flatMap(render => render.meshInstances)
                    .find(instance => instance.material.name === 'AWB_shopglass');
                const paneCenter = displayPane.aabb.center;
                const displayOffset = displayLight?.getPosition().clone().sub(paneCenter);
                return { counts, roomLight, displayOffset: displayOffset?.toArray(), paneGlows: displayPane.material.emissive.r > 0,
                    errors: [...globalThis.worldGpuErrors] };
            });
            assert.deepEqual(active.errors, [], tier + ' GPU validation at ' + time);
            assert.equal(active.roomLight.length, 33);
            assert.ok(active.roomLight.every(strength => time === 'dusk' ? strength > 1 : strength === 1),
                tier + ' window-room light at ' + time);
            assert.deepEqual(active.counts, time === 'dusk' ? { houses: 36, bakery: 4, square: 4, 'way-in': 4 } : {});
            assert.equal(active.paneGlows, false, 'The bakery display glass must transmit the room light.');
            if (time === 'dusk') {
                const [x, y, z] = active.displayOffset;
                assert.ok(Math.hypot(x + 0.52, y - 0.55, z) < 0.001, 'The display light must sit inside the shop.');
            } else assert.equal(active.displayOffset, undefined);
        }
        const planting = await page.evaluate(() => window.__grey.grassPlant);
        assert.ok(planting.porchBladesRemoved > 0, 'grass still covers the laid porch stones');
        assert.ok(planting.rockMaterials.length > 0, 'the authored island rock finish was not applied');
        // A single-root Blender export can carry its entire world translation on
        // that root. Replacing the root pose puts the tower and mill on the roost.
        const poses = await page.evaluate(() => {
            const at = (id, child) => {
                const display = globalThis.greyApp.root.findByName('drawn.' + id);
                const p = display.findByName(child).getPosition();
                return [p.x, p.y, p.z];
            };
            return [
                at('aw-haven-clock-tower', 'clock_tower'),
                at('aw-haven-windmill-v2', 'windmill'),
                at('aw-haven-spring-tree', 'AWST_YoungSpring'),
                at('aw-barrel', 'barrel')
            ];
        });
        const expectedPoses = [[-84.75, 0, 8.75], [-86, 12, -48], [-86.25, tier === 'low' ? 20.233576 : 20.234371, -79.75], [26.262409, 1.026916, 13.042095]];
        for (const [i, pos] of poses.entries()) {
            assert.ok(Math.hypot(...pos.map((value, k) => value - expectedPoses[i][k])) < 0.001, `displaced piece at ${pos}`);
        }
        const report = await page.evaluate(async ({ sampleType, oldFilter }) => {
            const app = globalThis.greyApp;
            const device = app.graphicsDevice;
            device.wgpu.pushErrorScope('validation');
            const bakery = app.assets.getByUrl(window.__grey.drawn.find(piece => piece.id === 'aw-haven-bakery-v6').url);
            const textures = bakery.resource.textures.map(asset => asset.resource);
            const samplers = textures.map(texture => {
                const native = texture.impl.getSampler(device, sampleType);
                const { magFilter, minFilter, mipmapFilter, maxAnisotropy } = globalThis.gpuDescriptors.get(native);
                return { name: texture.name, filter: texture.minFilter, level: texture.anisotropy,
                    native: { magFilter, minFilter, mipmapFilter, maxAnisotropy } };
            });

            // Reuse a bakery texture through a second container asset. The cached load completes in
            // this frame, after the existing material has committed a native bind group at 1x.
            const material = bakery.resource.materials.map(asset => asset.resource).find(m => m.diffuseMap);
            const texture = material.diffuseMap;
            texture.anisotropy = 1;
            texture.minFilter = oldFilter;
            material.prepareForRender(device, app.scene);
            const group = material.uniformBufferBindGroup;
            group.dirty = true;
            group.commit();
            const slot = group.format.textureFormats[group.textures.indexOf(texture)].slot + 1;
            const boundLevel = () => {
                const { entries } = globalThis.gpuDescriptors.get(group.impl.bindGroup);
                const { resource } = entries.find(entry => entry.binding === slot);
                return globalThis.gpuDescriptors.get(resource).maxAnisotropy;
            };
            const before = boundLevel();
            const frame = device.renderVersion;
            const second = new bakery.constructor('shared bakery', 'container', { url: bakery.getFileUrl() });
            app.assets.add(second);
            await new Promise((resolve, reject) => {
                second.ready(resolve);
                second.once('error', reject);
                app.assets.load(second);
            });
            material.prepareForRender(device, app.scene);
            const sameFrame = device.renderVersion === frame;
            const after = boundLevel();
            return { max: device.maxAnisotropy, samplers, shared: second.resource === bakery.resource,
                sameFrame, before, after, validationError: (await device.wgpu.popErrorScope())?.message ?? null };
        }, { sampleType: SAMPLETYPE_FLOAT, oldFilter: FILTER_LINEAR_MIPMAP_NEAREST });

        assert.ok(report.max > 1);
        assert.equal(report.validationError, null);
        const expected = Math.min(report.max, tier === 'low' ? 8 : 16);
        assert.ok(report.samplers.length > 0, 'bakery has no textures');
        for (const texture of report.samplers) {
            assert.equal(texture.filter, FILTER_LINEAR_MIPMAP_LINEAR, texture.name);
            assert.equal(texture.level, expected, texture.name);
            assert.deepEqual(texture.native, {
                magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: expected
            }, texture.name);
        }
        assert.equal(report.shared, true, 'the two assets must share the same container');
        assert.equal(report.sameFrame, true, 'the cached load must occur in the same render frame');
        assert.equal(report.before, 1);
        assert.equal(report.after, expected, 'already-bound material retained its old sampler');
        console.log(`${tier}: ${report.samplers.length} bakery textures at ${expected}x (WebGPU device max ${report.max}), shared bind group 1x → ${report.after}x`);
    } finally {
        await browser.close();
    }
}
