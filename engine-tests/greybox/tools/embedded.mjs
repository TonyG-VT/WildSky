// A custom sidecar replaces like-named surfaces. It must not switch off
// unrelated collision nodes on the drawing. Keep the whole node, including
// each of its material primitives. Never turn trim or loose art into a hull.
export function missingSources(lane, drawing, selected) {
    const active = new Set(selected.filter(n => n.getMesh()).map(n => n.getName()));
    if (lane === 'way-in') {
        if (active.has('roost_yard_earth')) active.add('roost.yard.bedding.collision');
        if (active.has('way_ground_turf')) active.add('way.bank.turf.collision');
    }
    const absent = [];
    for (const node of drawing) {
        const name = node.getName();
        if (!name.endsWith('.collision') || active.has(name)) continue;
        if (!node.getMesh()) throw new Error('Missing metadata shape ' + name);
        const {tag, collision_shape: shape} = node.getExtras();
        if (lane === 'way-in') {
            // These floor sheets are alternatives to c15's continuous walk
            // surfaces. Avoid a second skin across the yard and main path.
            if (/^(roost\.yard\.(kerb|walkable)|way\.(boardwalk\.cut-ends|path\.(earth|flags)))\.collision$/.test(name)) continue;
            if (tag === 'thin') continue; // hanging trim, cloth, lamp cages and cords
        }
        if (!['mesh','box'].includes(shape) || !['wall','ground','prop','slide'].includes(tag))
            throw new Error('Review unclassified authored body ' + name);
        absent.push(node);
    }
    return absent;
}
