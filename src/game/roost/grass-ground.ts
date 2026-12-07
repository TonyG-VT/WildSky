// Where the grass grows round the roost, as data for the grass (src/world/grass, the grass job's): the grey box's ground
// (haven.ground) carries no grass amount of its own, so Copy A gives it one, the way the M1 ground's COLOR_0 did: 1 in
// the long grass (the grey box's ROOST.longGrass, 20 x 15 m north of the roost, its edge softened over a metre), 0.5
// for lawn inside the roost corner's walls, and 0 on its paths, the roost's plaza and deck, the bakery and its yard, the
// dock's spur, and outside the walls (the town's grey ground, which later copies dress).
import type { Entity, RenderComponent } from 'playcanvas';
import { Vec3 } from 'playcanvas';
import layout from '../../../art/3d/greybox/layout.json';

type XZ = [number, number];
interface Path { name: string; w: number; pts: XZ[] }
const S = (layout as unknown as { sizes: { roost: { plaza: Box; deck: Box; longGrass: Box }; walls: { west: { x: number; z0: number; z1: number }; south: { z: number; x0: number; x1: number } }; paths: Path[] } }).sizes;
interface Box { x0: number; x1: number; z0: number; z1: number }

const inBox = (b: Box, x: number, z: number, pad = 0): boolean => x >= b.x0 - pad && x <= b.x1 + pad && z >= b.z0 - pad && z <= b.z1 + pad;
function boxDist(b: Box, x: number, z: number): number {
    const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1);
    return Math.hypot(dx, dz);
}
function segDist(x: number, z: number, a: XZ, b: XZ): number {
    const vx = b[0] - a[0], vz = b[1] - a[1];
    const l2 = vx * vx + vz * vz || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l2));
    return Math.hypot(x - (a[0] + vx * t), z - (a[1] + vz * t));
}

const BAKERY: Box = { x0: -33.2, x1: -16.8, z0: -5.0, z1: 3.6 };
const SPUR: Box = { x0: 5.0, x1: 26, z0: 10.2, z1: 16.0 };

/** The grass amount at a point of the ground (0 bare, 0.5 lawn, 1 long grass). */
export function grassAmount(x: number, z: number): number {
    const walls = S.walls;
    if (x < walls.west.x + 0.6 || z > walls.south.z - 0.6 || x > 24 || z < walls.west.z0 + 0.6) return 0;
    if (inBox(S.roost.plaza, x, z, 0.3) || inBox(S.roost.deck, x, z, 0.5) || inBox(BAKERY, x, z) || inBox(SPUR, x, z)) return 0;
    for (const p of S.paths) {
        for (let i = 0; i + 1 < p.pts.length; i++) if (segDist(x, z, p.pts[i]!, p.pts[i + 1]!) < p.w / 2 + 0.25) return 0;
    }
    const lg = S.roost.longGrass;
    const d = boxDist(lg, x, z);
    if (d <= 0) return 1;
    if (d < 1.2) return 1 - 0.5 * (d / 1.2);
    return 0.5;
}

/** The ground's triangles in world space with the grass amount at each vertex (the grass's GroundData). */
export function groundData(ground: Entity): { positions: Float32Array; indices: number[]; amounts: Float32Array; normals: Float32Array } | null {
    const r = ground.render as RenderComponent | undefined;
    const mi = r?.meshInstances[0];
    if (!mi || !mi.mesh) return null;
    const pos: number[] = [], nrm: number[] = [], idx: number[] = [];
    const mesh = mi.mesh;
    mesh.getPositions(pos);
    mesh.getNormals(nrm);
    mesh.getIndices(idx);
    const m = mi.node.getWorldTransform();
    const nm = m.clone().invert().transpose();
    const n = pos.length / 3;
    const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), amounts = new Float32Array(n);
    const v = new Vec3(), w = new Vec3();
    for (let i = 0; i < n; i++) {
        v.set(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
        m.transformPoint(v, w);
        positions[i * 3] = w.x; positions[i * 3 + 1] = w.y; positions[i * 3 + 2] = w.z;
        amounts[i] = grassAmount(w.x, w.z);
        if (nrm.length === pos.length) {
            v.set(nrm[i * 3]!, nrm[i * 3 + 1]!, nrm[i * 3 + 2]!);
            nm.transformVector(v, w).normalize();
            normals[i * 3] = w.x; normals[i * 3 + 1] = w.y; normals[i * 3 + 2] = w.z;
        } else { normals[i * 3 + 1] = 1; }
    }
    return { positions, indices: idx, amounts, normals };
}
