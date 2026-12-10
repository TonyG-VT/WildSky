// wet-check.mjs: the wet-eye check. Each eye's catchlight and its lid's shade are measured in pictures. Every pose is
// drawn three times: as it is, without the catchlight, and without the catchlight and the shade, so the difference
// between two pictures is the catchlight alone or the shade alone, whatever the model's paint and the scene's light.
// `run.mjs checks` runs it after the page's own checks and adds its item, `wetEyes`; the spoiled run runs it on a look
// spoiled four ways and must see all four parts fail. Its pictures go to OUT/wet-eyes[-copy][-tag]/.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { runPart, frames } from './run.mjs';

// What passes. The catchlight's numbers come from stage 01j of the lessons digger (a soft spot with no plateau, about
// 9% of the iris across, fixed in the socket, gone under the lid) against stage 01i's, which did not pass (a
// burnt-out plateau 19% of the iris across that followed the pupil).
export const WET_TOL = {
    level: 4,                   // a difference of 4 levels (of 255) or less is no spot
    twice_max: 1,               // the same picture drawn twice differs by no more than this
    peak_max: 235,              // the spot's brightest level (01j: 204, 01i: 245)
    flat_top_max: 0.15,         // share of the spot's half-strength area within 2 levels of its brightest (01j: 0.04, 01i: 0.47)
    half_of_iris: [0.05, 0.14], // the spot's width at half strength over the iris's width (01j: 0.09, 01i: 0.19)
    place_r: 0.06,              // the spot's middle lies this near where its numbers put it (eyeball radii)
    fixed_r: 0.04,              // and moves no more than this when the eye turns 8 degrees to a side (the pupil moves 0.14)
    shade_min: 8,               // the shade darkens the eye by at least this many levels where it is strongest
    shade_below: 0.03,          // share of the shade below the eye's middle, lids at rest
    shade_drop_r: 0.05          // with the lids half shut the shade's lower end comes down by at least this (eyeball radii)
};
// The spoiled look: a plateau, bigger and white, that follows the pupil, and no shade (its reach cut to nothing, so
// the catchlight does not go out under the lid, and its strength to nothing). Every part of the check must fail on it.
const SPOILED = { glint_inner_deg: 3, glint_outer_deg: 8, glint_strength: 1, glint_value: 1, glint_follow: 1, shade_deg: 0.01, shade_strength: 0 };

const VIEW = { camera: 'face', still: true, yaw: 0, pitch: 8, distance: 2 };
const r1 = (x) => Math.round(x * 10) / 10, r3 = (x) => Math.round(x * 1000) / 1000;

async function shot(s, dir, name, pose) {
    const r = await runPart(s.page, 'pose', pose);
    await frames(s.page, 3);
    const png = await s.page.screenshot({ type: 'png' });
    fs.writeFileSync(path.join(dir, name + '.png'), png);
    const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { name, data, w: info.width, h: info.height, eyes: r.eyesAt.eyes, glassLit: r.eyesAt.glassLit, canvas: r.eyesAt.canvas };
}

/** One eye's part of two pictures: how much lighter `hi` is than `lo` (levels of 255) in a box round the eye. */
function lighter(hi, lo, eye, k = 1.15) {
    const x0 = Math.max(0, Math.floor(eye.c[0] - k * eye.r)), x1 = Math.min(hi.w, Math.ceil(eye.c[0] + k * eye.r));
    const y0 = Math.max(0, Math.floor(eye.c[1] - k * eye.r)), y1 = Math.min(hi.h, Math.ceil(eye.c[1] + k * eye.r));
    const w = x1 - x0, h = y1 - y0, d = new Float32Array(w * h), a = new Float32Array(w * h);
    const light = (p, i) => 0.2126 * p.data[i] + 0.7152 * p.data[i + 1] + 0.0722 * p.data[i + 2];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const i = ((y + y0) * hi.w + x + x0) * 3;
            a[y * w + x] = light(hi, i);
            d[y * w + x] = a[y * w + x] - light(lo, i);
        }
    }
    return { x0, y0, w, h, d, a };
}

/** The spots of a difference: joined pixels more than `level` lighter, biggest first, each with its numbers. */
function spots(f, level) {
    const seen = new Uint8Array(f.w * f.h), out = [];
    for (let start = 0; start < f.d.length; start++) {
        if (seen[start] || f.d[start] <= level) continue;
        const stack = [start], px = [];
        seen[start] = 1;
        while (stack.length) {
            const i = stack.pop();
            px.push(i);
            const x = i % f.w, y = (i - x) / f.w;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    const X = x + dx, Y = y + dy;
                    if (X < 0 || Y < 0 || X >= f.w || Y >= f.h) continue;
                    const j = Y * f.w + X;
                    if (!seen[j] && f.d[j] > level) { seen[j] = 1; stack.push(j); }
                }
            }
        }
        if (px.length < 6) continue;
        let rise = 0, peak = 0;
        for (const i of px) { rise = Math.max(rise, f.d[i]); peak = Math.max(peak, f.a[i]); }
        let half = 0, flat = 0, sx = 0, sy = 0, sd = 0, hx0 = Infinity, hx1 = -1, hy0 = Infinity, hy1 = -1;
        for (const i of px) {
            const x = i % f.w, y = (i - x) / f.w;
            sx += x * f.d[i]; sy += y * f.d[i]; sd += f.d[i];
            if (f.d[i] >= rise / 2) { half++; hx0 = Math.min(hx0, x); hx1 = Math.max(hx1, x); hy0 = Math.min(hy0, y); hy1 = Math.max(hy1, y); }
            if (f.a[i] >= peak - 2) flat++;
        }
        out.push({ pixels: px.length, rise: r1(rise), peak: r1(peak), half: [hx1 - hx0 + 1, hy1 - hy0 + 1], flatTop: r3(flat / half), at: [r1(f.x0 + sx / sd), r1(f.y0 + sy / sd)] });
    }
    return out.sort((p, q) => q.pixels - p.pixels);
}

/** The lid's shade in one eye: how much it darkens (levels), how much of it lies below the eye's middle, and how far
 *  down its lower end is (eyeball radii below the eye's middle; above is negative). `f` is without-shade minus with. */
function shade(f, eye) {
    const rows = new Float32Array(f.h);
    let most = 0, total = 0, below = 0;
    for (let y = 0; y < f.h; y++) {
        for (let x = 0; x < f.w; x++) {
            const v = f.d[y * f.w + x];
            if (v <= 1) continue;
            rows[y] += v; total += v; most = Math.max(most, v);
            if (f.y0 + y > eye.c[1]) below += v;
        }
    }
    const top = Math.max(...rows);
    let low = null;
    for (let y = 0; y < f.h; y++) if (top > 0 && rows[y] >= 0.05 * top) low = y;
    return { most: r1(most), below: total ? r3(below / total) : null, lowEnd: low === null ? null : r3((f.y0 + low - eye.c[1]) / eye.r) };
}

const most = (f) => { let m = 0; for (const v of f.d) m = Math.max(m, Math.abs(v)); return r1(m); };
const mean = (f) => { let t = 0; for (const v of f.a) t += v; return r1(t / f.a.length); };
const far = (p, q, r) => r3(Math.hypot(p[0] - q[0], p[1] - q[1]) / r);

/** Measures one look (the rig map's own, or the spoiled one over it) and says which parts pass. */
async function measure(s, dir, over, T) {
    // the face camera, straight into the sockets, drawn so the two eyes fill most of the picture
    const first = (await runPart(s.page, 'pose', { ...VIEW, fov: 6 })).eyesAt;
    if (!first) return null;
    const [W, H] = first.canvas, e0 = Object.values(first.eyes);
    const span = Math.abs(e0[0].c[0] - e0[e0.length - 1].c[0]) + 2 * e0[0].r;
    const fov = (2 * Math.atan(Math.tan((6 * Math.PI) / 360) / Math.min((0.84 * W) / span, (0.4 * H) / e0[0].r)) * 180) / Math.PI;
    const view = { ...VIEW, fov };
    const off = { ...over, glint_strength: 0 }, bare = { ...off, shade_strength: 0 };
    const three = async (name, pose, withBare = false) => ({
        a: await shot(s, dir, name, { ...view, ...pose, wet: over }),
        b: await shot(s, dir, name + '-no-catchlight', { ...view, ...pose, wet: off }),
        c: withBare ? await shot(s, dir, name + '-no-shade', { ...view, ...pose, wet: bare }) : null
    });
    const rest = await three('rest', {}, true);
    const again = await shot(s, dir, 'rest-again', { ...view, wet: over });
    const left = await three('look-left-8', { gaze: [8, 0, 2] }), right = await three('look-right-8', { gaze: [-8, 0, 2] });
    const half = await three('lids-half', { lids: 0.5 }, true);
    const down = await three('look-down-16', { gaze: [0, -16, 2] });
    const dark = await three('no-sky', { sky: false });
    await runPart(s.page, 'pose', { ...view });         // the sky and the rig map's own look back

    const sides = Object.keys(rest.a.eyes);
    const eyes = {}, fails = { soft: [], fixed: [], out: [], shade: [], noSky: [] };
    for (const side of sides) {
        const eye = rest.a.eyes[side];
        const fr = lighter(rest.a, rest.b, eye), sp = spots(fr, T.level), one = sp[0];
        const e = eyes[side] = { middle: eye.c, radius_px: eye.r, iris_px: eye.iris, twice: most(lighter(rest.a, again, eye)), rest: { spots: sp.length, ...(one || {}) } };
        if (e.twice > T.twice_max) fails.soft.push(`${side}: the same picture drawn twice differs by ${e.twice} levels`);
        if (sp.length !== 1) fails.soft.push(`${side}: ${sp.length} spots at rest`);
        if (one) {
            e.rest.halfOfIris = r3(Math.sqrt(one.half[0] * one.half[1]) / (2 * eye.iris));
            e.rest.fromItsPlace = far(one.at, eye.glint, eye.r);
            if (one.peak > T.peak_max) fails.soft.push(`${side}: brightest level ${one.peak}`);
            if (one.flatTop > T.flat_top_max) fails.soft.push(`${side}: flat top ${one.flatTop}`);
            if (e.rest.halfOfIris < T.half_of_iris[0] || e.rest.halfOfIris > T.half_of_iris[1]) fails.soft.push(`${side}: ${e.rest.halfOfIris} of the iris across`);
            if (e.rest.fromItsPlace > T.place_r) fails.soft.push(`${side}: ${e.rest.fromItsPlace} radii from its place`);
        }
        // fixed in the socket: the eye turns 8 degrees each way and the spot stays where it was
        e.turned = {};
        for (const [name, t] of [['left', left], ['right', right]]) {
            const st = spots(lighter(t.a, t.b, t.a.eyes[side]), T.level);
            const moved = st[0] && one ? far(st[0].at, one.at, eye.r) : null;
            e.turned[name] = { spots: st.length, spotMoved: moved, pupilMoved: far(t.a.eyes[side].pupil, eye.pupil, eye.r) };
            if (st.length !== 1 || moved === null || moved > T.fixed_r) fails.fixed.push(`${side} looking ${name}: ${st.length} spots, moved ${moved}`);
        }
        // out under the lid: no spot with the lids half shut, none looking 16 degrees down
        e.under = {};
        for (const [name, t] of [['lidsHalf', half], ['down16', down]]) {
            const f = lighter(t.a, t.b, t.a.eyes[side]), st = spots(f, T.level);
            e.under[name] = { spots: st.length, most: most(f) };
            if (st.length) fails.out.push(`${side} ${name}: a spot ${st[0].rise} levels lighter`);
        }
        // the lid's shade: there at rest, all of it above the eye's middle, and lower when the lid is lower
        const s0 = shade(lighter(rest.c, rest.b, eye), eye), s1 = shade(lighter(half.c, half.b, half.a.eyes[side]), half.a.eyes[side]);
        e.shade = { rest: s0, lidsHalf: s1, drop: s0.lowEnd !== null && s1.lowEnd !== null ? r3(s1.lowEnd - s0.lowEnd) : null };
        if (s0.most < T.shade_min) fails.shade.push(`${side}: darkens by ${s0.most} levels`);
        if (s0.below === null || s0.below > T.shade_below) fails.shade.push(`${side}: ${s0.below} of it below the eye's middle`);
        if (e.shade.drop === null || e.shade.drop < T.shade_drop_r) fails.shade.push(`${side}: lower end drops ${e.shade.drop} radii`);
        // no sky at all: the same one spot in the same place
        const fd = lighter(dark.a, dark.b, dark.a.eyes[side]), sd = spots(fd, T.level);
        e.noSky = { spots: sd.length, ...(sd[0] ? { rise: sd[0].rise, peak: sd[0].peak, moved: one ? far(sd[0].at, one.at, eye.r) : null } : {}), eyeLevel: mean(fd), eyeLevelWithSky: mean(fr) };
        if (sd.length !== 1 || !one || e.noSky.moved > T.fixed_r) fails.noSky.push(`${side}: ${sd.length} spots with no sky, moved ${e.noSky.moved}`);
    }
    return { fov: r3(fov), glassLit: rest.a.glassLit, eyes, fails };
}

/**
 * Adds the wet-eye check to the result of the page's checks. A normal run gets one more item (`wetEyes`) and new
 * totals; a spoiled run gets `wetEyes` (which parts failed on the spoiled look) and its `ok` asks for all four.
 */
export async function wetEyes(s, o, args, result) {
    if (!result || result.error) return result;
    const dir = path.join(o.out, 'wet-eyes' + (o.copy !== 'web' ? '-' + o.copy : '') + (o.tag ? '-' + o.tag : ''));
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const m = await measure(s, dir, args.spoil ? SPOILED : null, WET_TOL);
    if (args.spoil) {
        if (!m) { result.wetEyes = { note: 'this model has no eye glass: nothing to spoil' }; return result; }
        const failed = Object.entries(m.fails).filter(([k, v]) => k !== 'noSky' && v.length).map(([k]) => k);
        result.wetEyes = { pass: failed.length === 0, failedParts: failed, expect: 'soft, fixed, out and shade all fail', fails: m.fails };
        result.ok = result.ok && failed.length === 4;
        return result;
    }
    const what = 'each eye has one soft catchlight, fixed in its socket, that goes out under the lid, the lid casts its shade, the eye glass takes no lights, and all of it holds with no sky (pictures drawn with and without them)';
    const item = !m ? { check: 'wetEyes', what, pass: null, note: 'this model has no eye glass' }
        : { check: 'wetEyes', what, pass: !m.glassLit && Object.values(m.fails).every((v) => !v.length), glassTakesLights: m.glassLit, fails: m.fails, eyes: m.eyes, fov: m.fov, pictures: path.relative(o.out, dir), tolerances: WET_TOL };
    result.items.push(item);
    result.passed = result.items.filter((i) => i.pass === true).length;
    result.failed = result.items.filter((i) => i.pass === false).length;
    result.skipped = result.items.filter((i) => i.pass === null).length;
    result.allPass = result.failed === 0;
    result.summary.push(item.pass === null ? `SKIP  ${item.check}: not checked, ${item.note}` : `${item.pass ? 'PASS' : 'FAIL'}  ${item.check}: ${item.what}`);
    return result;
}
