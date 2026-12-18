// Reads Tassel's GLB in Node, with no engine: the JSON (with the root's extras), the nodes' rest transforms in
// body space, and every clip's keys (30 a second, linear). For the clip comparison and the unit tests.
import { readFileSync } from 'node:fs';
import { makeRig, readRules, type RestPose, type TasselRig } from '../../../../src/actors/tassel/core/rules.ts';
import { qmul, qrot, type Q, type V3 } from '../../../../src/actors/tassel/core/vec.ts';

export interface GltfNode {
    name: string;
    children?: number[];
    translation?: number[];
    rotation?: number[];
    scale?: number[];
    extras?: Record<string, unknown>;
}

export interface Channel {
    node: string;
    path: 'translation' | 'rotation' | 'scale';
    times: Float32Array;
    values: Float32Array;
    width: number;
}

export interface Clip {
    name: string;
    channels: Channel[];
    /** The key times of the first channel (every channel shares them in this file). */
    times: Float32Array;
}

export interface Glb {
    json: {
        nodes: GltfNode[];
        animations: Array<{ name: string; channels: Array<{ sampler: number; target: { node: number; path: string } }>; samplers: Array<{ input: number; output: number; interpolation: string }> }>;
        accessors: Array<{ bufferView: number; byteOffset?: number; count: number; type: string; componentType: number }>;
        bufferViews: Array<{ byteOffset?: number; byteLength: number }>;
    };
    bin: Buffer;
    node(name: string): GltfNode;
    clips: Map<string, Clip>;
    rootExtras: Record<string, unknown>;
}

export const GLB_PATH = new URL('../../library/aw-tassel/tassel.glb', import.meta.url).pathname;

export function readGlb(path: string = GLB_PATH): Glb {
    const b = readFileSync(path);
    if (b.readUInt32LE(0) !== 0x46546c67) throw new Error(`${path} is not a GLB`);
    const jsonLen = b.readUInt32LE(12);
    const json = JSON.parse(b.subarray(20, 20 + jsonLen).toString('utf8')) as Glb['json'];
    const binLen = b.readUInt32LE(20 + jsonLen);
    const bin = b.subarray(20 + jsonLen + 8, 20 + jsonLen + 8 + binLen);
    const width: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const accessor = (i: number): { values: Float32Array; width: number } => {
        const a = json.accessors[i]!;
        if (a.componentType !== 5126) throw new Error(`accessor ${i} is not float`);
        const bv = json.bufferViews[a.bufferView]!;
        const n = width[a.type]!;
        const off = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
        const values = new Float32Array(a.count * n);
        for (let k = 0; k < a.count * n; k++) values[k] = bin.readFloatLE(off + 4 * k);
        return { values, width: n };
    };
    const byName = new Map<string, GltfNode>();
    for (const n of json.nodes) byName.set(n.name, n);
    // Read only when asked for: a model packed for the web keeps its names and rules but not plain float clips.
    let clips: Map<string, Clip> | undefined;
    const readClips = () => {
        const clips = new Map<string, Clip>();
        for (const an of json.animations) {
            const channels: Channel[] = [];
            for (const ch of an.channels) {
                const s = an.samplers[ch.sampler]!;
                if (s.interpolation !== 'LINEAR') throw new Error(`${an.name}: ${s.interpolation} keys`);
                const t = accessor(s.input);
                const v = accessor(s.output);
                channels.push({ node: json.nodes[ch.target.node]!.name, path: ch.target.path as Channel['path'], times: t.values, values: v.values, width: v.width });
            }
            clips.set(an.name, { name: an.name, channels, times: channels[0]!.times });
        }
        return clips;
    };
    const root = byName.get('tassel');
    if (!root?.extras) throw new Error('no root node tassel with extras');
    return {
        json,
        bin,
        node(name) {
            const n = byName.get(name);
            if (!n) throw new Error(`no node ${name}`);
            return n;
        },
        get clips() { return clips ??= readClips(); },
        rootExtras: root.extras
    };
}

const q = (n: GltfNode): Q => (n.rotation ? [n.rotation[0]!, n.rotation[1]!, n.rotation[2]!, n.rotation[3]!] : [0, 0, 0, 1]);
const t = (n: GltfNode): V3 => (n.translation ? [n.translation[0]!, n.translation[1]!, n.translation[2]!] : [0, 0, 0]);

/** The rest pose in body space, from the file's nodes (tail.rig and tail.root composed; the eye frames' centres). */
export function restPoseOf(glb: Glb): RestPose {
    const rules = readRules(glb.rootExtras);
    const rigNode = glb.node(rules.names.tailSkeleton);
    const rootJoint = glb.node(rules.names.tailRootJoint);
    const first = glb.node(rules.names.tailJoints[0]!);
    const rigR = q(rigNode), rigT = t(rigNode);
    const eye = (side: 'L' | 'R') => {
        const n = rules.names.eyes[side];
        return { centre: t(glb.node(n.frame)), ballRest: q(glb.node(n.ball)) };
    };
    const rootT = qrot(rigR, t(rootJoint));
    return {
        tailRootR: qmul(rigR, q(rootJoint)),
        tailRootT: [rigT[0] + rootT[0], rigT[1] + rootT[1], rigT[2] + rootT[2]],
        tail01T: t(first),
        eyes: { L: eye('L'), R: eye('R') }
    };
}

export function rigOf(glb: Glb): TasselRig {
    return makeRig(readRules(glb.rootExtras), restPoseOf(glb));
}

/** A channel's value at key index i. */
export function keyAt(ch: Channel, i: number): number[] {
    return Array.from(ch.values.subarray(i * ch.width, (i + 1) * ch.width));
}

export function channel(clip: Clip, node: string, path: Channel['path']): Channel | undefined {
    return clip.channels.find((c) => c.node === node && c.path === path);
}
