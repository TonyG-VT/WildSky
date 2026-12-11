import { Entity } from 'playcanvas';
import type { ChildPose, Point3 } from '../../core/child-pose.ts';
import type { MorningWorld } from './island-world.mjs';
import type { Tassel } from '../../actors/tassel/index.ts';
import { getNextPlace } from '../../core/next-place.ts';
import { AmmoCompanionWorld, Companions, STEP } from '../../companions/index.mjs';
import type { CompanionsFrame, GearlingOutput, Q, TasselOutput, V3 } from '../../companions/index.mjs';
import { CHAR_MASK } from '../../companions/char-mask.mjs';
import { angleDelta, DEG, lerp3, qConj, qMul, qRot, qYawPitchRoll } from '../../companions/math.mjs';
import { aimOf, ballRotation, blinkAngle, blinkSeconds, EyeLife, lidRotation, limitAim } from '../../actors/tassel/core/eyes.ts';
import { Wind, type WindCurveFile } from '../../world/wind.ts';
import havenWind from '../../world/haven-wind.json';
import { morningCompanionSettings, type MorningCompanionSettings } from './companion-settings.ts';

export interface CompanionWorld {
    physics: MorningWorld;
    floor(x: number, z: number): number;
    time: number;
    help: string;
    target: Point3 | null;
    secondTarget: Point3 | null;
    fetchedTool: Point3 | null;
    camera: {
        pos: Point3;
        look: Point3;
        viewProj: ArrayLike<number>;
        depth: 'zero' | 'gl';
    };
}

export interface MorningCompanions {
    update(dt: number, childPose: ChildPose, world: CompanionWorld): void;
    renderBetween(fraction: number): void;
    reset(): void;
    setCount(count: 1 | 3 | 4 | 10): void;
    poses(): CompanionsFrame | null;
}

function lerp(a: number, b: number, amount: number): number {
    return a + (b - a) * amount;
}

function quaternionBetween(a: Q, b: Q, amount: number): Q {
    let other = b;
    if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0) other = [-b[0], -b[1], -b[2], -b[3]];
    const out: Q = [
        lerp(a[0], other[0], amount),
        lerp(a[1], other[1], amount),
        lerp(a[2], other[2], amount),
        lerp(a[3], other[3], amount),
    ];
    const length = Math.hypot(...out) || 1;
    return out.map((v) => v / length) as Q;
}

function gearlingBetween(previous: GearlingOutput, current: GearlingOutput, fraction: number): GearlingOutput {
    if (current.teleported) return current;
    return {
        ...current,
        pos: lerp3(previous.pos, current.pos, fraction),
        yaw: previous.yaw + angleDelta(previous.yaw, current.yaw) * fraction,
        speed: lerp(previous.speed, current.speed, fraction),
        groundSpeed: lerp(previous.groundSpeed, current.groundSpeed, fraction),
        driveSpeed: lerp(previous.driveSpeed, current.driveSpeed, fraction),
        vel: lerp3(previous.vel, current.vel, fraction),
        wheelTurn: lerp(previous.wheelTurn, current.wheelTurn, fraction),
        wheelSpeed: lerp(previous.wheelSpeed, current.wheelSpeed, fraction),
        body: {
            pitch: lerp(previous.body.pitch, current.body.pitch, fraction),
            roll: lerp(previous.body.roll, current.body.roll, fraction),
            lift: lerp(previous.body.lift, current.body.lift, fraction),
        },
    };
}

function tasselBetween(previous: TasselOutput, current: TasselOutput, fraction: number): TasselOutput {
    const tail = current.tail.rotations && previous.tail.rotations
        ? current.tail.rotations.map((q, i) => quaternionBetween(previous.tail.rotations![i]!, q, fraction))
        : current.tail.rotations;
    return {
        ...current,
        pos: lerp3(previous.pos, current.pos, fraction),
        yaw: previous.yaw + angleDelta(previous.yaw, current.yaw) * fraction,
        speed: lerp(previous.speed, current.speed, fraction),
        vel: lerp3(previous.vel, current.vel, fraction),
        bank: lerp(previous.bank, current.bank, fraction),
        pitch: lerp(previous.pitch, current.pitch, fraction),
        float: {
            bob: lerp(previous.float.bob, current.float.bob, fraction),
            rotation: quaternionBetween(previous.float.rotation, current.float.rotation, fraction),
        },
        tail: { ...current.tail, rotations: tail, tip: lerp3(previous.tail.tip, current.tail.tip, fraction) },
    };
}

export function morningCompanions(friends: Entity[], tassel: Tassel): MorningCompanions {
    const settings: MorningCompanionSettings = morningCompanionSettings(window.location.search);
    const wind = new Wind(havenWind as WindCurveFile);
    const eyeLife = new EyeLife(settings.seed);
    let brain: Companions | null = null;
    let previous: CompanionsFrame | null = null;
    let last: CompanionsFrame | null = null;
    let stepNumber = 0;
    let errandKey: string | null = null;

    const drawn = friends.map((friend) => {
        const pivot = new Entity('Gearling sprung body');
        friend.addChild(pivot);
        for (const child of [...friend.children]) {
            if (child.name === 'folded chassis' || child.name === 'lens' || child.name === 'winding key') pivot.addChild(child);
        }
        return { pivot, wheels: friend.children.filter((child) => child.name === 'wheel') };
    });

    function reset() {
        brain = null;
        previous = null;
        last = null;
        stepNumber = 0;
        errandKey = null;
    }

    function ensure(world: CompanionWorld): Companions {
        if (brain) return brain;
        const physics = new AmmoCompanionWorld(world.physics, { mask: CHAR_MASK, staticGround: true });
        brain = new Companions({
            world: physics,
            seed: settings.seed,
            gearlingCount: friends.length,
            steps: settings.steps,
            ladders: settings.ladders,
            tasselRig: tassel.rig,
            tasselSettings: { perchEnabled: settings.perchEnabled, initialSide: settings.initialSide },
        });
        return brain;
    }

    function drawGearling(output: GearlingOutput, index: number) {
        const friend = friends[index]!;
        const parts = drawn[index]!;
        friend.setLocalPosition(output.pos[0], output.pos[1], output.pos[2]);
        const rotation = qYawPitchRoll(output.yaw, 0, 0);
        friend.setLocalRotation(rotation[0], rotation[1], rotation[2], rotation[3]);
        parts.pivot.setLocalPosition(0, output.body.lift, 0);
        parts.pivot.setLocalEulerAngles(output.body.pitch, 0, output.body.roll);
        for (const wheel of parts.wheels) wheel.setLocalEulerAngles(output.wheelTurn / DEG, 0, 0);
    }

    function drawEyes(output: TasselOutput, time: number) {
        const rootRotation = qYawPitchRoll(output.yaw, output.pitch, output.bank);
        const bodyRotation = qMul(rootRotation, output.float.rotation);
        const eyeMid = [
            output.pos[0],
            output.pos[1] + output.float.bob,
            output.pos[2],
        ] as V3;
        const eyeOffset = qRot(output.float.rotation, [...tassel.rig.eyeMid] as V3);
        const eyeWorld: V3 = [
            eyeMid[0] + eyeOffset[0],
            eyeMid[1] + eyeOffset[1],
            eyeMid[2] + eyeOffset[2],
        ];
        const aim = output.lookAt
            ? aimOf(qRot(qConj(bodyRotation), [
                output.lookAt[0] - eyeWorld[0],
                output.lookAt[1] - eyeWorld[1],
                output.lookAt[2] - eyeWorld[2],
            ]))
            : eyeLife.dartAt(time);
        const limited = limitAim(aim, tassel.rig.rules.eyes.lookLimitDeg * DEG);
        const into = eyeLife.blinkInto(time, blinkSeconds(tassel.rig));
        const lid = into === null ? blinkAngle(tassel.rig, -1) : blinkAngle(tassel.rig, into);
        const left = ballRotation(tassel.rig.rest.eyes.L.ballRest, limited.yaw, limited.pitch);
        const right = ballRotation(tassel.rig.rest.eyes.R.ballRest, limited.yaw, limited.pitch);
        const lidQ = lidRotation(lid);
        tassel.parts.ballL.setLocalRotation(left[0], left[1], left[2], left[3]);
        tassel.parts.ballR.setLocalRotation(right[0], right[1], right[2], right[3]);
        tassel.parts.lidL.setLocalRotation(lidQ[0], lidQ[1], lidQ[2], lidQ[3]);
        tassel.parts.lidR.setLocalRotation(lidQ[0], lidQ[1], lidQ[2], lidQ[3]);
    }

    function drawTassel(output: TasselOutput, time: number) {
        const rootRotation = qYawPitchRoll(output.yaw, output.pitch, output.bank);
        tassel.parts.root.setLocalPosition(output.pos[0], output.pos[1], output.pos[2]);
        tassel.parts.root.setLocalRotation(rootRotation[0], rootRotation[1], rootRotation[2], rootRotation[3]);
        tassel.parts.body.setLocalPosition(0, output.float.bob, 0);
        tassel.parts.body.setLocalRotation(...output.float.rotation);
        const rotations = output.tail.rotations ?? [];
        for (let i = 0; i < tassel.parts.joints.length; i++) {
            const q = rotations[i];
            if (q) tassel.parts.joints[i]!.setLocalRotation(q[0], q[1], q[2], q[3]);
        }
        drawEyes(output, time);
    }

    function draw(frame: CompanionsFrame) {
        frame.gearlings.forEach(drawGearling);
        drawTassel(frame.tassel, frame.t);
    }

    function ladderFor(child: ChildPose, world: CompanionWorld) {
        if (child.mode !== 'climb') return undefined;
        let best: { foot: Point3; top: Point3 } | undefined;
        let distance = Infinity;
        for (const body of world.physics.bodies) {
            const ladder = body.info?.trellis;
            if (!ladder) continue;
            const d = Math.hypot(child.position[0] - ladder.pose.pos[0], child.position[2] - ladder.pose.pos[2]);
            if (d < distance && d < 2) {
                distance = d;
                best = {
                    foot: [...ladder.pose.pos],
                    top: [ladder.pose.pos[0], ladder.pose.pos[1] + ladder.top, ladder.pose.pos[2]],
                };
            }
        }
        return best;
    }

    return {
        update(dt, child, world) {
            if (dt !== 0 && Math.abs(dt - STEP) > 1e-7) throw new Error('Companions must run on the fixed 1/60 s tick');
            if (dt > 0) stepNumber++;
            const companions = ensure(world);
            const t = stepNumber * STEP;
            const speed = Math.hypot(child.velocity[0], child.velocity[2]);
            const indicating = world.help !== 'world' || !!world.fetchedTool;
            const alternated = world.help === 'steps' && Math.floor(world.time / 1.2) % 2 ? world.secondTarget ?? world.target : world.target;
            const indicated = world.fetchedTool ?? alternated;
            if (indicating && indicated && speed < 0.05) {
                const key = indicated.map((v) => v.toFixed(3)).join(',');
                if (key !== errandKey) {
                    companions.tassel.showTheWay(indicated);
                    errandKey = key;
                }
                companions.tassel.lookAt(indicated);
            } else if (errandKey) {
                companions.tassel.clearErrand();
                errandKey = null;
            }
            const air = wind.at(world.time, child.position[0], child.position[2]);
            const output = companions.step({
                t,
                pos: [...child.position],
                vel: [...child.velocity],
                yaw: child.facing,
                grounded: child.grounded,
                onStairs: child.onStairs,
                jumping: child.jumping,
                carrying: child.carried !== null,
            }, getNextPlace(), {
                camera: {
                    pos: [...world.camera.pos],
                    viewProj: Array.from(world.camera.viewProj),
                    depth: world.camera.depth,
                    middle: { x: world.camera.look[0], z: world.camera.look[2] },
                },
                wind: [air.dirX * air.strength, 0, air.dirZ * air.strength],
                work: indicated && speed < 0.05 ? { pos: indicated, mustSee: [indicated] } : undefined,
                ladder: ladderFor(child, world),
                carry: null,
                perches: [],
            });
            previous = dt > 0 ? last : previous;
            last = output;
            draw(output);
        },
        renderBetween(fraction) {
            if (!last) return;
            if (!previous || previous.gearlings.length !== last.gearlings.length) {
                draw(last);
                return;
            }
            const amount = Math.max(0, Math.min(1, fraction));
            draw({
                t: last.t,
                gearlings: last.gearlings.map((g, i) => gearlingBetween(previous!.gearlings[i]!, g, amount)),
                tassel: tasselBetween(previous.tassel, last.tassel, amount),
            });
        },
        reset,
        setCount(count) {
            if (count === settings.gearlingCount && brain) return;
            settings.gearlingCount = count;
            reset();
        },
        poses() {
            return last;
        },
    };
}
