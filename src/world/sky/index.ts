// The sky, plugged into the game: made once at start (its shaders built behind the loading cover), its test place
// "sky-view", and its test hooks under window.__game.sky. The places that show the sky (Copy A's roost, the
// arrival) call `sky.show()` when they enter and `sky.hide()` when they leave, and set its controls.
import { Entity, StandardMaterial } from 'playcanvas';
import type { Shell } from '../../game/shell.ts';
import { createSky, type Sky } from './sky.ts';
import type { TimeName } from './times.ts';
import { createSkyView, DOCK_SECONDS } from './view.ts';

/** The sky's test place: open it with ?place=sky-view. */
export const SKY_VIEW_PLACE = 'sky-view';

export async function mountSky(shell: Shell): Promise<Sky> {
    const sky = await createSky(shell.stage, shell.clock, { tier: shell.params.tier === 'low' ? 'low' : 'high', onError: shell.onError });
    const view = createSkyView(shell.stage, shell.clock, sky);
    // Warm-up draws the hidden sky and lit proxies before any place enters. Seed both
    // the shared air and the sky materials, then leave haze and sunlight off at the title.
    sky.show();
    sky.hide();
    shell.stage.warm([...sky.materials, ...view.materials], [sky.root, view.root]);
    shell.places.add({
        id: SKY_VIEW_PLACE,
        enter() { view.enter(); },
        leave() { view.leave(); }
    });
    shell.hook('sky', {
        state: () => sky.state(),
        threads: () => sky.model.threadIds(),
        islands: () => sky.model.islands.map((i) => ({ id: i.id, kind: i.kind, at: i.at, across: i.across, source: i.source.kind })),
        setTimeOfDay: (v: number) => sky.setTimeOfDay(v),
        glideTimeOfDay: (v: number, s: number) => sky.glideTimeOfDay(v, s),
        /** The story's time of day (src/world/sky/times.ts): dawn or midday until the user passes the others. */
        setTime: (name: TimeName) => sky.setTime(name),
        glideTime: (name: TimeName, s: number) => sky.glideTime(name, s),
        time: () => sky.time(),
        /** The drifting cloud shadows by day: on or off, held still for a check, and what they are doing. */
        setCloudShadows: (on: boolean) => sky.setCloudShadows(on),
        holdCloudShadows: (x: number | null, z?: number) => sky.holdCloudShadows(x === null ? null : [x, z ?? 0]),
        cloudShadows: () => sky.cloudShadows(),
        setDrift: (v: number) => sky.setDrift(v),
        setVeil: (v: number, s?: number) => sky.setVeil(v, s),
        setSlack: (id: string, v: number, s?: number) => sky.setSlack(id, v, s),
        setIslandSurface: (kind: 'grey' | 'own') => sky.setIslandSurface(kind),
        /** Checks the cloud sea's drop-in: a plain grey square tile in place of a lesson's model. */
        dropInTile: (tile: number) => {
            const m = new StandardMaterial();
            m.diffuse.set(0.8, 0.8, 0.82);
            m.update();
            const t = new Entity('stand-in.cloud-tile');
            t.addComponent('render', { type: 'plane', material: m, castShadows: false });
            t.setLocalScale(tile, 1, tile);
            sky.useCloudSeaTile(t, tile, 5, true);
        },
        /** For measuring what the sky costs: its drawing off (its light stays) or on again. */
        drawn: (on: boolean) => { if (sky.shown()) sky.root.enabled = on; },
        view: {
            shots: () => view.shots(),
            shot: (name: string) => view.shot(name),
            dock: (seconds?: number) => view.dock(seconds ?? DOCK_SECONDS),
            at: (progress: number) => view.at(progress),
            progress: () => view.progress()
        }
    });
    return sky;
}
