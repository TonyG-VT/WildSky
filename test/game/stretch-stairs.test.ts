import { expect, it } from 'vitest';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { deckWalk } from '../../src/parts/ferry/walk-board.mjs';
import { chest, clearView, followCamera, inPicture, steady, walkOrbit, type Space } from '../../src/game/stretch-camera.ts';
import { length, sub } from '../../src/core/sky/vec.ts';
import type { Point3 } from '../../src/core/child-pose.ts';
import type { View } from '../../src/game/stretch-views.ts';

// The boy walks, then runs, down the ferry's helm stairs through the real
// deck walker while the follow view keeps behind him. The steps behind
// him cut the arm a little more every picture. The view used to tilt up
// a whole step, wait while he sank, and tilt again: the eye went up and
// down about seven times a second walking and ten running.
it('climbs smoothly on the way down the helm stairs instead of jolting', async () => {
    for (const run of [false, true]) {
        const made = deckWalk(await loadAmmo());
        const deck: Space = { world:made.world, deck:true, bodies:[] };
        const idle = { walk:0, turn:0, run:false, jump:false, held:false, lookYaw:0, lookPitch:0, distanceIndex:0 };
        made.walk.place([-3.2,2.1,1.69],90);
        const orbit = followCamera();
        let view: View | undefined, before: Point3 | undefined, rise = 0;
        let turns = 0, moving = 0, stairs = 0, largest = 0, unseen = 0;
        for (let i = 0; i < 200; i++) {
            const going = i >= 16 && i < 16+(run ? 86 : 159);
            const frame = made.walk.step(1/60,going ? { ...idle, walk:1, run } : idle);
            const at = frame.drawn as Point3;
            if (frame.child.onStairs) stairs++;
            const rig = orbit.update(deck,at,walkOrbit({ behind:90, lookYaw:0, tilt:0, distance:3.5 }),1/60);
            const next: View = view ? steady(view,clearView(deck,at,rig,rig,true),1/60) : rig;
            if (view && before) {
                const up = next.eye[1]-view.eye[1];
                largest = Math.max(largest,length(sub(next.eye,view.eye)));
                if (going && Math.abs(up) > 1e-4 && Math.abs(rise) > 1e-4 && Math.sign(up) !== Math.sign(rise)) turns++;
                if (Math.abs(up) > 1e-4) rise = up;
            }
            if (going) moving++;
            if (!inPicture(next,chest(at),16/9)) unseen++;
            before = view?.eye;
            view = { eye:[...next.eye], aim:[...next.aim], fov:next.fov };
        }
        expect(stairs, run ? 'run' : 'walk').toBeGreaterThan(20);
        expect(turns/(moving/60), run ? 'run' : 'walk').toBeLessThan(run ? 5 : 3);
        expect(largest).toBeLessThanOrEqual(.78);
        expect(unseen).toBe(0);
    }
}, 60_000);
