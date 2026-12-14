import { BoundingBox, SEMANTIC_POSITION, TYPE_INT16, TYPE_UINT16, Vec3, type Mesh } from 'playcanvas';

/** Bounds of each separate piece of glass, in mesh space. The released GLBs batch several
 * fixtures per draw and duplicate positions at normal/UV seams. Only fixture meshes use this. */
export function glassBounds(mesh: Mesh): BoundingBox[] {
    const positions: number[] = [], indices: number[] = [];
    const count = mesh.getPositions(positions);
    if (!count) return [];
    mesh.getIndices(indices);
    const stride = positions.length / count;
    const format = mesh.vertexBuffer?.format.elements.find(e => e.name === SEMANTIC_POSITION);
    // getPositions returns the buffer's stored shorts. The GPU normalizes the bakery's shorts
    // before applying its node transform, while the houses use unnormalized unsigned shorts.
    const scale = format?.normalize && format.dataType === TYPE_INT16 ? 1 / 32767 :
        format?.normalize && format.dataType === TYPE_UINT16 ? 1 / 65535 : 1;
    const vertices: Vec3[] = [], parent: number[] = [];
    const byPosition = new Map<string, number>();
    for (let i = 0; i < count; i++) {
        const k = i * stride;
        const pos = new Vec3(positions[k]!, positions[k + 1]!, positions[k + 2]!).mulScalar(scale);
        vertices.push(pos);
        const key = `${pos.x},${pos.y},${pos.z}`;
        parent[i] = byPosition.get(key) ?? i;
        byPosition.set(key, parent[i]!);
    }
    function root(i: number): number {
        while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; }
        return i;
    }
    for (let i = 0; i < indices.length; i += 3) {
        const first = root(indices[i]!);
        parent[root(indices[i + 1]!)] = first;
        parent[root(indices[i + 2]!)] = first;
    }
    const groups = new Map<number, { min: Vec3; max: Vec3 }>();
    for (let i = 0; i < count; i++) {
        const group = root(i), point = vertices[i]!, box = groups.get(group);
        if (box) { box.min.min(point); box.max.max(point); }
        else groups.set(group, { min: point.clone(), max: point.clone() });
    }
    return [...groups.values()].map(({ min, max }) => {
        const bounds = new BoundingBox();
        bounds.setMinMax(min, max);
        return bounds;
    });
}
