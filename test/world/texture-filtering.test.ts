import {
    AppBase, AppOptions, Asset, ContainerResource, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR,
    FILTER_LINEAR_MIPMAP_NEAREST, FILTER_NEAREST, FILTER_NEAREST_MIPMAP_LINEAR, FILTER_NEAREST_MIPMAP_NEAREST,
    NullGraphicsDevice, SHADERSTAGE_FRAGMENT, Texture, type StandardMaterial
} from 'playcanvas';
import { BindGroup } from 'playcanvas/build/playcanvas/src/platform/graphics/bind-group.js';
import { BindGroupFormat, BindTextureFormat } from 'playcanvas/build/playcanvas/src/platform/graphics/bind-group-format.js';
import { WebgpuGraphicsDevice } from 'playcanvas/build/playcanvas/src/platform/graphics/webgpu/webgpu-graphics-device.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { applyWorldAnisotropy, worldContainerHandler } from '../../src/world/texture-filtering.ts';

let device: NullGraphicsDevice;
let app: AppBase;

beforeEach(() => {
    device = new NullGraphicsDevice();
    app = new AppBase(device.canvas);
});

afterEach(() => app.destroy());

function startApp() {
    const options = new AppOptions();
    options.graphicsDevice = device;
    options.resourceHandlers = [worldContainerHandler('low')];
    app.init(options);
}

function textureAsset(options: ConstructorParameters<typeof Texture>[1] = {}) {
    const asset = new Asset('world texture', 'texture');
    asset.resource = new Texture(device, { width: 8, height: 8, ...options });
    app.assets.add(asset);
    return asset;
}

function containerWith(...textures: Asset<'texture'>[]) {
    const container = new ContainerResource();
    container.textures.push(...textures);
    return container;
}

it.each([
    ['high', 32, 16], ['low', 16, 8], ['high', 4, 4], ['low', 4, 4], ['low', 1, 1], ['high', 0, 1]
] as const)('caps the %s tier and device maximum %i at %ix', (tier, deviceMax, expected) => {
    startApp();
    const asset = textureAsset({ minFilter: FILTER_LINEAR_MIPMAP_NEAREST });
    applyWorldAnisotropy(containerWith(asset), tier, deviceMax);
    expect(asset.resource!.anisotropy).toBe(expected);
    expect(asset.resource!.minFilter).toBe(expected > 1 ? FILTER_LINEAR_MIPMAP_LINEAR : FILTER_LINEAR_MIPMAP_NEAREST);
});

it.each([FILTER_LINEAR_MIPMAP_NEAREST, FILTER_NEAREST_MIPMAP_LINEAR, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR])(
    'makes a mipmapped 2D texture with min filter %i trilinear', (minFilter) => {
        startApp();
        const asset = textureAsset({ minFilter });
        applyWorldAnisotropy(containerWith(asset), 'high', 16);
        expect([asset.resource!.minFilter, asset.resource!.magFilter, asset.resource!.anisotropy])
            .toEqual([FILTER_LINEAR_MIPMAP_LINEAR, FILTER_LINEAR, 16]);
    }
);

it.each([
    { mipmaps: false }, { numLevels: 1 }, { cubemap: true }, { volume: true, depth: 8 }, { arrayLength: 2 },
    { magFilter: FILTER_NEAREST }, { minFilter: FILTER_NEAREST }, { minFilter: FILTER_NEAREST_MIPMAP_NEAREST }
])('keeps the authored sampler for %o', (options) => {
    startApp();
    const asset = textureAsset({ minFilter: FILTER_LINEAR_MIPMAP_NEAREST, ...options });
    const { minFilter, magFilter, mipmaps, anisotropy } = asset.resource!;
    applyWorldAnisotropy(containerWith(new Asset('missing', 'texture'), asset), 'high', 16);
    expect(asset.resource).toMatchObject({ minFilter, magFilter, mipmaps, anisotropy });
});

it('sweeps existing containers and handles previously loaded resources added later', () => {
    const addLoadedContainer = (name: string) => {
        const asset = new Asset(name, 'container');
        const texture = textureAsset();
        asset.resource = containerWith(texture);
        asset.loaded = true;
        app.assets.add(asset);
        return texture.resource!;
    };
    const existing = addLoadedContainer('before');
    startApp();
    const late = addLoadedContainer('after');
    const parsed = new Asset('externally parsed', 'container');
    app.assets.add(parsed);
    const parsedTexture = textureAsset();
    parsed.resource = containerWith(parsedTexture);
    const standalone = textureAsset();
    const cubemap = new Asset('sky', 'cubemap');
    cubemap.resource = new Texture(device, { cubemap: true });
    app.assets.add(cubemap);
    expect([existing.anisotropy, late.anisotropy, parsedTexture.resource!.anisotropy]).toEqual([8, 8, 8]);
    expect([standalone.resource!.anisotropy, cubemap.resource.anisotropy]).toEqual([1, 1]);
});

// Feed the real glTF parser an in-memory image asset. Two materials share the first sampler;
// a second sampler on the same image makes PlayCanvas clone its texture.
it.each(['registry', 'direct'] as const)('filters a parsed glTF before the %s loader callback', async (path) => {
    startApp();
    const image = textureAsset();
    const material = { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } };
    const gltf = {
        asset: { version: '2.0' }, nodes: [], scenes: [{ nodes: [] }], images: [{ uri: 'in-memory.png' }],
        textures: [{ source: 0, sampler: 0 }, { source: 0, sampler: 1 }],
        samplers: [{ minFilter: 9985, magFilter: 9729 }, { minFilter: 9728, magFilter: 9728 }],
        materials: [material, material]
    };
    const file = { url: 'world.gltf', contents: new TextEncoder().encode(JSON.stringify(gltf)).buffer };
    const asset = new Asset('world', 'container', file);
    asset.options = {
        image: { processAsync: (_: unknown, done: (error: null, asset: Asset<'texture'>) => void) => done(null, image) }
    };
    app.assets.add(asset);
    let registryLoads = 0;
    app.assets.on('load', (loaded: Asset) => { if (loaded === asset) registryLoads++; });

    let levelInCallback: number | undefined;
    const container = await new Promise<ContainerResource>((resolve, reject) => {
        const onLoaded = (result: ContainerResource) => {
            levelInCallback = result.textures[0].resource!.anisotropy;
            resolve(result);
        };
        if (path === 'registry') {
            asset.ready(() => onLoaded(asset.resource!));
            asset.once('error', reject);
            app.assets.load(asset);
        } else {
            app.loader.load(file.url, 'container', (error, result) => error ? reject(error) : onLoaded(result), asset);
        }
    });
    expect(levelInCallback).toBe(8);
    expect(registryLoads).toBe(path === 'registry' ? 1 : 0);
    const [linear, nearest] = container.textures.map((a) => a.resource!);
    expect(linear).toMatchObject({ minFilter: FILTER_LINEAR_MIPMAP_LINEAR, anisotropy: 8 });
    expect(nearest).toMatchObject({ minFilter: FILTER_NEAREST, anisotropy: 1 });
    for (const mat of container.materials) expect((mat.resource as StandardMaterial).diffuseMap).toBe(linear);

    // A second asset for this URL goes straight to the cached resource, skipping the handler.
    linear.anisotropy = 1;
    const cached = new Asset('cached', 'container', file);
    app.assets.add(cached);
    app.assets.load(cached);
    expect(cached.resource).toBe(container);
    expect(linear.anisotropy).toBe(8);
});

it.each(['world rule', 'glTF parser'] as const)('rebinds the native sampler when the %s changes filtering in the same frame', (changedBy) => {
    startApp();
    const gpu = new WebgpuGraphicsDevice(device.canvas);
    // Keep PlayCanvas texture and bind-group implementations. Stand in for the browser's GPU allocations.
    const createBindGroup = vi.fn((descriptor: GPUBindGroupDescriptor) => descriptor);
    Object.assign(gpu, { wgpu: {
        createTexture: () => ({ createView: () => ({}), destroy() {} }),
        createSampler: (descriptor: GPUSamplerDescriptor) => descriptor,
        createBindGroupLayout: () => ({}), createBindGroup, destroy() {}
    } });
    vi.stubGlobal('GPUTextureUsage', { COPY_SRC: 1, COPY_DST: 2, TEXTURE_BINDING: 4, RENDER_ATTACHMENT: 16 });
    vi.stubGlobal('GPUShaderStage', { FRAGMENT: 2 });
    try {
        const asset = new Asset('prebound', 'texture');
        // Package-internal and bundled declarations represent the same device with separate private types.
        asset.resource = new Texture(gpu as unknown as Texture['device'], {
            width: 8, height: 8, minFilter: FILTER_LINEAR_MIPMAP_NEAREST, anisotropy: changedBy === 'glTF parser' ? 8 : 1
        });
        const format = new BindGroupFormat(gpu, [new BindTextureFormat('color', SHADERSTAGE_FRAGMENT)]);
        const group = new BindGroup(gpu, format);
        gpu.scope.resolve('color').setValue(asset.resource);
        group.update();
        const boundSampler = () => Array.from(createBindGroup.mock.lastCall![0].entries)[1].resource;
        expect(boundSampler()).toMatchObject({ maxAnisotropy: 1, mipmapFilter: 'nearest' });

        if (changedBy === 'glTF parser') asset.resource.minFilter = FILTER_LINEAR_MIPMAP_LINEAR;
        applyWorldAnisotropy(containerWith(asset), 'low', 16);
        group.commit();
        expect(boundSampler()).toMatchObject({ maxAnisotropy: 8, minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
        group.destroy();
        format.destroy();
        asset.resource.destroy();
    } finally {
        vi.unstubAllGlobals();
        gpu.destroy();
    }
});
