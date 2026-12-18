// Thin 3D staging for Part 2 (way-in): Captain Gale stand-in, moored sky ferry stand-in
// (skipped if the world already mounts place.ferry), boarding rope, two broken planks lodged
// in the roots below the 1.40 m dock gap, Rafi stand-in with path locomotion, and Tassel's
// golden catch thread ring. Also hides the default morning Gearlings so arrival is Gearling-free.
//
// Engine-boundary clean: uses only src/game/morning/props.ts helpers (zero direct engine imports).
import type { Point3 } from '../../core/child-pose.ts';
import { dockRails } from '../../../engine-tests/greybox/src/layout.mjs';
import type { Shell } from '../../game/shell.ts';
import { actor, brass, cream, group, shapes, wood } from '../../game/morning/props.ts';
import { createGale } from '../ferry/actors-gale.ts';
import type { Sky } from '../../world/sky/sky.ts';
import { WAY_IN_SPOTS } from './state.ts';

type StageEntity = ReturnType<typeof group>;
type ActorRig = ReturnType<typeof actor>;

export type RafiStageMode = 'waiting-roost' | 'running-to-bank' | 'talking' | 'leading-to-roost' | 'at-roost';

export interface WayInStage {
    setRopeClosed(closed: boolean): void;
    triggerCatchFlash(pos: Point3): void;
    startRafiRunUp(childPos: Point3): void;
    placeRafiAtBank(childPos: Point3): void;
    startRafiLeadToRoost(): void;
    setActiveSpeaker(speaker: string | null): void;
    faceMaraToward(childPos: Point3): void;
    update(dtSeconds: number, childPos: Point3 | null): void;
    snapshot(): {
        readonly rafiMode: RafiStageMode;
        readonly rafiPos: Point3;
        readonly galePos: Point3;
        readonly ropeClosed: boolean;
        readonly gearlingsVisible: number;
        readonly standInFerry: boolean;
    };
    dispose(): void;
}

const HAVEN_ROOT_NAME = 'Morning in Highwind Haven';
const DEG = 180 / Math.PI;

function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
    return Math.atan2(toX - fromX, toZ - fromZ) * DEG;
}

function clamp(v: number, lo: number, hi: number): number {
    return Math.max(lo, Math.min(hi, v));
}

function stepAngle(current: number, target: number, maxDelta: number): number {
    let diff = ((target - current + 540) % 360) - 180;
    if (Math.abs(diff) <= maxDelta) return target;
    return current + Math.sign(diff) * maxDelta;
}

/**
 * Chooses a clear standing spot for Rafi at the foot of the bank, about 1.9 m from the child
 * and away from the wooden signpost at (5.15, 11.15) and the grassy bank slope (x > 6.77).
 */
function rafiTalkSpotFor(childPos: Point3): Point3 {
    const cx = childPos[0];
    const cz = childPos[2];
    const tx = clamp(cx - 1.65, 2.2, 5.9);
    const tz = clamp(cz - 0.65, 9.4, 15.2);
    // Step clear of the signpost base around (5.15, 11.15).
    if (Math.hypot(tx - 5.15, tz - 11.15) < 1.05) {
        return [3.85, 0, Math.max(12.2, tz)];
    }
    return [tx, 0, tz];
}

// Both walls stay in the walk world. Haven already draws the south ropes
// and the southeast bollard. Complete the turn with the boarding gate's
// post, cap and strands, using the materials on the pier beside them.
function dockEndRail(haven: StageEntity, post: StageEntity, cap: StageEntity, strands: StageEntity[]) {
    const [end] = dockRails();
    const [x0, deck, z0] = end.min, [x1, , z1] = end.max;
    // The model's corner post is 17 cm in from the end and 20 cm from the side.
    const postX = x1 - .17;
    const rail = group(haven, end.name, postX, deck, z0 + .2);
    const material = (name: string) => (haven.findByName(name) as StageEntity).render!.meshInstances[0].material;
    const oak = material('dock_wood_hewn'), metal = material('dock_brass'), cord = material('dock_rope');
    function copy(source: StageEntity, name: string, finish: typeof oak, at: Point3, diameter: number, height: number) {
        const piece = source.clone();
        piece.name = name;
        rail.addChild(piece);
        piece.render!.meshInstances[0].material = finish;
        piece.setLocalPosition(...at);
        piece.setLocalScale(diameter, height, diameter);
        return piece;
    }
    copy(post, 'Mooring post', oak, [0, .49, 0], .3, .98);
    for (const y of [.11, .8, .96]) copy(post, 'Brass band', metal, [0, y, 0], .33, .07);
    copy(cap, 'Brass cap', metal, [0, 1.11, 0], .27, .27);
    for (const y of [.33, .38, .43]) copy(post, 'Rope wrap', cord, [0, y, 0], .35, .049);

    // Run the ropes through the centre of the wall, on the outside of
    // both posts. Short overlapping lengths give each rope a little sag.
    const links = 6, dz = (z1 - z0 - .4) / links;
    for (const [index, strand] of strands.entries()) {
        const y = (t: number) => (index === 0 ? .84 : .44) - .48 * t * (1 - t);
        for (let i = 0; i < links; i++) {
            const a = y(i / links), b = y((i + 1) / links);
            const at: Point3 = [(x0 + x1) / 2 - postX, (a + b) / 2, (i + .5) * dz];
            const piece = copy(strand, 'Rail rope', cord, at, strand.getLocalScale().x, Math.hypot(dz, b - a) + .008);
            piece.setLocalEulerAngles(Math.atan2(dz, b - a) * DEG, 0, 0);
        }
    }
    return rail;
}

export function mountWayInStage(shell: Shell, sky: Sky): WayInStage | null {
    const haven = shell.stage.app.root.findByName(HAVEN_ROOT_NAME) as StageEntity | null;
    if (!haven) return null;

    const make = shapes();
    const stageRoot = group(haven, 'Part 2 way-in stage');

    // 1. Keep arrival Gearling-free by hiding morning companion Gearlings while way-in runs.
    const hiddenGearlings = new Map<StageEntity, boolean>();
    function hideMorningGearlings(): void {
        for (const child of haven!.children) {
            const entity = child as StageEntity;
            if (entity.name === 'Gearling' || entity.name.startsWith('Gearling ')) {
                if (!hiddenGearlings.has(entity)) {
                    hiddenGearlings.set(entity, entity.enabled);
                }
                if (entity.enabled) entity.enabled = false;
            }
        }
    }
    hideMorningGearlings();

    // 2. The same dressed Gale as the wheel: coat, cream cap, legs. The dark
    // stand-in cap was a different person.
    const galePos: Point3 = [...WAY_IN_SPOTS.galeSpot];
    const poseGale = createGale(stageRoot, make);
    const galeRoot = stageRoot.findByName('Captain Gale') as StageEntity;
    let galeYaw = yawToward(galePos[0], galePos[2], WAY_IN_SPOTS.dockGate[0], WAY_IN_SPOTS.dockGate[2]);
    galeRoot.setPosition(galePos[0], galePos[1], galePos[2]);
    galeRoot.setLocalEulerAngles(0, galeYaw, 0);
    poseGale({ time: 0, dt: 0, position: galePos }, 0);

    // 3. Boarding gate rope across the pier's north opening at z = 11.77 (between mooring post 3 and west gate post).
    const ropeGroup = group(stageRoot, 'Boarding gate rope', 29.6, 1.56, 11.77);
    const gatePost = make(ropeGroup, 'gate-post-west', 'cylinder', wood, -0.85, -0.05, 0, 0.12, 1.0, 0.12);
    const gateCap = make(ropeGroup, 'gate-post-cap', 'sphere', brass, -0.85, 0.46, 0, 0.14, 0.14, 0.14);
    const ropeStrand = make(ropeGroup, 'gate-rope-strand', 'cylinder', '#c79f68', 0, 0.12, 0, 0.05, 1.66, 0.05);
    ropeStrand.setLocalEulerAngles(0, 0, 90);
    const ropeSag = make(ropeGroup, 'gate-rope-lower', 'cylinder', '#b98f58', 0, -0.18, 0, 0.042, 1.66, 0.042);
    ropeSag.setLocalEulerAngles(0, 0, 90);
    const endRail = dockEndRail(haven, gatePost, gateCap, [ropeStrand, ropeSag]);
    let ropeClosed = false;
    ropeGroup.enabled = false;

    // 4. Stand-in moored sky ferry + bobbing patched balloon at BERTH when place.ferry isn't mounted yet.
    let ferryRoot: StageEntity | null = null;
    let ferryBalloon: StageEntity | null = null;
    const hasRealFerry = haven.findByName('place.ferry') !== null;
    if (!hasRealFerry) {
        const [bx, by, bz] = WAY_IN_SPOTS.ferryBerth;
        ferryRoot = group(stageRoot, 'Stand-in moored sky ferry', bx, by, bz);
        // Heading 270° (bow toward -X west, port side snug beside the pier's north edge).
        ferryRoot.setLocalEulerAngles(0, 180, 0);
        // Hull & flush plank deck (deck top sits at local y = 0, matching pier top y = 1.027)
        make(ferryRoot, 'ferry-hull-lower', 'box', '#6e4023', -0.4, -0.68, 0, 10.8, 1.12, 4.1);
        make(ferryRoot, 'ferry-deck', 'box', '#9d6237', -0.3, -0.07, 0, 11.4, 0.14, 4.5);
        make(ferryRoot, 'ferry-bow', 'cone', '#7a4727', 5.8, -0.46, 0, 3.4, 2.0, 3.4).setLocalEulerAngles(0, 0, -90);
        // Short boarding gangplank bridging the 20 cm seam to the pier at dock.gate
        make(ferryRoot, 'ferry-gangplank', 'box', '#a76e42', 3.25, -0.02, -2.35, 1.5, 0.08, 0.65);
        // Stern cabin & upper helm deck (aft, clear of the pier's forward view)
        make(ferryRoot, 'ferry-cabin', 'box', '#824d2c', -4.2, 0.88, 0, 3.2, 1.76, 3.1);
        make(ferryRoot, 'ferry-helm-deck', 'box', '#a56b3e', -4.2, 1.82, 0, 3.4, 0.16, 3.9);
        make(ferryRoot, 'ferry-wheel-post', 'cylinder', brass, -2.85, 2.32, 0, 0.11, 0.88, 0.11);
        // Brass trim & side rails (leaving port boarding opening clear right in front of Captain Gale)
        make(ferryRoot, 'ferry-rail-starboard', 'box', '#61381f', -0.3, 0.44, 2.18, 10.6, 0.84, 0.1);
        make(ferryRoot, 'ferry-rail-port-aft', 'box', '#61381f', -2.3, 0.44, -2.18, 6.2, 0.84, 0.1);
        make(ferryRoot, 'ferry-rail-port-fore', 'box', '#61381f', 4.6, 0.44, -2.18, 1.5, 0.84, 0.1);
        make(ferryRoot, 'ferry-brass-band', 'box', brass, -0.3, -0.02, -2.26, 11.2, 0.12, 0.08);
        // Bobbing patched balloon visible above Gale when looking back at the ferry (2.07)
        ferryBalloon = group(ferryRoot, 'ferry-balloon-group', -1.8, 4.35, 0);
        make(ferryBalloon, 'ferry-balloon-body', 'sphere', '#efe0be', 0, 0, 0, 8.2, 3.2, 3.4);
        make(ferryBalloon, 'ferry-balloon-patch-a', 'sphere', '#d59f54', 1.15, 0.52, -1.38, 1.85, 1.2, 0.52);
        make(ferryBalloon, 'ferry-balloon-patch-b', 'sphere', '#5a8078', -1.45, -0.25, -1.45, 1.75, 1.05, 0.48);
        make(ferryBalloon, 'ferry-balloon-belt', 'cylinder', brass, 0, 0, 0, 3.48, 0.2, 3.48).setLocalEulerAngles(0, 0, 90);
        for (const side of [-1, 1]) {
            for (const tx of [-1.8, -0.3, 1.2]) {
                const line = make(ferryBalloon, 'ferry-tether', 'cylinder', cream, tx, -1.9, side * 1.35, 0.04, 3.1, 0.04);
                line.setLocalEulerAngles(side * 12, 0, 0);
            }
        }
    }

    // 5. Two broken planks caught in roots in the dock gap (x: 19.30..20.70, z: 12..14).
    // Render-only, up in the hole (deck top is 1.027) so a look down sees them. Not a floor.
    const notchProps = group(stageRoot, 'Broken dock planks in roots');
    const rootA = make(notchProps, 'notch-root-1', 'cylinder', '#4f3724', 19.62, 0.22, 12.42, 0.13, 2.2, 0.13);
    rootA.setLocalEulerAngles(24, 15, 68);
    const rootB = make(notchProps, 'notch-root-2', 'cylinder', '#442f1e', 20.34, 0.12, 13.52, 0.12, 2.1, 0.12);
    rootB.setLocalEulerAngles(-22, -18, -62);
    const rootC = make(notchProps, 'notch-root-3', 'cylinder', '#5b3f29', 19.98, 0.04, 12.96, 0.1, 1.9, 0.1);
    rootC.setLocalEulerAngles(78, 12, 10);
    const rootD = make(notchProps, 'notch-root-4', 'cylinder', '#493221', 20.12, 0.26, 12.56, 0.09, 1.85, 0.09);
    rootD.setLocalEulerAngles(-68, 22, 18);
    const plank1 = make(notchProps, 'fallen-plank-1', 'box', '#ab7143', 19.74, 0.34, 12.72, 0.26, 0.08, 1.62);
    plank1.setLocalEulerAngles(11, 20, -16);
    const plank2 = make(notchProps, 'fallen-plank-2', 'box', '#915c34', 20.22, 0.18, 13.24, 0.26, 0.08, 1.58);
    plank2.setLocalEulerAngles(-13, -24, 19);

    // 6. Rafi stand-in (child-sized featureless shape, denim overalls + warm mustard beanie, NO face!).
    const rafi: ActorRig = actor(stageRoot, make, 'Rafi', '#4c6d92', 0.88);
    make(rafi.body, 'rafi-beanie', 'sphere', '#e2a93b', 0, 1.41, -0.02, 0.43, 0.22, 0.38);
    make(rafi.body, 'rafi-beanie-cuff', 'cylinder', '#c78c28', 0, 1.34, -0.015, 0.43, 0.08, 0.39);
    make(rafi.body, 'rafi-pouch', 'box', '#7b4f2b', 0.23, 0.62, 0.05, 0.12, 0.15, 0.14);
    make(rafi.body, 'rafi-strap-l', 'box', '#385475', -0.11, 0.86, 0.15, 0.06, 0.28, 0.03);
    make(rafi.body, 'rafi-strap-r', 'box', '#385475', 0.11, 0.86, 0.15, 0.06, 0.28, 0.03);

    let rafiMode: RafiStageMode = 'waiting-roost';
    const rafiPos: Point3 = [5.2, 0, 3.2];
    let rafiYaw = yawToward(rafiPos[0], rafiPos[2], WAY_IN_SPOTS.bankFoot[0], WAY_IN_SPOTS.bankFoot[2]);
    let rafiWaypoints: Point3[] = [];
    let rafiGlanceTimer = 0;
    let rafiGlancedBack = false;
    let rafiStepPhase = 0;
    rafi.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
    rafi.root.setLocalEulerAngles(0, rafiYaw, 0);

    // 7. Tassel's golden thread helix flash on fall rescue (smooth swirling strand, never sky threads).
    const catchRing = group(stageRoot, 'Tassel catch thread ring');
    const CATCH_BEADS = 36;
    for (let i = 0; i < CATCH_BEADS; i++) {
        const t = i / (CATCH_BEADS - 1);
        const a = t * Math.PI * 3.4;
        const r = 0.44 + Math.sin(t * Math.PI) * 0.08;
        const y = 0.26 + t * 0.78;
        const size = 0.038 + Math.sin(t * Math.PI) * 0.022;
        make(
            catchRing,
            `catch-thread-${i}`,
            'sphere',
            i % 3 === 0 ? '#fff0a8' : '#f4c752',
            Math.cos(a) * r,
            y,
            Math.sin(a) * r,
            size,
            size,
            size,
        );
    }
    catchRing.enabled = false;
    let catchTimer = 0;
    const CATCH_FLASH_SECONDS = 0.95;

    // 8. Register all added materials with the Haven sky lighting.
    sky.addWorldMaterials(stageRoot);

    let activeSpeaker: string | null = null;
    let elapsed = 0;
    const maraEntity = haven.findByName('Mara') as StageEntity | null;

    function animateActorIdle(rig: ActorRig, talking: boolean, phaseOffset: number): void {
        const bob = talking ? Math.abs(Math.sin(elapsed * 6.4 + phaseOffset)) * 0.025 : Math.sin(elapsed * 1.9 + phaseOffset) * 0.008;
        const sway = talking ? Math.sin(elapsed * 4.2 + phaseOffset) * 3.5 : 0;
        rig.body.setLocalPosition(0, bob, 0);
        rig.body.setLocalEulerAngles(0, sway, 0);
        for (const leg of rig.legs) leg.setLocalEulerAngles(0, 0, 0);
    }

    function animateActorRun(rig: ActorRig, phase: number): void {
        const swing = Math.sin(phase) * 34;
        if (rig.legs[0]) rig.legs[0].setLocalEulerAngles(swing, 0, 0);
        if (rig.legs[1]) rig.legs[1].setLocalEulerAngles(-swing, 0, 0);
        rig.body.setLocalPosition(0, Math.abs(Math.sin(phase)) * 0.055, 0);
        rig.body.setLocalEulerAngles(5, 0, 0);
    }

    function stepRafiPath(dt: number, speed: number, childPos: Point3 | null): boolean {
        const next = rafiWaypoints[0];
        if (!next) return true;
        const dx = next[0] - rafiPos[0];
        const dz = next[2] - rafiPos[2];
        const dist = Math.hypot(dx, dz);
        const step = speed * dt;
        if (dist <= step + 0.05) {
            rafiPos[0] = next[0];
            rafiPos[1] = next[1];
            rafiPos[2] = next[2];
            rafiWaypoints.shift();
            if (rafiWaypoints.length === 0) {
                if (childPos) rafiYaw = yawToward(rafiPos[0], rafiPos[2], childPos[0], childPos[2]);
                return true;
            }
            return false;
        }
        rafiPos[0] += (dx / dist) * step;
        rafiPos[2] += (dz / dist) * step;
        const desiredYaw = yawToward(0, 0, dx, dz);
        rafiYaw = stepAngle(rafiYaw, desiredYaw, 420 * dt);
        rafiStepPhase += dt * 11.5;
        animateActorRun(rafi, rafiStepPhase);
        return false;
    }

    return {
        setRopeClosed(closed) {
            ropeClosed = closed;
            ropeGroup.enabled = closed;
        },
        triggerCatchFlash(pos) {
            catchTimer = CATCH_FLASH_SECONDS;
            catchRing.setPosition(pos[0], pos[1], pos[2]);
            catchRing.setLocalScale(0.75, 0.75, 0.75);
            catchRing.enabled = true;
        },
        startRafiRunUp(childPos) {
            const target = rafiTalkSpotFor(childPos);
            rafiPos[0] = 5.6;
            rafiPos[1] = 0;
            rafiPos[2] = 7.4;
            rafiWaypoints = [target];
            rafiMode = 'running-to-bank';
            rafiYaw = yawToward(rafiPos[0], rafiPos[2], target[0], target[2]);
            rafi.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
            rafi.root.setLocalEulerAngles(0, rafiYaw, 0);
        },
        placeRafiAtBank(childPos) {
            const target = rafiTalkSpotFor(childPos);
            rafiPos[0] = target[0];
            rafiPos[1] = target[1];
            rafiPos[2] = target[2];
            rafiWaypoints = [];
            rafiMode = 'talking';
            rafiYaw = yawToward(rafiPos[0], rafiPos[2], childPos[0], childPos[2]);
            rafi.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
            rafi.root.setLocalEulerAngles(0, rafiYaw, 0);
        },
        startRafiLeadToRoost() {
            rafiMode = 'leading-to-roost';
            rafiGlancedBack = false;
            rafiGlanceTimer = 0;
            rafiWaypoints = [
                [6.2, 0, 7.6],
                [5.2, 0, 3.2],
                [...WAY_IN_SPOTS.roostRafiSpot],
            ];
        },
        setActiveSpeaker(speaker) {
            activeSpeaker = speaker;
        },
        faceMaraToward(childPos) {
            if (!maraEntity) return;
            const mp = maraEntity.getPosition();
            maraEntity.setLocalEulerAngles(0, yawToward(mp.x, mp.z, childPos[0], childPos[2]), 0);
        },
        update(dt, childPos) {
            if (dt <= 0) return;
            elapsed += dt;
            hideMorningGearlings();

            // Gentle wind bob on the moored stand-in ferry and its balloon (Gale rides with her deck).
            let deckBobY = 0;
            if (ferryRoot) {
                const [, by] = WAY_IN_SPOTS.ferryBerth;
                deckBobY = Math.sin(elapsed * 1.15) * 0.04;
                ferryRoot.setPosition(
                    WAY_IN_SPOTS.ferryBerth[0],
                    by + deckBobY,
                    WAY_IN_SPOTS.ferryBerth[2],
                );
                ferryRoot.setLocalEulerAngles(Math.sin(elapsed * 0.95) * 0.7, 180, Math.cos(elapsed * 0.8) * 0.6);
            }
            if (ferryBalloon) {
                ferryBalloon.setLocalPosition(-1.8, 4.35 + Math.sin(elapsed * 1.4 + 0.6) * 0.14, Math.sin(elapsed * 1.05) * 0.14);
                ferryBalloon.setLocalEulerAngles(Math.sin(elapsed * 1.2) * 2.4, 0, Math.cos(elapsed * 1.0) * 2.0);
            }

            // Captain Gale stands solidly on the ferry deck and faces the child smoothly when nearby or speaking.
            galeRoot.setPosition(galePos[0], galePos[1] + deckBobY, galePos[2]);
            if (childPos && (childPos[0] > 18 || activeSpeaker === 'gale')) {
                const targetYaw = yawToward(galePos[0], galePos[2], childPos[0], childPos[2]);
                galeYaw = stepAngle(galeYaw, targetYaw, 180 * dt);
                galeRoot.setLocalEulerAngles(0, galeYaw, 0);
            }
            poseGale({ time: elapsed, dt, position: galePos, line: activeSpeaker === 'gale' ? 'dock' : null }, 0);

            // Rafi animation & locomotion along path.roost-way-in.
            if (rafiMode === 'running-to-bank') {
                const arrived = stepRafiPath(dt, 3.6, childPos);
                if (arrived) {
                    rafiMode = 'talking';
                }
            } else if (rafiMode === 'leading-to-roost') {
                if (rafiGlanceTimer > 0) {
                    rafiGlanceTimer -= dt;
                    if (childPos) {
                        rafiYaw = stepAngle(rafiYaw, yawToward(rafiPos[0], rafiPos[2], childPos[0], childPos[2]), 360 * dt);
                    }
                    animateActorIdle(rafi, activeSpeaker === 'rafi', 1.4);
                } else {
                    const before = rafiWaypoints.length;
                    const arrived = stepRafiPath(dt, 3.4, childPos);
                    if (!arrived && before === 3 && rafiWaypoints.length === 2 && !rafiGlancedBack) {
                        // Glance back once near the bend on the path toward the roost.
                        rafiGlancedBack = true;
                        rafiGlanceTimer = 0.65;
                    } else if (arrived) {
                        rafiMode = 'at-roost';
                    }
                }
            } else {
                if (childPos && (rafiMode === 'talking' || rafiMode === 'at-roost')) {
                    const targetYaw = yawToward(rafiPos[0], rafiPos[2], childPos[0], childPos[2]);
                    rafiYaw = stepAngle(rafiYaw, targetYaw, 240 * dt);
                }
                animateActorIdle(rafi, activeSpeaker === 'rafi', 1.4);
            }
            rafi.root.setPosition(rafiPos[0], rafiPos[1], rafiPos[2]);
            rafi.root.setLocalEulerAngles(0, rafiYaw, 0);

            // Tassel's brief golden thread helix unfurling on fall rescue.
            if (catchTimer > 0) {
                catchTimer = Math.max(0, catchTimer - dt);
                const progress = 1 - catchTimer / CATCH_FLASH_SECONDS;
                const scale = 0.85 + progress * 0.35;
                if (childPos) catchRing.setPosition(childPos[0], childPos[1] + progress * 0.2, childPos[2]);
                catchRing.setLocalScale(scale, 1 - progress * 0.35, scale);
                catchRing.setLocalEulerAngles(0, progress * 260, 0);
                if (catchTimer <= 0) catchRing.enabled = false;
            }
        },
        snapshot() {
            let gearlingsVisible = 0;
            for (const child of haven.children) {
                const entity = child as StageEntity;
                if ((entity.name === 'Gearling' || entity.name.startsWith('Gearling ')) && entity.enabled) {
                    gearlingsVisible++;
                }
            }
            return {
                rafiMode,
                rafiPos: [rafiPos[0], rafiPos[1], rafiPos[2]],
                galePos: [galePos[0], galePos[1], galePos[2]],
                ropeClosed,
                gearlingsVisible,
                standInFerry: !hasRealFerry,
            };
        },
        dispose() {
            for (const [entity, wasEnabled] of hiddenGearlings) {
                try {
                    if (entity.parent) entity.enabled = wasEnabled;
                } catch {
                    // Morning scene already tore down Haven.
                }
            }
            hiddenGearlings.clear();
            try {
                if (endRail.parent) endRail.destroy();
                if (stageRoot.parent) stageRoot.destroy();
            } catch {
                // Already destroyed with Haven.
            }
        },
    };
}
