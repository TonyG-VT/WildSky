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
        const scale = sleeve.getLocalScale().clone();
        const shoulder = centre.clone().mulScalar(2).sub(rest);
        const reach = rest.clone().sub(shoulder);
        function fitSleeve(delta: Vec3, weight: number) {
            sleeve.setLocalPosition(shoulder.clone().addScaled(delta, .5));
            // The built-in capsule is two units long. Stop the cuff just
            // inside the palm rather than covering the raised hand.
            const half = delta.length() * .5 - .02;
            sleeve.setLocalScale(scale.x, scale.y + weight * (half - scale.y), scale.z);
        }
        return {
            right: shoulder.x > 0,
            restore() {
                hand.setLocalPosition(rest);
                sleeve.setLocalPosition(centre);
                sleeve.setLocalRotation(rotation);
                sleeve.setLocalScale(scale);
            },
            cup(palm: Vec3, weight: number) {
                const to = palm.clone().sub(shoulder);
                const arc = new Quat().setFromDirections(reach.clone().normalize(), to.clone().normalize());
                const stretch = 1 + weight * (to.length() / reach.length() - 1);
                const delta = new Quat().slerp(Quat.IDENTITY, arc, weight).transformVector(reach).mulScalar(stretch);
                hand.setLocalPosition(shoulder.clone().add(delta));
                fitSleeve(delta, weight);
                const raised = new Quat().setFromDirections(Vec3.DOWN, to.normalize());
                sleeve.setLocalRotation(new Quat().slerp(rotation,raised,weight));
            },
            aim(at: Vec3, weight: number) {
                const dir = at.clone().sub(shoulder).normalize();
                const arc = new Quat().setFromDirections(reach.clone().normalize(), dir);
                const delta = new Quat().slerp(Quat.IDENTITY, arc, weight).transformVector(reach);
                hand.setLocalPosition(shoulder.clone().add(delta));
                fitSleeve(delta, weight);
                const raised = new Quat().setFromDirections(Vec3.DOWN, dir);
                sleeve.setLocalRotation(new Quat().slerp(rotation, raised, weight));
            }
        };
    });
}

// Scene 21 Tell. Rafi cups both hands round her mouth and calls up.
// Turn the face and hat together around the head, leaving the feet on
// their mark and the mouth free to articulate the actual recording.
export function callingPose(rafi: GraphNode) {
    const body = rafi.findByName('body')!;
    const arms = armRig(body);
    const centre = body.findByName('head')!.getLocalPosition().clone();
    const mouth = body.findByName('Mouth')!;
    const face = body.children.filter(n => ['head','Eye','Nose','Mouth','rafi-beanie','rafi-beanie-cuff'].includes(n.name))
        .map(node => ({ node, offset: node.getLocalPosition().clone().sub(centre), rest: node.getLocalRotation().clone() }));
    const aim = new Quat();
    let phase = 0;
    return (listener: GraphNode | undefined, dt: number, lead: number) => {
        if (!listener && phase === 0) return;
        if (listener) {
            const target = new Mat4().invert(body.getWorldTransform()).transformPoint(listener.getPosition());
            aim.setFromDirections(Vec3.BACK, target.sub(centre).normalize());
        }
        phase = Math.max(0, Math.min(1, phase + (listener ? dt : -dt) / lead));
        const weight = smooth(phase);
        const turn = new Quat().slerp(Quat.IDENTITY, aim, weight);
        for (const {node,offset,rest} of face) {
            node.setLocalPosition(turn.transformVector(offset).add(centre));
            node.setLocalRotation(new Quat().mul2(turn, rest));
        }
        for (const arm of arms) {
            if (!phase) arm.restore();
            else {
                const beside = new Vec3(arm.right ? .12 : -.12, 0, .055);
                arm.cup(turn.transformVector(beside).add(mouth.getLocalPosition()), weight);
            }
        }
    };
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
