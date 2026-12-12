import type { AppBase, Entity } from 'playcanvas';
import { Gearling, loadContainer, type Rig } from '../../actors/gearlings/gearling.js';
import { animate } from '../../actors/gearlings/motion.ts';
import bounds from '../../actors/gearlings/shell-bounds.json';
import { FOLLOWERS } from '../../companions/footprints.mjs';
import type { GearlingOutput } from '../../companions/index.mjs';
import { DEG, qYawPitchRoll } from '../../companions/math.mjs';
import type { TierId } from '../../core/params.ts';
import { gearling, group, type Shapes } from './props.ts';

const files = import.meta.glob<string>(
    ['../../../library/aw-gearling-*/*.glb', '../../../library/aw-gearling-*/rig-map.json'],
    { query: '?url', import: 'default', eager: true },
);

export interface Friend {
    entity: Entity;
    tick?: ReturnType<typeof animate>;
    draw(pose: GearlingOutput, time: number): void;
    destroy(): void;
}

function standIn(parent: Entity, make: Shapes): Friend {
    const entity = gearling(parent, make);
    const pivot = group(entity, 'Gearling sprung body');
    const wheels = entity.children.filter((c) => c.name === 'wheel');
    for (const part of [...entity.children]) {
        if (part !== pivot && part.name !== 'wheel') part.reparent(pivot);
    }
    return {
        entity,
        draw({ pos, yaw, body, wheelTurn }) {
            entity.setLocalPosition(...pos);
            entity.setLocalRotation(...qYawPitchRoll(yaw, 0, 0));
            pivot.setLocalPosition(0, body.lift, 0);
            pivot.setLocalEulerAngles(body.pitch, 0, body.roll);
            for (const wheel of wheels) wheel.setLocalEulerAngles(wheelTurn / DEG, 0, 0);
        },
        destroy: () => entity.destroy(),
    };
}

// Fetch just the requested slots. Wait for the entire group before attaching
// any player with a prerender listener to the scene.
export async function prepareFriends(app: AppBase, tier: TierId, count: number) {
    const models = await Promise.all(FOLLOWERS.slice(0, count).map(async ({ slug }) => {
        const dir = '../../../library/aw-gearling-' + slug + '/';
        const name = slug + (tier === 'low' ? '.lite.glb' : '.glb');
        const [loaded, response] = await Promise.all([
            loadContainer(app, files[dir + name], name),
            fetch(files[dir + 'rig-map.json']),
        ]);
        if (!response.ok) throw new Error(`Cannot load ${slug} rig (${response.status})`);
        const rig: Rig = await response.json();
        if (rig.slug !== slug) throw new Error(`Wrong rig for ${slug}`);
        return { slug, loaded, rig };
    }));
    return (parent: Entity, make: Shapes, index: number): Friend => {
        const model = models[index];
        if (!model) return standIn(parent, make);
        const { slug, loaded, rig } = model;
        // Crew kit fileCullBoxes over every clip at 15 Hz. Both copies have
        // the same shell bounds, including the folded and airborne poses.
        const player = new Gearling(app, loaded, rig, {
            parent, name: 'Gearling ' + slug, cullBoxes: bounds[slug],
            // Keep each blink pattern with its machine if the lineup changes.
            seed: Number(rig.id.split('.').at(-1)),
        });
        return {
            entity: player.entity,
            tick: animate(player),
            draw({ pos, yaw, body }, time) {
                player.entity.setLocalPosition(pos[0], pos[1] + body.lift, pos[2]);
                player.entity.setLocalRotation(...qYawPitchRoll(yaw, -body.pitch, body.roll));
                player.update(time);
            },
            destroy: () => player.destroy(),
        };
    };
}
