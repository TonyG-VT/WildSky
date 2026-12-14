// 3D stand-in staging for Part 5 (Plum's bakery) on the shared Highwind Haven island.
// Uses only src/game/morning/props.ts helpers (zero direct engine imports in src/parts/).
// Follows LEAD-RULES.md:
// - Plum and Mara are featureless stand-in shapes (never a face).
// - Waiting pale unbaked buns sit with Plum and beside the cold hearth inside the bakery.
// - A simple unlit dark sagging cord marks the dark thread to Plum's chimney until the world lead's
//   Skyloom bead thread lands (never edits or restyles src/core/sky or src/world/sky).
// - Mara stands on the windmill scaffold during Part 5 and pins the sail after calling 3.13.
import { brass, cream, group, iron, shapes, wood } from '../../game/morning/props.ts';
import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { BakeryLineId } from './lines.ts';
import { BAKERY_SPOTS, darkThreadPoint, horizDist, type Vec3 } from './logic.ts';

type StageEntity = ReturnType<typeof group>;

export interface BakeryStageHandle {
    /** Updates Plum, waiting buns, and Mara's sail pin on the game clock. */
    update(dt: number, state: {
        readonly childPos: Vec3 | null;
        readonly speakingLine: BakeryLineId | null;
        readonly partActive: boolean;
        readonly sailPinned: boolean;
    }): void;
    /** Diagnostic snapshot for tests and proof scripts. */
    inspect(): {
        readonly mounted: boolean;
        readonly plumAt: Vec3;
        readonly bunsOutside: number;
        readonly bunsInside: number;
        readonly darkThreadSegments: number;
        readonly maraOnScaffold: boolean;
        readonly sailPinProgress: number;
    };
    /** Destroys every added entity and restores any moved island actor cleanly. */
    unmount(): void;
}

const HAVEN_ROOT_NAME = 'Morning in Highwind Haven';
const STAGE_ROOT_NAME = 'Bakery Part 5 Stage';
const DARK_THREAD_SEGMENTS = 28;

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function angleDeltaDeg(from: number, to: number): number {
    return ((to - from + 540) % 360) - 180;
}

/** Builds a wooden baker's tray with six pale unbaked risen buns waiting for the oven. */
function buildBunTray(
    parent: StageEntity,
    make: ReturnType<typeof shapes>,
    name: string,
    width: number,
    depth: number
): { root: StageEntity; count: number } {
    const tray = group(parent, name);
    // Flat wooden tray board with low rim rails.
    make(tray, 'tray-board', 'box', '#9d6338', 0, 0.015, 0, width, 0.03, depth);
    make(tray, 'tray-rim-n', 'box', '#7b4c29', 0, 0.035, -depth / 2 + 0.012, width, 0.024, 0.024);
    make(tray, 'tray-rim-s', 'box', '#7b4c29', 0, 0.035, depth / 2 - 0.012, width, 0.024, 0.024);
    make(tray, 'tray-rim-w', 'box', '#7b4c29', -width / 2 + 0.012, 0.035, 0, 0.024, 0.024, depth);
    make(tray, 'tray-rim-e', 'box', '#7b4c29', width / 2 - 0.012, 0.035, 0, 0.024, 0.024, depth);
    // Light cloth liner under the risen dough buns.
    make(tray, 'tray-cloth', 'box', '#ece2cf', 0, 0.032, 0, width - 0.05, 0.008, depth - 0.05);

    const cols = 3;
    const rows = 2;
    const spanX = width * 0.62;
    const spanZ = depth * 0.5;
    let count = 0;
    for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
            const bx = -spanX / 2 + (spanX * c) / (cols - 1);
            const bz = -spanZ / 2 + (spanZ * r) / (rows - 1);
            // Pale doughy unbaked risen buns (cream/flour tone, clearly not baked brown yet).
            make(tray, `unbaked-bun-${count}`, 'sphere', '#efe1c2', bx, 0.068, bz, 0.115, 0.072, 0.115);
            count++;
        }
    }
    return { root: tray, count };
}

/** Builds Plum as a featureless stand-in baker holding a tray of waiting buns. */
function buildPlum(parent: StageEntity, make: ReturnType<typeof shapes>) {
    const root = group(parent, 'Plum');
    const body = group(root, 'body');
    const skin = '#dc9b72';
    const coat = '#b86843';

    for (const sign of [-1, 1]) {
        const hip = group(body, 'hip', sign * 0.118, 0.56, 0);
        make(hip, 'trousers', 'capsule', iron, 0, -0.15, 0, 0.15, 0.38, 0.17);
        make(hip, 'boot', 'box', '#594035', 0, -0.435, 0.035, 0.19, 0.2, 0.3);
    }

    make(body, 'coat', 'capsule', coat, 0, 0.77, 0, 0.49, 0.65, 0.33);
    make(body, 'belt', 'box', '#654330', 0, 0.62, 0.012, 0.43, 0.07, 0.31);
    make(body, 'collar', 'sphere', cream, 0, 1.02, 0, 0.3, 0.1, 0.24);
    // Full cream baker's apron over the coat front.
    make(body, 'apron-bib', 'box', '#f5ecda', 0, 0.87, 0.165, 0.28, 0.26, 0.025);
    make(body, 'apron-skirt', 'box', '#f5ecda', 0, 0.56, 0.172, 0.38, 0.42, 0.025);

    // Featureless stand-in head and baker's cap (zero eyes, nose, or mouth).
    const headPivot = group(body, 'head-pivot', 0, 1.09, 0.01);
    make(headPivot, 'head', 'sphere', skin, 0, 0.13, 0, 0.38, 0.41, 0.34);
    make(headPivot, 'hair', 'sphere', '#5b3c2e', 0, 0.26, -0.032, 0.4, 0.21, 0.34);
    make(headPivot, 'baker-cap-band', 'cylinder', '#efe5d0', 0, 0.32, -0.01, 0.39, 0.09, 0.37);
    make(headPivot, 'baker-cap-puff', 'sphere', '#f6efe0', 0, 0.41, -0.02, 0.46, 0.2, 0.43);

    // Forearms held naturally forward supporting his tray of risen unbaked buns.
    for (const sign of [-1, 1]) {
        const sleeve = make(body, 'sleeve', 'capsule', coat, sign * 0.25, 0.85, 0.07, 0.14, 0.34, 0.15);
        sleeve.setLocalEulerAngles(-36, 0, sign * 6);
        make(body, 'hand', 'sphere', skin, sign * 0.24, 0.77, 0.22, 0.125, 0.13, 0.125);
    }

    const trayHolder = group(body, 'plum-tray-holder', 0, 0.77, 0.31);
    const { count: bunsOutside } = buildBunTray(trayHolder, make, 'Plum waiting buns tray', 0.54, 0.34);

    root.setLocalScale(1.16, 1.16, 1.16);
    root.setPosition(BAKERY_SPOTS.plum.pos[0], BAKERY_SPOTS.plum.pos[1], BAKERY_SPOTS.plum.pos[2]);
    root.setLocalEulerAngles(0, BAKERY_SPOTS.plum.yaw, 0);

    return { root, body, headPivot, trayHolder, bunsOutside };
}

/** Builds a dark sagging stand-in thread overhead from the windmill tower to Plum's chimney. */
function buildDarkThread(
    parent: StageEntity,
    make: ReturnType<typeof shapes>,
    from: Vec3,
    to: Vec3
): number {
    const threadGroup = group(parent, 'Dark bakery thread stand-in');
    for (let i = 0; i < DARK_THREAD_SEGMENTS; i++) {
        const a = darkThreadPoint(from, to, i / DARK_THREAD_SEGMENTS, 2.4);
        const b = darkThreadPoint(from, to, (i + 1) / DARK_THREAD_SEGMENTS, 2.4);
        const mx = (a[0] + b[0]) / 2;
        const my = (a[1] + b[1]) / 2;
        const mz = (a[2] + b[2]) / 2;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) + 0.03;
        const seg = make(threadGroup, `dark-thread-${i}`, 'box', '#2b3138', mx, my, mz, 0.065, 0.065, len);
        seg.setPosition(mx, my, mz);
        seg.lookAt(b[0], b[1], b[2]);
    }
    return DARK_THREAD_SEGMENTS;
}

/** Builds Mara's mooring post, sail tie rope, and sliding pin on the windmill scaffold deck. */
function buildSailPin(parent: StageEntity, make: ReturnType<typeof shapes>) {
    const rig = group(parent, 'Mara sail mooring rig');
    // Sturdy oak tie post on the edge of the scaffold deck (y = 15.0).
    make(rig, 'sail-tie-post', 'cylinder', wood, -92.65, 15.46, -46.85, 0.16, 0.92, 0.16);
    make(rig, 'sail-tie-collar', 'cylinder', iron, -92.65, 15.82, -46.85, 0.19, 0.08, 0.19);
    // Sliding brass-headed wooden pin that Mara pushes home to lock the sail before coming down.
    const pin = group(rig, 'sail-mooring-pin', -92.65, 16.08, -46.85);
    make(pin, 'pin-shaft', 'cylinder', '#b67844', 0, -0.1, 0, 0.07, 0.34, 0.07);
    make(pin, 'pin-head', 'sphere', brass, 0, 0.09, 0, 0.13, 0.11, 0.13);

    // Mooring rope segment running from the tie post toward the windmill sail frame.
    const from: Vec3 = [-92.65, 15.84, -46.85];
    const to: Vec3 = [-89.6, 17.6, -47.7];
    const mx = (from[0] + to[0]) / 2;
    const my = (from[1] + to[1]) / 2;
    const mz = (from[2] + to[2]) / 2;
    const len = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    const rope = make(rig, 'sail-mooring-rope', 'box', '#8c7252', mx, my, mz, 0.055, 0.055, len);
    rope.setPosition(mx, my, mz);
    rope.lookAt(to[0], to[1], to[2]);

    return { rig, pin };
}

export function mountBakeryStage(shell: Shell, sky: Sky): BakeryStageHandle | null {
    const havenRoot = shell.stage.app.root.findByName(HAVEN_ROOT_NAME) as StageEntity | null;
    if (!havenRoot) return null;

    // Remove any stale stage root left from an interrupted scene.
    const existing = havenRoot.findByName(STAGE_ROOT_NAME) as StageEntity | null;
    existing?.destroy();

    const make = shapes();
    const stageRoot = group(havenRoot, STAGE_ROOT_NAME);

    // 1. Plum stand-in by the bread window with his waiting tray of pale unbaked buns.
    const plum = buildPlum(stageRoot, make);

    // 2. Waiting tray of pale unbaked buns on Plum's flour worktable inside the bakery,
    //    plus a dark unlit ash bed inside the cold stone hearth.
    const insideTrayHolder = group(
        stageRoot,
        'Cold oven waiting buns',
        BAKERY_SPOTS.worktableBuns.pos[0],
        BAKERY_SPOTS.worktableBuns.pos[1],
        BAKERY_SPOTS.worktableBuns.pos[2]
    );
    insideTrayHolder.setLocalEulerAngles(0, 90, 0);
    const { count: bunsInside } = buildBunTray(insideTrayHolder, make, 'Worktable waiting buns tray', 0.66, 0.42);
    make(
        stageRoot,
        'Cold oven ash bed',
        'box',
        '#272524',
        BAKERY_SPOTS.ovenHearth.pos[0],
        BAKERY_SPOTS.ovenHearth.pos[1],
        BAKERY_SPOTS.ovenHearth.pos[2],
        0.72,
        0.04,
        0.86
    );

    // 3. Dark unlit sagging thread from Mara's windmill tower to Plum's smokeless chimney.
    const chimneyNode = havenRoot.findByName('chimney_top') as StageEntity | null;
    const chimneyPos = chimneyNode ? chimneyNode.getPosition() : null;
    const toPos: Vec3 = chimneyPos
        ? [chimneyPos.x, chimneyPos.y, chimneyPos.z]
        : BAKERY_SPOTS.chimneyTop.pos;
    const millHubNode = havenRoot.findByName('windmill_sails_tilt') as StageEntity | null;
    const millHubPos = millHubNode ? millHubNode.getPosition() : null;
    const fromPos: Vec3 = millHubPos && Math.hypot(millHubPos.x, millHubPos.z) > 10
        ? [millHubPos.x, millHubPos.y, millHubPos.z]
        : BAKERY_SPOTS.millThreadOrigin.pos;
    const darkThreadSegments = buildDarkThread(stageRoot, make, fromPos, toPos);

    // 4. Mara on the windmill scaffold deck with her sail mooring pin (restored cleanly on unmount).
    const mara = havenRoot.findByName('Mara') as StageEntity | null;
    const savedMaraPos = mara ? mara.getPosition().clone() : null;
    const savedMaraRot = mara ? mara.getLocalEulerAngles().clone() : null;
    const sailRig = buildSailPin(stageRoot, make);
    let maraOnScaffold = false;

    function syncMaraPosition(active: boolean): void {
        sailRig.rig.enabled = active;
        if (!mara || !savedMaraPos || !savedMaraRot) return;
        if (active && !maraOnScaffold) {
            mara.setPosition(
                BAKERY_SPOTS.maraScaffold.pos[0],
                BAKERY_SPOTS.maraScaffold.pos[1],
                BAKERY_SPOTS.maraScaffold.pos[2]
            );
            mara.setLocalEulerAngles(0, BAKERY_SPOTS.maraScaffold.yaw, 0);
            maraOnScaffold = true;
        } else if (!active && maraOnScaffold) {
            mara.setPosition(savedMaraPos.x, savedMaraPos.y, savedMaraPos.z);
            mara.setLocalEulerAngles(savedMaraRot.x, savedMaraRot.y, savedMaraRot.z);
            maraOnScaffold = false;
        }
    }

    // Apply Haven's sun and sky ambient shader to all added stand-in props.
    sky.addWorldMaterials(stageRoot);

    let time = 0;
    let plumYaw = BAKERY_SPOTS.plum.yaw;
    let sailPinProgress = 0;
    let mounted = true;

    return {
        update(dt, state) {
            if (!mounted) return;
            time += Math.max(0, dt);
            syncMaraPosition(state.partActive);

            // Plum smoothly turns toward the child within a natural arc facing the yard.
            let targetYaw: number = BAKERY_SPOTS.plum.yaw;
            if (state.childPos && horizDist(state.childPos, BAKERY_SPOTS.plum.pos) < 8) {
                const dx = state.childPos[0] - BAKERY_SPOTS.plum.pos[0];
                const dz = state.childPos[2] - BAKERY_SPOTS.plum.pos[2];
                const toward = (Math.atan2(dx, dz) * 180) / Math.PI;
                const delta = clamp(angleDeltaDeg(BAKERY_SPOTS.plum.yaw, toward), -65, 65);
                targetYaw = BAKERY_SPOTS.plum.yaw + delta;
            }
            const turnStep = Math.min(1, 5 * dt);
            plumYaw += angleDeltaDeg(plumYaw, targetYaw) * turnStep;
            plum.root.setLocalEulerAngles(0, plumYaw, 0);

            // Subtle body & head animation matched to the active line (no face, pure posture).
            const speakingPlum = state.speakingLine?.startsWith('plum.') ?? false;
            const breathY = Math.sin(time * 2.1) * 0.012;
            const laughBounce = state.speakingLine === 'plum.after.01' ? Math.abs(Math.sin(time * 6.5)) * 0.025 : 0;
            plum.body.setLocalPosition(0, breathY + laughBounce, 0);

            let headPitch = 0;
            let headYaw = 0;
            if (state.speakingLine === 'plum.roof.01') {
                // 5.03: amused, looking up toward his roof/ceiling.
                headPitch = -24 + Math.sin(time * 3.2) * 4;
            } else if (state.speakingLine === 'plum.alone.01') {
                // 5.01: glances up toward the dark thread, then toward his waiting buns.
                headPitch = Math.sin(time * 1.4) * 16 - 4;
            } else if (state.speakingLine === 'plum.after.01') {
                // 5.04: glad and laughing, glancing down at the waiting buns he looks forward to baking.
                headPitch = 10 + Math.sin(time * 5.0) * 5;
            } else if (speakingPlum) {
                headPitch = Math.sin(time * 3.5) * 4;
            } else {
                headYaw = Math.sin(time * 0.9) * 5;
            }
            plum.headPivot.setLocalEulerAngles(headPitch, headYaw, 0);

            // Mara pins the sail once 3.13 has triggered on the uphill approach.
            if (state.sailPinned) {
                sailPinProgress = Math.min(1, sailPinProgress + dt * 1.25);
            } else {
                sailPinProgress = 0;
            }
            const easedPin = sailPinProgress * sailPinProgress * (3 - 2 * sailPinProgress);
            sailRig.pin.setLocalPosition(-92.65, 16.08 - 0.2 * easedPin, -46.85);

            if (mara && maraOnScaffold) {
                const maraYaw = state.sailPinned
                    ? BAKERY_SPOTS.maraScaffold.yaw + 20 * easedPin
                    : BAKERY_SPOTS.maraScaffold.yaw + (state.speakingLine === 'mara.after.01' ? Math.sin(time * 4) * 6 : 0);
                mara.setLocalEulerAngles(0, maraYaw, 0);
            }
        },
        inspect() {
            return {
                mounted,
                plumAt: [...BAKERY_SPOTS.plum.pos] as Vec3,
                bunsOutside: plum.bunsOutside,
                bunsInside,
                darkThreadSegments,
                maraOnScaffold,
                sailPinProgress
            };
        },
        unmount() {
            if (!mounted) return;
            mounted = false;
            syncMaraPosition(false);
            stageRoot.destroy();
        }
    };
}
