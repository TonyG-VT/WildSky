import type { Entity } from 'playcanvas';
import type { ChildPose, Point3 } from '../../core/child-pose.ts';
import type { UseTarget } from './action-button.ts';

export interface MorningEntry { position: Point3; facing: number }
export type StoryMode = 'walk' | 'explore' | 'mill';

export const CREW = ['crawler', 'digger', 'tractor', 'lamp', 'hopper', 'grabber', 'rover', 'paddleboat', 'flyer', 'lift'] as const;
export type Machine = typeof CREW[number];
export type FollowerId = Machine | 'rusty' | 'sunny' | 'boat';
export type CastMember = 'gale' | 'rafi' | 'mara' | 'orin' | 'bea' | 'plum';
export interface Follower extends MorningEntry {
    id: Machine;
    destination: Point3;
    speed: number;
    travel: number;
}

export interface HavenStage {
    /** Lifetime of the island. Use a child group for scenery that belongs only to your part. */
    readonly root: Entity;
    screen(entity: Entity): { x: number; y: number };
    /** Terrain under scenery, excluding the roofs and other objects in groundAt. */
    floor(x: number, z: number): number;
    groundAt(x: number, z: number, fromY?: number): number | null;
    /** Existing actor on a return visit, otherwise a new, featureless stand-in. */
    actor(name: CastMember): Entity;
    /** Project fresh targets every tick. Remove with the returned function when leaving the part. */
    actions(provider: () => UseTarget[]): () => void;
    /** Roster order is travel order. Optional starting points are for new arrivals only. */
    setFollowers(ids: readonly FollowerId[], starts?: Partial<Record<Machine, Point3>>): Promise<void>;
    followers(): readonly Follower[];
    follower(id: FollowerId): Entity | null;
}

/** The story can use the same island for consecutive walks without starting a lesson. */
export interface StoryIsland {
    setPart?(id: string, jump: boolean, resumeAt?: MorningEntry): void;
    stage(): HavenStage | null;
    walk(entry: MorningEntry): Promise<void>;
    hint(text: string): void;
    mill(entry: MorningEntry): Promise<void>;
    explore(): Promise<void>;
}

export function machine(id: FollowerId): Machine {
    if (id === 'rusty') return 'digger';
    if (id === 'sunny') return 'lamp';
    if (id === 'boat') return 'paddleboat';
    if (!CREW.includes(id)) throw new Error('Unknown Gearling: ' + id);
    return id;
}

export function roster(ids: readonly FollowerId[]): Machine[] {
    const result = ids.map(machine);
    if (new Set(result).size !== result.length) throw new Error('Duplicate Gearling in the following group');
    return result;
}

// A short mechanical contact as each drive engages. Use the shipped catches,
// switches and taps while the individual machine recordings await release.
export const driveCue: Record<Machine, string> = {
    crawler: 'notch-tap', digger: 'bench-lever', tractor: 'bolt-tighten', lamp: 'gauge-lamp-set',
    hopper: 'scale-catch-lift', grabber: 'scale-catch-set', rover: 'notch-tap',
    paddleboat: 'brace-tap', flyer: 'gauge-lamp-set', lift: 'scale-catch-lift'
};

export function savedStrikes(value: unknown): number {
    return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 7 ? value : 0;
}

// Walk in the child's footsteps. Store metres along the path, not seconds: standing still
// never piles the row up at a door. A changed roster retains the same machines and poses.
const GAP = 0.95;
const SAMPLE = 0.065;
type TrackPoint = { at: number; pos: Point3 };
const distance = (a: Point3, b: Point3) => Math.hypot(b[0] - a[0], b[2] - a[2]);
export function followerTrail(ground: (x: number, z: number, fromY: number) => number | null) {
    let line: Follower[] = [];
    let trail: TrackPoint[] = [];
    let unsampled = 0;
    let waiting: Point3 | null = null;
    function reset({ position, facing }: MorningEntry) {
        const yaw = facing * Math.PI / 180;
        trail = Array.from({ length: CREW.length + 1 }, (_, i) => {
            const at = -i * GAP;
            const x = position[0] + at * Math.sin(yaw), z = position[2] + at * Math.cos(yaw);
            return { at, pos: [x, ground(x, z, position[1] + 0.4) ?? position[1], z] };
        });
        waiting = null;
        unsampled = 0;
    }
    function target(slot: number): Point3 {
        const at = trail[0].at + unsampled - (slot + 1) * GAP;
        const i = trail.findIndex(p => p.at <= at);
        if (i <= 0) return [...trail.at(-1)!.pos];
        const a = trail[i], b = trail[i - 1];
        const t = (at - a.at) / (b.at - a.at);
        return a.pos.map((v, j) => v + (b.pos[j] - v) * t) as Point3;
    }
    function set(ids: readonly FollowerId[], child: MorningEntry, starts: Partial<Record<Machine, Point3>> = {}) {
        if (!line.length) reset(child);
        line = roster(ids).map((id, i) => {
            const old = line.find(friend => friend.id === id);
            const destination = target(i);
            if (old) return { ...old, destination };
            return { id, destination, position: [...(starts[id] ?? destination)], facing: child.facing, speed: 0, travel: 0 };
        });
    }
    function step(dt: number, child: ChildPose) {
        if (!line.length || dt <= 0) return;
        if (child.mode === 'climb') waiting ??= trail[0].pos;
        if (waiting && child.grounded && Math.abs(child.position[1] - waiting[1]) < 0.5) waiting = null;
        if (!waiting && child.grounded) {
            const d = distance(child.position, trail[0].pos);
            // Advance smoothly even on footfalls shorter than the sample spacing.
            unsampled = d < SAMPLE ? d : 0;
            if (d >= SAMPLE) {
                trail.unshift({ at: trail[0].at + d, pos: [...child.position] });
                while (trail.length > 2 && trail[0].at - trail.at(-2)!.at > GAP * CREW.length) trail.pop();
            }
        }
        line.forEach((friend, i) => {
            const p = friend.position, goal = friend.destination = target(i);
            const d = distance(p, goal);
            // Short staggered starts, then each drives under its own power. Never fly up
            // a ladder behind the boy or fall through an absent board.
            friend.speed = Math.min(5, friend.speed + 10 * dt, d / dt);
            if (d < 0.0001) return;
            const dx = goal[0] - p[0], dz = goal[2] - p[2];
            const dist = dt * friend.speed, x = p[0] + dx * dist / d, z = p[2] + dz * dist / d;
            const y = ground(x, z, p[1] + 0.34);
            if (y === null || Math.abs(y - p[1]) > 0.38) {
                friend.speed = 0;
                return;
            }
            friend.position = [x, y, z];
            friend.travel += dist;
            const yaw = Math.atan2(dx, dz) * 180 / Math.PI;
            const turn = ((yaw - friend.facing) % 360 + 540) % 360 - 180;
            friend.facing += Math.max(-360 * dt, Math.min(360 * dt, turn));
        });
    }
    return { set, step, read: () => line as readonly Follower[] };
}
