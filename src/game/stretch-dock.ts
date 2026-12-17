import { Quat, Vec3, type Entity, type GraphNode } from 'playcanvas';
import { smooth } from '../core/sky/vec.ts';
import { DOCK_TIME } from '../parts/ferry/story.ts';
import { group, type Shapes } from './morning/props.ts';
import { crouch } from './morning/windmill-parts.ts';

// 13 Touch and Rock. The sheet proposes a first tip of 2.5 degrees.
// Six half swings, each smaller, give three returns to the level deck.
const half = .6;
export function dockStep(beat: string, age: number, dock: number, ashore: boolean) {
    const phase = beat === 'Touch' ? Math.min(1, age / half) : beat === 'Rock' ? 1 + age / half : 0;
    const roll = phase >= 6 ? 0 : 2.5 * Math.sin(Math.PI * phase) *
        .6 ** Math.max(0, phase - .5) * smooth((6 - phase) * 2);
    const tight = ashore || beat === 'Gate' ? 1 : beat === 'Ropes' ? smooth(age / 1.1) : 0;
    const gate = ashore ? 1 : beat === 'Gate' ? smooth(age / 1.1) : 0;
    // Wait for the actual end of the approach curve in flight.ts. The old
    // flight gate clock would open the leaves while the ship was rocking.
    const reached = beat === 'Near' ? dock >= DOCK_TIME - 1.6 :
        beat === 'Touch' ? phase === 1 : beat === 'Rock' ? phase >= 6 :
        beat === 'Ropes' ? tight === 1 : gate === 1;
    return { roll, tight, gate, reached };
}

export function stretchDock(root: Entity, boy: Entity, jacket: GraphNode, tassel: GraphNode, make: Shapes) {
    const ropes = group(root, 'Mooring ropes');
    ropes.enabled = false;
    // aw-dock/dock.glb bollards 4 and 3, placed at [24,0,13], yaw 90.
    // Keep the far ends on shore while the rail moves with the deck.
    function tie(start: Vec3, post: Vec3) {
        const links = Array.from({ length: 8 }, () =>
            make(ropes, 'Tie', 'cylinder', '#c79f68', 0, 0, 0, .066, 1, .066));
        const a = new Vec3(), b = new Vec3(), delta = new Vec3(), turn = new Quat();
        return (tight: number) => {
            const rail = root.getWorldTransform().transformPoint(start, a);
            const origin = rail.clone();
            for (const [i, link] of links.entries()) {
                const t = (i + 1) / links.length;
                b.lerp(origin, post, t);
                b.y -= 4 * t * (1 - t) * .47 * (1 - tight);
                delta.sub2(b, a);
                link.setPosition((a.x+b.x)/2, (a.y+b.y)/2, (a.z+b.z)/2);
                link.setLocalScale(.066, delta.length() + .012, .066);
                link.setRotation(turn.setFromDirections(Vec3.UP, delta.normalize()));
                a.copy(b);
            }
        };
    }
    const forward = tie(new Vec3(4.25, .92, -2.22), new Vec3(27.14, 1.79, 11.79));
    const gateSide = tie(new Vec3(3.32, .92, -2.44), new Vec3(28.64, 1.79, 11.85));
    const waist = boy.findByName('Waist'), arm = boy.findByName('R_Upperarm');
    const counter = new Quat();
    return {
        draw(beat: string, age: number, dock: number, ashore: boolean) {
            const state = dockStep(beat, age, dock, ashore);
            if (state.roll) {
                // +Z is away from the posts. Rebound only on that side.
                root.translateLocal(0, 0, .12 * Math.abs(state.roll / 2.5));
                root.rotateLocal(state.roll, 0, 0);
            }
            ropes.enabled = ashore || beat !== '' && beat !== 'Near';
            if (ropes.enabled) {
                forward(state.tight);
                gateSide(state.tight);
            }
            return state;
        },
        // Director's dockSway. The walker has posed the feet, and the
        // captain's boots are outside her jacket hierarchy.
        balance(roll: number, planted: boolean) {
            if (!roll) return;
            const swing = roll / 2.5;
            counter.setFromAxisAngle(root.right, -roll * 2);
            jacket.setRotation(counter.clone().mul(jacket.getRotation()));
            tassel.translateLocal(0, -.14 * swing, 0);
            if (!planted || !waist || !arm) return;
            crouch(boy, .044 * Math.abs(swing), new Vec3(0, 0, .055 * swing));
            waist.setRotation(counter.mul(waist.getRotation()));
            arm.rotateLocal(0, 0, -36 * Math.abs(swing));
        }
    };
}
