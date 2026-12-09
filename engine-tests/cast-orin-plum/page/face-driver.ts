// Rafi-compatible PlayCanvas 2.24.0 WebGPU face controller & Rhubarb lip-sync evaluator.
// Implements the rig-map 1 / faceSet.ts contract + drop-in-spec rule 46 (lip-sync) & rule 48 (WebGPU).
import * as pc from 'playcanvas';

export interface FaceDial {
    turn?: Record<string, [string, number]>;
    key?: Record<string, number>;
    note?: string;
}

export interface RhubarbCue {
    start: number;
    end: number;
    value: string;
}

export interface RhubarbFile {
    metadata: { soundFile?: string; duration: number };
    mouthCues: RhubarbCue[];
}

export interface RigMapFace {
    meshes: Record<string, { morph_targets: string[]; materials: Record<string, string> }>;
    eyes: {
        joints: { l: string; r: string };
        rest_out_deg: number;
        range_deg: { left_right: number; up_down: number };
        lids_follow: { up: string; down: string };
    };
    lids: { blink: [string, string]; half_way: [string, string] };
    jaw: { joint: string; axis: string; range_deg: [number, number] };
    mouth_shapes: Record<string, FaceDial>;
    expressions: Record<string, FaceDial>;
    rhubarb: Record<string, string>;
    engine?: {
        culling_box?: {
            rest_pose_custom_box?: { min: [number, number, number]; max: [number, number, number] };
        };
    };
}

export interface RigMap {
    format: string;
    character: string;
    height_m: number;
    clips: Record<string, { frames: number; fps: number; duration_s: number; loop: boolean; travel_speed_mps?: number }>;
    face: RigMapFace;
}

/** PlayCanvas 2.24 WebGPU rule 48: prevent skin uniform mismatch across primitives on a skinned render entity. */
export function evenSkinCounts(root: pc.Entity): void {
    const renders = root.findComponents('render') as pc.RenderComponent[];
    for (const r of renders) {
        const mis = r.meshInstances;
        if (mis.length < 2) continue;
        let maxBones = 0;
        for (const mi of mis) {
            const n = mi.skinInstance?.bones?.length ?? 0;
            if (n > maxBones) maxBones = n;
        }
        if (maxBones === 0) continue;
        for (const mi of mis) {
            if (!mi.skinInstance) continue;
            while (mi.skinInstance.bones.length < maxBones) {
                mi.skinInstance.bones.push(mi.skinInstance.bones[0]);
            }
        }
    }
}

/** Prepare cornea materials (clear specular catchlight, no shadow casting) and padded morph culling boxes. */
export function prepareFaceMaterialsAndBounds(root: pc.Entity, rigMap: RigMap): void {
    evenSkinCounts(root);

    const customBox = rigMap.face.engine?.culling_box?.rest_pose_custom_box;
    let aabb: pc.BoundingBox | null = null;
    if (customBox) {
        const mn = customBox.min;
        const mx = customBox.max;
        aabb = new pc.BoundingBox(
            new pc.Vec3((mn[0] + mx[0]) * 0.5, (mn[1] + mx[1]) * 0.5, (mn[2] + mx[2]) * 0.5),
            new pc.Vec3((mx[0] - mn[0]) * 0.5 + 0.25, (mx[1] - mn[1]) * 0.5 + 0.25, (mx[2] - mn[2]) * 0.5 + 0.25)
        );
    }

    const renders = root.findComponents('render') as pc.RenderComponent[];
    for (const r of renders) {
        for (const mi of r.meshInstances) {
            const mat = mi.material as pc.StandardMaterial | null;
            if (mat && mat.name.includes('cornea')) {
                mat.opacityFadesSpecular = false;
                mat.blendType = pc.BLEND_NORMAL;
                mat.depthWrite = false;
                mat.gloss = 0.98;
                mat.reflectivity = 1.0;
                mat.update();
                mi.castShadow = false;
            }
            if (mi.morphInstance && aabb) {
                r.customAabb = aabb;
            }
        }
    }
}

/** Compute Rhubarb lip-sync shape weights at time `t` following drop-in-spec rule 46:
 *  - A (M, B, P) takes 1 frame BEFORE its start fully shut;
 *  - Open shapes >= 2 frames ease in smoothly over 1 frame (half, then full).
 */
export function evaluateRhubarbAt(cues: RhubarbCue[], t: number, fps = 30): Array<{ shape: string; weight: number }> {
    if (!cues.length || t < 0) return [{ shape: 'shape_X', weight: 1 }];
    const frame = Math.round(t * fps);
    const fCues = cues.map((c) => ({
        f0: Math.round(c.start * fps),
        f1: Math.round(c.end * fps),
        val: c.value
    }));
    // Rule 46: an A cue claims the frame before its own, fully shut
    for (let i = 1; i < fCues.length; i++) {
        if (fCues[i].val === 'A' && fCues[i].f0 > fCues[i - 1].f0 + 1) {
            fCues[i].f0 -= 1;
            fCues[i - 1].f1 = Math.min(fCues[i - 1].f1, fCues[i].f0);
        }
    }
    let idx = fCues.length - 1;
    for (let i = 0; i < fCues.length; i++) {
        if (frame >= fCues[i].f0 && frame < fCues[i].f1) {
            idx = i;
            break;
        }
    }
    const cur = fCues[idx];
    const shape = `shape_${cur.val}`;
    const dur = Math.max(1, cur.f1 - cur.f0);
    // Ease open shapes cleanly over 1 frame
    if (cur.val !== 'A' && cur.val !== 'X' && dur >= 2 && frame === cur.f0 && idx > 0) {
        const prev = fCues[idx - 1];
        return [
            { shape: `shape_${prev.val}`, weight: 0.45 },
            { shape, weight: 0.55 }
        ];
    }
    return [{ shape, weight: 1.0 }];
}

export interface FaceFrameInput {
    cues?: RhubarbCue[];
    audioTime?: number;
    expression?: string;
    expressionWeight?: number;
    blink?: number;
    eyeYawDeg?: number;   // negative = look left, positive = look right
    eyePitchDeg?: number; // positive = look up, negative = look down
}

export class FaceDriver {
    private rigMap: RigMap;
    private morphInstances: pc.MorphInstance[] = [];
    private morphIndices = new Map<string, Array<{ mi: pc.MorphInstance; idx: number }>>();
    private joints = new Map<string, { node: pc.GraphNode; restRot: pc.Quat }>();

    constructor(root: pc.Entity, rigMap: RigMap) {
        this.rigMap = rigMap;
        prepareFaceMaterialsAndBounds(root, rigMap);

        // Index all morph targets across body, mouth, brows, beard/moustache!
        const renders = root.findComponents('render') as pc.RenderComponent[];
        for (const r of renders) {
            for (const mi of r.meshInstances) {
                if (!mi.morphInstance) continue;
                this.morphInstances.push(mi.morphInstance);
                const targets = mi.morphInstance.morph.targets;
                for (let i = 0; i < targets.length; i++) {
                    const name = targets[i].name;
                    let list = this.morphIndices.get(name);
                    if (!list) {
                        list = [];
                        this.morphIndices.set(name, list);
                    }
                    list.push({ mi: mi.morphInstance, idx: i });
                }
            }
        }

        // Capture exact rest local rotations for Jaw, L_Eye, R_Eye!
        for (const jn of [rigMap.face.jaw.joint, rigMap.face.eyes.joints.l, rigMap.face.eyes.joints.r]) {
            const node = root.findByName(jn);
            if (node) {
                this.joints.set(jn, { node, restRot: node.getLocalRotation().clone() });
            }
        }
    }

    public get morphNames(): string[] {
        return [...this.morphIndices.keys()];
    }

    /** Apply live face state (call right AFTER body AnimEvaluator.update so face layers cleanly on top!). */
    public apply(inp: FaceFrameInput): void {
        const weights = new Map<string, number>();
        const turns = new Map<string, [number, number, number]>(); // joint -> [rx, ry, rz] degrees

        const addKey = (k: string, w: number): void => {
            weights.set(k, Math.min(1.4, (weights.get(k) ?? 0) + w));
        };
        const addTurn = (j: string, axis: string, deg: number, scale = 1.0): void => {
            const cur = turns.get(j) ?? [0, 0, 0];
            if (axis === 'X') cur[0] += deg * scale;
            else if (axis === 'Y') cur[1] += deg * scale;
            else cur[2] += deg * scale;
            turns.set(j, cur);
        };
        const addDial = (dial: FaceDial | undefined, scale: number): void => {
            if (!dial || scale <= 1e-4) return;
            if (dial.key) {
                for (const [k, v] of Object.entries(dial.key)) addKey(k, v * scale);
            }
            if (dial.turn) {
                for (const [j, [ax, deg]] of Object.entries(dial.turn)) addTurn(j, ax, deg, scale);
            }
        };

        // 1. Expression layer (upper face + subtle warm mouth bias when silent!)
        const speaking = Boolean(inp.cues && inp.audioTime !== undefined && inp.audioTime >= 0);
        const exprW = inp.expressionWeight ?? 1.0;
        if (inp.expression && this.rigMap.face.expressions[inp.expression]) {
            const expr = this.rigMap.face.expressions[inp.expression];
            if (speaking) {
                // Keep brows, cheeks, squint/wide at full expressiveness; soften mouth expression so Rhubarb owns speech cleanly!
                const mouthKeys = new Set([
                    'smile.L', 'smile.R', 'frown.L', 'frown.R', 'lipsWide', 'lipsNarrow',
                    'puckerUp', 'puckerLow', 'compressUp', 'compressLow', 'upperLipUp', 'lowerLipDown', 'lowerLipIn', 'chinUp'
                ]);
                if (expr.key) {
                    for (const [k, v] of Object.entries(expr.key)) {
                        addKey(k, v * exprW * (mouthKeys.has(k) ? 0.28 : 1.0));
                    }
                }
            } else {
                addDial(expr, exprW);
            }
        }

        // 2. Live Rhubarb speech layer
        if (speaking && inp.cues && inp.audioTime !== undefined) {
            const active = evaluateRhubarbAt(inp.cues, inp.audioTime, 30);
            for (const { shape, weight } of active) {
                addDial(this.rigMap.face.mouth_shapes[shape], weight);
            }
        }

        // 3. Natural blinking with blink_mid spherical arc correction!
        const bl = Math.max(0, Math.min(1, inp.blink ?? 0));
        if (bl > 1e-4) {
            const bm = 1.0 - Math.abs(2.0 * bl - 1.0);
            weights.set('blink.L', Math.max(weights.get('blink.L') ?? 0, bl));
            weights.set('blink.R', Math.max(weights.get('blink.R') ?? 0, bl));
            weights.set('blink_mid.L', Math.max(weights.get('blink_mid.L') ?? 0, bm));
            weights.set('blink_mid.R', Math.max(weights.get('blink_mid.R') ?? 0, bm));
        }

        // 4. Real 3D eye gaze + automatic eyelid follow!
        const yaw = Math.max(-25, Math.min(25, inp.eyeYawDeg ?? 0));
        const pitch = Math.max(-20, Math.min(20, inp.eyePitchDeg ?? 0));
        const eyeL = this.rigMap.face.eyes.joints.l;
        const eyeR = this.rigMap.face.eyes.joints.r;
        // L_Eye / R_Eye: local X = pitch (- = UP, + = DOWN), local Z = yaw (- = LEFT, + = RIGHT)
        addTurn(eyeL, 'X', -pitch);
        addTurn(eyeR, 'X', -pitch);
        addTurn(eyeL, 'Z', yaw);
        addTurn(eyeR, 'Z', yaw);
        if (pitch > 1.0 && bl < 0.5) addKey(this.rigMap.face.eyes.lids_follow.up, (pitch / 20.0) * (1 - bl));
        if (pitch < -1.0 && bl < 0.5) addKey(this.rigMap.face.eyes.lids_follow.down, (-pitch / 20.0) * (1 - bl));

        // Reset all morph weights to 0, then write active weights across EVERY morphing mesh (body, mouth, brows, beard/moustache)!
        for (const mi of this.morphInstances) {
            const n = mi.morph.targets.length;
            for (let i = 0; i < n; i++) mi.setWeight(i, 0);
        }
        for (const [k, w] of weights) {
            const targets = this.morphIndices.get(k);
            if (!targets) continue;
            for (const { mi, idx } of targets) mi.setWeight(idx, w);
        }

        // Apply exact local delta rotations on top of rest rotations for Jaw, L_Eye, R_Eye!
        const qDelta = new pc.Quat();
        const qOut = new pc.Quat();
        for (const [jn, { node, restRot }] of this.joints) {
            const d = turns.get(jn) ?? [0, 0, 0];
            qDelta.setFromEulerAngles(d[0], d[1], d[2]);
            qOut.copy(restRot).mul(qDelta);
            node.setLocalRotation(qOut);
        }
    }
}
