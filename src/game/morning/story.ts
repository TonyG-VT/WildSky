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
    /** Optional starts are for new arrivals. The whistle loan uses the mill road instead of the normal line. */
    setFollowers(ids: readonly FollowerId[], starts?: Partial<Record<Machine, Point3>>, formation?: 'mill-road'): Promise<void>;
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

// Start at the three marks from Rafi's wave. The workers pass on the yard
// side of the boy, wait outside Plum's gate and take the walking ramp to Mara.
const millRoad = [
    [-7.6, 3.4], [-8.44, 3.86], [-9.28, 4.32], [-11.8, 3.35], [-12.6, 1.9],
    [-12.8, -4.8], [-15.4, -6.75], [-22, -8.5], [-28, -11.5], [-32, -14.1], [-36, -14.2],
    [-39, -13.8], [-46, -13.8], [-56, -14.2], [-66.8, -22.2], [-69.7, -24.6],
    [-72, -29], [-75, -32.7], [-82.8, -37.4], [-88.5, -40.7], [-93, -42.5],
    [-95.2, -44.77], [-95.2, -48],
];
const metres = [0];
const yard = 4, bend = 5;
for (let i = 1; i < millRoad.length; i++) {
    const [x, z] = millRoad[i], [px, pz] = millRoad[i - 1];
    metres.push(metres[i - 1] + Math.hypot(x - px, z - pz));
}

function millRoadDistance([x,, z]: Point3): number {
    // The shop and oven are a detour. Don't send the crew uphill when
    // the child walks west inside the bakery or reloads at the window.
    if (x > -5.6) return 0;
    if (z > -0.35) return metres[x > -13.3 ? yard : bend] - metres[2];
    let nearest = Infinity, at = 0;
    for (let i = bend; i < millRoad.length; i++) {
        const [a, b] = millRoad[i - 1], dx = millRoad[i][0] - a, dz = millRoad[i][1] - b;
        const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)));
        const d = (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2;
        if (d < nearest) {
            nearest = d;
            at = metres[i - 1] + t * (metres[i] - metres[i - 1]);
        }
    }
    // Tractor stays three metres up the hill. Leave room at the apron
    // for the lift and grabber ahead of it, with their original spacing.
    return Math.min(at + 3, metres[metres.length - 1] - metres[2]);
}

function roadCrew(entry: MorningEntry) {
    let at = millRoadDistance(entry.position), speed = 0;
    let side = 0;
    return {
        advance(dt: number, position: Point3, behind?: Point3) {
            const gap = Math.max(0, millRoadDistance(position) - at);
            speed = Math.min(5, speed + dt * 10, gap / dt);
            at += speed * dt;
            // Follow the walked path, not the camera. Pivot gradually to
            // keep the crawler beside the boy through a change of direction.
            if (behind && distance(position, behind) > 0.1) {
                const angle = Math.atan2(position[0] - behind[0], behind[2] - position[2]);
                const turn = Math.atan2(Math.sin(angle - side), Math.cos(angle - side));
                side += Math.max(-4 * dt, Math.min(4 * dt, turn));
            }
        },
        goal(id: Machine, [x, y, z]: Point3): Point3 | undefined {
            if (id === 'crawler') {
                // Wait clear of the shop doorway. Tuck in for the raised lane.
                if (x < -16.5 && z > -2) return [-16.1, y, -0.7];
                if ((x < -28 && x > -57) || x < -90) return;
                return [x + 0.72 * Math.cos(side), y, z + 0.72 * Math.sin(side)];
            }
            const slot = id === 'tractor' ? 0 : id === 'lift' ? 1 : id === 'grabber' ? 2 : -1;
            if (slot < 0) return;
            const s = Math.min(at + metres[slot], metres[metres.length - 1]);
            const i = metres.findIndex((m, j) => j > 0 && m >= s);
            const t = (s - metres[i - 1]) / (metres[i] - metres[i - 1]);
            const [a, b] = millRoad[i - 1];
            return [a + t * (millRoad[i][0] - a), y, b + t * (millRoad[i][1] - b)];
        },
    };
}

export function followerTrail(ground: (x: number, z: number, fromY: number) => number | null) {
    let line: Follower[] = [];
    let trail: TrackPoint[] = [];
    let unsampled = 0;
    let waiting: Point3 | null = null;
    let workers: ReturnType<typeof roadCrew> | undefined;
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
    function set(ids: readonly FollowerId[], child: MorningEntry, starts: Partial<Record<Machine, Point3>> = {}, formation?: 'mill-road') {
        if (!line.length) reset(child);
        workers = formation === 'mill-road' ? roadCrew(child) : undefined;
        line = roster(ids).map((id, i) => {
            const old = line.find(friend => friend.id === id);
            const mark = workers?.goal(id, child.position);
            if (mark) mark[1] = ground(mark[0], mark[2], mark[1] + 4) ?? mark[1];
            const destination = mark ?? target(i);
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
            workers?.advance(dt, child.position, trail[0].at > 0.3 ? target(0) : undefined);
        }
        const foot = waiting ?? (child.grounded ? child.position : trail[0].pos);
        line.forEach((friend, i) => {
            const p = friend.position;
            const goal = friend.destination = workers?.goal(friend.id, foot) ?? target(i);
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
