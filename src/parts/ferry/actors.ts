import {
    BLEND_NORMAL, Color, Entity, Mesh, MeshInstance, Quat, StandardMaterial, TorusGeometry, Vec3,
    type GraphicsDevice,
} from 'playcanvas';
import { BOARD_MARKS, FERRY, HORN_PULL_DIRECTION, ferryBoard } from '../../../engine-tests/greybox/src/ferry.mjs';
import { smooth, type V3 } from '../../core/sky/vec.ts';
import type { WalkFrame } from '../../game/morning/island-walk.mjs';
import type { MorningWorld } from '../../game/morning/island-world.mjs';
import { containerFor, group, loadModel, shapes } from '../../game/morning/props.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { createBoy } from './actors-boy.ts';
import { helmWheel } from '../../direction/standins.ts';
import { createGale } from './actors-gale.ts';
import { createKnot } from './actors-knot.ts';

export interface ActorFrame {
    dt: number;
    time: number;
    frame: WalkFrame;
    position: V3;
    yaw: number;
    speed: number;
    grounded: boolean;
    line?: string | null;
    /** Negative before each event, then elapsed game seconds. */
    gust?: number;
    pull?: number;
    roughHorn?: boolean;
    gate?: number;
    hint?: boolean;
    help?: boolean;
    toHorn?: boolean;
    /** A live pose and optional target, both in the island frame. */
    shorePoint?: { position: V3; yaw: number; target?: V3 };
}

// Checked ferry FIELDS.md, scenes 05 and 12. The brass end, its target
// and its glint must share a height even as the rope length changes.
export function hornDrop(pull: number, roughHorn = false) {
    const rest = roughHorn ? -.20 : 0;
    return rest + HORN_PULL_DIRECTION[1] * .221 * smooth((pull - .12) / .33) * (1 - smooth((pull - .63) / .48));
}

function hornCord(root: Entity, mark: Entity, device: GraphicsDevice) {
    const horn = root.findByName('ferry.horn') as Entity;
    // Both display tiers group the mouth, rope and knob in one node. Move
    // the rope and knob instances only, leaving their shared meshes intact.
    const cord = group(horn, 'Cord');
    const knob = group(horn, 'Grip');
    for (const part of horn.render!.meshInstances) {
        if (part.material?.name === 'ferry-bal_rope') part.node = cord;
        if (part.material?.name === 'ferry-brass_old') part.node = knob;
    }

    const ring = Mesh.fromGeometry(device, new TorusGeometry({ tubeRadius: 0.045, ringRadius: 1, sides: 6, segments: 38 }));
    function pulse(name: string, color: string) {
        const node = group(root, name);
        const mat = new StandardMaterial();
        mat.emissive = new Color().fromString(color);
        mat.emissiveIntensity = 2;
        mat.useLighting = false;
        mat.depthWrite = false;
        mat.blendType = BLEND_NORMAL;
        mat.update();
        node.addComponent('render', { meshInstances: [new MeshInstance(ring, mat, node)], castShadows: false });
        node.once('destroy', () => mat.destroy());
        node.enabled = false;
        return { node, mat };
    }
    const call = pulse('Horn note', '#ffe8a1');
    const hint = pulse('Cord glint', '#ffd477');
    call.node.setLocalEulerAngles(0, 0, -90);
    const [x, y, z] = BOARD_MARKS['horn.pull'];
    return function pullCord({ time, pull = -1, hint: lit, help, roughHorn }: ActorFrame) {
        const dy = hornDrop(pull, roughHorn);
        const scale = 1 - dy / (1.549 - y);
        cord.setLocalScale(1, scale, 1);
        cord.setLocalPosition(0, 1.549 * (1 - scale), 0);
        knob.setLocalPosition(0, dy, 0);
        mark.setLocalPosition(x, y + dy, z);
        hint.node.enabled = !!lit;
        if (lit) {
            const r = (help ? 0.113 : 0.084) + 0.025 * Math.sin(time * 5);
            hint.node.setLocalPosition(x, y + dy, z);
            hint.node.setLocalScale(r, r, r);
            hint.node.setLocalEulerAngles(45, time * 75, 0);
        }
        const t = (pull - 0.45) / 1.1;
        call.node.enabled = t > 0 && t < 1;
        if (call.node.enabled) {
            const r = 0.16 + t * 0.47;
            call.node.setLocalPosition(0.80 + 1.57 * t, 1.645, 1.16);
            call.node.setLocalScale(r, r, r);
            call.mat.opacity = 0.84 * (1 - smooth(t));
            call.mat.update();
        }
    };
}

export async function createActors(shell: Shell, sky: Sky, world: MorningWorld) {
    const tier = shell.params.tier;
    const app = shell.stage.app;
    const ship = tier === 'high'
        ? new URL('../../../engine-tests/greybox/library/aw-haven-ferry/ferry-high.glb', import.meta.url).href
        : new URL('../../../engine-tests/greybox/library/aw-haven-ferry/ferry-low.glb', import.meta.url).href;
    const base = import.meta.env.BASE_URL + 'morning-assets/';
    const [root, playerModel, tasselModel] = await Promise.all([
        loadModel(app, ship, tier),
        containerFor(app, base + 'child.glb'),
        containerFor(app, base + 'tassel.glb'),
    ]);
    app.root.addChild(root);
    const gates = ['ferry.gate', 'ferry.gate.fore'].map(name => {
        const leaf = root.findByName(name)!;
        const open = leaf.getLocalRotation().clone();
        const rotation = new Quat();
        leaf.setLocalRotation(Quat.IDENTITY);
        return (amount: number) => leaf.setLocalRotation(rotation.slerp(Quat.IDENTITY, open, amount));
    });
    const hulls = ferryBoard().map(part => {
        const node = group(root, part.name);
        node.tags.add('ferry-hull', part.tag);
        Object.assign(node, { ferryPart: part });
        if (part.tag === 'gate-open') node.enabled = false;
        return { node, tag: part.tag };
    }).filter(h => h.tag === 'gate' || h.tag === 'gate-open');
    function mark(name: keyof typeof BOARD_MARKS) {
        return group(root, name, ...BOARD_MARKS[name]);
    }
    const wheel = mark('wheel'), horn = mark('horn.pull'), bow = mark('bow.stand'), gale = mark('gale.stand');
    Object.assign(horn, { pullDirection: new Vec3(...HORN_PULL_DIRECTION) });
    const wheelArt = root.findByName('ferry.wheel')!;
    wheelArt.reparent(wheel);
    wheelArt.setLocalPosition(...BOARD_MARKS.wheel.map(n => -n) as [number, number, number]);
    const rotors = ['port', 'starboard'].map(side => root.findByName('ferry.rotor.' + side)!);
    const cabinLamp = group(root, 'Cabin lamp', -4.6, FERRY.cabin.ceiling - 0.12, 0);
    cabinLamp.addComponent('light', { type: 'omni', color: new Color(1, 0.85, 0.6), intensity: 2.2, range: 6, castShadows: false });

    const make = shapes();
    const captain = createGale(gale, make);
    const { boy, pose } = createBoy(shell, root, make, playerModel, world);
    const { tassel, wake, companion } = createKnot(root, shell.stage.device, tasselModel);
    const soundHorn = hornCord(root, horn, shell.stage.device);
    sky.addWorldMaterials(root);
    let spin = 0;
    return {
        root, gale, boy, horn, wheel, bow, tassel, companion,
        update(frame: ActorFrame, poseChild = true) {
            const { gate = 0, time, dt } = frame;
            gates.forEach(turn => turn(gate));
            for (const { node, tag } of hulls) node.enabled = (tag === 'gate-open') === (gate >= 1);
            spin = (spin + dt * 215 * (1 - gate)) % 360;
            rotors.forEach((rotor, i) => rotor.setLocalEulerAngles(i ? spin : -spin, 0, 0));
            const angle = helmWheel(time) * (1 - gate);
            wheel.setLocalEulerAngles(angle * 180 / Math.PI, 0, 0);
            captain(frame, angle);
            if (poseChild) pose(frame);
            wake(frame);
            soundHorn(frame);
        },
        destroy() { root.destroy(); },
    };
}
