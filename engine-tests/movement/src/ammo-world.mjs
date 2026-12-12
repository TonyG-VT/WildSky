// ammo-world.mjs: the physics adapter. Collision queries only (no simulated bodies), on PlayCanvas's own
// ammo.js build. Runs the same in Node and in the browser: give it the Ammo module.
//
// What the controller asks of it, and nothing else:
//   sweepCapsule(from, to, r, h, mask)  -> the first hit of a capsule moved from one centre to another
//   sweepSphere(from, to, r, mask)      -> the same for a sphere (the camera)
//   ray(from, to, mask)                 -> the first hit along a line
//   contacts(centre, r, h, mask)        -> every contact of a capsule standing there, with its depth
//   setPose(id, pos, rot)               -> move a kinematic collider (the ferry, the barrel)
// Positions are [x, y, z] arrays, rotations [x, y, z, w] quaternions; +Y is up. A capsule's `h` is its whole
// height (caps included) and its centre is its middle.
//
// Collision groups (bit masks): what each collider is, so a query can leave things out.
// THIN: poles and rails the child bumps into but the camera passes (a jump in to miss a mast reads as a jolt,
// and a pole that sweeps across the picture for a moment hides almost nothing)
export const G = { STATIC: 1, FERRY: 2, BARREL: 4, TRELLIS: 8, DOCK: 16, CAMERA_ONLY: 32, THIN: 64, WALK_ONLY: 128 };
export const ALL = 0xffff;

const CF_STATIC = 1, CF_KINEMATIC = 2, CF_NO_RESPONSE = 4;
const DISABLE_DEACTIVATION = 4;

export class AmmoWorld {
    constructor(Ammo) {
        this.A = Ammo;
        const A = Ammo;
        this.config = new A.btDefaultCollisionConfiguration();
        this.dispatcher = new A.btCollisionDispatcher(this.config);
        this.broadphase = new A.btDbvtBroadphase();
        this.solver = new A.btSequentialImpulseConstraintSolver();
        this.world = new A.btDiscreteDynamicsWorld(this.dispatcher, this.broadphase, this.solver, this.config);
        this.world.setGravity(new A.btVector3(0, -9.81, 0));
        this.v0 = new A.btVector3(0, 0, 0);
        this.v1 = new A.btVector3(0, 0, 0);
        this.q0 = new A.btQuaternion(0, 0, 0, 1);
        this.t0 = new A.btTransform();
        this.t1 = new A.btTransform();
        // Bullet's query callbacks retain their last hit. Each world owns its scratch
        // objects, and every new query resets both the hit pointer and fraction.
        this.sweepHit = new A.ClosestConvexResultCallback(this.v0, this.v1);
        this.rayHit = new A.ClosestRayResultCallback(this.v0, this.v1);
        this.rayHit.set_m_flags(8); // GJK raycast keeps box edges accurate to a millimetre.
        this.sweepHit.set_m_collisionFilterGroup(ALL);
        this.rayHit.set_m_collisionFilterGroup(ALL);
        this.bodies = [];          // index = user index; { obj, shape, group, tag, kinematic, info }
        this.capsules = new Map(); // `${r}|${h}` -> btCapsuleShape
        this.spheres = new Map();
        this.probe = new Map();    // contact-test objects by capsule size
        this.queries = 0;
        this.contactHit = this.createContactCallback();
    }

    // ---- shapes ----
    // Bullet rounds a box's edges by its margin (0.04 m by default), which made a 0.32 m step's rim read 0.306 m:
    // a 4 mm margin keeps rims and corners true to a few millimetres
    box(half) { const s = new this.A.btBoxShape(new this.A.btVector3(half[0], half[1], half[2])); s.setMargin(0.004); return s; }
    cylinder(r, h) { const s = new this.A.btCylinderShape(new this.A.btVector3(r, h / 2, r)); s.setMargin(0.004); return s; }
    plane(normal, d) { return new this.A.btStaticPlaneShape(new this.A.btVector3(normal[0], normal[1], normal[2]), d); }
    hull(points, margin = 0.002) {
        const s = new this.A.btConvexHullShape();
        const v = this.v0;
        for (let i = 0; i < points.length; i++) {
            v.setValue(points[i][0], points[i][1], points[i][2]);
            s.addPoint(v, i === points.length - 1);
        }
        s.setMargin(margin);
        return s;
    }
    compound(children) {
        const c = new this.A.btCompoundShape();
        for (const ch of children) {
            this.setTr(this.t0, ch.pos ?? [0, 0, 0], ch.rot ?? [0, 0, 0, 1]);
            c.addChildShape(this.t0, ch.shape);
        }
        return c;
    }
    capsuleShape(r, h) {
        const k = `${r}|${h}`;
        let s = this.capsules.get(k);
        if (!s) { s = new this.A.btCapsuleShape(r, h - 2 * r); this.capsules.set(k, s); }
        return s;
    }
    sphereShape(r) {
        let s = this.spheres.get(r);
        if (!s) { s = new this.A.btSphereShape(r); this.spheres.set(r, s); }
        return s;
    }

    setTr(tr, pos, rot) {
        tr.setIdentity();
        this.v0.setValue(pos[0], pos[1], pos[2]);
        tr.setOrigin(this.v0);
        this.q0.setValue(rot[0], rot[1], rot[2], rot[3]);
        tr.setRotation(this.q0);
        return tr;
    }

    /** This ammo build has no btCollisionObject constructor: every collider is a btRigidBody of mass 0. */
    makeBody(shape, pos, rot) {
        const A = this.A;
        const ms = new A.btDefaultMotionState(this.setTr(this.t0, pos, rot));
        const info = new A.btRigidBodyConstructionInfo(0, ms, shape, new A.btVector3(0, 0, 0));
        const body = new A.btRigidBody(info);
        A.destroy(info);
        body.setWorldTransform(this.setTr(this.t0, pos, rot));
        return body;
    }

    /** Adds a collider. kinematic: it can be moved with setPose. Returns its id. */
    add(shape, { pos = [0, 0, 0], rot = [0, 0, 0, 1], group = G.STATIC, tag = 'static', kinematic = false, info = {} } = {}) {
        const obj = this.makeBody(shape, pos, rot);
        obj.setCollisionFlags(kinematic ? CF_KINEMATIC : CF_STATIC);
        if (kinematic) obj.setActivationState(DISABLE_DEACTIVATION);
        const id = this.bodies.length;
        obj.setUserIndex(id);
        this.world.addRigidBody(obj, group, ALL);
        this.bodies.push({ obj, shape, group, tag, kinematic, info, pos: pos.slice(), rot: rot.slice() });
        return id;
    }

    setPose(id, pos, rot) {
        const b = this.bodies[id];
        b.obj.setWorldTransform(this.setTr(this.t0, pos, rot));
        this.world.updateSingleAabb(b.obj);
        b.pos[0] = pos[0]; b.pos[1] = pos[1]; b.pos[2] = pos[2];
        b.rot[0] = rot[0]; b.rot[1] = rot[1]; b.rot[2] = rot[2]; b.rot[3] = rot[3];
    }

    /** Turns a collider on or off for every query (a gate that opens, a barrel while it's pushed). */
    setEnabled(id, on) {
        const b = this.bodies[id];
        if (on === !b.off) return;
        b.off = !on;
        // a collider that is off answers no query: leave it in the world but give it no group
        this.world.removeRigidBody(b.obj);
        this.world.addRigidBody(b.obj, on ? b.group : 0, on ? ALL : 0);
    }

    tagOf(id) { return id >= 0 ? this.bodies[id].tag : null; }
    infoOf(id) { return id >= 0 ? this.bodies[id].info : null; }
    groupOf(id) { return id >= 0 ? this.bodies[id].group : 0; }

    // ---- queries ----
    _sweep(shape, from, to, mask) {
        this.queries++;
        const dx = to[0] - from[0], dy = to[1] - from[1], dz = to[2] - from[2];
        if (dx * dx + dy * dy + dz * dz < 1e-14) return { hit: false, fraction: 1 };
        this.setTr(this.t0, from, [0, 0, 0, 1]);
        this.setTr(this.t1, to, [0, 0, 0, 1]);
        const cb = this.sweepHit;
        cb.set_m_convexFromWorld(this.t0.getOrigin());
        cb.set_m_convexToWorld(this.t1.getOrigin());
        cb.set_m_closestHitFraction(1);
        cb.set_m_hitCollisionObject(null);
        cb.set_m_collisionFilterMask(mask);
        this.world.convexSweepTest(shape, this.t0, this.t1, cb, 0);
        let out = { hit: false, fraction: 1 };
        if (cb.hasHit()) {
            const n = cb.get_m_hitNormalWorld(), p = cb.get_m_hitPointWorld();
            const obj = cb.get_m_hitCollisionObject();
            out = { hit: true, fraction: cb.get_m_closestHitFraction(), normal: [n.x(), n.y(), n.z()], point: [p.x(), p.y(), p.z()], id: obj ? obj.getUserIndex() : -1 };
            const l = Math.hypot(out.normal[0], out.normal[1], out.normal[2]) || 1;
            out.normal = [out.normal[0] / l, out.normal[1] / l, out.normal[2] / l];
        }
        return out;
    }
    sweepCapsule(from, to, r, h, mask = ALL) { return this._sweep(this.capsuleShape(r, h), from, to, mask); }
    sweepSphere(from, to, r, mask = ALL) { return this._sweep(this.sphereShape(r), from, to, mask); }
    sweepShape(shape, from, to, mask = ALL) { return this._sweep(shape, from, to, mask); }

    ray(from, to, mask = ALL) {
        this.queries++;
        const a = this.v0, b = this.v1, cb = this.rayHit;
        a.setValue(from[0], from[1], from[2]);
        b.setValue(to[0], to[1], to[2]);
        cb.set_m_rayFromWorld(a);
        cb.set_m_rayToWorld(b);
        cb.set_m_closestHitFraction(1);
        cb.set_m_collisionObject(null);
        cb.set_m_collisionFilterMask(mask);
        this.world.rayTest(a, b, cb);
        let out = { hit: false, fraction: 1 };
        if (cb.hasHit()) {
            const n = cb.get_m_hitNormalWorld(), p = cb.get_m_hitPointWorld();
            const obj = cb.get_m_collisionObject();
            out = { hit: true, fraction: cb.get_m_closestHitFraction(), normal: [n.x(), n.y(), n.z()], point: [p.x(), p.y(), p.z()], id: obj ? obj.getUserIndex() : -1 };
        }
        return out;
    }

    // contactTest invokes this synchronously. The active probe supplies its mask and output array.
    createContactCallback() {
        const A = this.A;
        const callback = new A.ConcreteContactResultCallback();
        callback.addSingleResult = (cpPtr, w0Ptr, p0, i0, w1Ptr, p1, i1) => {
            const cp = A.wrapPointer(cpPtr, A.btManifoldPoint);
            const w0 = A.wrapPointer(w0Ptr, A.btCollisionObjectWrapper);
            const w1 = A.wrapPointer(w1Ptr, A.btCollisionObjectWrapper);
            const o0 = w0.getCollisionObject(), o1 = w1.getCollisionObject();
            const mine0 = A.getPointer(o0) === this.contactProbe;
            const other = mine0 ? o1 : o0;
            const id = other.getUserIndex();
            const b = this.bodies[id];
            if (!b || b.off || !(b.group & this.contactMask)) return 0;
            const d = cp.getDistance();
            const n = cp.get_m_normalWorldOnB();
            const p = cp.get_m_positionWorldOnB();
            // normalWorldOnB points from B toward A; we want it pointing toward us
            let nx = n.x(), ny = n.y(), nz = n.z();
            if (!mine0) { nx = -nx; ny = -ny; nz = -nz; }
            this.contactResults.push({ id, depth: -d, normal: [nx, ny, nz], point: [p.x(), p.y(), p.z()] });
            return 0;
        };
        return callback;
    }

    /** Every contact of a shape placed at pos: [{ id, depth (> 0 inside), normal (out of the other thing, toward us), point }]. */
    contactsOf(shape, pos, mask = ALL, key = null) {
        const A = this.A;
        this.queries++;
        let probe = key !== null ? this.probe.get(key) : null;
        if (!probe) {
            probe = this.makeBody(shape, pos, [0, 0, 0, 1]);
            probe.setCollisionFlags(CF_KINEMATIC | CF_NO_RESPONSE);
            if (key !== null) this.probe.set(key, probe);
        }
        probe.setWorldTransform(this.setTr(this.t0, pos, [0, 0, 0, 1]));
        const found = [];
        this.contactProbe = A.getPointer(probe);
        this.contactMask = mask;
        this.contactResults = found;
        // the callback's own filter is the default (group 1, every mask): colliders that are off have mask 0 and
        // are skipped by it; the group mask is applied above, in JavaScript
        this.world.contactTest(probe, this.contactHit);
        this.contactResults = null;
        if (key === null) A.destroy(probe);
        return found;
    }
    contacts(centre, r, h, mask = ALL) {
        return this.contactsOf(this.capsuleShape(r, h), centre, mask, `cap|${r}|${h}`);
    }
    /** The deepest any capsule placed here goes into anything (0 when it's clear). */
    depth(centre, r, h, mask = ALL) {
        let worst = 0;
        for (const c of this.contacts(centre, r, h, mask)) worst = Math.max(worst, c.depth);
        return worst;
    }
}

// ---- reading the colliders out of a plain glTF binary (.glb) ----
// The studio's pieces carry their colliders as closed convex meshes in nodes whose names end in '.collision'
// (drop-in spec, rule 31). This reads them with no engine: every such node's points, in the file's own root frame.
export function readGlb(buffer) {
    const dv = new DataView(buffer.buffer ?? buffer, buffer.byteOffset ?? 0, buffer.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a glb');
    const jsonLen = dv.getUint32(12, true);
    const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen)));
    let off = 20 + jsonLen;
    const binLen = dv.getUint32(off, true);
    const bin = new DataView(dv.buffer, dv.byteOffset + off + 8, binLen);
    return { json, bin };
}

function accessorPoints(glb, index) {
    const { json, bin } = glb;
    const acc = json.accessors[index];
    const view = json.bufferViews[acc.bufferView];
    if (acc.componentType !== 5126 || acc.type !== 'VEC3') throw new Error('positions must be float VEC3');
    const stride = view.byteStride || 12;
    const base = (view.byteOffset || 0) + (acc.byteOffset || 0);
    const pts = [];
    for (let i = 0; i < acc.count; i++) {
        const o = base + i * stride;
        pts.push([bin.getFloat32(o, true), bin.getFloat32(o + 4, true), bin.getFloat32(o + 8, true)]);
    }
    return pts;
}

function nodeMatrix(node) {
    if (node.matrix) return node.matrix.slice();
    const t = node.translation ?? [0, 0, 0], q = node.rotation ?? [0, 0, 0, 1], s = node.scale ?? [1, 1, 1];
    const [x, y, z, w] = q;
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    return [
        (1 - 2 * (yy + zz)) * s[0], 2 * (xy + wz) * s[0], 2 * (xz - wy) * s[0], 0,
        2 * (xy - wz) * s[1], (1 - 2 * (xx + zz)) * s[1], 2 * (yz + wx) * s[1], 0,
        2 * (xz + wy) * s[2], 2 * (yz - wx) * s[2], (1 - 2 * (xx + yy)) * s[2], 0,
        t[0], t[1], t[2], 1,
    ];
}
function mulMat(a, b) {
    const o = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
        let s = 0;
        for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
        o[c * 4 + r] = s;
    }
    return o;
}
function apply(m, p) {
    return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

/** Every node of the file with its world matrix (the scene's root frame). */
export function glbNodes(glb) {
    const { json } = glb;
    const out = [];
    const walk = (i, parent) => {
        const n = json.nodes[i];
        const m = mulMat(parent, nodeMatrix(n));
        out.push({ index: i, name: n.name ?? '', node: n, matrix: m });
        for (const c of n.children ?? []) walk(c, m);
    };
    const scene = json.scenes[json.scene ?? 0];
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    for (const r of scene.nodes) walk(r, I);
    return out;
}

/** The colliders of a piece: [{ name, points (in the piece's root frame) }]. */
export function glbColliders(glb) {
    const out = [];
    for (const n of glbNodes(glb)) {
        if (!n.name.endsWith('.collision') || n.node.mesh === undefined) continue;
        const mesh = glb.json.meshes[n.node.mesh];
        const pts = [];
        for (const prim of mesh.primitives) for (const p of accessorPoints(glb, prim.attributes.POSITION)) pts.push(apply(n.matrix, p));
        out.push({ name: n.name, points: pts });
    }
    return out;
}

/** Every drawn point of a piece (all meshes not named .collision), in its root frame. */
export function glbDrawnPoints(glb) {
    const out = [];
    for (const n of glbNodes(glb)) {
        if (n.name.endsWith('.collision') || n.node.mesh === undefined) continue;
        const mesh = glb.json.meshes[n.node.mesh];
        for (const prim of mesh.primitives) for (const p of accessorPoints(glb, prim.attributes.POSITION)) out.push(apply(n.matrix, p));
    }
    return out;
}

/** A named node's world matrix (a marker such as climb.trellis). */
export function glbMarker(glb, name) {
    const n = glbNodes(glb).find((x) => x.name === name);
    return n ? n.matrix : null;
}
