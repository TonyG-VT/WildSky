// Loads the passed dressed boy (char-child-outfit@1.0.0, 17b-wear.glb) into PlayCanvas 2.24,
// applies its cloth mip filter (filter-fabric16c.mjs), poses his 63-bone rig cleanly with the
// character-skeleton-kit 8-bone twist rule and poseClothing corrective morphs, and reads back
// actual world shoulder positions for exact reach calculations.
import * as pc from 'playcanvas';
import { filterClothing } from '/boy/filter-fabric16c.mjs';
import { poseClothing } from '/boy/pose-clothing.mjs';

export const BOY_SOLE_OFFSET = 0.0175; // lifts root so boot soles rest flush at y = 0

// Measured on 17b-wear.glb (char-child-rig / char-child-outfit v1.0.0):
// upperarm 0.1409 m + forearm 0.1034 m = 0.2443 m (shoulder->wrist)
// wrist->knuckle (grip) 0.0875 m, wrist->mid_tip 0.1656 m
export const BOY_REACH_M = Object.freeze({
    height: 1.25,
    shoulderHeightFromGround: 0.8524,
    shoulderHalfSpan: 0.0935,
    upperarm: 0.1409,
    forearm: 0.1034,
    handGrip: 0.0875,
    handTip: 0.1656,
    easyGrip: 0.316,      // elbow >= 42 deg, arm alone
    easyTap: 0.394,       // elbow >= 42 deg, fingertip tap
    maxArmGrip: 0.328,    // 98.5% arm extension, grip
    maxArmTap: 0.406,     // 98.5% arm extension, fingertip
    leanGrip: 0.44,       // 18 deg clavicle + natural ~15-20 deg waist lean
    leanTap: 0.52,        // 18 deg clavicle + natural waist lean, fingertip
});

const rotY = (deg) => new pc.Quat().setFromEulerAngles(0, deg, 0);
const qEuler = (x, y, z) => new pc.Quat().setFromEulerAngles(x, y, z);

function rollSwing(q) {
    // Decompose delta quaternion around bone Y axis (roll) and swing angle in deg.
    const len = Math.hypot(q.y, q.w) || 1;
    const ry = q.y / len, rw = q.w / len;
    let roll = 2 * Math.atan2(ry, rw) * (180 / Math.PI);
    if (roll > 180) roll -= 360;
    if (roll < -180) roll += 360;
    const swing = 2 * Math.acos(Math.min(1, Math.abs(len))) * (180 / Math.PI);
    return [roll, swing];
}

export class DressedBoy {
    constructor(app, container) {
        this.app = app;
        this.root = new pc.Entity('boy.root');
        this.entity = container.instantiateRenderEntity();
        this.entity.setLocalPosition(0, BOY_SOLE_OFFSET, 0);
        this.root.addChild(this.entity);
        filterClothing(pc, app.graphicsDevice, this.entity, 'top');
        this.mis = [];
        for (const rc of this.entity.findComponents('render')) {
            rc.castShadows = true;
            rc.receiveShadows = true;
            for (const mi of rc.meshInstances) this.mis.push(mi);
        }
        this.bones = {};
        // Capture rest local AND character-root-space world rotations at identity root
        this.root.setPosition(0, 0, 0);
        this.root.setEulerAngles(0, 0, 0);
        this.root.syncHierarchy();
        const walk = (n) => {
            this.bones[n.name] = {
                e: n,
                rest: n.getLocalRotation().clone(),
                restWorld: n.getRotation().clone(),
                restPos: n.getLocalPosition().clone(),
            };
            for (const c of n.children) walk(c);
        };
        walk(this.entity);
        this.setPose('stand');
    }

    place(pos, yawDeg = 0, pose = 'stand', opts = {}) {
        this.root.setPosition(pos[0], pos[1], pos[2]);
        this.root.setEulerAngles(0, yawDeg, 0);
        this.setPose(pose, opts);
    }

    setPose(name = 'stand', opts = {}) {
        // Apply rotations defined in character-root space (+X boy's left, +Y up, +Z forward):
        //   +rx pitches forward/down (e.g. Waist +20 bows forward; -rx raises a hanging arm forward toward +Z)
        //   +ry turns left (+Z -> +X)
        //   +rz tilts right-side down (R_Upperarm +34 drops right arm down to side; L_Upperarm -34 drops left arm)
        const D = {};
        const setChar = (bone, rx, ry, rz) => {
            const b = this.bones[bone];
            if (!b) return;
            const qChar = qEuler(rx, ry, rz);
            const rwInv = b.restWorld.clone().invert();
            D[bone] = new pc.Quat().mul2(rwInv, qChar).mul(b.restWorld);
        };

        // Reset entity Y sole offset (crouch/kneel poses may lower root slightly to keep boots on ground)
        this.entity.setLocalPosition(0, BOY_SOLE_OFFSET, 0);

        // Default relaxed standing arms (drop A-pose arms cleanly down to sides, slight elbow bend)
        setChar('L_Upperarm', 4, 0, -34);
        setChar('R_Upperarm', 4, 0, 34);
        setChar('L_Forearm', -14, 0, -6);
        setChar('R_Forearm', -14, 0, 6);

        if (name === 'stand-look-up') {
            setChar('Head', -18, 0, 0);
            setChar('R_Upperarm', -46, 8, 22);
            setChar('R_Forearm', -52, 0, 6);
        } else if (name === 'reach-right') {
            setChar('Waist', 8, 6, 0);
            setChar('R_Upperarm', -64, 10, 26);
            setChar('R_Forearm', -20, 0, 4);
            setChar('Head', 8, 4, 0);
        } else if (name === 'reach-up-right') {
            setChar('Waist', 2, 6, 0);
            setChar('R_Clavicle', 0, 0, -10);
            setChar('R_Upperarm', -108, 10, 20);
            setChar('R_Forearm', -14, 0, 4);
            setChar('Head', -10, 4, 0);
        } else if (name === 'reach-left') {
            setChar('Waist', 8, -6, 0);
            setChar('L_Upperarm', -64, -10, -26);
            setChar('L_Forearm', -20, 0, -4);
            setChar('Head', 8, -4, 0);
        } else if (name === 'reach-low-right') {
            setChar('Waist', 18, 6, 0);
            setChar('R_Upperarm', -46, 8, 28);
            setChar('R_Forearm', -16, 0, 4);
            setChar('Head', 20, 0, 0);
        } else if (name === 'reach-both' || name === 'pull-drawer') {
            setChar('Waist', 14, 0, 0);
            setChar('L_Upperarm', -56, -8, -26);
            setChar('R_Upperarm', -56, 8, 26);
            setChar('L_Forearm', -20, 0, -4);
            setChar('R_Forearm', -20, 0, 4);
            setChar('Head', 16, 0, 0);
        } else if (name === 'hold-stick' || name === 'crouch-reach') {
            // Natural crouch/lean down to align stick on deck boards (lowers shoulder by ~0.32 m)
            this.entity.setLocalPosition(0, BOY_SOLE_OFFSET - 0.14, 0);
            setChar('L_Thigh', -38, 0, 0);
            setChar('L_Calf', 56, 0, 0);
            setChar('L_Foot', -18, 0, 0);
            setChar('R_Thigh', -32, 0, 0);
            setChar('R_Calf', 48, 0, 0);
            setChar('R_Foot', -16, 0, 0);
            setChar('Waist', 34, 0, 0);
            setChar('Spine01', 16, 0, 0);
            setChar('R_Upperarm', -58, 8, 28);
            setChar('R_Forearm', -18, 0, 4);
            setChar('L_Upperarm', -28, -8, -28);
            setChar('L_Forearm', -32, 0, -4);
            setChar('Head', 18, 0, 0);
        } else if (name === 'run-ready') {
            setChar('Waist', 12, 0, 0);
            setChar('L_Thigh', -22, 0, 0);
            setChar('L_Calf', 28, 0, 0);
            setChar('R_Thigh', 16, 0, 0);
            setChar('R_Calf', 20, 0, 0);
            setChar('L_Upperarm', 24, 0, -32);
            setChar('R_Upperarm', -36, 0, 32);
            setChar('L_Forearm', -42, 0, -4);
            setChar('R_Forearm', -48, 0, 4);
            setChar('Head', 6, 0, 0);
        } else if (name === 'step-work') {
            setChar('Waist', 10, 0, 0);
            setChar('Head', 18, 0, 0);
            setChar('R_Upperarm', -52, 8, 28);
            setChar('R_Forearm', -22, 0, 4);
        }

        if (opts.headPitch !== undefined || opts.headYaw !== undefined) {
            setChar('Head', opts.headPitch || 0, opts.headYaw || 0, 0);
        }

        // Apply the character-skeleton-kit 8-bone twist rule
        const lo = 40, hi = 90;
        for (const sd of ['L_', 'R_']) {
            const [roll, swing] = rollSwing(D[`${sd}Upperarm`] || pc.Quat.IDENTITY);
            const k = swing <= lo ? 1 : Math.max(0, (hi - swing) / (hi - lo));
            D[`${sd}UpperarmTwist01`] = rotY(-0.5 * roll * k);
            D[`${sd}UpperarmTwist02`] = rotY(-0.5 * roll * k);
            if (this.bones[`${sd}Hand`]) {
                const L = this.bones[`${sd}Hand`].rest;
                const seen = new pc.Quat().mul2(L, D[`${sd}Hand`] || pc.Quat.IDENTITY).mul(L.clone().invert());
                const [hroll] = rollSwing(seen);
                D[`${sd}ForearmTwist01`] = rotY(hroll / 3);
                D[`${sd}ForearmTwist02`] = rotY(hroll / 3);
            }
        }

        for (const [n, b] of Object.entries(this.bones)) {
            b.e.setLocalRotation(D[n] ? new pc.Quat().mul2(b.rest, D[n]) : b.rest);
        }
        poseClothing(this.mis, D);
    }

    measureWorld() {
        const pt = (name) => {
            const b = this.bones[name];
            if (!b) return null;
            const p = b.e.getPosition();
            return [p.x, p.y, p.z];
        };
        // Compute tight posed world AABB across all meshes (for occlusion and framing check)
        const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
        for (const mi of this.mis) {
            const aabb = mi.aabb;
            const c = aabb.center, h = aabb.halfExtents;
            min[0] = Math.min(min[0], c.x - h.x); min[1] = Math.min(min[1], c.y - h.y); min[2] = Math.min(min[2], c.z - h.z);
            max[0] = Math.max(max[0], c.x + h.x); max[1] = Math.max(max[1], c.y + h.y); max[2] = Math.max(max[2], c.z + h.z);
        }
        return {
            origin: [this.root.getPosition().x, this.root.getPosition().y, this.root.getPosition().z],
            leftShoulder: pt('L_Upperarm'),
            rightShoulder: pt('R_Upperarm'),
            leftHand: pt('L_Hand'),
            rightHand: pt('R_Hand'),
            head: pt('Head'),
            aabb: { min, max },
        };
    }
}
