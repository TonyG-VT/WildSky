import { expect, it } from 'vitest';
import { readWorld } from '../../engine-tests/greybox/tools/read-world.mjs';
import { worldCollision } from '../../engine-tests/greybox/src/world-collision.mjs';
import { loadAmmo } from '../../engine-tests/movement/src/load-ammo-node.mjs';
import { buildIslandWorld, type Surface } from '../../src/game/morning/island-world.mjs';
import { IslandWalk } from '../../src/game/morning/island-walk.mjs';
import { fitApron, walkSample, type MillHost } from '../../src/parts/mill-1/host.ts';
import { movement, type Stand } from '../../src/parts/mill-1/travel.ts';

// Use the same tier terrain, mill, work surfaces and camera as the visit.
// This covers fixed-tick response. The browser measures presentation as well.
const quiet = { walk:0, turn:0, jump:false, run:false, distanceIndex:1,
    held:false, lookYaw:0, lookPitch:0 };

it.each(['high','low'] as const)('returns the %s camera behind the child on the first input tick', async tier => {
    const built = readWorld(tier);
    const parts: Surface[] = worldCollision(built,built.collisionBytes,[]);
    const world = buildIslandWorld(await loadAmmo(), built.collision, built.collisionBytes,
        parts.filter(p=>p.place==='island'),[],['windmill']);
    const release = fitApron(world);
    const from: Stand = [-95.2,12.1,-48,-90], rack: Stand = [-97.52,12.1,-49.105,180];
    const dt = 1/60;
    for(const action of [{walk:1},{jump:true},{stick:{x:0,y:1}},{held:true,lookYaw:14},{lookPitch:-12}]) {
        const walk=new IslandWalk(world);
        const host={restoreWalk:walk.place.bind(walk)} as unknown as MillHost;
        const path=movement(host,from,()=>{});
        host.takeControl=path.takeControl;
        walk.place([from[0],from[1],from[2]],from[3]);
        path.approach(rack);
        for(let i=0;i<30;i++) path.step(dt,walk.step(dt,quiet,null),false);
        const at=path.here();
        expect(path.busy()).toBe(true);
        const controls = {...quiet,...action};
        const {moving,sample}=walkSample(host,controls);
        expect(moving).toBe(true);
        const frame=path.step(dt,walk.step(dt,sample,null),moving);
        expect(path.roaming()).toBe(true);
        expect(path.busy()).toBe(false);
        expect(Math.hypot(frame.child.position[0]-at[0],frame.child.position[2]-at[2])).toBeLessThan(.10);
        const [x,,z]=frame.camera.pos, pos=frame.child.position;
        const yaw=frame.child.facing*Math.PI/180;
        const dot=(Math.sin(yaw)*(pos[0]-x)+Math.cos(yaw)*(pos[2]-z))/Math.hypot(pos[0]-x,pos[2]-z);
        expect(dot).toBeGreaterThan(Math.cos(10*Math.PI/180));
        expect(frame.camera.lookYaw).toBe(0);
        expect(walkSample(host,controls).sample).toBe(controls);
    }
    release();
}, 20000);
