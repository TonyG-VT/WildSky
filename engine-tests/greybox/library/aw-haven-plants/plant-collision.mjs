// Call with plants-walking-v34.json and the same tier seats that place the visible plants.
// Pass the returned array to buildIslandWorld as extra surfaces in place of the old town trees.
// Keep the independently installed young spring trunk and the hanging signs.
export function plantCollision(walk, seats) {
    if (walk.version !== 1 || Number(walk.assetVersion) !== 34 || walk.groundOwner !== 'island')
        throw new Error('Check the plant walk revision before installing collision');
    const shifts = { ...seats.treeOffsets, ...seats.bushOffsets, ...seats.windfallOffsets };
    const owners = Object.keys(shifts).sort((a, b) => b.length - a.length);
    const ids = new Set();
    function build(rec, ground) {
        const owner = owners.find(name => rec.source === name || rec.source.startsWith(name + '_'));
        if (!owner && !/^AWP_(Hedge_|Orchard_(Ladder|Basket_|10_Stump)|Harvest_)/.test(rec.source))
            throw new Error('No plant height for ' + rec.source);
        const dy = owner ? shifts[owner] : 0;
        const name = 'plant.' + rec.id;
        if (ids.has(name)) throw new Error('Duplicate plant collision ' + name);
        ids.add(name);
        const pos = [], idx = [];
        if (rec.kind === 'box') {
            const [x,y,z] = rec.center, [a,b,c] = rec.halfExtents;
            const angle = rec.yawDegrees * Math.PI / 180, co = Math.cos(angle), si = Math.sin(angle);
            for (const u of [-a,a]) for (const v of [-b,b]) for (const w of [-c,c])
                pos.push(x + co*u + si*w, y + dy + v, z - si*u + co*w);
        } else if (rec.kind === 'cylinder') {
            const [x,y,z] = rec.center;
            for (let j=0; j<16; ++j) {
                const a = j * Math.PI/8;
                for (const side of [-.5,.5])
                    pos.push(x + Math.cos(a)*rec.radius, y + dy + side*rec.height, z + Math.sin(a)*rec.radius);
            }
        } else {
            for (const [x,y,z] of rec.vertices) pos.push(x,y+dy,z);
            for (const tri of rec.triangles) idx.push(...tri);
            if (!idx.length || idx.length%3 || idx.some(i => !Number.isInteger(i) || i<0 || i*3>=pos.length))
                throw new Error('Invalid plant indices ' + name);
        }
        if (!pos.length || pos.some(v => !Number.isFinite(v))) throw new Error('Invalid plant ' + name);
        return { name, place:'plants', tag:ground?'ground':'wall', col:idx.length?'trimesh':'hull',
            positions:new Float32Array(pos), indices:new Uint32Array(idx) };
    }
    const result = [...walk.solids.map(r => build(r,false)), ...walk.surfaces.map(r => build(r,true))];
    // South-east flare of the oak on the mill path. Two separate raised roots
    // catch the capsule between their ends. Follow the one-metre contour under
    // their outside lip, retaining the original upper surfaces and every limb.
    const oak = seats.treeOffsets.AWP_Tree_E18;
    if (!Number.isFinite(oak)) throw new Error('Missing mill approach oak');
    const skirt = [];
    for (let j=0; j<=24; ++j) {
        const angle = (-110 + j*4)*Math.PI/180;
        for (const [r,h] of [[1.01,.13],[1,.39],[.90,.52]])
            skirt.push(-33.24 + r*Math.cos(angle), oak+h, -12.6 + r*Math.sin(angle));
    }
    result.push({name:'plant.AWP_Tree_E18.root-flare', place:'plants', tag:'wall', col:'hull',
        positions:new Float32Array(skirt), indices:new Uint32Array(0)});
    return result;
}
