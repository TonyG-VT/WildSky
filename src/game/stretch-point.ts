import { Mat4, Quat, Vec3, type GraphNode } from 'playcanvas';
import type { Point3 } from '../core/child-pose.ts';
import { smooth } from '../core/sky/vec.ts';
import type { Line } from '../direction/sheet.ts';

export type PointCue = {
    target: Point3; name: string; from: string;
} & ({ who: 'tassel'; with: 'tail' } | { who: 'rafi'; with: 'hand' });

// b3-ashore FIELDS, 18. Ask and Tell both show the point first. Use the
// queued gesture to turn in before speech, then hold through line.ended.
export function pointCue(points: Record<string, PointCue> | undefined, line: Line | undefined) {
    const cue = line && points?.[line.caption];
    if (line && cue && (cue.who !== line.speaker ||
        !line.words.some(([word]) => word.replace(/\p{P}+$/u, '') === cue.from)))
        throw Error('Point does not match the speaker and word in ' + line.caption);
    return cue;
}

// The town stand-in has a sleeve and a hand on each side, both parented
// to the body. Turn them about the shoulder without moving the body.
function armRig(body: GraphNode) {
    const hands = body.children.filter(n => n.name === 'hand');
    return body.children.filter(n => n.name === 'sleeve').map((sleeve, i) => {
        const hand = hands[i];
        const centre = sleeve.getLocalPosition().clone(), rest = hand.getLocalPosition().clone();
        const rotation = sleeve.getLocalRotation().clone();
        const shoulder = centre.clone().mulScalar(2).sub(rest);
        const reach = rest.clone().sub(shoulder);
        return {
            right: shoulder.x > 0,
            restore() {
                hand.setLocalPosition(rest);
                sleeve.setLocalPosition(centre);
                sleeve.setLocalRotation(rotation);
            },
            aim(at: Vec3, weight: number) {
                const dir = at.clone().sub(shoulder).normalize();
                const arc = new Quat().setFromDirections(reach.clone().normalize(), dir);
                const delta = new Quat().slerp(Quat.IDENTITY, arc, weight).transformVector(reach);
                hand.setLocalPosition(shoulder.clone().add(delta));
                sleeve.setLocalPosition(shoulder.clone().addScaled(delta, .5));
                const raised = new Quat().setFromDirections(Vec3.DOWN, dir);
                sleeve.setLocalRotation(new Quat().slerp(rotation, raised, weight));
            }
        };
    });
}

export function pointingArm() {
    let arms: ReturnType<typeof armRig> | undefined;
    let phase = 0, target: Point3 | undefined;
    return (rafi: GraphNode, cue: PointCue | undefined, dt: number, gesture: number) => {
        const pointing = cue?.with === 'hand';
        if (pointing) target = cue.target;
        if (!target) return;
        const body = rafi.findByName('body')!;
        arms ??= armRig(body);
        phase = Math.max(0, Math.min(1, phase + (pointing ? dt : -dt) / gesture));
        // Do this after walking and the speaking nod. Both scale and
        // orientation matter when finding the target in shoulder space.
        const at = new Mat4().invert(body.getWorldTransform()).transformPoint(new Vec3(...target));
        for (const arm of arms) {
            if (phase > 0 && arm.right === (at.x > 0)) arm.aim(at, smooth(phase));
            else arm.restore();
        }
        if (!phase) target = undefined;
    };
}
