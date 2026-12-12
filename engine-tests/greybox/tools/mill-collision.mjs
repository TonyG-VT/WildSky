// Geometry is structural by family. The legacy spelling controls only ordering.
// A new family must be reviewed instead of silently vanishing from physics.
export function millRole(name, spins) {
    if (spins) return 'wheel';
    if (/^windmill_(cut_arch_|scaffold_|works_)/.test(name)) return 'original';
    if (/^windmill_tower_(brass|iron)$/.test(name)) return 'trim';
    if (/^windmill_tower_(tile|glass)$/.test(name)) return 'extension';
    if (/^windmill_tower_/.test(name)) {
        return /^windmill_tower_(ashlar|fieldstone|oak_)/.test(name) ? 'original' : 'supplemental';
    }
    if (/^windmill_(sails_|linen_lattice_|bound_hems_|clench_nails_)/.test(name)) return 'trim';
    if (/^windmill_millwater_(churn|course|receiving_pool|tail_seam)$/.test(name)) return 'water';
    if (/^windmill_fitted_banks_(stone|iron|oak_frame)$/.test(name)) return 'extension';
    throw new Error('Review unclassified mill mesh ' + name);
}

export function millCollisions(nodes, worldGeometry, compact) {
    const solids = [], wheel = nodes.find(n => n.getName() === 'windmill_wheel');
    if (!wheel) throw new Error('Missing mill wheel axle');
    const pivot = wheel.getWorldMatrix().slice(12, 15);
    const points = [], triangles = [];
    for (const node of nodes) {
        if (!node.getMesh()) continue;
        const name = node.getName(), role = millRole(name, node.getParentNode() === wheel);
        if (['trim', 'water'].includes(role)) continue;
        for (const prim of node.getMesh().listPrimitives()) {
            const { positions, indices } = worldGeometry(node, prim);
            if (!indices.length || indices.length % 3) throw new Error('Empty or incomplete mill surface ' + name);
            if (role === 'wheel') {
                const start = points.length / 3;
                for (let i = 0; i < positions.length; i++) points.push(positions[i] - pivot[i % 3]);
                for (const k of indices) triangles.push(start + k);
            } else {
                const extras = { tag: 'wall', collision_shape: 'mesh' };
                if (role === 'supplemental') extras.supplemental = true;
                if (role === 'extension') extras.c19 = true;
                solids.push({ name, ...compact(positions, indices, false), extras });
            }
        }
    }
    if (!triangles.length) throw new Error('Missing rotating wheel geometry');
    solids.push({ name: 'windmill_wheel', ...compact(Float32Array.from(points), Uint32Array.from(triangles), false),
        extras: { tag: 'wall', collision_shape: 'mesh', wheelPivot: pivot } });
    return solids;
}
