// Game copies supply authored terrain, crossing, door, roof and prop collisions.
// The ferry and bridge retain grey geometry. All mill structure comes from the drawn v2 mill.
import { box, cyl, prism } from './geom.mjs';

function meshParts(meshes, buffer, lookup) {
    const parts = [];
    for (const mesh of meshes) {
        const { name, extras, lane } = mesh;
        const original = lookup.get(name);
        let tag = extras.tag ?? original?.tag ?? 'wall';
        if (name === 'trellis') tag = 'trellis';
        else if (name.startsWith('trellis.rail')) tag = 'trellis-rail';
        else if (/roof_part/.test(name)) tag = 'roof';
        else if (/^island\.(ground|steps|pier-crowns)|^crossing\.|door_step|threshold|^dock\.(deck|stair)|\.floor$/.test(name)) tag = 'ground';
        const pos = new Float32Array(buffer.buffer, buffer.byteOffset + mesh.positions[0], mesh.positions[1]);
        const ix = new Uint32Array(buffer.buffer, buffer.byteOffset + mesh.indices[0], mesh.indices[1]);
        // The physical face of a crate must be continuous for a mantle. Straps and plank
        // grooves in its art collision otherwise catch the small probe under the ledge.
        const crate = /^way\.crate\.\d+$/.test(name);
        // Use the packed bounds of each pier tread too. The detailed hull
        // catches a capsule on the north end of the second riser. Keep the
        // three flat tops separate, with their original gaps and heights.
        if (crate || /^dock\.stair\.[123]$/.test(name)) {
            const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
            for (let i = 0; i < pos.length; i++) {
                const k = i % 3;
                lo[k] = Math.min(lo[k], pos[i]); hi[k] = Math.max(hi[k], pos[i]);
            }
            parts.push(box(name, lo, hi, { place: lane, tag }));
            continue;
        }
        const col = extras.collision_shape === 'mesh' || lane === 'island' ? 'trimesh' : 'hull';
        parts.push({ name, place: lane, col, tag, group: (tag === 'thin' || tag === 'keep-out') ? 'thin' : original?.group ?? 'static', positions: pos, indices: ix, wheelPivot: extras.wheelPivot });
    }
    return parts;
}

// Buildings, fixtures and crossings in the handed-over models, including the bakery with its door open.
export function structureCollision(collision, bytes, lookup = new Map()) {
    if (bytes.byteLength !== collision.bytes) throw new Error('Incomplete Haven collision pack');
    const parts = meshParts(collision.meshes, bytes, lookup);
    for (const h of collision.houses) {
        const opts = { place: 'houses', tag: 'wall' };
        if (h.radius) parts.push(cyl(h.name + '.wall', h.x, h.z, h.radius, h.bottom, h.top, opts, { sides: 24 }));
        h.rectangles.forEach((r, i) => parts.push(prism(h.name + '.wall.' + i, r, h.bottom, h.top, opts)));
    }
    return parts;
}

export function worldCollision(built, bytes, grey) {
    const { collision } = built;
    const lookup = new Map(grey.map(p => [p.name, p]));
    const terrain = collision.islandTiers[built.tier ?? 'high'];
    const island = built.islandCollisionBytes;
    if (!island || island.byteLength !== terrain.bytes) throw new Error('Incomplete tier-specific island collision pack');
    const parts = grey.filter(p => p.frame === 'ferry' || p.place === 'bridge');
    parts.push(...meshParts(terrain.meshes, island, lookup), ...structureCollision(collision, bytes, lookup));
    for (const tree of collision.trunks) {
        const floor = tree.y + terrain.treeOffsets[tree.name];
        parts.push(cyl(tree.name, tree.x, tree.z, tree.radius, floor - 0.20, floor + Math.min(tree.height, 4), { place: 'trees' }, { sides: 8 }));
    }
    const springOffset = terrain.treeOffsets.AWST_YoungSpring;
    parts.push(cyl('spring-tree.trunk', -86.25, -79.75, 0.17, 20.07 + springOffset, 23.0 + springOffset, { place: 'spring-tree' }, { sides: 8 }));
    return parts;
}
