// 3D staging for Part 3 (Through town) and shared town encounters (Parts 2–5).
// Uses ONLY src/game/morning/props.ts helpers (zero direct engine imports, keeping the engine boundary clean)
// and featureless stand-in shapes (never any unpassed faces).
import { actor, brass, group, iron, shapes, wood } from '../../game/morning/props.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import {
    BEA_HEAD_SHOULDER_BASE,
    BEA_HEIGHT,
    MARA_HEAD_SHOULDER_BASE,
    MARA_HEIGHT,
    ORIN_HEAD_SHOULDER_BASE,
    ORIN_HEIGHT,
    RAFI_HEAD_SHOULDER_BASE,
    RAFI_HEIGHT,
    measureGlanceFraming,
    solveTownGlance,
    type CameraPose,
    type GlanceFramingMeasurement,
} from './framing.ts';
import {
    TOWN_SPOTS,
    facingBetween,
    flatDistance,
    isScaffoldShut,
    type Point3,
    type TownEncounterPhase,
    type TownWorldContext,
} from './state.ts';

type StageEntity = Shell['stage']['camera'];
type ActorRig = ReturnType<typeof actor>;
export type TownFramingSpeaker = 'mara' | 'orin' | 'bea' | 'rafi';

export interface TownStage {
    /** Re-attaches cleanly if Haven root was recreated, and updates actors/props for this tick. */
    update(dtSec: number, timeSec: number, childPos: Point3, ctx: TownWorldContext, phase: TownEncounterPhase, speakingSpeaker: string | null): void;
    /** Triggers a clear dramatic tip on Bea's scale beam & pans (3.10 start and return). */
    tipScale(strengthDeg?: number): void;
    /** Triggers a brief stalled twitch on Orin's clock bells (3.07 clock click). */
    pulseClockClick(): void;
    /** Smoothly pins the windmill sail rope so Mara can come down (3.13). */
    setMaraPinned(pinned: boolean): void;
    /** Smooth, skippable two-shot look glance (strictly <= 5 s) keeping the boy framed with the speaker. */
    startLookGlance(id: 'mara-scaffold' | 'orin-clock-mill', speakerPos: Point3, durationSec?: number): void;
    /** Smoothly cancels any active camera glance (e.g., player moved, jumped, or dragged look; settles <= 0.4 s). */
    cancelLookGlance(): void;
    /** Projects the boy and requested speaker through the live rendered camera against the real caption box. */
    measureFraming(speaker: TownFramingSpeaker): GlanceFramingMeasurement | null;
    /** Current diagnostic snapshot for tests and proof scripts. */
    read(): {
        readonly mounted: boolean;
        readonly scaleTiltDeg: number;
        readonly scaleTips: number;
        readonly clockClicks: number;
        readonly maraPinned: boolean;
        readonly scaffoldBarrierVisible: boolean;
        readonly activeGlance: string | null;
        readonly glanceWeight: number;
        readonly lastGlanceCancelMs: number | null;
        readonly rafiPosition: Point3 | null;
    };
    dispose(): void;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function smoothstep(t: number): number {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
}

function lerpAngleDeg(from: number, to: number, alpha: number): number {
    let diff = ((to - from + 540) % 360) - 180;
    if (diff < -180) diff += 360;
    return from + diff * alpha;
}

const RAFI_START: Point3 = [5.05, 0, 10.35];
const RAFI_MID: Point3 = [3.5, 0, 5.6];
/** Smooth return duration when player moves, jumps, or drags look during a glance (strictly <= 0.4 s). */
const GLANCE_CANCEL_SETTLE_SEC = 0.28;
const GLANCE_CANCEL_KEY_CODES = new Set([
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Space',
    'ShiftLeft',
    'ShiftRight',
    'Digit1',
    'Digit2',
    'Digit3',
    'Numpad1',
    'Numpad2',
    'Numpad3',
]);
const GLANCE_CANCEL_KEYS = new Set([
    'w',
    'W',
    'a',
    'A',
    's',
    'S',
    'd',
    'D',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    ' ',
    'Shift',
]);

export function createTownStage(shell: Shell, island?: StoryIsland): TownStage {
    let mountedRoot: StageEntity | null = null;
    let townGroup: StageEntity | null = null;
    let floorAt: (x: number, z: number) => number = () => 0;

    let rafiRig: ActorRig | null = null;
    let beaRig: ActorRig | null = null;
    let maraRig: ActorRig | null = null;
    let heldApple: StageEntity | null = null;
    let maraPinProp: StageEntity | null = null;
    let scaffoldBarrier: StageEntity | null = null;

    let lowerMaraOriginal: StageEntity | null = null;
    let lowerMaraPrevEnabled = true;
    let orinEntity: StageEntity | null = null;
    let orinOrigEuler: [number, number, number] | null = null;
    let scaleBeam: StageEntity | null = null;
    let scalePans: StageEntity[] = [];
    let clockBells: StageEntity[] = [];

    let rafiPos: [number, number, number] = [...RAFI_START];
    let rafiYaw = facingBetween(RAFI_START, TOWN_SPOTS.roostRafi);
    let rafiWalkPhase = 0;

    let scaleTiltDeg = 0;
    let scaleTipImpulse = 0;
    let scaleTipDir = 1;
    let scaleTips = 0;

    let clockClickImpulse = 0;
    let clockClicks = 0;
    let maraPinned = false;
    let scaffoldBarrierVisible = false;

    interface GlanceState {
        readonly id: 'mara-scaffold' | 'orin-clock-mill';
        readonly speakerPos: Point3;
        readonly duration: number;
        readonly maxWeight: number;
        startedAtSec: number | null;
        anchorChildPos: Point3 | null;
        lastChildPos: Point3 | null;
        solvedPose: CameraPose | null;
        solvedAspect: number;
        cancelling: boolean;
        cancelFromWeight: number;
        cancelStartSec: number | null;
    }
    let glance: GlanceState | null = null;
    let lastTimeSec = 0;
    let lastChildPos: Point3 = [...TOWN_SPOTS.wayBankFoot];
    let glanceWeight = 0;
    let lastGlanceCancelMs: number | null = null;
    let scaleActive = false;
    let clockTwitchDeg: number | null = null;
    let savedCamPos: [number, number, number] | null = null;
    let savedCamRot: [number, number, number, number] | null = null;
    let savedCamFov: number | null = null;
    let lastRenderedCam: CameraPose | null = null;
    let renderHooksBound = false;
    let inputListenersAbort: AbortController | null = null;

    function restoreCamTransform(): void {
        const cam = shell.stage?.camera;
        if (cam) {
            if (savedCamPos) {
                cam.setPosition(savedCamPos[0], savedCamPos[1], savedCamPos[2]);
            }
            if (savedCamRot) {
                cam.setLocalRotation(savedCamRot[0], savedCamRot[1], savedCamRot[2], savedCamRot[3]);
            }
            if (savedCamFov !== null && cam.camera) {
                cam.camera.fov = savedCamFov;
            }
        }
        savedCamPos = null;
        savedCamRot = null;
        savedCamFov = null;
    }

    function currentViewport(): { width: number; height: number; aspect: number } {
        const canvas = shell.stage?.device?.canvas as HTMLCanvasElement | undefined;
        const rect = canvas?.getBoundingClientRect();
        const width = rect && rect.width > 10 ? rect.width : typeof window !== 'undefined' ? window.innerWidth || 1280 : 1280;
        const height = rect && rect.height > 10 ? rect.height : typeof window !== 'undefined' ? window.innerHeight || 720 : 720;
        return { width, height, aspect: width / Math.max(1, height) };
    }

    function liveCaptionTopNorm(viewportHeight: number): number | undefined {
        if (typeof document === 'undefined') return undefined;
        const el = document.querySelector('.aw-caption[data-shown="true"]');
        if (!el) return undefined;
        const rect = el.getBoundingClientRect();
        if (rect.height <= 4 || rect.top <= 0) return undefined;
        return clamp(rect.top / Math.max(1, viewportHeight), 0.5, 0.99);
    }

    const onPreRender = (): void => {
        if (!townGroup) return;
        if (scaleActive) {
            if (scaleBeam) scaleBeam.setLocalEulerAngles(0, 0, scaleTiltDeg);
            for (const pan of scalePans) pan.setLocalEulerAngles(0, 0, -scaleTiltDeg);
        }
        if (clockTwitchDeg !== null) {
            for (const bell of clockBells) bell.setLocalEulerAngles(0, 0, clockTwitchDeg);
        }
        const cam = shell.stage?.camera;
        if (!cam) return;

        const basePos = cam.getPosition();
        const baseFwd = cam.forward;
        const baseFov = cam.camera?.fov ?? 55;

        if (!glance || glanceWeight <= 0.001) {
            lastRenderedCam = {
                eye: [basePos.x, basePos.y, basePos.z],
                look: [basePos.x + baseFwd.x * 12, basePos.y + baseFwd.y * 12, basePos.z + baseFwd.z * 12],
                fov: baseFov,
            };
            return;
        }

        const vp = currentViewport();
        if (!glance.solvedPose || Math.abs(glance.solvedAspect - vp.aspect) > 0.05) {
            const boyAnchor = glance.anchorChildPos ?? lastChildPos;
            glance.solvedPose = solveTownGlance({
                id: glance.id,
                childPos: boyAnchor,
                speakerPos: glance.speakerPos,
                floorAt,
                aspect: vp.aspect,
            });
            glance.solvedAspect = vp.aspect;
        }
        const goal = glance.solvedPose;

        const q = cam.getLocalRotation();
        savedCamPos = [basePos.x, basePos.y, basePos.z];
        savedCamRot = [q.x, q.y, q.z, q.w];
        savedCamFov = baseFov;

        const w = clamp(glanceWeight, 0, 1);
        const ex = basePos.x + (goal.eye[0] - basePos.x) * w;
        const ez = basePos.z + (goal.eye[2] - basePos.z) * w;
        const rawEy = basePos.y + (goal.eye[1] - basePos.y) * w;
        const ey = Math.max(rawEy, floorAt(ex, ez) + 0.38);

        const gdx = goal.look[0] - goal.eye[0];
        const gdy = goal.look[1] - goal.eye[1];
        const gdz = goal.look[2] - goal.eye[2];
        const gLen = Math.hypot(gdx, gdy, gdz);
        if (gLen < 1e-4) return;

        const bx = baseFwd.x * (1 - w) + (gdx / gLen) * w;
        const by = baseFwd.y * (1 - w) + (gdy / gLen) * w;
        const bz = baseFwd.z * (1 - w) + (gdz / gLen) * w;
        const bLen = Math.hypot(bx, by, bz);
        if (bLen < 1e-4) return;

        const lx = ex + (bx / bLen) * 12;
        const ly = ey + (by / bLen) * 12;
        const lz = ez + (bz / bLen) * 12;
        const fov = baseFov + (goal.fov - baseFov) * w;

        cam.setPosition(ex, ey, ez);
        cam.lookAt(lx, ly, lz);
        if (cam.camera) cam.camera.fov = fov;

        lastRenderedCam = {
            eye: [ex, ey, ez],
            look: [lx, ly, lz],
            fov,
        };
    };

    const onPostRender = (): void => {
        restoreCamTransform();
    };

    function bindInputSkip(): void {
        if (inputListenersAbort || typeof window === 'undefined') return;
        inputListenersAbort = new AbortController();
        const sig = inputListenersAbort.signal;
        let pointerDownAt: [number, number] | null = null;
        window.addEventListener(
            'pointerdown',
            (e) => {
                if (glance && e.target instanceof Element && e.target.closest('.morning-action')) {
                    cancelLookGlance();
                    return;
                }
                pointerDownAt = [e.clientX, e.clientY];
            },
            { signal: sig, passive: true },
        );
        window.addEventListener(
            'pointermove',
            (e) => {
                if (!pointerDownAt || !glance) return;
                if (Math.hypot(e.clientX - pointerDownAt[0], e.clientY - pointerDownAt[1]) >= 8) {
                    cancelLookGlance();
                }
            },
            { signal: sig, passive: true },
        );
        window.addEventListener(
            'pointerup',
            () => {
                pointerDownAt = null;
            },
            { signal: sig, passive: true },
        );
        window.addEventListener(
            'keydown',
            (e) => {
                if (!glance) return;
                if (GLANCE_CANCEL_KEY_CODES.has(e.code) || GLANCE_CANCEL_KEYS.has(e.key)) {
                    cancelLookGlance();
                }
            },
            { signal: sig },
        );
    }

    function teardownEntities(): void {
        restoreCamTransform();
        lastRenderedCam = null;
        if (scaleBeam) scaleBeam.setLocalEulerAngles(0, 0, 0);
        for (const pan of scalePans) pan.setLocalEulerAngles(0, 0, 0);
        for (const bell of clockBells) bell.setLocalEulerAngles(0, 0, 0);
        if (orinEntity && orinOrigEuler) {
            orinEntity.setLocalEulerAngles(orinOrigEuler[0], orinOrigEuler[1], orinOrigEuler[2]);
        }
        if (lowerMaraOriginal) {
            lowerMaraOriginal.enabled = lowerMaraPrevEnabled;
        }
        if (townGroup) {
            townGroup.destroy();
        }
        mountedRoot = null;
        townGroup = null;
        rafiRig = null;
        beaRig = null;
        maraRig = null;
        heldApple = null;
        maraPinProp = null;
        scaffoldBarrier = null;
        lowerMaraOriginal = null;
        orinEntity = null;
        orinOrigEuler = null;
        scaleBeam = null;
        scalePans = [];
        clockBells = [];
        scaffoldBarrierVisible = false;
    }

    function ensureMounted(): boolean {
        const appRoot = shell.stage?.app?.root;
        if (!appRoot) return false;
        const havenRoot = appRoot.findByName('Morning in Highwind Haven') as StageEntity | null;
        if (!havenRoot) {
            if (mountedRoot) teardownEntities();
            return false;
        }
        if (mountedRoot === havenRoot && townGroup) return true;

        teardownEntities();
        mountedRoot = havenRoot;
        // Reuse the terrain lookup prepared in slices when this island opened.
        floorAt = island?.stage()?.floor ?? (() => 0);

        const make = shapes();
        townGroup = group(havenRoot, 'Part 3 town stage');

        // 1. Existing scene handles (read/animate gently, restored cleanly on dispose).
        scaleBeam = havenRoot.findByName('SQ_scale_beam') as StageEntity | null;
        scalePans = ['west', 'east']
            .map((side) => havenRoot.findByName(`SQ_scale_pan_${side}`) as StageEntity | null)
            .filter((e): e is StageEntity => Boolean(e));
        clockBells = Array.from({ length: 5 }, (_, i) => havenRoot.findByName(`clock_tower_bell_${i + 1}`) as StageEntity | null).filter(
            (e): e is StageEntity => Boolean(e),
        );

        orinEntity = havenRoot.findByName('Orin') as StageEntity | null;
        if (orinEntity) {
            const e = orinEntity.getLocalEulerAngles();
            orinOrigEuler = [e.x, e.y, e.z];
        }

        lowerMaraOriginal = havenRoot.findByName('Mara') as StageEntity | null;
        if (lowerMaraOriginal) {
            lowerMaraPrevEnabled = lowerMaraOriginal.enabled;
        }

        // 2. Faceless stand-in Rafi leading from bank-foot toward roost.rafi.
        rafiRig = actor(townGroup, make, 'Rafi', '#3a6f82', 1.02);
        const startY = floorAt(RAFI_START[0], RAFI_START[2]);
        rafiPos = [RAFI_START[0], startY, RAFI_START[2]];
        rafiYaw = facingBetween(RAFI_START, TOWN_SPOTS.roostRafi);
        rafiRig.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
        rafiRig.root.setLocalEulerAngles(0, rafiYaw, 0);

        // 3. Faceless stand-in Bea at her market counter (only if the visit didn't spawn her already).
        if (!havenRoot.findByName('Bea')) {
            beaRig = actor(townGroup, make, 'Bea', '#af5841', 1.15);
            const [bx, , bz] = TOWN_SPOTS.bea;
            beaRig.root.setPosition(bx, floorAt(bx, bz), bz);
            beaRig.root.setLocalEulerAngles(0, facingBetween(TOWN_SPOTS.bea, TOWN_SPOTS.scaleFront), 0);
            heldApple = make(beaRig.body, 'held apple', 'sphere', '#c54a36', 0.24, 0.78, 0.26, 0.16, 0.15, 0.16);
            // Stand-in display apples on Bea's counter so the stall feels alive during town walk.
            const counterApples = group(townGroup, 'Town counter apples', -62.1, 0.96, 4.2);
            for (let i = 0; i < 6; i++) {
                make(
                    counterApples,
                    `town apple ${i}`,
                    'sphere',
                    i % 2 ? '#bf4639' : '#c76931',
                    (i % 3) * 0.16,
                    Math.floor(i / 3) * 0.13,
                    0,
                    0.16,
                    0.15,
                    0.16,
                );
            }
        }

        // 4. Faceless stand-in Mara high on the open south bay of the upper scaffold deck,
        // standing on a sturdy grounded 0.42 m timber work-step so her head, shoulders, and rope
        // read cleanly above the top rail from both the scaffold foot and across town.
        const [mx, my, mz] = TOWN_SPOTS.millMara;
        const stepHeight = Math.max(0.1, my - 18.0);
        const maraStep = group(townGroup, 'Mara scaffold work-step', mx, 18.0, mz);
        make(maraStep, 'step body', 'box', wood, 0, stepHeight / 2, 0, 0.78, stepHeight, 0.78);
        make(maraStep, 'step trim', 'box', iron, 0, stepHeight - 0.04, 0, 0.81, 0.06, 0.81);
        maraRig = actor(townGroup, make, 'Mara', '#357477', 1.15);
        maraRig.root.setPosition(mx, my, mz);
        maraRig.root.setLocalEulerAngles(0, 125, 0);
        // Rope line Mara holds steady before rescue; brass pin appears when she pins the sail at 3.13.
        make(maraRig.root, 'scaffold rope', 'cylinder', '#b9935a', 0.28, 1.15, 0.34, 0.055, 2.3, 0.055);
        maraPinProp = make(maraRig.root, 'sail pin', 'cylinder', brass, 0.28, 0.96, 0.34, 0.16, 0.26, 0.16);
        maraPinProp.setLocalEulerAngles(0, 0, 90);
        maraPinProp.enabled = maraPinned;

        // 5. Visual "shut" timber bar across the scaffold foot before all ten Gearlings are home.
        const barX = -93.85;
        const barZ = -48.0;
        const barY = floorAt(barX, barZ);
        scaffoldBarrier = group(townGroup, 'Scaffold shut barrier', barX, barY, barZ);
        make(scaffoldBarrier, 'post north', 'box', wood, 0, 0.58, -1.05, 0.14, 1.16, 0.14);
        make(scaffoldBarrier, 'post south', 'box', wood, 0, 0.58, 1.05, 0.14, 1.16, 0.14);
        make(scaffoldBarrier, 'crossbar high', 'box', '#b66c3a', 0, 0.92, 0, 0.1, 0.16, 2.35);
        make(scaffoldBarrier, 'crossbar low', 'box', iron, 0, 0.52, 0, 0.08, 0.08, 2.25);
        make(scaffoldBarrier, 'latch cap north', 'sphere', brass, 0, 1.2, -1.05, 0.16, 0.16, 0.16);
        make(scaffoldBarrier, 'latch cap south', 'sphere', brass, 0, 1.2, 1.05, 0.16, 0.16, 0.16);

        if (!renderHooksBound && shell.stage?.app) {
            shell.stage.app.on('prerender', onPreRender);
            shell.stage.app.on('postrender', onPostRender);
            renderHooksBound = true;
        }
        bindInputSkip();
        return true;
    }

    function updateRafi(dtSec: number, childPos: Point3, ctx: TownWorldContext, speakingSpeaker: string | null): void {
        if (!rafiRig) return;
        const showRafi = ctx.withRafi && !ctx.allHome && !ctx.millFixed;
        rafiRig.root.enabled = showRafi;
        if (!showRafi) return;

        // Waypoint progression: bank-foot -> mid-lane -> roost.rafi (where Rafi waits if the child wanders).
        const distToRoost = flatDistance(rafiPos, TOWN_SPOTS.roostRafi);
        const holdForHillSpeech = speakingSpeaker === 'tassel' || speakingSpeaker === 'rafi' || speakingSpeaker === 'mara';
        const childDist = flatDistance(childPos, rafiPos);
        const childCloserToRoost = flatDistance(childPos, TOWN_SPOTS.roostRafi) < distToRoost + 1.5;

        let target: Point3 = TOWN_SPOTS.roostRafi;
        if (flatDistance(rafiPos, RAFI_MID) > 0.9 && rafiPos[2] > RAFI_MID[2] + 0.4) {
            target = RAFI_MID;
        }

        const shouldAdvance = !holdForHillSpeech && distToRoost > 0.25 && (childDist < 9.5 || childDist > 12 || childCloserToRoost);
        if (shouldAdvance && dtSec > 0) {
            const speed = childDist < 7 ? 2.15 : 1.55;
            const dx = target[0] - rafiPos[0];
            const dz = target[2] - rafiPos[2];
            const dist = Math.hypot(dx, dz);
            if (dist > 0.01) {
                const step = Math.min(dist, speed * dtSec);
                rafiPos[0] += (dx / dist) * step;
                rafiPos[2] += (dz / dist) * step;
                rafiPos[1] = floorAt(rafiPos[0], rafiPos[2]);
                const moveYaw = (Math.atan2(dx, dz) * 180) / Math.PI;
                rafiYaw = lerpAngleDeg(rafiYaw, moveYaw, Math.min(1, dtSec * 6));
                rafiWalkPhase += dtSec * 7.5;
            }
        } else if (dtSec > 0) {
            const lookTarget: Point3 =
                speakingSpeaker === 'mara' || speakingSpeaker === 'rafi' ? TOWN_SPOTS.millMara : childPos;
            const desiredYaw = facingBetween(rafiPos, lookTarget);
            rafiYaw = lerpAngleDeg(rafiYaw, desiredYaw, Math.min(1, dtSec * 4));
            rafiWalkPhase = 0;
        }

        rafiRig.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
        rafiRig.root.setLocalEulerAngles(0, rafiYaw, 0);
        const swing = shouldAdvance ? Math.sin(rafiWalkPhase) * 20 : 0;
        rafiRig.legs[0]?.setLocalEulerAngles(swing, 0, 0);
        rafiRig.legs[1]?.setLocalEulerAngles(-swing, 0, 0);
    }

    function stepLookGlance(timeSec: number, childPos: Point3): void {
        lastTimeSec = timeSec;
        if (!glance) {
            glanceWeight = 0;
            return;
        }
        if (glance.startedAtSec === null) {
            glance.startedAtSec = timeSec;
        }
        if (glance.anchorChildPos === null) {
            glance.anchorChildPos = [childPos[0], childPos[1], childPos[2]];
            glance.lastChildPos = [childPos[0], childPos[1], childPos[2]];
        } else if (glance.lastChildPos && flatDistance(childPos, glance.lastChildPos) > 3.5) {
            // Instant teleport / place(): drop glance immediately so it never bleeds into a new location.
            glance = null;
            glanceWeight = 0;
            return;
        } else {
            glance.lastChildPos = [childPos[0], childPos[1], childPos[2]];
            if (!glance.cancelling && flatDistance(childPos, glance.anchorChildPos) > 0.12) {
                // Any stick / gamepad / walk displacement returns the camera behind the boy within 0.4 s.
                cancelLookGlance();
            }
        }

        let weight = 0;
        if (glance.cancelling) {
            if (glance.cancelStartSec === null) glance.cancelStartSec = timeSec;
            const elapsedCancel = Math.max(0, timeSec - glance.cancelStartSec);
            const t = clamp(elapsedCancel / GLANCE_CANCEL_SETTLE_SEC, 0, 1);
            weight = glance.cancelFromWeight * (1 - smoothstep(t));
            if (t >= 1) {
                lastGlanceCancelMs = Math.round(elapsedCancel * 1000);
                glance = null;
                glanceWeight = 0;
                return;
            }
        } else {
            const elapsed = Math.max(0, timeSec - glance.startedAtSec);
            const ramp = Math.min(0.72, glance.duration * 0.24);
            if (elapsed >= glance.duration) {
                glance = null;
                glanceWeight = 0;
                return;
            }
            if (elapsed < ramp) {
                weight = smoothstep(elapsed / ramp) * glance.maxWeight;
            } else if (elapsed > glance.duration - ramp) {
                weight = smoothstep((glance.duration - elapsed) / ramp) * glance.maxWeight;
            } else {
                weight = glance.maxWeight;
            }
        }

        glanceWeight = weight;
    }

    function cancelLookGlance(): void {
        if (!glance || glance.cancelling) return;
        const nowSec = shell.clock ? shell.clock.now / 1000 : lastTimeSec;
        if (glanceWeight <= 0.001) {
            lastGlanceCancelMs = 0;
            glance = null;
            glanceWeight = 0;
            return;
        }
        glance.cancelling = true;
        glance.cancelFromWeight = glanceWeight;
        glance.cancelStartSec = nowSec;
    }

    return {
        update(dtSec, timeSec, childPos, ctx, phase, speakingSpeaker) {
            lastChildPos = [childPos[0], childPos[1], childPos[2]];
            if (!ensureMounted()) return;
            const dt = Math.max(0, Math.min(0.1, dtSec));

            // Scaffold Mara vs lower rack Mara, plus shut scaffold barrier.
            const shut = isScaffoldShut(ctx);
            scaffoldBarrierVisible = shut;
            if (scaffoldBarrier) scaffoldBarrier.enabled = shut;

            const showScaffoldMara = !ctx.millFixed;
            if (maraRig) {
                maraRig.root.enabled = showScaffoldMara;
                if (showScaffoldMara) {
                    const sway = maraPinned ? 0 : Math.sin(timeSec * 2.3) * 1.4;
                    maraRig.body.setLocalEulerAngles(0, 0, sway);
                    const desiredMaraYaw =
                        flatDistance(childPos, TOWN_SPOTS.millScaffoldFoot) < 24
                            ? facingBetween(TOWN_SPOTS.millMara, childPos)
                            : 125;
                    maraRig.root.setLocalEulerAngles(0, desiredMaraYaw, 0);
                }
            }
            if (maraPinProp) maraPinProp.enabled = maraPinned;
            if (lowerMaraOriginal) {
                lowerMaraOriginal.enabled = !showScaffoldMara && lowerMaraPrevEnabled;
            }

            // Rafi leading from bank to roost.
            updateRafi(dt, childPos, ctx, speakingSpeaker);

            // Bea & scale tipping synchronized with the wobbling windmill.
            if (beaRig) {
                const beaYaw =
                    flatDistance(childPos, TOWN_SPOTS.scaleFront) < 11
                        ? facingBetween(TOWN_SPOTS.bea, childPos)
                        : facingBetween(TOWN_SPOTS.bea, TOWN_SPOTS.scaleFront);
                beaRig.root.setLocalEulerAngles(0, beaYaw, 0);
                if (heldApple) heldApple.enabled = phase === 'before-finds' && !ctx.millFixed;
            }
            if (scaleTipImpulse > 0.02) {
                scaleTipImpulse *= Math.exp(-1.75 * dt);
            } else {
                scaleTipImpulse = 0;
            }
            const baseWobble = ctx.millFixed ? 0 : Math.sin(timeSec * 2.3) * 3.8;
            scaleTiltDeg = baseWobble + scaleTipImpulse * scaleTipDir;
            scaleActive = !ctx.millFixed;
            if (scaleActive) {
                if (scaleBeam) scaleBeam.setLocalEulerAngles(0, 0, scaleTiltDeg);
                for (const pan of scalePans) pan.setLocalEulerAngles(0, 0, -scaleTiltDeg);
            }

            // Orin facing child when near & stalled bell click impulse during 3.07.
            if (orinEntity && orinOrigEuler) {
                const desiredOrinYaw =
                    flatDistance(childPos, TOWN_SPOTS.orin) < 11
                        ? facingBetween(TOWN_SPOTS.orin, childPos)
                        : orinOrigEuler[1];
                orinEntity.setLocalEulerAngles(orinOrigEuler[0], desiredOrinYaw, orinOrigEuler[2]);
            }
            if (clockClickImpulse > 0.02) {
                clockClickImpulse *= Math.exp(-6.5 * dt);
                clockTwitchDeg = Math.sin(timeSec * 28) * clockClickImpulse;
                for (const bell of clockBells) bell.setLocalEulerAngles(0, 0, clockTwitchDeg);
            } else if (clockClickImpulse > 0) {
                clockClickImpulse = 0;
                clockTwitchDeg = null;
                for (const bell of clockBells) bell.setLocalEulerAngles(0, 0, 0);
            }

            // Smooth, skippable look glance (strictly <= 5 s; applied at prerender, restored at postrender).
            stepLookGlance(timeSec, childPos);
        },

        tipScale(strengthDeg = 14) {
            scaleTipDir = scaleTips % 2 === 0 ? 1 : -1;
            scaleTipImpulse = clamp(strengthDeg, 4, 20);
            scaleTips++;
        },

        pulseClockClick() {
            clockClickImpulse = 4.2;
            clockClicks++;
        },

        setMaraPinned(pinned) {
            maraPinned = pinned;
            if (maraPinProp) maraPinProp.enabled = pinned;
        },

        startLookGlance(id, speakerPos, durationSec = 3.8) {
            const clamped = clamp(durationSec, 1.2, 4.8);
            const nowSec = shell.clock ? shell.clock.now / 1000 : lastTimeSec;
            glance = {
                id,
                speakerPos: [speakerPos[0], speakerPos[1], speakerPos[2]],
                duration: clamped,
                maxWeight: 1.0,
                startedAtSec: nowSec,
                anchorChildPos: null,
                lastChildPos: null,
                solvedPose: null,
                solvedAspect: 0,
                cancelling: false,
                cancelFromWeight: 0,
                cancelStartSec: null,
            };
        },

        cancelLookGlance,

        measureFraming(speaker) {
            const cam = shell.stage?.camera;
            const pose: CameraPose | null =
                lastRenderedCam ??
                (cam
                    ? (() => {
                          const p = cam.getPosition();
                          const f = cam.forward;
                          return {
                              eye: [p.x, p.y, p.z],
                              look: [p.x + f.x * 12, p.y + f.y * 12, p.z + f.z * 12],
                              fov: cam.camera?.fov ?? 55,
                          };
                      })()
                    : null);
            if (!pose) return null;

            const vp = currentViewport();
            let speakerPos: Point3;
            let speakerHeight: number;
            let speakerHeadShoulderBase: number;
            if (speaker === 'mara') {
                speakerPos = TOWN_SPOTS.millMara;
                speakerHeight = MARA_HEIGHT;
                speakerHeadShoulderBase = MARA_HEAD_SHOULDER_BASE;
            } else if (speaker === 'orin') {
                const oPos = orinEntity?.getPosition();
                speakerPos = oPos ? [oPos.x, oPos.y, oPos.z] : TOWN_SPOTS.orin;
                speakerHeight = ORIN_HEIGHT;
                speakerHeadShoulderBase = ORIN_HEAD_SHOULDER_BASE;
            } else if (speaker === 'bea') {
                speakerPos = TOWN_SPOTS.bea;
                speakerHeight = BEA_HEIGHT;
                speakerHeadShoulderBase = BEA_HEAD_SHOULDER_BASE;
            } else {
                speakerPos = [...rafiPos] as Point3;
                speakerHeight = RAFI_HEIGHT;
                speakerHeadShoulderBase = RAFI_HEAD_SHOULDER_BASE;
            }

            return measureGlanceFraming({
                pose,
                boyPos: lastChildPos,
                speakerPos,
                speakerHeight,
                speakerHeadShoulderBase,
                viewportWidth: vp.width,
                viewportHeight: vp.height,
                captionTopNorm: liveCaptionTopNorm(vp.height),
            });
        },

        read() {
            return {
                mounted: Boolean(townGroup),
                scaleTiltDeg: Math.round(scaleTiltDeg * 100) / 100,
                scaleTips,
                clockClicks,
                maraPinned,
                scaffoldBarrierVisible,
                activeGlance: glance?.id ?? null,
                glanceWeight: Math.round(glanceWeight * 1000) / 1000,
                lastGlanceCancelMs,
                rafiPosition: rafiRig ? ([...rafiPos] as Point3) : null,
            };
        },

        dispose() {
            glance = null;
            glanceWeight = 0;
            scaleActive = false;
            clockTwitchDeg = null;
            inputListenersAbort?.abort();
            inputListenersAbort = null;
            if (renderHooksBound && shell.stage?.app) {
                shell.stage.app.off('prerender', onPreRender);
                shell.stage.app.off('postrender', onPostRender);
                renderHooksBound = false;
            }
            teardownEntities();
        },
    };
}
