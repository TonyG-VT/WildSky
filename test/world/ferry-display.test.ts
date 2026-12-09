import path from 'node:path';
import { NodeIO, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { Mat4, Ray, Tri, Vec3 } from 'playcanvas';
import { expect, it } from 'vitest';
import { FERRY } from '../../engine-tests/greybox/src/ferry.mjs';

// The movement gate exercises Bullet. Probe the actual exported triangles too: a closed cabin door,
// a misplaced step or decorative brass across the boarding opening will not change the physics result.
function faces(node: Node): Tri[] {
    const transform = new Mat4().set(node.getWorldMatrix());
    const triangles: Tri[] = [];
    for (const mesh of node.getMesh()!.listPrimitives()) {
        const pos = mesh.getAttribute('POSITION')!;
        const points = Array.from({ length: pos.getCount() }, (_, i) => transform.transformPoint(new Vec3(pos.getElement(i, []))));
        const ix = mesh.getIndices()!.getArray()!;
        for (let i = 0; i < ix.length; i += 3) triangles.push(new Tri(points[ix[i]], points[ix[i + 1]], points[ix[i + 2]]));
    }
    return triangles;
}

function nearest(triangles: Tri[], origin: Vec3, direction: Vec3): number {
    const ray = new Ray(origin, direction), hit = new Vec3();
    let distance = Infinity;
    for (const face of triangles) {
        if (face.intersectsRay(ray, hit)) distance = Math.min(distance, hit.distance(origin));
    }
    return distance;
}

it.each(['high', 'low'])('seats the %s ferry on its moving deck and clears the two ways through', async tier => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const document = await io.read(path.resolve(import.meta.dirname, '../../art/3d/greybox', `ferry-${tier}.glb`));
    const nodes = new Map(document.getRoot().listNodes().map(n => [n.getName(), n]));
    const surface = (name: string) => faces(nodes.get('ferry.' + name)!);

    for (const [name, x, z, height] of [
        ['deck', 2.6, -2.4, 0], ['deck', 5.5, 0, 0], ['helm-deck', -4.5, 0, FERRY.helm.top]
    ] as const) {
        expect(nearest(surface(name), new Vec3(x, height + 0.2, z), Vec3.DOWN)).toBeCloseTo(0.2, 2);
    }
    const stairs = surface('stairs');
    for (let k = 1; k <= FERRY.stair.treads; k++) {
        const x = FERRY.helm.x1 + (FERRY.stair.treads - k + 0.5) * FERRY.stair.run;
        const y = k * FERRY.helm.top / (FERRY.stair.treads + 1);
        expect(nearest(stairs, new Vec3(x, y + 0.15, 1.8), Vec3.DOWN)).toBeCloseTo(0.15, 2);
    }

    const gate = surface('gate');
    const rest = document.getRoot().listNodes().filter(n => !!n.getMesh() && n.getName() !== 'ferry.gate').flatMap(faces);
    for (const height of [0.18, 0.6, 0.84]) {
        for (const x of [2.24, 2.6, 2.96]) {
            const approach = new Vec3(x, height, -1.75);
            expect(nearest(gate, approach, Vec3.FORWARD)).toBeLessThan(0.8);
            expect(nearest(rest, approach, Vec3.FORWARD)).toBeGreaterThan(1.5);
        }
        for (const z of [-0.92, -0.70, -0.48]) {
            expect(nearest(rest, new Vec3(-2.0, height, z), Vec3.LEFT)).toBeGreaterThan(1.35);
        }
    }
});
