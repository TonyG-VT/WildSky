import {
    ContainerHandler, FILTER_LINEAR, FILTER_LINEAR_MIPMAP_LINEAR, FILTER_NEAREST, FILTER_NEAREST_MIPMAP_NEAREST,
    type AppBase, type Asset, type ContainerResource
} from 'playcanvas';
import type { TierId } from '../core/params.ts';

const MAX_ANISOTROPY: Record<TierId, number> = { low: 8, high: 16 };

/** Accepts both a loaded container and the texture list returned by the raw glTF parser. */
export function applyWorldAnisotropy(container: Pick<ContainerResource, 'textures'>, tier: TierId, deviceMax: number): void {
    const level = Math.max(1, Math.min(deviceMax, MAX_ANISOTROPY[tier]));
    for (const { resource: texture } of container.textures) {
        if (!texture?.mipmaps || texture.cubemap || texture.volume || texture.array) continue;
        if (texture.magFilter !== FILTER_LINEAR || texture.minFilter === FILTER_NEAREST || texture.minFilter === FILTER_NEAREST_MIPMAP_NEAREST) continue;

        // WebGPU needs linear min, mag and mip filters above 1x. At 1x keep the authored min filter.
        if (level > 1) texture.minFilter = FILTER_LINEAR_MIPMAP_LINEAR;
        texture.anisotropy = level;
        if (texture.device.isWebGPU && texture.renderVersionDirty === texture.device.renderVersion) {
            // PlayCanvas 2.24 compares versions with <. A group bound earlier this frame has
            // the same stamp as a change made by us or the glTF parser. Rebind it on next use.
            texture.renderVersionDirty = texture.device.renderVersion + 1;
        }
    }
}

/** Install as the world's container handler so direct ResourceLoader callers get the same sampler as registry callers. */
export function worldContainerHandler(tier: TierId): typeof ContainerHandler {
    return class extends ContainerHandler {
        constructor(app: AppBase) {
            super(app);
            const watchContainer = (asset: Asset) => {
                if (asset.type !== 'container') return;
                const apply = () => {
                    if (asset.resource) applyWorldAnisotropy(asset.resource as ContainerResource, tier, app.graphicsDevice.maxAnisotropy);
                };
                // Cached loads and externally parsed resources both use the asset's resource setter.
                const change = asset.on('change', (_asset: Asset, property: string) => {
                    if (property === 'resource' || property === 'resources') apply();
                });
                asset.once('remove', () => change.off());
                apply();
            };
            app.assets.on('add', watchContainer);
            app.assets.list().forEach(watchContainer);
        }

        override open(url: string, data: unknown, asset?: Asset): ContainerResource | null {
            const container: ContainerResource | null = super.open(url, data, asset);
            if (container) applyWorldAnisotropy(container, tier, this.app.graphicsDevice.maxAnisotropy);
            return container;
        }
    };
}
