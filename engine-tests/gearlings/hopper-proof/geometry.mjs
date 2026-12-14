// Positions here are metres, in the model root's frame (+Y up, +Z forward).
// The same grouping is used on the decoded file and on the live engine pose.
export const fps = 30;
export const pad = { top: 0.4, spacing: 0.64, upper: 1.2, halfX: 0.25, halfZ: 0.23 };
export const contactTolerance = 0.0001; // 0.1 mm, the kit's web translation read-back precision

function strongest(mesh, v) {
    const start = 4 * v;
    let best = start;
    for (let i = start + 1; i < start + 4; i++) {
        if (mesh.weights[i] > mesh.weights[best]) best = i;
    }
    return mesh.jointNames[mesh.joints[best]];
}

export function soles(meshes, rig) {
    const feet = Object.values(rig.legs.each).map(leg => leg.pad);
    const low = Object.fromEntries(feet.map(name => [name, Infinity]));
    let other = Infinity, x = 0, z = 0, front = -Infinity;
    for (const mesh of meshes) {
        for (let v = 0; v < mesh.count; v++) {
            const joint = strongest(mesh, v);
            const y = mesh.pos[3 * v + 1];
            if (Object.hasOwn(low, joint)) low[joint] = Math.min(low[joint], y);
            else other = Math.min(other, y);
            x = Math.max(x, Math.abs(mesh.pos[3 * v]));
            z = Math.max(z, Math.abs(mesh.pos[3 * v + 2]));
            front = Math.max(front, mesh.pos[3 * v + 2]);
        }
    }
    const heights = Object.values(low);
    if (heights.length !== 4 || ![...heights, other, x, z].every(Number.isFinite)) {
        throw Error('Incomplete geometry or missing foot');
    }
    return { low, min: Math.min(...heights), other, x, z, front };
}

// Keep the bezels, mounts and clasps in the shell measurement. Exclude the glass
// and the vertices carried by an eye or a lid, exactly as for the eight-body row.
export function folded(meshes, rig) {
    const eyes = new Set(Object.values(rig.eyes).flatMap(e => [e.joint, e.upper_lid, e.lower_lid]));
    const box = () => ({ min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    const all = box(), shell = box();
    for (const mesh of meshes) {
        for (let v = 0; v < mesh.count; v++) {
            const eye = mesh.part.endsWith('-glass') || eyes.has(strongest(mesh, v));
            for (let i = 0; i < 3; i++) {
                const p = mesh.pos[3 * v + i];
                all.min[i] = Math.min(p, all.min[i]);
                all.max[i] = Math.max(p, all.max[i]);
                if (eye) continue;
                shell.min[i] = Math.min(p, shell.min[i]);
                shell.max[i] = Math.max(p, shell.max[i]);
            }
        }
    }
    const result = {};
    for (const [name, b] of Object.entries({ author: rig.fold.block_box_m, all, shell })) {
        const { min, max } = b;
        if (![...min, ...max].every(Number.isFinite) ||
            Math.max(Math.abs(min[0] + .1), Math.abs(max[0] - .1), Math.abs(min[1]), Math.abs(max[1] - .2)) > .002) {
            throw Error(name + ' outside fold bounds, metres ' + JSON.stringify(b));
        }
        result[name] = { min, max, frontProudMm: (max[2] - .1) * 1000 };
    }
    return result;
}

// A vertical jump cannot pass through a solid slab. This test fixture has
// a permanent open rim. Two leaves move *horizontally* under the entire body
// while it is clear of the top. No change to flight height or to any clip.
export function placement(raw, frame, jump) {
    const apex = (jump.takeoff_s + jump.land_s) * fps / 2;
    const u = Math.max(0, Math.min(1, (frame - apex + 3) / 4));
    const closed = u * u * (3 - 2 * u);
    const descending = frame > apex;
    const floor = descending ? pad.top : 0;
    // Only arrest downward motion. The unmodified clip keeps playing, including
    // its spring compression, settle and blink, relative to the new support.
    const y = Math.max(0, floor - raw.min);
    const gap = Object.fromEntries(Object.entries(raw.low).map(([joint, height]) => [joint, height + y - floor]));
    if (raw.x >= pad.halfX || raw.z >= pad.halfZ) throw Error('Outside rim at frame ' + frame);
    if (closed > 0 && (Math.min(raw.min, raw.other) + y < pad.top - 1e-8 || raw.other + y <= pad.top)) {
        throw Error('Top intersection at frame ' + frame);
    }
    if (closed < 1 && descending && raw.min <= pad.top) throw Error('Top still open at contact');
    return { frame, closed, y, gap, minBodyY: raw.other + y };
}
