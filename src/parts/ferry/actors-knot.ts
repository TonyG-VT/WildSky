import {
    BLEND_NORMAL, Color, Mesh, MeshInstance, StandardMaterial, TorusGeometry,
    type ContainerResource, type Entity, type GraphicsDevice,
} from 'playcanvas';
import { BOARD_MARKS } from '../../../engine-tests/greybox/src/ferry.mjs';
import { createTassel } from '../../actors/tassel/index.ts';
import { clamp, lerp3, smooth, type V3 } from '../../core/sky/vec.ts';
import { group } from '../../game/morning/props.ts';
import type { ActorFrame } from './actors.ts';

// Hand off five metres out, while the glint is still beyond the bow.
const arrival = 0.4;

function looseEnd(root: Entity, device: GraphicsDevice) {
    const knot = group(root, 'Tangle');
    const tube = Mesh.fromGeometry(device, new TorusGeometry({ tubeRadius: 0.012, ringRadius: 0.133, segments: 32, sides: 8 }));
    function glow(tint: string) {
        const mat = new StandardMaterial();
        mat.emissive = new Color().fromString(tint);
        mat.emissiveIntensity = 2.6;
        mat.useLighting = false;
        mat.blendType = BLEND_NORMAL;
        mat.depthWrite = false;
        knot.once('destroy', () => mat.destroy());
        return mat;
    }
    const colors = [glow('#ffdb73'), glow('#a6f7ff'), glow('#fff1cd')];
    const coils = Array.from({ length: 7 }, (_, i) => {
        const ring = group(knot, 'Loose loop');
        ring.addComponent('render', {
            meshInstances: [new MeshInstance(tube, colors[i % 3], ring)], castShadows: false,
        });
        return ring;
    });
    const core = group(knot, 'Knot of light');
    core.addComponent('render', { type: 'sphere', material: colors[0], castShadows: false });
    knot.enabled = false;
    return (t: number, p: V3) => {
        knot.enabled = t >= 0 && t < arrival;
        if (!knot.enabled) return;
        knot.setLocalPosition(...p);
        const open = smooth(t / arrival);
        const pulse = 1 + 0.1 * Math.sin(t * 16);
        const radius = 0.17 * pulse * (1 - open);
        core.setLocalScale(radius, radius, radius);
        for (const mat of colors) {
            mat.opacity = 1 - open;
            mat.update();
        }
        coils.forEach((ring, i) => {
            const a = i * Math.PI * 2 / coils.length;
            const release = open * (0.31 + i * 0.026);
            const size = pulse * (1 - 0.92 * open);
            ring.setLocalScale(size * 0.79, size, size * 1.23);
            ring.setLocalEulerAngles(29 * i + 125 * t, 83 * i + t * 110, i * 60 - 180 * t);
            ring.setLocalPosition(release * Math.sin(a), release * Math.cos(a), 0.22 * release);
        });
    };
}

// Use the doorway when changing decks. The knot and Tassel are in ship space,
// so the ship's travel never adds false wind or speed to the tail.
function throughArch(here: V3, goal: V3): V3 {
    const inRoom = ([x, y]: V3) => x < -2.48 && y < 1.9;
    const inside = inRoom(here);
    if (inside === inRoom(goal)) return goal;
    if (inside) {
        if (Math.abs(here[2] + 0.62) > 0.24 && here[0] < -2.66) return [-2.91, 1.19, -0.62];
        return [-1.51, 1.19, -0.62];
    }
    if (here[0] < -2.39 && here[1] > 1.9) return [-1.07, 2.91, -0.62];
    if (Math.abs(here[2] + 0.62) > 0.265 || here[1] > 1.49) return [-1.69, 1.19, -0.62];
    return [-3.19, 1.19, -0.62];
}

// FIELDS, 18. Feed the rig the same world pose the stage draws. Never
// aim from the ferry's local shoulder or restart the swing every frame.
export function tailPointer(friend: Pick<ReturnType<typeof createTassel>,
    'lookAt' | 'place' | 'setTurn' | 'pointTail' | 'releaseTail'>, gaze: () => V3) {
    let pointed: V3 | undefined, ashore = false;
    return (shore: ActorFrame['shorePoint'], deckTarget?: V3) => {
        if (!!shore !== ashore) {
            ashore = !!shore;
            friend.lookAt(shore ? null : gaze);
        }
        if (shore) {
            friend.place(shore.position);
            friend.setTurn(shore.yaw * Math.PI / 180);
        }
        const target = shore ? shore.target : deckTarget;
        if (target !== pointed) {
            if (target) friend.pointTail(target);
            else friend.releaseTail();
            pointed = target;
        }
    };
}

export function createKnot(root: Entity, device: GraphicsDevice, model: ContainerResource) {
    const spin = looseEnd(root, device);
    const friend = createTassel(model, {
        seed: 'ferry', turnRoot: true, yaw: -2.3,
        float: { bobM: 0.027 }, mover: { followS: 0.36, maxSpeedMps: 4.9 },
    });
    root.addChild(friend.entity);
    friend.entity.enabled = false;
    const tassel = friend.parts.root;
    const light = group(root, 'Tassel light');
    light.addComponent('light', {
        type: 'omni', color: new Color(1, 0.72, 0.29), range: 1.29, intensity: 0, castShadows: false,
    });
    let gaze: V3 = [0, 0, 0];
    friend.lookAt(() => gaze);
    const aim = tailPointer(friend, () => gaze);
    let prior: string | undefined | null;
    let here: V3 = [0, 0, 0];
    // The stretch's stage flies Tassel itself (game/stretch-tassel.ts). The gust still brings it in along this path.
    let adopted = false, coming: V3 | undefined;
    const companion = { friend, adopt() { adopted = true; tassel.setLocalScale(1.55, 1.55, 1.55); }, arrival: () => coming };
    function wake({ dt, gust = -1, position, yaw, time, hint, help, toHorn = hint, line, shorePoint }: ActorFrame) {
        friend.entity.enabled = gust >= arrival;
        if (gust < 0) { spin(gust, here); return; }
        const [x, y, z] = position;
        const impact: V3 = [x + 0.115, y + 1.205, z + 0.124];
        const remaining = Math.max(0, 1 - gust / 1.2);
        const rebound = smooth((gust - 1.2) / 0.92);
        if (gust <= 1.2) {
            here = [impact[0] + remaining * 7.5, impact[1] + remaining ** 2 * 2.9,
                impact[2] + remaining * (1.78 + 0.88 * Math.sin(gust * 6.4))];
        } else if (gust < 2.12) {
            here = lerp3(impact, [x + 0.41, y + 1.32, z + 0.69], rebound);
            here = [here[0], here[1] + Math.sin(rebound * Math.PI) * 0.261, here[2]];
        }
        spin(gust, here);
        coming = gust < 2.12 ? here : undefined;
        if (friend.entity.enabled && !adopted) {
            const size = 1.55;
            tassel.setLocalScale(size, size, size);
            const direction = yaw * Math.PI / 180;
            const cabin = x < -2.48 && y < 1.72;
            const side = cabin ? 0.425 : 0.653;
            const xOffset = 0.33 * Math.sin(direction) - side * Math.cos(direction);
            const zOffset = 0.33 * Math.cos(direction) + side * Math.sin(direction);
            const shoulder: V3 = [
                cabin ? clamp(x + xOffset, -5.69, -2.73) : Math.max(y < 1.88 ? -2.16 : -5.97, x + xOffset),
                cabin ? 1.29 : y + 1.29 + 0.047 * Math.sin(time * 1.98),
                clamp(z + zOffset, cabin ? -0.83 : -1.97, cabin ? 0.83 : 1.97),
            ];
            const target = help ? BOARD_MARKS[toHorn ? 'horn.pull' : 'bow.stand'] as [number, number, number] : undefined;
            const goal: V3 = target ? (toHorn ? [0.9, 1.38, 0.91] : [5.53, 1.31, 0.51]) : shoulder;
            gaze = [x, y + 1.076, z];
            if (!shorePoint) {
                if (gust < 2.12) friend.place(here);
                else friend.moveTo(throughArch(here, goal));
            }
            aim(shorePoint, target);
            if (line !== prior) {
                if (line === '1.30' || line === '1.35') friend.wiggle();
                if (line === '1.15' || line === '1.29') friend.flick();
                prior = line;
            }
            friend.setWind(cabin ? [0, 0, 0] : [-1.8, 0.28, 0.38]);
            here = friend.update(dt).root.t;
        }
        if (adopted && gust >= arrival) light.setPosition(tassel.getPosition());
        else if (shorePoint) light.setPosition(...here);
        else light.setLocalPosition(...here);
        light.light!.intensity = 1.52 * (1 - smooth((gust - 1.36) / 0.84)) + 0.385 + 0.07 * Math.sin(time * 5);
    }
    return { tassel, wake, companion };
}
