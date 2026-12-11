import type { Entity } from 'playcanvas';
import type { ChildPose, Point3 } from '../../core/child-pose.ts';
import type { MorningWorld } from './island-world.mjs';
import type { Tassel } from '../../actors/tassel/index.ts';

export interface CompanionWorld {
    physics: MorningWorld;
    floor(x: number, z: number): number;
    time: number;
    help: string;
    target: Point3 | null;
    secondTarget: Point3 | null;
    fetchedTool: Point3 | null;
}

export interface MorningCompanions {
    update(dt: number, childPose: ChildPose, world: CompanionWorld): void;
    poses(): { id: string; position: Point3; heading: number }[];
}

export function morningCompanions(friends: Entity[], tassel: Tassel): MorningCompanions {
    function point(at: Point3, offset: Point3) {
        tassel.place([at[0] + offset[0], at[1] + offset[1], at[2] + offset[2]]);
        tassel.pointTail(at);
    }
    return {
        update(dt, child, world) {
            const [x, y, z] = child.position;
            const {time, help, target, secondTarget, fetchedTool} = world;
            for (let i = 0; i < friends.length; i++) {
                const fx = x + 0.5 + (i % 3) * 0.62, fz = z + 0.15 + Math.floor(i / 3) * 0.7;
                friends[i].setPosition(fx, world.floor(fx, fz) + 0.012, fz);
            }
            const indicating = help !== 'world';
            const indicated = help === 'together' && Math.floor(time * 1.4) % 2 ? secondTarget ?? target : target;
            if (indicating && indicated && Math.hypot(child.velocity[0], child.velocity[2]) < 0.05) {
                point(indicated, [-0.25, 0.22, 0.15]);
                tassel.lookAt(indicated);
            } else {
                tassel.releaseTail();
                const guideX = indicating ? x - 0.56 + 0.37 * Math.sin(time * 1.5) : x - 0.53;
                tassel.place([guideX, y + 1.42 + 0.035 * Math.sin(time * 2), z - 0.1]);
                tassel.lookAt([x, y + 0.87, z - 0.36]);
            }
            if (fetchedTool) point(fetchedTool, [-0.16, 0.17, 0]);
            else if (help === 'steps' && target && secondTarget)
                point(Math.floor(time / 1.2) % 2 ? secondTarget : target, [-0.16, 0.19, 0.12]);
            tassel.update(dt);
        },
        poses() {
            return [...friends, tassel.parts.root].map((entity, i) => {
                const p = entity.getPosition(), d = entity.forward;
                return { id: i === friends.length ? 'tassel' : i === 0 ? 'gearling' : 'gearling-' + (i + 1), position: [p.x,p.y,p.z], heading: Math.atan2(-d.x,-d.z)*180/Math.PI };
            });
        },
    };
}
