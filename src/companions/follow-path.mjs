// Local navigation for a follower on static ground. The formation describes a
// preference, not a promise that the slot is on the same side of a wall.
import { NavGrid } from '../../engine-tests/movement/src/nav.mjs';
import { add, DEG, distanceH, lerp3, mul, sub, unitH } from './math.mjs';
import { sphereClear } from './world.mjs';

export function followState(previous, gap, settings) {
    const { arriveRadius, queueGap, catchupDistance, arriveSlowRadius } = settings;
    if (gap <= arriveRadius || (previous === 'wait' && gap < arriveRadius + queueGap)) return 'wait';
    if (gap > catchupDistance || (previous === 'catchup' && gap > catchupDistance - arriveSlowRadius)) return 'catchup';
    return 'follow';
}

// Probe the ground under the wheels and sweep the body above each riser.
// Sampling the whole leg also catches gaps with solid ground on both banks.
export function terrainStep(world, from, to, s, downhill = false) {
    const ground = world.groundAt(to[0], to[2], from[1]);
    if (!ground || ground.y - from[1] > s.maxStep + 1e-4 || from[1] - ground.y > s.maxDrop + 1e-4) return null;
    // A diagonal move can look gentle along the centreline while a wheel
    // goes over a bank. Estimate the fall across one wheelbase on the local
    // ground plane. Ignore motion along the contour within the wheel skin.
    if (downhill && ground.y < from[1] && ground.normal[1] < Math.cos(s.maxSlopeDeg * DEG)
        && world.world?.bodies?.[ground.id]?.tag !== 'stairs') {
        const [nx, ny, nz] = ground.normal;
        const steep = Math.hypot(nx, nz) * s.wheelBase > ny * s.maxDrop;
        const descending = (from[1] - ground.y) * s.wheelRadius > distanceH(from, to) * s.collisionSkin;
        if (steep && descending) return null;
    }
    // A coarse detour can aim across the raised side of a ramp even
    // when the child is already below it. Prefer staying on his level.
    if (downhill && ground.y - from[1] > s.wheelRadius
        && world.world?.bodies?.[ground.id]?.tag === 'stairs'
        && world.groundAt(from[0], from[2], from[1])?.id !== ground.id) return null;
    const point = [to[0], ground.y, to[2]];
    const h = s.capsuleHeight, r = s.capsuleRadius;
    const lift = [0, h / 2 + s.maxStep + s.collisionSkin, 0];
    if (world.sweepCapsule(add(from, lift), add(point, lift), r, h).hit) return null;
    // The high sweep can straddle a low porch edge. Keep the wheels
    // clear of walls and furniture, leaving ground and stair risers alone.
    const axle = [0, s.wheelRadius + s.collisionSkin, 0];
    const low = world.sweepSphere(add(from, axle), add(point, axle), s.wheelRadius);
    if (low.hit && isObstacle(world, low.id)) return null;
    return point;
}

function isObstacle(world, id) {
    const body = world.world?.bodies?.[id];
    // The two paving slabs are authored as walkable in built-pieces.json.
    // The generic structure loader gives them the default wall tag.
    const part = body?.info?.part;
    if (part === 'bakery.yard' || part === 'bakery.yard_gate') return false;
    return body?.tag === 'wall' || body?.tag === 'fixture';
}

export function clearLeg(world, from, to, s) {
    const n = Math.ceil(distanceH(from, to) / 0.18);
    let p = from;
    for (let i = 1; i <= n; i++) {
        p = terrainStep(world, p, lerp3(from, to, i / n), s);
        if (!p) return false;
    }
    return true;
}

// Use the movement kit's A* and corner pulling, sampling the follower's
// footprint. The child's grid tests standing room for a tall walking body
// and can span ledges. Each follower still checks every step before driving.
class FollowGrid extends NavGrid {
    constructor(world, from, to, s, clearance = s.arriveRadius) {
        const margin = 3;
        const bounds = {
            minX: Math.min(from[0], to[0]) - margin, maxX: Math.max(from[0], to[0]) + margin,
            minZ: Math.min(from[2], to[2]) - margin, maxZ: Math.max(from[2], to[2]) + margin,
        };
        super(world, { bounds, cell: 0.2, radius: s.capsuleRadius, height: s.capsuleHeight,
            stepUp: s.maxStep, maxSlope: s.maxSlopeDeg, mantle: [Infinity, Infinity], drop: s.maxDrop });
        this.settings = s;
        this.clearance = clearance;
        // Rounding can put the centre of the first cell on a porch edge.
        // Start at the actual footing without opening that cell to traffic.
        const [i, j] = this.cellOf(from[0], from[2]);
        if (!this.sample(i, j, from[1])) {
            this.cache.set(this.key(i, j, from[1]), { y: from[1], ok: false });
        }
    }

    straight(a, b) {
        return super.straight(a, b) &&
            clearLeg(this.w, [a.x, a.y, a.z], [b.x, b.y, b.z], this.settings);
    }

    key(i, j, refY) {
        return (Math.round(refY / this.stepUp) * this.nz + j) * this.nx + i;
    }

    sample(i, j, refY) {
        const key = this.key(i, j, refY);
        if (this.cache.has(key)) return this.cache.get(key);
        const x = this.cx(i), z = this.cz(j);
        const ground = this.w.groundAt(x, z, refY);
        let cell = null;
        if (ground && !isObstacle(this.w, ground.id) && ground.normal[1] >= Math.cos(this.maxSlope * DEG)) {
            // With a second row, probe the full turning clearance from
            // ground level and leave at least 28 cm for the smaller bodies.
            const packed = this.settings.gaps.length > 5;
            const reach = this.radius + this.clearance;
            const radius = packed ? Math.max(0.28, reach) : reach;
            const middle = [x, ground.y + (packed ? radius : this.height / 2) + this.settings.groundQueryClearance, z];
            cell = { y: ground.y, ok: sphereClear(this.w, middle, radius) };
        }
        this.cache.set(key, cell);
        return cell;
    }
}

const xyz = ([x, y, z]) => ({ x, y, z });

function detour(world, from, to, s, requireComplete = false) {
    const search = clearance => new FollowGrid(world, from, to, s, clearance)
        .findPath(xyz(from), xyz(to), { maxOpen: s.gaps.length > 5 ? 1000 : 450 });
    let path = search(s.arriveRadius);
    // A lone body can fit between stalls even if there is no extra room
    // to park there. Keep the full swept body and collision skin.
    if (!path?.reachedGoal && s.gaps.length === 1 && Math.abs(from[1] - to[1]) <= s.maxStep) {
        const narrow = search(s.collisionSkin);
        if (narrow?.reachedGoal) path = narrow;
    }
    if (requireComplete && !path?.reachedGoal) return [];
    const corners = path?.corners.map(p => [p.x, p.y, p.z]) ?? [];
    if (!path?.reachedGoal && corners.length) {
        // Stop short of the barrier, facing across it. Never steer into the
        // blocked last few centimetres on every successive planning pass.
        const end = corners.pop(), previous = corners.at(-1) ?? from;
        const back = Math.min(distanceH(previous, end), s.trailLookAhead);
        if (distanceH(previous, end) > back + s.arriveRadius)
            corners.push(add(end, mul(unitH(sub(previous, end)), back)));
    }
    return corners;
}

export function terrainWaypoint(world, agent, trail, child, goal, now) {
    const s = agent.body;
    const pos = agent.pos;
    let plan = agent.plan;
    if (agent.pathBlocked && !agent.blockedSince) agent.blockedSince = now;
    if (!agent.pathBlocked) agent.blockedSince = null;
    if (child.onStairs && !plan?.wait && !plan?.corners.length && (!agent.blockedSince || now - agent.blockedSince < s.reactionMinS)) {
        agent.plan = { direct: true, corners: [], anchor: child.pos, until: now };
        return goal;
    }
    if (plan) {
        while (plan.corners.length && distanceH(pos, plan.corners[0]) <= s.arriveRadius) plan.corners.shift();
        if (distanceH(plan.anchor, child.pos) < s.arriveSlowRadius) {
            if (plan.wait && plan.rest === agent.restGoal) return pos;
            if (plan.rest === agent.restGoal && plan.corners.length && !agent.pathBlocked) return plan.corners[0];
            if (plan.direct && !agent.pathBlocked && now < plan.until) return goal;
            if (agent.pathBlocked && now < plan.retryAt) {
                plan.wait = true;
                return pos;
            }
        }
    }
    const atLedge = plan?.ledge;
    plan = agent.plan = { anchor: child.pos, corners: [], until: now + s.reactionMinS, rest: agent.restGoal };
    // The closest reachable grid cell can shift along the lip on each
    // retry. Leave a safe waiting spot only when the route connects.
    if (atLedge && !detour(world, pos, child.pos, s, true).length) {
        plan.wait = plan.ledge = true;
        return pos;
    }
    const leg = lerp3(pos, goal, Math.min(1, 1 / Math.max(0.01, distanceH(pos, goal))));
    if (!agent.pathBlocked && (child.onStairs || clearLeg(world, pos, leg, s))) {
        plan.direct = true;
        return goal;
    }
    const points = trail.points;
    // Two rows aiming for the same trail sample can jam at a corner.
    // Search farther around it toward the child's known footing, then
    // resume the assigned slot as soon as the direct leg opens.
    const packed = s.gaps.length > 5 && !child.onStairs;
    let destination = packed ? child.pos : goal;
    let last = null;
    for (let i = points.length - 1; !packed && !agent.restGoal && i >= 0; i--) {
        const p = points[i];
        if (p.t > child.t || distanceH(p.pos, child.pos) < s.childClearance + s.queueGap) continue;
        if (child.t - p.t > 6) break;
        if (last && distanceH(last, p.pos) < s.trailLookAhead) continue;
        const g = world.groundAt(p.pos[0], p.pos[2], p.pos[1]);
        if (!g || Math.abs(g.y - p.pos[1]) > s.maxStep) continue;
        if (!last) destination = p.pos;
        last = p.pos;
        if (distanceH(pos, p.pos) < s.trailLookAhead) break;
        if (distanceH(p.pos, child.pos) >= distanceH(pos, child.pos) + s.trailLookAhead) break;
        if (clearLeg(world, pos, p.pos, s)) {
            plan.corners = [p.pos];
            return p.pos;
        }
    }
    plan.corners = detour(world, pos, destination, s);
    plan.retryAt = now + 0.35;
    plan.wait = !plan.corners.length;
    return plan.corners[0] ?? pos;
}
