// The ten Gearlings at the roost: the built files (aw-gearling-*@1.0.0, stand-ins until the studio rebuilds them inside
// their approved designs), each where the lesson's snapshot says it is (on its perch, lost where the gust dropped it,
// following the child, in the line in front of the roost, waiting beside it or apart, at the fence), moving between
// those places with its own clips on the game clock, and hopping onto the perches when the lesson's hop events say.
// The lesson decides; this only shows (the lesson's README: "The 3D side shows, plays and animates what it says, and
// never decides these itself").
//
// Followers keep up with a running child (the direction, section 6: "followers speed up when they fall behind, so
// they stay a few steps back even at a run, and never vanish or jump").
import { Color, Entity, StandardMaterial, type ContainerResource } from 'playcanvas';
import { ClipPlayer, tracksOf } from '../../actors/clips.ts';
import type { V3 } from './moves.ts';
import { PERCHES } from './scene.ts';

export type Where = 'perch' | 'lost' | 'following' | 'beside' | 'line' | 'apart' | 'hop' | 'fence';

/** Where each runaway was found (the grey box's spots, from the M1 roost assembly's anchors and the barrel). */
export const FOUND_AT: Readonly<Record<string, { pos: V3; yaw: number }>> = {
    'gearling.04': { pos: [-21.535, 3.6109, -1.75], yaw: 90 },
    'gearling.05': { pos: [-21.335, 3.6109, -3.4], yaw: 90 },
    'gearling.06': { pos: [0, 0, 0], yaw: -90 },              // inside the barrel: set from the barrel's place
    'gearling.07': { pos: [-2.5, 0, -17.5], yaw: 20 },
    'gearling.08': { pos: [1.5, 0, -17.0], yaw: -25 },
    'gearling.09': { pos: [2.0, 0, -21.0], yaw: 10 },
    'gearling.10': { pos: [-1.5, 0, -21.5], yaw: -15 }
};

/** The line in front of the roost, its waiting spots and the fence (Claude's working places, tuned in play). */
export const LINE_Z = 0.85;
export function lineSpot(i: number, n: number): V3 {
    const gap = 0.46;
    const x0 = -((Math.max(n, 1) - 1) * gap) / 2 - 0.1;
    return [x0 + i * gap, 0, LINE_Z];
}
export const BESIDE: readonly V3[] = [[-2.35, 0, 0.75], [-2.75, 0, 0.75], [-2.35, 0, 1.2], [-2.75, 0, 1.2], [-3.1, 0, 0.95], [-2.55, 0, 1.6], [-3.0, 0, 1.6]];
export const APART: readonly V3[] = [[2.15, 0, 1.55], [2.6, 0, 1.75], [2.15, 0, 2.05], [2.6, 0, 2.25], [3.0, 0, 1.95], [3.0, 0, 2.4], [2.4, 0, 2.6]];
/** The fence the two watchers sit on during the check (a stand-in rail, roost-machine.ts). */
export const FENCE: readonly V3[] = [[-3.35, 0.62, 0.05], [-3.35, 0.62, 0.75]];

export interface GearlingView {
    readonly id: string;
    readonly entity: Entity;
    /** Its drawn feet and heading. */
    pos: V3;
    yaw: number;
    where: Where;
    /** The place its state wants it at (null: it follows the child). */
    target: V3 | null;
    clipName: string | null;
}

interface Hop {
    from: V3;
    to: V3;
    start: number;
    arrive: number;
    backAt: number | null;
    back: V3 | null;
    outcome: string;
    perch: number | null;
}

export interface Gearlings {
    readonly views: ReadonlyMap<string, GearlingView>;
    /** Puts every Gearling where the snapshot has it, at once (start, reload). */
    snap(snapshot: SnapshotLike, barrelInside: V3): void;
    /** The snapshot's places for each Gearling (called after every batch of lesson events). */
    follow(snapshot: SnapshotLike, barrelInside: V3): void;
    /** A hop event: the arc to its perch (and back again for a bump, a gap or no perch). */
    hop(id: string, perch: number | null, n: number, now: number, arrivesAt: number, backAt: number | null, outcome: string): void;
    /** A Gearling that hops down off its perch (the jolt) to the line or the fence. */
    hopDown(id: string, now: number, to: V3): void;
    /** A habit clip, played once and back to what it was doing. */
    habit(id: string, now: number, names: readonly string[]): void;
    /** The glint on its key (counted). */
    glint(id: string, on: boolean): void;
    /** One frame. child: the child's feet and heading; ground(x, z, fromY): the ground's height under a point. */
    update(now: number, dt: number, child: { pos: V3; yaw: number; speed: number }, ground: (x: number, z: number, fromY: number) => number | null): void;
    /** Where each Gearling's middle is now (taps and the camera). */
    middle(id: string): V3;
    /** Followers in the order they follow. */
    followers(): string[];
    /** Where a runaway is found from now on (Nugget, once the barrel tips over and it rolls out). */
    setFound(id: string, pos: V3, yaw: number): void;
}

export interface SnapshotLike {
    readonly gearlings: ReadonlyArray<{ id: string; where: Where; perch: number | null; group: string; glint: boolean }>;
    readonly line: readonly string[];
    readonly apart: readonly string[];
    readonly beside: readonly string[];
    readonly fence: readonly string[];
    readonly following: readonly string[];
}

const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist2 = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);
const smooth = (t: number): number => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const headingOf = (dx: number, dz: number): number => (Math.atan2(dx, dz) * 180) / Math.PI;
const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

/** The perch's top where a Gearling stands (the perch prop's pivot is the middle of its top). */
export function perchTop(p: number): V3 {
    const s = PERCHES[p - 1]!;
    return [s[0], s[1], s[2]];
}

export function makeGearlings(models: Readonly<Record<string, ContainerResource>>, ids: Readonly<Record<string, string>>, parent: Entity): Gearlings {
    const views = new Map<string, GearlingView>();
    const players = new Map<string, ClipPlayer>();
    const hops = new Map<string, Hop>();
    const habits = new Map<string, { name: string; until: number }>();
    const glints = new Map<string, Entity>();
    const followOrder: string[] = [];
    const found = new Map<string, { pos: V3; yaw: number }>(Object.entries(FOUND_AT).map(([k, v]) => [k, { pos: v.pos.slice() as V3, yaw: v.yaw }]));
    const nuggetOut = { on: false };
    const glintMat = new StandardMaterial();
    glintMat.diffuse = new Color(0, 0, 0);
    glintMat.emissive = new Color(1.0, 0.86, 0.45);
    glintMat.emissiveIntensity = 3;
    glintMat.useLighting = false;
    glintMat.blendType = 1; // BLEND_ADDITIVE
    glintMat.depthWrite = false;
    glintMat.update();

    for (const [id, model] of Object.entries(ids)) {
        const container = models[model];
        if (!container) throw new Error(`no model for ${id}`);
        const holder = new Entity(`aw-${id}`);
        const m = container.instantiateRenderEntity({ castShadows: true, receiveShadows: true });
        for (const c of m.find((n) => n.name.endsWith('.collision')) as Entity[]) c.enabled = false;
        holder.addChild(m);
        parent.addChild(holder);
        players.set(id, new ClipPlayer(m, tracksOf(container.animations)));
        const glint = new Entity(`${id}.glint`);
        glint.addComponent('render', { type: 'sphere', material: glintMat, castShadows: false, receiveShadows: false });
        glint.setLocalScale(0.05, 0.05, 0.05);
        glint.enabled = false;
        holder.addChild(glint);
        glints.set(id, glint);
        views.set(id, { id, entity: holder, pos: [0, 0, 0], yaw: 0, where: 'lost', target: null, clipName: null });
    }

    function targetFor(id: string, where: Where, perch: number | null, snap: SnapshotLike, barrelInside: V3): V3 | null {
        if (where === 'perch' && perch) return perchTop(perch);
        if (where === 'lost') {
            if (id === 'gearling.06' && !nuggetOut.on) return barrelInside;
            return found.get(id)?.pos ?? null;
        }
        if (where === 'line') { const i = snap.line.indexOf(id); return lineSpot(Math.max(0, i), snap.line.length); }
        if (where === 'beside') { const i = snap.beside.indexOf(id); return BESIDE[Math.max(0, i) % BESIDE.length]!; }
        if (where === 'apart') { const i = snap.apart.indexOf(id); return APART[Math.max(0, i) % APART.length]!; }
        if (where === 'fence') { const i = snap.fence.indexOf(id); return FENCE[Math.max(0, i) % FENCE.length]!; }
        return null; // following, or mid-hop
    }

    function apply(snapshot: SnapshotLike, barrelInside: V3, now: boolean): void {
        followOrder.length = 0;
        for (const f of snapshot.following) followOrder.push(f);
        for (const g of snapshot.gearlings) {
            const v = views.get(g.id);
            if (!v) continue;
            const wasHop = hops.has(g.id);
            v.where = g.where;
            if (g.where === 'hop' || wasHop) continue;
            v.target = targetFor(g.id, g.where, g.perch, snapshot, barrelInside);
            if (now && v.target) {
                v.pos = v.target.slice() as V3;
                v.yaw = g.where === 'lost' ? found.get(g.id)?.yaw ?? 0 : 0;
            }
            if (now && g.where === 'following') {
                v.pos = [0, 0, 0];
            }
            glints.get(g.id)!.enabled = g.glint;
        }
    }

    return {
        views,
        snap(snapshot, barrelInside) { hops.clear(); apply(snapshot, barrelInside, true); },
        follow(snapshot, barrelInside) { apply(snapshot, barrelInside, false); },
        hop(id, perch, n, now, arrivesAt, backAt, outcome) {
            const v = views.get(id);
            if (!v) return;
            const p = perch ?? n;
            let to: V3;
            if (p >= 1 && p <= 10) to = perchTop(p);
            else to = [perchTop(10)[0] + 0.55, 0.62, perchTop(10)[2]]; // past ten: there is no perch there
            const back = outcome === 'land' ? null : v.pos.slice() as V3;
            // a bump stops short of the perch it bumps into; a gap peeks from the perch above the gap
            if (outcome === 'bump') to = [to[0], to[1] + 0.22, to[2] + 0.12];
            hops.set(id, { from: v.pos.slice() as V3, to, start: now, arrive: Math.max(now + 0.4, arrivesAt), backAt: backAt ?? null, back, outcome, perch: p });
            v.where = 'hop';
        },
        hopDown(id, now, to) {
            const v = views.get(id);
            if (!v) return;
            hops.set(id, { from: v.pos.slice() as V3, to, start: now, arrive: now + 1.0, backAt: null, back: null, outcome: 'down', perch: null });
        },
        habit(id, now, names) {
            const pl = players.get(id);
            if (!pl) return;
            const name = names.find((n) => pl.has(n));
            if (!name) return;
            habits.set(id, { name, until: now + pl.length(name) });
        },
        glint(id, on) { const g = glints.get(id); if (g) g.enabled = on; },
        followers: () => followOrder.slice(),
        setFound(id, pos, yaw) {
            found.set(id, { pos: pos.slice() as V3, yaw });
            if (id === 'gearling.06') nuggetOut.on = true;
        },
        middle(id) {
            const v = views.get(id);
            return v ? [v.pos[0], v.pos[1] + 0.2, v.pos[2]] : [0, 0, 0];
        },
        update(now, dt, child, ground) {
            // followers: each follows the one in front, the first the child, a few steps back
            let lead: V3 = child.pos;
            let leadYaw = child.yaw;
            const childOnRoof = child.pos[1] > 2.4;
            for (const id of followOrder) {
                const v = views.get(id)!;
                if (hops.has(id)) { lead = v.pos; continue; }
                const back = 0.75;
                const want: V3 = [lead[0] - Math.sin((leadYaw * Math.PI) / 180) * back, lead[1], lead[2] - Math.cos((leadYaw * Math.PI) / 180) * back];
                const d = dist2(v.pos, want);
                // a follower up on the roof while the child is down: it hops down the way the child went
                if (v.pos[1] > 2.4 && !childOnRoof) {
                    const edge: V3 = [-20.95, 3.611, -2.6];
                    if (dist2(v.pos, edge) > 0.15) {
                        const s = Math.min(1.6 * dt, dist2(v.pos, edge));
                        const k = s / Math.max(1e-6, dist2(v.pos, edge));
                        v.yaw = headingOf(edge[0] - v.pos[0], edge[2] - v.pos[2]);
                        v.pos = [v.pos[0] + (edge[0] - v.pos[0]) * k, v.pos[1], v.pos[2] + (edge[2] - v.pos[2]) * k];
                    } else {
                        hops.set(id, { from: v.pos.slice() as V3, to: [-20.2, 0.03, -2.0], start: now, arrive: now + 1.1, backAt: null, back: null, outcome: 'down', perch: null });
                    }
                    lead = v.pos;
                    continue;
                }
                // speed: a walk when close, faster the further it has fallen behind (never a jump)
                const speed = d < 0.25 ? 0 : Math.min(5.2, Math.max(0.9, child.speed * 1.05, (d - 0.25) * 2.2));
                if (speed > 0) {
                    const step = Math.min(speed * dt, d);
                    const k = step / Math.max(1e-6, d);
                    v.pos = [v.pos[0] + (want[0] - v.pos[0]) * k, v.pos[1], v.pos[2] + (want[2] - v.pos[2]) * k];
                    const h = headingOf(want[0] - v.pos[0], want[2] - v.pos[2]);
                    v.yaw = v.yaw + wrap(h - v.yaw) * Math.min(1, dt * 8);
                }
                const gy = ground(v.pos[0], v.pos[2], v.pos[1] + 0.6);
                if (gy !== null) v.pos[1] = v.pos[1] + (gy - v.pos[1]) * Math.min(1, dt * 14);
                v.clipName = speed > 2.2 ? 'run' : speed > 0 ? 'move' : 'perch';
                lead = v.pos;
                leadYaw = v.yaw;
            }
            for (const v of views.values()) {
                const pl = players.get(v.id)!;
                const hop = hops.get(v.id);
                if (hop) {
                    // an arc from where it was to where it's going, landing at the lesson's time
                    let p: V3;
                    if (now <= hop.arrive || !hop.back) {
                        const t = smooth((now - hop.start) / Math.max(0.05, hop.arrive - hop.start));
                        p = lerp(hop.from, hop.to, t);
                        const apex = Math.max(0.35, Math.abs(hop.to[1] - hop.from[1]) * 0.5 + 0.35);
                        p[1] += Math.sin(Math.PI * t) * apex;
                        v.yaw = v.yaw + wrap(headingOf(hop.to[0] - hop.from[0], hop.to[2] - hop.from[2]) - v.yaw) * 0.2;
                        if (now >= hop.arrive && !hop.back) {
                            hops.delete(v.id);
                            v.pos = hop.to.slice() as V3;
                            if (hop.outcome === 'land') v.yaw = 0;
                            v.clipName = 'perch';
                        } else v.pos = p;
                        v.clipName = now < hop.arrive ? 'drop' : v.clipName;
                    } else {
                        // tumbling back to where it came from
                        const end = hop.backAt ?? hop.arrive + 1;
                        const t = smooth((now - hop.arrive) / Math.max(0.05, end - hop.arrive));
                        p = lerp(hop.to, hop.back, t);
                        p[1] += Math.sin(Math.PI * t) * 0.3;
                        v.pos = p;
                        v.clipName = 'drop';
                        if (now >= end) { hops.delete(v.id); v.pos = hop.back.slice() as V3; v.clipName = 'perch'; }
                    }
                } else if (v.where !== 'following' && v.target) {
                    // walk to the place its state wants it at
                    const d = dist2(v.pos, v.target);
                    const dy = Math.abs(v.pos[1] - v.target[1]);
                    if (d > 0.03 || dy > 0.03) {
                        if (dy > 0.25 && d < 1.2) {
                            // up or down a step it can't walk: hop
                            hops.set(v.id, { from: v.pos.slice() as V3, to: v.target.slice() as V3, start: now, arrive: now + 0.9, backAt: null, back: null, outcome: 'down', perch: null });
                        } else {
                            const s = Math.min(Math.max(0.9, d * 1.2) * dt, d);
                            const k = s / Math.max(1e-6, d);
                            v.pos = [v.pos[0] + (v.target[0] - v.pos[0]) * k, v.pos[1], v.pos[2] + (v.target[2] - v.pos[2]) * k];
                            v.yaw = v.yaw + wrap(headingOf(v.target[0] - v.pos[0], v.target[2] - v.pos[2]) - v.yaw) * Math.min(1, dt * 8);
                            if (v.where !== 'perch' && v.where !== 'fence') {
                                const gy = ground(v.pos[0], v.pos[2], v.pos[1] + 0.6);
                                if (gy !== null) v.pos[1] = gy;
                            }
                            v.clipName = d > 1.5 ? 'run' : 'move';
                        }
                    } else {
                        v.pos = v.target.slice() as V3;
                        // facing: on a perch or in the line, toward the child's side of the roost (+Z); lost ones keep theirs
                        if (v.where === 'perch' || v.where === 'line' || v.where === 'fence') v.yaw = v.yaw + wrap(0 - v.yaw) * Math.min(1, dt * 6);
                        v.clipName = 'perch';
                    }
                }
                const habit = habits.get(v.id);
                let clip = v.clipName ?? 'perch';
                if (habit) {
                    if (now < habit.until && (clip === 'perch')) clip = habit.name;
                    else if (now >= habit.until) habits.delete(v.id);
                }
                if (!pl.has(clip)) clip = pl.has('perch') ? 'perch' : 'move';
                const loop = clip === 'move' || clip === 'run';
                pl.play(clip, now, { fade: 0.2, loop, speed: 1 });
                pl.update(now);
                v.entity.setPosition(v.pos[0], v.pos[1], v.pos[2]);
                v.entity.setEulerAngles(0, v.yaw, 0);
                const glint = glints.get(v.id)!;
                if (glint.enabled) glint.setLocalPosition(0, 0.36 + Math.sin(now * 6) * 0.01, 0);
            }
        }
    };
}
