// The shell, stone pit, trestles, trough and scaffold are material batches of the
// released mill. Keep their individual triangles so the arch, open bays and gutter
// remain hollow. The rotating wheel is one mesh in the axle's own frame.
export function millCollisions(nodes, worldGeometry, compact) {
    const solids = [];
    const wheel = nodes.find(n => n.getName() === 'windmill_wheel');
    if (!wheel) throw new Error('Missing mill wheel axle');
    const pivot = wheel.getWorldMatrix().slice(12,15);
    const points=[], triangles=[];
    for (const node of nodes) {
        const name=node.getName();
        const spins = node.getParentNode() === wheel;
        if (!spins && !/^windmill_(cut_arch_|tower_(ashlar|fieldstone|oak_)|scaffold_|works_)/.test(name)) continue;
        for (const prim of node.getMesh().listPrimitives()) {
            const { positions, indices } = worldGeometry(node,prim);
            if (spins) {
                const start=points.length/3;
                for (let i=0;i<positions.length;i++) points.push(positions[i]-pivot[i%3]);
                for (const k of indices) triangles.push(start+k);
            } else {
                solids.push({name, ...compact(positions,indices,false), extras:{tag:'wall',collision_shape:'mesh'}});
            }
        }
    }
    if (!triangles.length) throw new Error('Missing rotating wheel geometry');
    solids.push({name:'windmill_wheel', ...compact(Float32Array.from(points),Uint32Array.from(triangles),false),
        extras:{tag:'wall',collision_shape:'mesh',wheelPivot:pivot}});
    return solids;
}
