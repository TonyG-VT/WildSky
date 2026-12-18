import { Quat, Vec3, type Entity } from 'playcanvas';
import { smooth } from '../../core/sky/vec.ts';
import { brass, cream, group, type Shapes } from '../../game/morning/props.ts';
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
    make(upper, 'Coattail', 'sphere', coat, -0.04, 0.704, 0, 0.42, 0.48, 0.56);
    make(upper, 'Coat', 'capsule', coat, 0.02, 1.009, 0, 0.39, 0.344, 0.485);
    make(upper, 'Sash', 'cylinder', sash, 0.02, 0.875, 0, 0.43, 0.057, 0.526);
    make(upper, 'Belt', 'cylinder', boots, 0.02, 0.85, 0, 0.439, 0.032, 0.535);
    make(upper, 'Buckle', 'box', brass, 0.245, 0.855, 0, 0.034, 0.081, 0.106);
    for (const z of [-0.089, 0.089]) {
        for (const y of [0.997, 1.089, 1.181]) make(upper, 'Coat button', 'sphere', brass, 0.201, y, z, 0.037, 0.037, 0.037);
    }
    make(upper, 'Collar', 'sphere', lining, 0.029, 1.308, 0, 0.417, 0.151, 0.429);
    make(upper, 'Scarf', 'sphere', cream, 0.049, 1.334, 0, 0.32, 0.123, 0.292);
    const head = group(upper, 'Head pivot', 0.06, 1.355, 0);
    make(head, 'Plain head', 'sphere', skin, 0, 0.144, 0, 0.318, 0.359, 0.32);
    make(head, 'Cap peak', 'sphere', boots, 0.082, 0.235, 0, 0.377, 0.043, 0.381);
    make(head, 'Cap band', 'cylinder', coat, 0, 0.257, 0, 0.372, 0.043, 0.369);
    make(head, 'Braid', 'cylinder', brass, 0, 0.247, 0, 0.381, 0.009, 0.381);
    make(head, 'Captain’s cap', 'sphere', cream, -0.001, 0.311, 0, 0.43, 0.159, 0.444);
    make(head, 'Badge', 'sphere', brass, 0.204, 0.302, 0, 0.035, 0.086, 0.084);

    // The two mitten targets ride the wheel's rim. Bend each elbow out and
    // down around the shoulder-to-mitten axis so it stays outside the coat.
    function arm(side: number) {
        const arm = make(gale, 'Sleeve', 'capsule', coat, 0, 0, 0, 0.172, 0.234, 0.16);
        const sleeve = make(gale, 'Forearm', 'capsule', lining, 0, 0, 0, 0.151, 0.215, 0.143);
        const cuff = make(gale, 'Trim', 'cylinder', brass, 0, 0, 0, 0.161, 0.02, 0.152);
        const palm = make(gale, 'Glove', 'sphere', boots, 0, 0, 0, 0.133, 0.153, 0.121);
        const finger = make(gale, 'Point', 'capsule', boots, 0, 0, 0, 0.046, 0.074, 0.046);
        const shoulder = new Vec3(), hand = new Vec3(), elbow = new Vec3(), bend = new Vec3();
        const axis = new Vec3(), middle = new Vec3(), rotation = new Quat();
        let pointing = false;
        function segment(node: Entity, a: Vec3, b: Vec3) {
            node.setLocalPosition(middle.lerp(a, b, 0.5));
            node.setLocalRotation(rotation.setFromDirections(Vec3.UP, axis.sub2(b, a).normalize()));
        }
        return (angle: number, breath: number, target?: Vec3, point = false, dt = 0) => {
            const spoke = angle + side * 0.736;
            const grip = middle.set(0.658, 0.59 + 0.385 * Math.cos(spoke), 0.385 * Math.sin(spoke));
            hand.lerp(hand, target ?? grip, hand.lengthSq() ? 1 - Math.exp(-10 * dt) : 1);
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
            pointing = point && !!target && hand.distance(target) < 0.20;
            finger.enabled = pointing;
            if (pointing) {
                finger.setLocalRotation(rotation);
                finger.setLocalPosition(middle.copy(hand).addScaled(axis, 0.097));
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
        const breath = 0.008 * Math.sin(3.4 * time);
        upper.setLocalPosition(0, breath, 0);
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
        head.setLocalEulerAngles(0, shake + 5 * Math.sin(time), tilt + (2 + 6 * nod) * Math.sin(time * 6));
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
