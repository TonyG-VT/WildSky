// water-wheel.ts (v13): the mill wheel's water when the wheel turns ("the waterwheel needs to turn with the water").
//
// Whoever owns the wheel turns its node (this page: main.ts, from the game clock; the game: its own page code). This file
// reads the wheel's angle off the node each frame and makes the water follow it:
//   - the bucket water (the side file's wheel.ring: a whole ring in the wheel's rest pose) hangs on a pivot at the axle and
//     turns with the wheel; its shader draws it only where the wheel is wet (water-pour.ts, pour.wet);
//   - from each cross board a curtain hangs straight down from the board's own lip, never above it: on the way down to nine
//     o'clock a short spill from the board's downstream edge onto the water in the bay below; from there on (inside the rim)
//     to the next board's lip, and past curtains.free degrees from the top falling free to the tail water. All the curtains
//     are one mesh, moved here each frame;
//   - under the wheel, sheets that stay where they are: the water on its way down to the tail water.
// Nothing here keeps a clock: the same wheel angle always gives the same water, so nothing jumps when a clock starts,
// stops or starts again, and the water follows the wheel at any speed.
import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Quat, StandardMaterial, type GraphicsDevice } from 'playcanvas';

export interface WheelData {
    node: string;                       // the wheel's node in the mill's model
    pivot: [number, number, number];    // the axle, in the world
    axis: [number, number, number];     // the axle's direction: a positive turn about it takes the wheel's top toward the water side
    boards: number[];                   // each cross board's lip, degrees from the top at rest
    ring: string;                       // the bucket water's node in the water file
    deg_per_s: number;                  // how fast the wheel turns under this much water (see "how" in the side file)
    radius: number;                     // the bucket water's metres from the axle
    lip: number;                        // the curtains' metres from the axle on the way down to nine o'clock when board is left out (it stands outside the boards' lips)
    board?: number;                     // (stage 02b's note 1) just inside the lowest board's lip, metres from the axle: with it the curtains hang from the boards' own lips on the way down to nine o'clock
    tuck: number;                       // and from nine o'clock on (inside the rim)
    half: number;                       // half the gap between the wheel's two rims
    foot: number;                       // the tail water's height
    // edge: degrees from a board's middle to its downstream edge (where its spill leaves it); land: metres a spill goes on under the bay's water
    curtains: { from: [number, number]; tuck: [number, number]; free: number; to: [number, number]; g: number; long: number; fade: number; narrow: [number, number]; widen: number; rows: number; cols: number; edge?: number; land?: number };
    sheets: { dx: number[]; from: number; to: number; feather: number; taper: number; rows: number; cols: number };
    flow: [number, number]; rim: number; drop: number; look?: Record<string, unknown>; layer?: number;
    pour: Record<string, number | number[]>;
}

const sstep = (a: number, b: number, x: number): number => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** Makes the wheel's water and returns what to call each frame, after the wheel's node has been turned.
 *  dress: gives the new mesh its fall material (the game's Water.add, then applyPour with data.pour) and its draw order. */
export function bindWheelWater(device: GraphicsDevice, root: Entity, wheel: Entity, ring: Entity | null, data: WheelData, dress: (mi: MeshInstance) => void): () => void {
    const [cx, cy, cz] = data.pivot, [ax, ay, az] = data.axis;
    const C = data.curtains, S = data.sheets, nb = data.boards.length;
    // the wheel's angle: its turn now against its turn when this was called (its rest), about the axle
    const restInv = wheel.getRotation().clone().invert(), rel = new Quat(), tmp = new Quat();
    const angle = (): number => {
        rel.mul2(wheel.getRotation(), restInv);
        return ((2 * Math.atan2(rel.x * ax + rel.y * ay + rel.z * az, rel.w) / RAD) % 360 + 360) % 360;
    };
    // the bucket water rides on a pivot at the axle
    let pivot: Entity | null = null, pivotRest = new Quat();
    if (ring && ring.parent) {
        pivot = new Entity('water.mill.wheel-pivot');
        ring.parent.addChild(pivot); pivot.setPosition(cx, cy, cz); pivotRest = pivot.getRotation().clone();
        const wp = ring.getPosition().clone(), wr = ring.getRotation().clone();
        ring.reparent(pivot); ring.setPosition(wp); ring.setRotation(wr);
        // the ring is whole, and only its wet part is drawn: its dry part must not throw a shadow on the wheel (stage 02's note 2: a dark smear on the rim from half past twelve to two)
        if (ring.render) ring.render.castShadows = false;
    }
    // one mesh: the sheets that stay (drawn first), then a curtain for every board
    const sc = S.cols, sr = S.rows + 1, nSheet = S.dx.length * sc * sr, cc = C.cols, cr = C.rows + 1, n = nSheet + nb * cc * cr;
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv0 = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), col = new Uint8Array(n * 4);
    const idx: number[] = [];
    const grid = (base: number, rows: number, cols: number): void => {
        for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = base + r * cols + c, b = a + 1, e = a + cols, f = e + 1; idx.push(a, e, b, b, e, f); }
    };
    const put = (i: number, x: number, y: number, z: number, u: number, v: number, drop: number, across: number, side: number, top: number, strand: number, way: number): void => {
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; uv0[i * 2] = u; uv0[i * 2 + 1] = v; uv1[i * 2] = drop; uv1[i * 2 + 1] = across;
        col[i * 4] = Math.round(255 * Math.min(Math.max(side, 0), 1)); col[i * 4 + 1] = Math.round(255 * Math.min(Math.max(top, 0), 1)); col[i * 4 + 2] = Math.round(255 * strand); col[i * 4 + 3] = Math.round(255 * Math.min(Math.max(way, 0), 1));
    };
    for (let i = 0; i < n; i++) nrm[i * 3 + 2] = 1;
    // the sheets: in the wheel's plane, their top edge on an arc just inside the rim, from sheets.from to sheets.to degrees,
    // feathered at the nine o'clock end and thinning to nothing over the last sheets.taper degrees toward seven o'clock
    const za = cz + data.tuck * Math.sin(S.from * RAD), zb = cz + data.tuck * Math.sin(S.to * RAD), wide = za - zb;
    S.dx.forEach((dx, k) => {
        const base = k * sc * sr; grid(base, sr, sc);
        for (let r = 0; r < sr; r++) for (let j = 0; j < sc; j++) {
            const q = j / (sc - 1), z = za + (zb - za) * q, yt = cy - Math.sqrt(Math.max(data.tuck * data.tuck - (z - cz) * (z - cz), 0)), L = yt - data.foot, dr = L * r / (sr - 1);
            const th = Math.atan2(z - cz, yt - cy) / RAD, taper = 1 - sstep(S.to - S.taper, S.to, th), ends = Math.min(q, 1 - q) * wide;
            put(base + r * sc + j, cx + dx * data.half, yt - dr, z, dr, 40 + z - cz, dr, 47 + 5.3 * k + (z - cz),
                Math.min(1, ends / S.feather) * taper, Math.min(1, dr / 0.15) * Math.min(1, 0.15 + ends / 0.5) * taper, (0.31 + 0.07 * k) % 0.5, dr / L);
        }
    });
    for (let b = 0; b < nb; b++) grid(nSheet + b * cc * cr, cr, cc);
    const gap = data.boards.map((d, b) => ((data.boards[(b + 1) % nb]! - d) % 360 + 360) % 360);
    const curtains = (turn: number): void => {
        for (let b = 0; b < nb; b++) {
            const base = nSheet + b * cc * cr, t = (data.boards[b]! + turn) % 360;
            if (t < C.from[0] || t > C.to[1]) {      // out of the water: nothing to draw
                for (let i = base; i < base + cc * cr; i++) put(i, cx, data.foot - 1, cz, 0, 0, 0, 0, 0, 0, 0, 0);
                continue;
            }
            // (stage 02b's note 1) on the way down to nine o'clock (up = 1) a curtain hangs from its board's own lip, at the board's downstream edge,
            // and ends where it meets the water in the bay below: no water above a board, none out in the air past the rim. From nine o'clock on
            // (up = 0) it is as before. (Hung from data.lip, outside the boards' lips, the curtains stood up above the boards as white tabs.)
            const tucked = sstep(C.tuck[0], C.tuck[1], t), up = data.board ? 1 - tucked : 0, ta = t + (C.edge ?? 0) * up;
            const rTop = data.board ? data.tuck + (data.board - data.tuck) * up : data.lip + (data.tuck - data.lip) * tucked;
            const y0 = cy + rTop * Math.cos(ta * RAD), z0 = cz + rTop * Math.sin(ta * RAD);
            // to the next board's lip while the bucket holds; past curtains.free the bucket tips: its water leaves as a fringe that grows as it
            // falls (to curtains.long metres at most) and thins out downward into the water already falling under the wheel (the sheets)
            const rNext = data.lip + (rTop - data.lip) * up, under = data.radius * data.radius - (z0 - cz) * (z0 - cz);
            const land = up > 0 && under > 0 ? Math.max(y0 - cy - Math.sqrt(under) + (C.land ?? 0), 0.02) : Infinity;
            const hold = Math.min(Math.max(y0 - (cy + rNext * Math.cos((t + gap[b]!) * RAD)), 0.05), land), tau = Math.max(t - C.free, 0) / data.deg_per_s;
            const L = Math.min(hold + 0.5 * C.g * tau * tau, C.long, y0 - data.foot), free = sstep(C.free, C.free + 12, t);
            const strength = sstep(C.from[0], C.from[1], t) * (1 - sstep(C.to[0], C.to[1], t));
            const half = data.half * (1 - C.narrow[1] * sstep(C.narrow[0], C.to[1], t));
            for (let r = 0; r < cr; r++) {
                const dr = L * r / (cr - 1), w = half * (1 + C.widen * free * r / (cr - 1));
                for (let j = 0; j < cc; j++) {
                    const f = j / (cc - 1), x = cx + (2 * f - 1) * w, e = Math.min(f, 1 - f) * 2 * half;
                    put(base + r * cc + j, x, y0 - dr, z0, dr, 31.5 + x - cx, dr, 31.5 + x - cx + 3.7 * b,
                        Math.min(1, e / 0.2) * Math.min(1, strength * 2) * (1 - free * sstep(C.fade, 1, r / (cr - 1))), Math.min(1, dr / (0.12 - 0.09 * up)) * Math.min(1, 0.25 + e / 0.14) * strength, (0.137 + 0.0618 * b) % 0.5, dr / L);
                }
            }
        }
    };
    curtains(angle());
    const mesh = new Mesh(device);
    mesh.clear(true, false);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv0); mesh.setUvs(1, uv1); mesh.setColors32(col); mesh.setIndices(new Uint32Array(idx)); mesh.update(PRIMITIVE_TRIANGLES);
    const mi = new MeshInstance(mesh, new StandardMaterial()); mi.castShadow = false; mi.cull = false;
    const e = new Entity('water.mill.wheel-curtains'); e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    root.addChild(e); e.setPosition(0, 0, 0); e.setRotation(Quat.IDENTITY);
    dress(mi);
    let last = NaN;
    return (): void => {
        const turn = angle();
        if (turn === last) return;
        last = turn;
        if (pivot) pivot.setRotation(tmp.mul2(rel, pivotRest));
        curtains(turn);
        mesh.setPositions(pos); mesh.setUvs(0, uv0); mesh.setUvs(1, uv1); mesh.setColors32(col); mesh.update(PRIMITIVE_TRIANGLES);
    };
}

// The mill model's wheel carries a baked occlusion picture (the shade of the pose it was baked in: dark where the wheel dips into its pit, under its trough).
// On a turning wheel that shade travels round the rim as a near-black smear (stage 02's note 2: measured at the wheel's face, 76.9% of the upper right rim
// under 10% brightness; without the picture the same place reads as the rest of the rim). So a wheel that turns is drawn without it. Call once, after the
// mill is loaded. (Better still, for the mill's maker: bake the wheel's occlusion with the wheel alone, so it is the same all the way round.)
export function evenWheelShade(wheel: Entity): void {
    for (const r of wheel.findComponents('render') as unknown as { meshInstances: MeshInstance[] }[]) for (const mi of r.meshInstances) {
        const m = (mi.material as StandardMaterial).clone();
        m.aoMap = null; m.update(); mi.material = m;
    }
}
