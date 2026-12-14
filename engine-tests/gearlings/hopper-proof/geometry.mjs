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

// The clip lands on its launch floor. For this higher support, play the
// same descent poses over the shorter fall, so the legs finish extending
// *at* contact. Fall time from rest is proportional to sqrt(drop).
export function padPhase(frame, jump) {
    const apex = (jump.takeoff_s + jump.land_s) * fps / 2;
    const land = jump.land_s * fps;
    const fall = Math.round((land - apex) * Math.sqrt(1 - pad.top / jump.jump_height_m));
    if (!(fall > 0)) throw Error('No descent onto pad');
    const touchdown = apex + fall;
    const elapsed = frame - touchdown;
    if (frame <= apex) return { apex, touchdown, clipTime: frame / fps, offset: 0 };
    if (elapsed < 0) {
        const u = (frame - apex) / fall;
        // The original arc falls by jump_height_m * u². Remove exactly
        // the extra fall to the old floor. The world-space body descends.
        return { apex, touchdown, clipTime: (apex + (land - apex) * u) / fps, offset: pad.top * u * u };
    }
    // Less impact speed on this pad. Ease through the clip's first 63 mm
    // compression stroke over four frames, then let the rebound play and
    // blend back to the normal clock before the blink.
    const stroke = 4;
    const k = elapsed / stroke;
    const v = Math.max(0, Math.min(1, (elapsed - stroke) / (.6 * fps)));
    const lead = land + 1 - (touchdown + stroke);
    const clipFrame = k < 1 ? land + k * (1.5 - .5 * k) : frame + lead * (1 - v * v * (3 - 2 * v));
    return { apex, touchdown, clipTime: clipFrame / fps, offset: pad.top };
}

// Two leaves move horizontally under the body while it clears the rim.
export function placement(raw, frame, jump) {
    const { apex, touchdown, clipTime, offset } = padPhase(frame, jump);
    const u = Math.max(0, Math.min(1, (frame - apex + 3) / 3));
    const closed = u * u * (3 - 2 * u);
    const descending = frame > apex;
    const floor = descending ? pad.top : 0;
    // Correct tiny sole-height errors from interpolating the planted poses.
    const y = frame >= touchdown ? pad.top - raw.min : Math.max(offset, -raw.min);
    const gap = Object.fromEntries(Object.entries(raw.low).map(([joint, height]) => [joint, height + y - floor]));
    if (raw.x >= pad.halfX || raw.z >= pad.halfZ) throw Error('Outside rim at frame ' + frame);
    if (closed > 0 && (Math.min(raw.min, raw.other) + y < pad.top - 1e-8 || raw.other + y <= pad.top)) {
        throw Error('Top intersection at frame ' + frame);
    }
    if (closed < 1 && descending && raw.min + y <= pad.top) throw Error('Top still open at contact');
    return { frame, clipTime, closed, y, gap, minBodyY: raw.other + y };
}
