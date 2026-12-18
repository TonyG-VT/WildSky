import { smooth } from '../core/sky/vec.ts';
import { actor, group, type Shapes } from './morning/props.ts';

// The dock deck is 11.60–14.33 across. Stagger the three stand-ins across
// it, clear of the north post and the crane, so they don't hide one another
// when the ferry looks along the pier in the 1.43 insert.
const neighbours = [
    [30.10, 11.94, '#387487'],
    [29.20, 12.74, '#98572f'],
    [28.50, 13.56, '#704477']
] as const;

/** The three who answer the horn stay from that visit through the rest of the stretch. */
export function pierPeoplePresent(part: string, visit: string) {
    if (part === 'ferry') return visit === 'horn' || visit === 'dock';
    return part === 'way-in' || part === 'town' || part === 'roost';
}

export function pierCrowd(parent: Parameters<typeof actor>[0], make: Shapes) {
    const crowd = group(parent, 'Shore greeting');
    crowd.enabled = false;
    const waves = neighbours.map(([x, z, coat], i) => {
        const { root, body } = actor(crowd, make, 'Pier crowd', coat, 1);
        root.setLocalPosition(x, 1.027, z);
        for (const side of [-1, 1])
            make(body, 'Eye', 'sphere', '#241928', side * .068, 1.255, .165, .05, .061, .03);

        // Reuse the sleeve and hand on the same actor. Turn at the
        // shoulder and wave at the elbow, with both boots planted.
        const arm = (name: string) => body.children.find(n => n.name === name && n.getLocalPosition().x > 0)!;
        const shoulder = group(body, 'Shoulder', .19, .99, .025);
        const elbow = group(shoulder, 'Elbow', 0, -.225, 0);
        const sleeve = arm('sleeve'), hand = arm('hand');
        sleeve.reparent(shoulder);
        sleeve.setLocalPosition(0, -.11, 0);
        sleeve.setLocalEulerAngles(0, 0, 0);
        sleeve.setLocalScale(.14, .32, .15);
        make(elbow, 'Cuff', 'capsule', coat, 0, -.10, 0, .115, .285, .12);
        hand.reparent(elbow);
        hand.setLocalPosition(0, -.245, 0);
        return (time: number, elapsed: number) => {
            const lift = smooth((elapsed - i * .07) / .46);
            const swing = Math.sin(time * (7 + i * .4) + i);
            root.setLocalEulerAngles(0, 120 - 24 * smooth(elapsed / .32), 0);
            shoulder.setLocalEulerAngles(-5, 0, 12 + (118 + 4 * swing) * lift);
            elbow.setLocalEulerAngles(-26 + 23 * lift, 0, (45 + 22 * swing) * lift);
        };
    });
    return (present: boolean, beat: string, time: number, age: number) => {
        crowd.enabled = present;
        if (!present) return;
        // Proud can be restored directly. Continue the same wave phase
        // across the cut and start with arms raised on a restored line.
        const elapsed = beat === 'Shore' ? age : beat === 'Proud' ? 1 : 0;
        for (const wave of waves) wave(time, elapsed);
    };
}
