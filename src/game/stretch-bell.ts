import { Quat, Vec3, type ContainerResource, type Entity } from 'playcanvas';
import type { Point3 } from '../core/child-pose.ts';
import { group, type Shapes } from './morning/props.ts';
import { plantAndReach } from './morning/windmill-parts.ts';
import { rope } from '../parts/roost/stage-furniture.ts';
import type { Stage } from '../parts/roost/stage.ts';

// World b3-ashore, 25/4. Only the left fingers use the first hand_grip
// key. The walk and the two-bone reach still own the rest of the boy.
function gripPose(boy: Entity, player: ContainerResource) {
    const clip = player.animations.find(a => a.resource?.name === 'hand_grip')?.resource;
    const joints = clip?.curves.flatMap(curve => curve.paths.flatMap(path => {
        const name = path.entityPath.at(-1);
        if (!name || !/^L_(Thumb|Index|Mid|Ring|Pinky)[123]$/.test(name) ||
            path.propertyPath[0] !== 'localRotation') return [];
        const finger = boy.findByName(name);
        const [x, y, z, w] = clip.outputs[curve.output].data;
        return finger ? [{ finger, grip: new Quat(x, y, z, w) }] : [];
    })) ?? [];
    const rotation = new Quat();
    return (weight: number) => {
        for (const {finger, grip} of joints)
            finger.setLocalRotation(rotation.slerp(finger.getLocalRotation(), grip, weight));
    };
}

// World b3-ashore HANDOVER, scenes 23–26. Keep the roost's own slate,
// blank face and written three. Until Write finishes, a stroke is a pull.
export function stretchBell(root: Entity, yard: Entity, make: Shapes, roost: Stage,
    props: Record<string, Point3>, boy: Entity, player: ContainerResource) {
    const { board, bell } = props;
    const slate = root.findByName('Rafi.roost')?.findByName('slate');
    if (slate) slate.setPosition(...board);
    else {
        // The temporary frame in stage-furniture has no common slate parent.
        for (const node of yard.find(n => /^(slate\.(post|back|face)|chalk\.(blank|\d+))$/.test(n.name)))
            node.translate(board[0] - 4.1, board[1] - .82, board[2] - .315);
    }
    // enabled includes every ancestor. Save just the live boards once
    // Haven is visible, so returning to the ferry restores the same set.
    const boards = root.find(n => /^chalk[_-]board/.test(n.name));
    let oldBoards: typeof boards | undefined;
    function show(ashore: boolean) {
        if (ashore) oldBoards ??= boards.filter(n => n.enabled);
        if (slate) slate.enabled = ashore;
        for (const node of oldBoards ?? []) node.enabled = !ashore;
    }
    const writing = group(yard, 'Count strokes', ...board);
    const marks = Array.from({ length: 10 }, (_, i) => {
        const x = (i % 5 - 1.5) * .041 + .005;
        const mark = make(writing, 'Stroke', 'box', '#fff9da', x, -.1305 + Math.floor(i / 5) * .16, .018,
            Math.hypot(.01, .103) + .015 * .45, .015, .002);
        mark.setLocalEulerAngles(0, 0, Math.atan2(.103, .01) * 180 / Math.PI);
        mark.enabled = false;
        return mark;
    });

    // 25/1 and 25/5. Use the existing knob and braid from pullCord.
    const braid = yard.children.find(node => node.name === 'rope')!;
    const [x,,z] = bell;
    make(yard, 'Bell post', 'box', '#925530', x - .30, 1.72, z, .07, .8, .07);
    make(yard, 'Bell beam', 'box', '#925530', x - .13, 2.13, z, .44, .06, .07);
    const cord = make(yard, 'Bell cord', 'cylinder', '#d9c9a3', x, 1.5, z, .018, .42, .018);
    const pivot = group(yard, 'Bell over rope', x, 2.1, z);
    make(pivot, 'Bell', 'cone', '#eba744', 0, -.17, 0, .3, .3, .3);
    make(pivot, 'Lip', 'cylinder', '#ffdf8a', 0, -.33, 0, .32, .035, .32);
    make(pivot, 'Clapper', 'sphere', '#593321', 0, -.36, 0, .07, .07, .07);
    const grip = gripPose(boy, player);
    const target = new Vec3();
    let count = 0, written = false;
    function draw(visit: string, beat: string, action: string, age: number, total: number) {
        // Restoring an accepted count moves no machinery and plays no strike.
        if (total > count && visit === 'bell' && action === 'bellSwing') roost.bell(Math.min(10, total));
        count = total;
        const showThree = visit === 'ask' || visit === 'bell' && (beat === 'Counted' || beat === 'Rest');
        if (showThree !== written) {
            written = showThree;
            roost.show(written ? 3 : 0, false);
        }
        marks.forEach((m, i) => m.enabled = !written && i < count);

        // roost.tick already lowers the knob by 11 cm. Follow its actual
        // position through the rebound, including across Pull → Number.
        const knob = braid.getPosition();
        const low = knob.y + .597, top = 1.71;
        cord.setPosition(knob.x, (low + top) / 2, knob.z);
        cord.setLocalScale(.018, top - low, .018);
        pivot.setLocalEulerAngles(0, 0, 24 * (rope[1] - knob.y) / .11);
        if (visit === 'bell' && /^bell(Reach|Hold|Swing|Say)/.test(action)) {
            target.copy(knob);
            target.y += .18;
            const p = boy.getPosition();
            // Blend over the final third of a second at the scripted
            // walk speed, so he doesn't bend for the rope across the yard.
            const toMark = Math.hypot(p.x - props.ropeStand[0], p.z - props.ropeStand[2]);
            const weight = action === 'bellReach' ? Math.max(0, Math.min(1, age * 3, 1 - toMark / .4)) : 1;
            if (!weight) return;
            plantAndReach(boy, 'L', target, 0, weight);
            grip(weight);
        }
    }
    return { show, draw };
}
