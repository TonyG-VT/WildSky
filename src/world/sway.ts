// Trees in the wind: the island's one wind (src/world/wind.ts, the same gusts the grass leans to) bends each tree,
// trunk and crown together, and flutters its leaves. The look-and-light skill's trees work the same way on Riverheart
// (leaf cards lit as the clump, the trunk stiff at its foot); this is the motion half, for any tree a piece hands in.
//
// How: the tree's materials get a copy of the engine's world-position chunk (transformVS) with one line added after
// the model matrix: the point is moved by the sway. Each tree's foot and height, and the wind at its place this
// frame, are set on its own mesh instances, so one material serves every tree of a kind, the shadow pass bends with
// the picture (the same chunk draws both), and no shader is rebuilt as the wind changes. The bend grows with the
// height up the tree (the foot never moves) and keeps the tree's length (the top comes down a little as it leans).
// The materials are copies, so nothing else that shared them sways.
import { SHADERLANGUAGE_WGSL, ShaderChunks, StandardMaterial, type Entity, type GraphicsDevice, type MeshInstance, type RenderComponent } from 'playcanvas';
import type { Wind } from './wind.ts';

/** How a kind of tree moves: lean at the top per unit of wind (a share of its height), leaf flutter (metres), how
 *  stiff its trunk is (the bend grows with height to this power). */
export interface SwayLook {
    readonly lean: number;
    readonly flutter: number;
    readonly stiffness: number;
}

export const SWAY_LOOK: Record<'tree' | 'orchard' | 'shrub', SwayLook> = {
    tree: { lean: 0.018, flutter: 0.035, stiffness: 2.2 },
    orchard: { lean: 0.026, flutter: 0.04, stiffness: 1.8 },
    shrub: { lean: 0.04, flutter: 0.03, stiffness: 1.4 }
};

const SWAY_WGSL = /* wgsl */ `
uniform aw_swayTree: vec4f;
uniform aw_swayWind: vec4f;
uniform aw_swayClock: vec4f;
uniform aw_swayLook: vec4f;
fn awSway(w: vec3f) -> vec3f {
    let base = uniform.aw_swayTree.xyz;
    let height = max(uniform.aw_swayTree.w, 0.25);
    let h = clamp((w.y - base.y) / height, 0.0, 1.25);
    let bend = pow(h, uniform.aw_swayLook.z);
    let t = uniform.aw_swayClock.x;
    let push = uniform.aw_swayWind.xy;
    let s = length(push);
    // the whole tree leans with the wind, rocking at its own pace (each tree its own phase)
    let rock = sin(t * 1.27 + base.x * 0.37 + base.z * 0.21) * 0.2 + sin(t * 2.07 + base.z * 0.53) * 0.08;
    let lean = push * ((1.0 + rock) * uniform.aw_swayLook.x * height * bend);
    // leaves flutter, more in a gust, differently all over the crown
    let ph = dot(w, vec3f(0.9, 0.6, 1.1));
    let flutter = vec3f(sin(t * 5.3 + ph), sin(t * 4.1 + ph * 1.3) * 0.5, cos(t * 4.7 + ph * 0.8)) * (uniform.aw_swayLook.y * h * h * (0.3 + s));
    var out = w + vec3f(lean.x, 0.0, lean.y) + flutter;
    out.y = out.y - dot(lean, lean) / (2.0 * height) * h;
    return out;
}
`;

/** The line after which the sway is added, in PlayCanvas 2.24.0's WGSL transformVS (checked when installed). */
const ANCHOR = 'var posW: vec4f = modelMatrix * vec4f(localPos, 1.0);';

function swayTransform(device: GraphicsDevice): string {
    const original = ShaderChunks.get(device, SHADERLANGUAGE_WGSL).get('transformVS') ?? '';
    if (!original.includes(ANCHOR)) throw new Error('sway: the engine\'s transformVS has changed (PlayCanvas is pinned at 2.24.0); the sway can\'t be added');
    return `${SWAY_WGSL}\n${original.replace(ANCHOR, `${ANCHOR}\n\tposW = vec4f(awSway(posW.xyz), 1.0);`)}`;
}

interface SwayTree {
    readonly x: number;
    readonly z: number;
    readonly meshInstances: MeshInstance[];
    readonly push: Float32Array;
}

export class Sway {
    readonly materials: StandardMaterial[] = [];
    private readonly device: GraphicsDevice;
    private readonly trees: SwayTree[] = [];
    private readonly copies = new Map<string, StandardMaterial>();
    private readonly clockId;
    private readonly clock = new Float32Array(4);
    private chunk: string | null = null;

    constructor(device: GraphicsDevice) {
        this.device = device;
        this.clockId = device.scope.resolve('aw_swayClock');
    }

    private copyOf(material: StandardMaterial, kind: keyof typeof SWAY_LOOK): StandardMaterial {
        const key = `${material.id}|${kind}`;
        let m = this.copies.get(key);
        if (!m) {
            m = material.clone() as StandardMaterial;
            m.name = `${material.name}.sway-${kind}`;
            this.chunk ??= swayTransform(this.device);
            m.getShaderChunks(SHADERLANGUAGE_WGSL).set('transformVS', this.chunk);
            m.shaderChunksVersion = '2.24';
            const look = SWAY_LOOK[kind];
            m.setParameter('aw_swayLook', [look.lean, look.flutter, look.stiffness, 0]);
            m.update();
            this.copies.set(key, m);
            this.materials.push(m);
        }
        return m;
    }

    /**
     * Makes a tree sway: every mesh under `entity` (its trunk and crown), standing at (x, footY, z), `height` metres
     * tall. Its materials are swapped for swaying copies.
     */
    add(entity: Entity, foot: readonly [number, number, number], height: number, kind: keyof typeof SWAY_LOOK = 'tree'): void {
        const meshInstances: MeshInstance[] = [];
        for (const r of entity.findComponents('render') as RenderComponent[]) {
            for (const mi of r.meshInstances) {
                if (!(mi.material instanceof StandardMaterial)) continue;
                mi.material = this.copyOf(mi.material, kind);
                mi.setParameter('aw_swayTree', [foot[0], foot[1], foot[2], height]);
                mi.setParameter('aw_swayWind', [0, 0, 0, 0]);
                // a leaning top can reach past the mesh's own bounds: grow them so it is never culled while seen
                meshInstances.push(mi);
            }
        }
        this.trees.push({ x: foot[0], z: foot[2], meshInstances, push: new Float32Array(4) });
    }

    /** Once a frame: the wind at each tree (game seconds). */
    update(seconds: number, wind: Wind): void {
        this.clock[0] = seconds % 3600;
        this.clockId.setValue(this.clock);
        for (const t of this.trees) {
            const w = wind.at(seconds, t.x, t.z);
            t.push[0] = w.dirX * w.strength;
            t.push[1] = w.dirZ * w.strength;
            t.push[2] = w.strength;
            for (const mi of t.meshInstances) mi.setParameter('aw_swayWind', t.push as unknown as number[]);
        }
    }

    get count(): number {
        return this.trees.length;
    }
}
