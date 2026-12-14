// 3D staging for Part 3 (Through town) and shared town encounters (Parts 2–5).
// Uses ONLY src/game/morning/props.ts helpers (zero direct engine imports, keeping the engine boundary clean)
// and featureless stand-in shapes (never any unpassed faces).
import { actor, brass, group, iron, shapes, wood } from '../../game/morning/props.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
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

export interface TownStage {
    /** Re-attaches cleanly if Haven root was recreated, and updates actors/props for this tick. */
    update(dtSec: number, timeSec: number, childPos: Point3, ctx: TownWorldContext, phase: TownEncounterPhase, speakingSpeaker: string | null): void;
    /** Triggers a clear dramatic tip on Bea's scale beam & pans (3.10 start and return). */
    tipScale(strengthDeg?: number): void;
    /** Triggers a brief stalled twitch on Orin's clock bells (3.07 clock click). */
    pulseClockClick(): void;
    /** Smoothly pins the windmill sail rope so Mara can come down (3.13). */
    setMaraPinned(pinned: boolean): void;
    /** Smooth, skippable look glance (strictly <= 5 s) keeping the camera eye on IslandWalk's safe spot. */
    startLookGlance(id: 'mara-scaffold' | 'orin-clock-mill', target: Point3, durationSec?: number): void;
    /** Smoothly cancels any active camera glance (e.g., player dragged or finished part). */
    cancelLookGlance(): void;
    /** Current diagnostic snapshot for tests and proof scripts. */
    read(): {
        readonly mounted: boolean;
        readonly scaleTiltDeg: number;
        readonly scaleTips: number;
        readonly clockClicks: number;
        readonly maraPinned: boolean;
        readonly scaffoldBarrierVisible: boolean;
        readonly activeGlance: string | null;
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
        readonly id: string;
        readonly target: Point3;
        readonly duration: number;
        readonly maxWeight: number;
        startedAtSec: number | null;
        lastChildPos: Point3 | null;
        cancelling: boolean;
        cancelFromWeight: number;
        cancelStartSec: number | null;
    }
    let glance: GlanceState | null = null;
    let lastTimeSec = 0;
    let glanceWeight = 0;
    let scaleActive = false;
    let clockTwitchDeg: number | null = null;
    let savedCamRot: [number, number, number, number] | null = null;
    let renderHooksBound = false;
    let inputListenersAbort: AbortController | null = null;

    function restoreCamRotation(): void {
        if (!savedCamRot) return;
        const cam = shell.stage?.camera;
        if (cam) {
            cam.setLocalRotation(savedCamRot[0], savedCamRot[1], savedCamRot[2], savedCamRot[3]);
        }
        savedCamRot = null;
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
        if (!glance || glanceWeight <= 0.001) return;
        const cam = shell.stage?.camera;
        if (!cam) return;

        const q = cam.getLocalRotation();
        savedCamRot = [q.x, q.y, q.z, q.w];

        const pos = cam.getPosition();
        const fwd = cam.forward;
        const tdx = glance.target[0] - pos.x;
        const tdy = glance.target[1] - pos.y;
        const tdz = glance.target[2] - pos.z;
        const tLen = Math.hypot(tdx, tdy, tdz);
        if (tLen < 0.05) return;

        const bx = fwd.x * (1 - glanceWeight) + (tdx / tLen) * glanceWeight;
        const by = fwd.y * (1 - glanceWeight) + (tdy / tLen) * glanceWeight;
        const bz = fwd.z * (1 - glanceWeight) + (tdz / tLen) * glanceWeight;
        const bLen = Math.hypot(bx, by, bz);
        if (bLen < 1e-4) return;

        cam.lookAt(pos.x + (bx / bLen) * 12, pos.y + (by / bLen) * 12, pos.z + (bz / bLen) * 12);
    };

    const onPostRender = (): void => {
        restoreCamRotation();
    };

    function bindInputSkip(): void {
        if (inputListenersAbort || typeof window === 'undefined') return;
        inputListenersAbort = new AbortController();
        const sig = inputListenersAbort.signal;
        let pointerDownAt: [number, number] | null = null;
        window.addEventListener(
            'pointerdown',
            (e) => {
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
                if (e.key === 'a' || e.key === 'A' || e.key === 'd' || e.key === 'D' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    cancelLookGlance();
                }
            },
            { signal: sig },
        );
    }

    function teardownEntities(): void {
        restoreCamRotation();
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

        // 4. Faceless stand-in Mara high on the scaffold deck holding the rope steady.
        maraRig = actor(townGroup, make, 'Mara', '#357477', 1.15);
        const [mx, my, mz] = TOWN_SPOTS.millMara;
        maraRig.root.setPosition(mx, my, mz);
        maraRig.root.setLocalEulerAngles(0, 108, 0);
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
            glance.lastChildPos = [childPos[0], childPos[1], childPos[2]];
        } else if (glance.lastChildPos && flatDistance(childPos, glance.lastChildPos) > 3.5) {
            // Instant teleport / place(): drop glance immediately so it never bleeds into a new location.
            glance = null;
            glanceWeight = 0;
            return;
        } else {
            glance.lastChildPos = [childPos[0], childPos[1], childPos[2]];
        }

        let weight = 0;
        if (glance.cancelling) {
            if (glance.cancelStartSec === null) glance.cancelStartSec = timeSec;
            const t = clamp((timeSec - glance.cancelStartSec) / 0.35, 0, 1);
            weight = glance.cancelFromWeight * (1 - smoothstep(t));
            if (t >= 1) {
                glance = null;
                glanceWeight = 0;
                return;
            }
        } else {
            const elapsed = Math.max(0, timeSec - glance.startedAtSec);
            const ramp = Math.min(0.85, glance.duration * 0.25);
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
        glance.cancelling = true;
        glance.cancelFromWeight = glanceWeight;
        glance.cancelStartSec = lastTimeSec;
    }

    return {
        update(dtSec, timeSec, childPos, ctx, phase, speakingSpeaker) {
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
                            : 108;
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

        startLookGlance(id, target, durationSec = 3.8) {
            const clamped = clamp(durationSec, 1.2, 4.8);
            const nowSec = shell.clock ? shell.clock.now / 1000 : lastTimeSec;
            glance = {
                id,
                target: [target[0], target[1], target[2]],
                duration: clamped,
                maxWeight: id === 'mara-scaffold' ? 0.85 : 0.72,
                startedAtSec: nowSec,
                lastChildPos: null,
                cancelling: false,
                cancelFromWeight: 0,
                cancelStartSec: null,
            };
        },

        cancelLookGlance,

        read() {
            return {
                mounted: Boolean(townGroup),
                scaleTiltDeg: Math.round(scaleTiltDeg * 100) / 100,
                scaleTips,
                clockClicks,
                maraPinned,
                scaffoldBarrierVisible,
                activeGlance: glance?.id ?? null,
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
