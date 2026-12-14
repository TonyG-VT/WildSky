// Static world-space triangles, bucketed by horizontal position. Thin rails and open scaffold
// windows need triangle intersections: a single bounds box would close the entire building.
import { Ray, Tri, Vec3, type Entity, type MeshInstance, type RenderComponent } from 'playcanvas';
import { meshPositions } from './mesh-positions.ts';
import { BUNTING_ABOVE, BUNTING_MESHES } from './bunting.ts';
import { finish } from '../../core/slices.ts';

export type Sight = (from: Vec3, to: Vec3, all?: Set<MeshInstance>, accept?: (point: Vec3) => boolean) => number;
export function sightGeometry(roots: Entity[], mill: boolean): Sight {
    return finish(sightSteps(roots, mill));
}

/** The same work, yielding at each mesh and every thousand triangles, so the game can do it in slices. */
export function* sightSteps(roots: Entity[], mill: boolean): Generator<void, Sight> {
    const cells = new Map<string, { tri: Tri; mesh: MeshInstance }[]>(),
        size = 3;
    for (const root of roots)
        for (const render of root.findComponents('render') as RenderComponent[]) {
            if (!render.enabled || /collision|keepout/i.test(render.entity.name)) continue;
            const dressing = BUNTING_MESHES.has(render.entity.name);
            for (const mesh of render.meshInstances) {
                if (!mesh.mesh) continue;
                const b = mesh.aabb;
                if (
                    b.center.x - b.halfExtents.x > (mill ? -71 : -51) ||
                    b.center.x + b.halfExtents.x < (mill ? -101 : -70)
                )
                    continue;
                yield;
                const coords = meshPositions(mesh.mesh),
                    indices: number[] = [];
                mesh.mesh.getIndices(indices);
                const points: Vec3[] = [],
                    matrix = mesh.node.getWorldTransform();
                for (let i = 0; i < coords.length; i += 3)
                    points.push(matrix.transformPoint(new Vec3(coords[i], coords[i + 1], coords[i + 2])));
                for (let i = 0; i < indices.length; i += 3) {
                    if (i % 3000 === 0) yield;
                    const a = points[indices[i]],
                        b = points[indices[i + 1]],
                        c = points[indices[i + 2]];
                    if (dressing && Math.min(a.y, b.y, c.y) > BUNTING_ABOVE) continue;
                    const xmin = Math.floor(Math.min(a.x, b.x, c.x) / size),
                        xmax = Math.floor(Math.max(a.x, b.x, c.x) / size);
                    const zmin = Math.floor(Math.min(a.z, b.z, c.z) / size),
                        zmax = Math.floor(Math.max(a.z, b.z, c.z) / size);
                    if (
                        xmin * size > (mill ? -70 : -50) ||
                        xmax * size < (mill ? -105 : -74) ||
                        zmin * size > (mill ? -35 : 22) ||
                        zmax * size < (mill ? -85 : -5)
                    )
                        continue;
                    const entry = { tri: new Tri(a, b, c), mesh };
                    for (let x = xmin; x <= xmax; x++)
                        for (let z = zmin; z <= zmax; z++) {
                            const key = x + ',' + z,
                                cell = cells.get(key);
                            if (cell) cell.push(entry);
                            else cells.set(key, [entry]);
                        }
                }
            }
        }
    const ray = new Ray(),
        hit = new Vec3();
    return (from, to, all, accept) => {
        ray.origin.copy(from);
        ray.direction.sub2(to, from);
        const length = ray.direction.length();
        ray.direction.normalize();
        let distance = length;
        for (
            let x = Math.floor(Math.min(from.x, to.x) / size);
            x <= Math.floor(Math.max(from.x, to.x) / size);
            x++
        )
            for (
                let z = Math.floor(Math.min(from.z, to.z) / size);
                z <= Math.floor(Math.max(from.z, to.z) / size);
                z++
            )
                for (const { tri, mesh } of cells.get(x + ',' + z) ?? []) {
                    if (!tri.intersectsRay(ray, hit)) continue;
                    const range = from.distance(hit);
                    if (range > length || (accept && !accept(hit))) continue;
                    distance = Math.min(distance, range);
                    all?.add(mesh);
                }
        return distance;
    };
}
