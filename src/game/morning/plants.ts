import type { Entity } from 'playcanvas';
import built from '../../../engine-tests/greybox/data/built-pieces.json';
import { Plants } from '../../../engine-tests/greybox/page/plants.ts';
import type { Shell } from '../shell.ts';
import { containerFor } from './props.ts';

const base = import.meta.env.BASE_URL + 'morning-assets/';

/** The chooser and the visit share one Haven. Keep the spring and the plant
 * copies on the same terrain survey, including on a direct visit. */
export async function loadPlants(shell: Shell, root: Entity, springTree: Entity, placedUrl: string) {
    const { app, camera } = shell.stage;
    const { tier } = shell.params;
    const seats = built.collision.islandTiers[tier];
    const version = parseInt(built.pieces['aw-haven-plants'].version, 10);
    const plants = await Plants.load(
        app,
        { version, placedUrl, tier, base, heightBase: base, parent: root, hide: new Set(), seats },
        (url) => containerFor(app, url),
    );
    // The morning's WebGPU HDR target has no alpha channel. Keep the leaf
    // cutout, but skip the coverage flag that this target cannot use.
    if (shell.stage.device.isWebGPU) {
        for (const material of plants.materials) {
            if (!material.alphaToCoverage) continue;
            material.alphaToCoverage = false;
            material.update();
        }
    }
    // Every list of copies gets its buffer now, the ones nobody is near yet too, so the town's first look can draw them all.
    plants.showAllForWarmup(true);
    plants.showAllForWarmup(false);
    springTree.translate(0, seats.treeOffsets.AWST_YoungSpring, 0);
    const update = () => plants.update(camera.getPosition(), shell.clock.now / 1000);
    app.on('prerender', update);
    root.once('destroy', () => app.off('prerender', update));
}
