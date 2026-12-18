import {
    Quat, SEMANTIC_BLENDINDICES, SEMANTIC_BLENDWEIGHT, Vec3,
    type AnimComponent, type GraphNode, type MeshInstance,
} from 'playcanvas';
import type { ChildPose } from '../../core/child-pose.ts';
import { measureStride, type Footwork } from './ground-gait.ts';
import { footPlacement, type Floor } from './foot-placement.ts';
import { meshPositions } from './mesh-positions.ts';

interface Influence {
    matrix: Float32Array;
    point: Vec3;
    weight: number;
}

// Bind each boot vertex once, including the toes. The low point can move from
// heel to toe during a stride, so measuring just the ankle misses some contacts.
function bootVertices(feet: GraphNode[], meshes: MeshInstance[]) {
    const boots = feet.map((): Influence[][] => []);
    const bones = new Set<GraphNode>();
    const point = new Vec3();
    for (const { mesh, skinInstance: skin } of meshes) {
        if (!mesh || !skin) continue;
        const owner = skin.bones.map(bone => feet.findIndex(foot => bone === foot || bone.isDescendantOf(foot)));
        if (owner.every(i => i < 0)) continue;
        const p = meshPositions(mesh), joints: number[] = [], weights: number[] = [];
        const count = mesh.getVertexStream(SEMANTIC_BLENDINDICES, joints);
        mesh.getVertexStream(SEMANTIC_BLENDWEIGHT, weights);
        const stride = joints.length / count;
        for (let i = 0; i < count; i++) {
            const start = i * stride;
            let dominant = start, total = 0;
            for (let k = start; k < start + stride; k++) {
                if (weights[k] > weights[dominant]) dominant = k;
                total += weights[k];
            }
            const boot = boots[owner[joints[dominant]]];
            if (!boot || !total) continue;
            point.set(p[3 * i], p[3 * i + 1], p[3 * i + 2]);
            const vertex: Influence[] = [];
            for (let k = start; k < start + stride; k++) {
                if (!weights[k]) continue;
                const j = joints[k];
                bones.add(skin.bones[j]);
                vertex.push({
                    matrix: skin.bones[j].getWorldTransform().data,
                    point: skin.skin.inverseBindPose[j].transformPoint(point),
                    weight: weights[k] / total,
                });
            }
            boot.push(vertex);
        }
    }
    return { boots, bones };
}

function lowest(boot: Influence[][]) {
    let low = Infinity;
    for (const vertex of boot) {
        let y = 0;
        for (const { matrix: m, point, weight } of vertex) {
            y += weight * (m[1] * point.x + m[5] * point.y + m[9] * point.z + m[13]);
        }
        low = Math.min(low, y);
    }
    return low;
}

// Sample the rim of the actual sole in its neutral pose. Keep the offsets
// from the ankle so the heel and toe probes rotate with the boot.
function soleRim(boot: Influence[][], foot: GraphNode, height: number) {
    const points = boot.map(vertex => {
        const p = new Vec3();
        for (const { matrix: m, point: v, weight: w } of vertex) {
            p.x += w * (m[0] * v.x + m[4] * v.y + m[8] * v.z + m[12]);
            p.y += w * (m[1] * v.x + m[5] * v.y + m[9] * v.z + m[13]);
            p.z += w * (m[2] * v.x + m[6] * v.y + m[10] * v.z + m[14]);
        }
        return p.sub(foot.getPosition());
    }).filter(p => p.y + height < 0.035);
    if (!points.length) return [];
    // Keep the low heel and toe contacts when sampling the lip. The
    // upturned edge can touch a bank before the flat sole reaches it.
    const sole = points.filter(p => p.y + height < 0.015);
    const outline = (samples: Vec3[], count: number, down: number) =>
        Array.from({ length: count }, (_, i) => {
            const angle = i * 2 * Math.PI / count;
            const dir = new Vec3(Math.sin(angle), -down, Math.cos(angle));
            return samples.reduce((a, b) => a.dot(dir) > b.dot(dir) ? a : b);
        });
    const rim = [...outline(sole, 12, 0.5), ...outline(points, 24, 0.1)];
    // A ramp can cut across the middle of the boot. Include the lowest
    // point of each patch as well as the outside edge at these seams.
    const patches = new Map<string, Vec3>();
    for (const p of points) {
        const key = Math.floor(p.x / 0.04) + ',' + Math.floor(p.z / 0.04);
        const low = patches.get(key);
        if (!low || p.y < low.y) patches.set(key, p);
    }
    return [...new Set([...rim, ...patches.values()])];
}

// Measure the clip as actually played, including backward playback, stair
// variants, filtered hip and interrupted blends. Only the drawing moves.
export function soleContact(rig: GraphNode, feet: GraphNode[], meshes: MeshInstance[]) {
    const { boots, bones } = bootVertices(feet, meshes);
    const heights = feet.map((foot, i) => foot.getPosition().y - lowest(boots[i]));
    const placement = footPlacement(rig, feet, heights, boots.map((b, i) => soleRim(b, feet[i], heights[i])));
    const raw = [rig, ...placement.joints].map(node => ({ node, position: new Vec3(), rotation: new Quat() }));
    const up = feet.map(foot => foot.getRotation().clone().invert().transformVector(Vec3.UP));
    const normal = new Vec3(), axis = new Vec3(), tilt = new Quat(), rotation = new Quat();
    let adjusted = false, lift = 0, stance = 0;
    return {
        // Play each loaded loop at native time before the first visible pose.
        // Track a point under the ankle on each sole in the model's +Z facing.
        measure(anim: AnimComponent, clip: 'walk' | 'run') {
            const layer = anim.baseLayer!;
            layer.transition(clip, 0);
            const duration = layer.activeStateDuration;
            const count = Math.max(30, Math.round(duration * 30));
            const samples = Array.from({ length: count }, (_, i) => {
                layer.activeStateCurrentTime = duration * i / count;
                anim.update(0);
                return feet.map((foot, i) => foot.getRotation().transformVector(up[i])
                    .mulScalar(-heights[i]).add(foot.getPosition()));
            });
            return measureStride(samples, duration);
        },
        reset() {
            placement.reset();
            lift = stance = 0;
        },
        restore() {
            if (!adjusted) return;
            for (const { node, position, rotation } of raw) {
                node.setLocalPosition(position);
                node.setLocalRotation(rotation);
            }
            adjusted = false;
        },
        apply(dt: number, clip: string, ground: number, jumpPhase?: number,
            floorAt?: Floor,
            child?: ChildPose, gait?: Footwork, depth = 0) {
            if (clip === 'mantle' || clip.startsWith('climb') || boots.some(b => !b.length)) {
                placement.reset();
                return;
            }
            for (const { node, position, rotation } of raw) {
                position.copy(node.getLocalPosition());
                rotation.copy(node.getLocalRotation());
            }
            adjusted = true;
            if (child && gait && floorAt && (child.grounded || clip === 'jump')) {
                placement.place(dt, child, gait, floorAt, ground, depth);
                return;
            }
            // Ease onto both feet when stopping. Limit the split to small
            // differences so a raised swing leg stays raised during a blend.
            const fade = dt > 0 ? 1 - Math.exp(-dt / 0.055) : 1;
            stance += ((clip === 'idle' ? 1 : 0) - stance) * fade;
            // The idle rocks back on its heels. Recover the soles' bind-pose
            // plane while standing, preserving the direction each boot faces.
            const floors = feet.map((foot, i) => {
                if (stance < 0.001) return ground;
                const hit = floorAt?.(foot.getPosition());
                const n = hit?.normal;
                const current = foot.getRotation();
                tilt.setFromDirections(current.transformVector(up[i], axis), n ? normal.set(n[0], n[1], n[2]) : Vec3.UP);
                foot.setRotation(rotation.slerp(current, tilt.mul(current), stance));
                // Keep the controller's 4 mm clearance while standing on
                // uneven paving. The drawn stones can rise above their bed.
                return ground + stance * ((hit?.y ?? ground) - ground + 0.004);
            });
            // Refresh the shared world matrices once per bone, not per vertex.
            for (const bone of bones) bone.getWorldTransform();
            // The jump's own crouch plays freely at the top of the capsule arc.
            const contact = jumpPhase === undefined ? 1 : (2 * jumpPhase - 1) ** 2;
            const shifts = boots.map((boot, i) => contact * (floors[i] - lowest(boot)));
            const support = Math.max(...shifts);
            const balance = stance * Math.min(0.02, (support - Math.min(...shifts)) / 2);
            const target = support - balance;
            // Leave room within 2 cm for the difference between the drawn
            // paving and its collision. The swing foot still lifts freely.
            const limit = 0.002;
            lift = target + limit * Math.tanh((lift - target) * (1 - fade) / limit);
            // A stair edge can lose support for just a tick. Release the
            // contacts immediately, keeping the hip continuous across it.
            const shift = child ? placement.airborne(dt, ground, lift) : lift;
            rig.translate(0, shift, 0);
            // During a jump or brief loss of support, the animated feet are
            // free. Translating ankles back to the ground lengthens the shins.
            if (child) return;
            for (let i = 0; i < feet.length; i++) {
                const sole = Math.max(support - 2 * balance, shifts[i]);
                feet[i].translate(0, sole - shift + (1 - stance) * Math.max(0, lift - target), 0);
            }
        },
    };
}
