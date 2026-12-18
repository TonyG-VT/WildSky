import { Quat, Vec3, type Entity } from 'playcanvas';
import { smooth } from '../../core/sky/vec.ts';
import { brass, cream, group, type Shapes } from '../../game/morning/props.ts';
import { helmBreath, helmGrip, helmLook, helmWeight } from '../../direction/standins.ts';
import type { ActorFrame } from './actors.ts';

const coat = '#16475a', lining = '#23747b', boots = '#502f2a', skin = '#bc7750', sash = '#bc412e';

// A dressed shape only. The world team's captain and their shoulder rule
// replace this together. Leave her at the wheel through the landing.
export function createGale(mark: Entity, make: Shapes) {
    const gale = group(mark, 'Captain Gale');
    const upper = group(gale, 'Jacket');
    for (const z of [-0.13, 0.13]) {
        make(gale, 'Breeches', 'capsule', '#282e46', -0.02, 0.485, z, 0.19, 0.305, 0.18);
        make(gale, 'Boot', 'capsule', boots, -0.02, 0.196, z, 0.177, 0.195, 0.165);
        make(gale, 'Toe', 'sphere', boots, 0.04, 0.071, z, 0.315, 0.14, 0.183);
        make(gale, 'Cuff', 'cylinder', '#7d4830', -0.02, 0.327, z, 0.199, 0.036, 0.19);
    }
    // The coat ends above the belt. The head stays where the shots are framed;
    // the collar and scarf sit below the chin, wider than the neck.
    make(upper, 'Coattail', 'sphere', coat, -0.03, 0.62, 0, 0.36, 0.42, 0.46);
    make(upper, 'Coat', 'capsule', coat, 0.02, 1.109, 0, 0.39, 0.191, 0.485);
    make(upper, 'Sash', 'cylinder', sash, 0.02, 0.875, 0, 0.43, 0.057, 0.526);
    make(upper, 'Belt', 'cylinder', boots, 0.02, 0.85, 0, 0.439, 0.032, 0.535);
    make(upper, 'Buckle', 'box', brass, 0.245, 0.855, 0, 0.034, 0.081, 0.106);
    for (const z of [-0.089, 0.089]) {
        for (const y of [0.98, 1.06, 1.14]) make(upper, 'Coat button', 'sphere', brass, 0.201, y, z, 0.037, 0.037, 0.037);
    }
    make(upper, 'Collar', 'sphere', lining, 0.02, 1.262, 0, 0.50, 0.10, 0.52);
    make(upper, 'Scarf', 'sphere', cream, 0.16, 1.255, 0, 0.24, 0.07, 0.18);
    const head = group(upper, 'Head pivot', 0.06, 1.355, 0);
    const life = group(head, 'Life');
    make(life, 'Plain head', 'sphere', skin, 0, 0.144, 0, 0.318, 0.359, 0.32);
    make(life, 'Cap peak', 'sphere', boots, 0.082, 0.235, 0, 0.377, 0.043, 0.381);
    make(life, 'Cap band', 'cylinder', coat, 0, 0.257, 0, 0.372, 0.043, 0.369);
    make(life, 'Braid', 'cylinder', brass, 0, 0.247, 0, 0.381, 0.009, 0.381);
    make(life, 'Captain’s cap', 'sphere', cream, -0.001, 0.311, 0, 0.43, 0.159, 0.444);
    make(life, 'Badge', 'sphere', brass, 0.204, 0.302, 0, 0.035, 0.086, 0.084);

    // Both hands hold the rim unless one is pointing. Fingers are siblings of
    // the glove, so a scaled palm does not squash them.
    function arm(side: number) {
        const arm = make(gale, 'Sleeve', 'capsule', coat, 0, 0, 0, 0.172, 0.234, 0.16);
        const sleeve = make(gale, 'Forearm', 'capsule', lining, 0, 0, 0, 0.151, 0.215, 0.143);
        const cuff = make(gale, 'Trim', 'cylinder', brass, 0, 0, 0, 0.161, 0.02, 0.152);
        const palm = make(gale, 'Glove', 'sphere', boots, 0, 0, 0, 0.064, 0.050, 0.056);
        const finger = make(gale, 'Point', 'capsule', boots, 0, 0, 0, 0.046, 0.074, 0.046);
        const fingers = [0, 1, 2, 3].map(() => make(gale, 'Finger', 'capsule', boots, 0, 0, 0, 0.020, 0.040, 0.018));
        const thumb = make(gale, 'Thumb', 'capsule', boots, 0, 0, 0, 0.024, 0.030, 0.022);
        const shoulder = new Vec3(), hand = new Vec3(), elbow = new Vec3(), bend = new Vec3();
        const axis = new Vec3(), middle = new Vec3(), rotation = new Quat();
        function segment(node: Entity, a: Vec3, b: Vec3) {
            node.setLocalPosition(middle.lerp(a, b, 0.5));
            node.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.sub2(b, a).normalize()));
        }
        return (angle: number, breath: number, target?: Vec3, point = false, dt = 0) => {
            const posed = helmGrip(angle, side);
            middle.set(posed.palm.x, posed.palm.y, posed.palm.z);
            hand.lerp(hand, target ?? middle, hand.lengthSq() ? 1 - Math.exp(-10 * dt) : 1);
            const lift = Math.max(0, hand.y - 1.13);
            shoulder.set(0.082, 1.204 + breath + lift * 0.165, side * 0.219);
            axis.sub2(hand, shoulder);
            const span = axis.length();
            axis.normalize();
            bend.set(-0.05, -1, side * 0.91);
            bend.addScaled(axis, -bend.dot(axis)).normalize();
            elbow.lerp(shoulder, hand, 0.5).addScaled(bend, Math.sqrt(Math.max(0.0025, 0.35 ** 2 - (span / 2) ** 2)));
            segment(arm, shoulder, elbow);
            segment(sleeve, elbow, hand);
            cuff.setLocalPosition(middle.lerp(elbow, hand, 0.739));
            cuff.setLocalRotation(rotation);
            palm.setLocalPosition(hand);
            palm.setLocalScale(0.064, 0.050, 0.056);
            // Out for the whole reach and hold. It tucks only as the hand
            // drops, so a held point never ends in a bare ball. The old test
            // (within 0.20 of the mark) turned it off while the arm was still up.
            const raised = Math.max(0, Math.min(1, (hand.y - 0.98) / 0.5));
            const reach = point && target ? 1 : raised;
            finger.enabled = reach > 0.04;
            if (reach > 0.04) {
                finger.setLocalRotation(rotation);
                finger.setLocalPosition(middle.copy(hand).addScaled(axis, 0.055 + 0.08 * reach));
            }
            fingers.forEach((node, k) => {
                node.enabled = !(reach > 0.04 && k === 0);
                const digit = posed.fingers[k];
                if (!digit) return;
                if (reach > 0.04) {
                    node.setLocalPosition(hand.x - 0.012, hand.y - 0.026 - 0.007 * k, hand.z + side * (0.012 + 0.005 * k));
                    node.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.set(-0.15, -1, side * 0.25).normalize()));
                    return;
                }
                node.setLocalPosition(hand.x + digit.x - posed.palm.x, hand.y + digit.y - posed.palm.y, hand.z + digit.z - posed.palm.z);
                axis.set(digit.tx, digit.ty, digit.tz);
                if (axis.lengthSq() > 1e-6) node.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.normalize()));
            });
            thumb.enabled = true;
            if (reach > 0.04) {
                thumb.setLocalPosition(hand.x + 0.02, hand.y - 0.03, hand.z + side * -0.028);
                thumb.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.set(0.2, -1, side * -0.4).normalize()));
            } else {
                thumb.setLocalPosition(hand.x + posed.thumb.x - posed.palm.x, hand.y + posed.thumb.y - posed.palm.y, hand.z + posed.thumb.z - posed.palm.z);
                axis.set(posed.thumb.tx, posed.thumb.ty, posed.thumb.tz);
                if (axis.lengthSq() > 1e-6) thumb.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.normalize()));
            }
        };
    }
    const steady = arm(-1), signal = arm(1), gesture = new Vec3();
    let previous = '', since = 0, tilt = 0, nod = 0;
    return function pose({ time, dt, line, position, hint, gust }: Pick<ActorFrame, 'time' | 'dt' | 'position'> & Partial<Pick<ActorFrame, 'line' | 'hint' | 'gust'>>, angle: number) {
        const cue = line ?? '';
        if (previous !== cue) {
            since = time;
            previous = cue;
        }
        const t = time - since;
        const breath = helmBreath(time);
        const sway = helmWeight(time) * 0.016;
        upper.setLocalPosition(0, breath, sway);
        // Same gust window as the ship. She leans into the wheel and the
        // arms stay on the rim, so the grab reads with the tip.
        const g = gust ?? -1;
        const hit = g < 0 ? 0 : smooth(g / 0.48) * (1 - smooth((g - 0.48) / 2.35));
        upper.setLocalEulerAngles(10 * hit, 0, -16 * hit);
        const sky = cue === '1.23' || cue === '1.24';
        const pointing = sky || ['1.11', '1.36', '1.37', '1.40', '1.41'].includes(cue);
        const mime = cue === '1.42' || (hint && position[1] > 1.96 && position[0] < -2.4);
        const shake = cue === '1.25' ? Math.sin(t * 6.9) * 16 : 0;
        tilt += ((sky ? 26 : cue === '1.26' ? -17 : pointing ? -6 : 0) - tilt) * (1 - Math.exp(-6 * dt));
        nod += ((cue === '1.26' || cue === '1.29' || cue === '1.43' ? 1 : 0) - nod) * (1 - Math.exp(-8 * dt));
        const acting = pointing || !!mime || shake !== 0 || cue === '1.26' || cue === '1.29' || cue === '1.43';
        if (acting) head.setLocalEulerAngles(0, shake, tilt + (2 + 6 * nod) * Math.sin(time * 6));
        else {
            const look = helmLook(time);
            head.setLocalEulerAngles(look.pitch, look.yaw, 0);
        }
        steady(angle, breath, undefined, false, dt);
        if (mime) {
            // Reach, hold, pull down, then indicate the post below the helm.
            const phase = (t % 2.4) / 2.4;
            const drop = Math.max(0, Math.min(1, (phase - 0.26) / 0.25));
            gesture.set(0.456, 1.60 - 0.724 * drop, 0.543);
            if (phase > 0.76) gesture.set(0.657, 0.905, 0.451);
            signal(angle, breath, gesture, phase > 0.76, dt);
        } else if (pointing) {
            gesture.set(sky ? 0.54 : 0.728, sky ? 1.732 : cue === '1.41' ? 1.02 : 1.33, 0.426);
            signal(angle, breath, gesture, true, dt);
        } else signal(angle, breath, undefined, false, dt);
    };
}
