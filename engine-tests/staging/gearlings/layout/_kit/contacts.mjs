// All three first-visit layouts use this solver. It takes the measurements exported by
// boy.mjs. The same point drives the illustrated hand, the table and the plan.
import { Vec3, Quat } from 'playcanvas';

// boy.mjs, DressedBoy.setPose('crouch-reach'): shoulder travel with planted boots.
export const MAX_CROUCH_DROP = .32;

const vec = p => new Vec3(...p);
const xyz = p => [p.x, p.y, p.z];
const faces = { north: [0,0,-1], south: [0,0,1], east: [1,0,0], west: [-1,0,0],
    top: [0,1,0], bottom: [0,-1,0], center: [0,0,0] };
const rotation = p => new Quat().setFromEulerAngles(...(p.rot ?? [p.pitch || 0, p.yaw || 0, p.roll || 0]));

export function geometry(piece) {
    const base = piece.slug || piece.kind === 'folded_block';
    const size = piece.folded || piece.kind === 'folded_block' ? [.2,.2,.2] : piece.size;
    const center = piece.pos.slice();
    if (base && size) {
        const offset = xyz(rotation(piece).transformVector(new Vec3(0,size[1]/2,0)));
        for (let i=0; i<3; i++) center[i] += offset[i];
    }
    return { center, size };
}

// World extent of an oriented box. A target may instead supply an explicit
// screen pick size in world axes. Neither size affects the physical contact.
export function extent(piece, size) {
    const q = rotation(piece);
    const axes = [Vec3.RIGHT,Vec3.UP,Vec3.BACK].map((axis,i)=>xyz(q.transformVector(axis).mulScalar(size[i])));
    return size.map((_,i)=>axes.reduce((s,a)=>s+Math.abs(a[i]),0));
}

function contact(piece, t) {
    const {center, size} = geometry(piece);
    if (!size || !size.every(n => n > 0)) throw Error('Missing physical dimensions for ' + t.id);
    const face = t.face ?? 'center';
    if (!Object.hasOwn(faces, face)) throw Error('Unknown face ' + face);
    const q = rotation(piece);
    let dir = vec(faces[face]);
    if (!t.local && face !== 'center') {
        // Resolve the named world-facing surface to the corresponding real face,
        // even for a tilted slate or a handle rotated onto its side.
        const d = xyz(q.clone().invert().transformVector(dir));
        const axis = d.map(Math.abs).indexOf(Math.max(...d.map(Math.abs)));
        dir = vec(d.map((v,i) => i === axis ? Math.sign(v) : 0));
    }
    if (t.liftFraction !== undefined) {
        if (dir.y || !(t.liftFraction >= 0 && t.liftFraction <= 1)) throw Error('Bad face fraction ' + t.id);
        dir.y = 2 * t.liftFraction - 1;
    }
    if (piece.kind === 'cone') {
        dir.x *= (1 - dir.y) * .5;
        dir.z *= (1 - dir.y) * .5;
    }
    return xyz(q.transformVector(dir.mul(vec(size)).mulScalar(.5)).add(vec(center)));
}

export function shoulderAt(stand, side, kit) {
    const { pos, yaw = 0, drop = 0 } = stand;
    const angle = yaw * Math.PI / 180;
    const x = (side === 'R' ? -1 : 1) * kit.shoulderHalfSpan;
    return [pos[0] + x*Math.cos(angle), pos[1] + kit.shoulderHeightFromGround - Math.min(drop, MAX_CROUCH_DROP), pos[2] - x*Math.sin(angle)];
}

export function measure(ask, kit) {
    const parts = [...(ask.props || []), ...(ask.gearlings || []), ...(ask.extras || [])];
    const targets = new Set(), reaches = [];
    for (const t of ask.targets) {
        if (targets.has(t.id)) throw Error('Duplicate target ' + t.id);
        targets.add(t.id);
        const matches = parts.filter(p => p.id === t.id);
        if (matches.length !== 1 || t.touchPoint || t.pos || t.bounds)
            throw Error(ask.id + ' needs a unique named piece for ' + t.id + ' with no surrogate coordinates');
        if (t.reach === false) continue;
        const point = contact(matches[0], t);
        const {pos, yaw = 0, drop = 0, side} = t.stand ?? {};
        const kind = t.reachKind;
        if (!pos || !['R','L'].includes(side) || !['grip','tap'].includes(kind) ||
            ![...point,...pos,yaw,drop].every(Number.isFinite) || drop < 0 || drop >= kit.shoulderHeightFromGround)
            throw Error(ask.id + ' needs a stand, hand and action for ' + t.id);
        // Return the same achievable pose that we measure and draw.
        const stand = {pos, yaw, drop:Math.min(drop,MAX_CROUCH_DROP)};
        const shoulder = shoulderAt(stand, side, kit);
        const d = vec(point).distance(vec(shoulder));
        const easy = kind === 'grip' ? kit.easyGrip : kit.easyTap;
        const limit = kind === 'grip' ? kit.leanGrip : kit.leanTap;
        const pass = d <= limit;
        reaches.push({
            id: t.id, label: t.label || t.id, owner:'boy', kind, side, stand, shoulder, point,
            face: t.face ?? 'center', local: !!t.local, liftFraction: t.liftFraction,
            dist3d: +d.toFixed(6), distHoriz: +Math.hypot(point[0]-shoulder[0],point[2]-shoulder[2]).toFixed(6),
            easy, limit, pass, status: !pass ? 'FAIL' : d <= easy ? 'fits (arm)' : 'fits (lean)',
        });
    }
    const active = reaches.find(r => r.id === ask.active);
    if (ask.active && !active) throw Error('No contact defined for ' + ask.active);
    return {reaches, active};
}
