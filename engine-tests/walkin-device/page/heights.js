// The ground's height under a point, from the island's own triangles: a grid of the highest surface over each
// 25 cm cell, filled once at load. Enough for walking the proof's routes over open ground (no physics: the
// movement proof covers that); routes keep off walls and rocks.
import * as pc from 'playcanvas';
import { walk } from './scene.js';

export class Heights {
    constructor(root, { min = [-34, -34], max = [34, 34], cell = 0.25, skip = (name) => name.endsWith('.collision') } = {}) {
        this.min = min;
        this.cell = cell;
        this.nx = Math.ceil((max[0] - min[0]) / cell);
        this.nz = Math.ceil((max[1] - min[1]) / cell);
        this.h = new Float32Array(this.nx * this.nz).fill(-1e9);
        const p = new pc.Vec3(), a = new pc.Vec3(), b = new pc.Vec3(), c = new pc.Vec3();
        walk(root, (e) => {
            if (skip(e.name) || !e.render) return;
            for (const mi of e.render.meshInstances) {
                const mesh = mi.mesh;
                const pos = [];
                const n = mesh.getPositions(pos);
                if (!n) continue;
                const idx = [];
                mesh.getIndices(idx);
                const m = mi.node.getWorldTransform();
                const tri = idx.length ? idx : Array.from({ length: n }, (_, i) => i);
                for (let t = 0; t + 2 < tri.length; t += 3) {
                    m.transformPoint(p.set(pos[tri[t] * 3], pos[tri[t] * 3 + 1], pos[tri[t] * 3 + 2]), a);
                    m.transformPoint(p.set(pos[tri[t + 1] * 3], pos[tri[t + 1] * 3 + 1], pos[tri[t + 1] * 3 + 2]), b);
                    m.transformPoint(p.set(pos[tri[t + 2] * 3], pos[tri[t + 2] * 3 + 1], pos[tri[t + 2] * 3 + 2]), c);
                    this.fill(a, b, c);
                }
            }
        });
    }

    fill(a, b, c) {
        const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) - this.min[0]) / this.cell));
        const x1 = Math.min(this.nx - 1, Math.floor((Math.max(a.x, b.x, c.x) - this.min[0]) / this.cell));
        const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - this.min[1]) / this.cell));
        const z1 = Math.min(this.nz - 1, Math.floor((Math.max(a.z, b.z, c.z) - this.min[1]) / this.cell));
        const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
        if (Math.abs(d) < 1e-9) return;
        for (let i = x0; i <= x1; i++) {
            const x = this.min[0] + (i + 0.5) * this.cell;
            for (let k = z0; k <= z1; k++) {
                const z = this.min[1] + (k + 0.5) * this.cell;
                const w1 = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
                const w2 = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
                const w3 = 1 - w1 - w2;
                if (w1 < -1e-4 || w2 < -1e-4 || w3 < -1e-4) continue;
                const y = w1 * a.y + w2 * b.y + w3 * c.y;
                const j = i * this.nz + k;
                if (y > this.h[j]) this.h[j] = y;
            }
        }
    }

    /** The highest surface under (x, z), or `fallback` off the grid. */
    at(x, z, fallback = 0) {
        const i = Math.floor((x - this.min[0]) / this.cell), k = Math.floor((z - this.min[1]) / this.cell);
        if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return fallback;
        const v = this.h[i * this.nz + k];
        return v > -1e8 ? v : fallback;
    }
}
