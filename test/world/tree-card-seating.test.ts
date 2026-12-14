import { AppBase, AppOptions, Asset, ContainerHandler, type ContainerResource, NullGraphicsDevice, RenderComponentSystem, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { seatFarCards } from '../../engine-tests/greybox/page/plants.ts';

function crossedTreeCards() {
    // The shipped glTF uses VEC3 normalized shorts, with eight bytes reserved for each vertex.
    const raw = new Int16Array(16 * 4);
    const indices = new Uint16Array(24);
    const card = [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7];
    for (let tree = 0; tree < 2; tree++) {
        indices.set(card.map(i => tree * 8 + i), tree * 12);
        for (let i = 0; i < 8; i++) {
            raw.set([i * 971 - 32767, (i % 2 ? 21000 : -32767) + tree * 1000, 32767 - i * 811, 12000 + i],
                (tree * 8 + i) * 4);
        }
    }
    const bytes = Buffer.concat([Buffer.from(raw.buffer), Buffer.from(indices.buffer)]);
    const gltf = {
        asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
        nodes: [{ name: 'far trees', mesh: 0, scale: [2, 3, 4] }],
        meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
        buffers: [{ byteLength: bytes.byteLength, uri: 'data:application/octet-stream;base64,' + bytes.toString('base64') }],
        bufferViews: [
            { buffer: 0, byteOffset: 0, byteLength: raw.byteLength, byteStride: 8 },
            { buffer: 0, byteOffset: raw.byteLength, byteLength: indices.byteLength }
        ],
        accessors: [
            { bufferView: 0, componentType: 5122, normalized: true, count: 16, type: 'VEC3',
                min: [-32767, -32767, 27090], max: [-25970, 22000, 32767] },
            { bufferView: 1, componentType: 5123, count: 24, type: 'SCALAR' }
        ]
    };
    return { contents: new TextEncoder().encode(JSON.stringify(gltf)).buffer, raw };
}

it.each([[false, false], [true, false], [true, true]])('shifts parsed tree cards vertically with WebGPU padding = %s, tilt = %s', async (webgpu, tilt) => {
    const device = new NullGraphicsDevice();
    const app = new AppBase(device.canvas);
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.componentSystems = [RenderComponentSystem];
    options.resourceHandlers = [ContainerHandler];
    app.init(options);
    // Exercise the real WebGPU glTF layout rules with CPU buffer storage.
    Object.assign(device, { isWebGPU: webgpu });
    try {
        const { contents, raw } = crossedTreeCards();
        const asset = new Asset('far trees', 'container', { url: 'trees.gltf', contents });
        app.assets.add(asset);
        const container = await new Promise<ContainerResource>((resolve, reject) => {
            asset.ready(() => resolve(asset.resource!));
            asset.once('error', reject);
            app.assets.load(asset);
        });
        const group = container.instantiateRenderEntity();
        app.root.addChild(group);
        const mesh = group.render!.meshInstances[0]!.mesh!;
        const components = mesh.vertexBuffer.format.elements.find(e => e.name === 'POSITION')!.numComponents;
        expect(components).toBe(webgpu ? 4 : 3);
        if (tilt) group.setLocalEulerAngles(33, -17, 45);
        const before = group.getWorldTransform().clone();
        seatFarCards(group, ['oak', 'pear'], { oak: -0.2, pear: 0.13 });
        const result: number[] = [];
        expect(mesh.getPositions(result)).toBe(16);
        if (!tilt) expect(group.getLocalScale().y).toBeGreaterThan(3); // The first tree crosses the quantized extent.
        for (let vertex = 0; vertex < 16; vertex++) {
            const at = vertex * components, src = vertex * 4;
            const original = new Vec3(raw[src], raw[src + 1], raw[src + 2]).divScalar(32767);
            const expected = before.transformPoint(original);
            expected.y += vertex < 8 ? -0.2 : 0.13;
            const moved = new Vec3(result[at], result[at + 1], result[at + 2]).divScalar(32767);
            expect(group.getWorldTransform().transformPoint(moved).distance(expected)).toBeLessThan(0.00025);
            expect(mesh.aabb.containsPoint(moved)).toBe(true);
            if (!tilt) {
                expect(result[at]).toBe(raw[src]);
                expect(result[at + 2]).toBe(raw[src + 2]);
            }
            if (components === 4) expect(result[at + 3]).toBe(raw[src + 3]);
        }
    } finally {
        app.destroy();
    }
});
