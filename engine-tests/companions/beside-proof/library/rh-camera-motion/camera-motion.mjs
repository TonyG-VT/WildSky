#!/usr/bin/env node
// camera-motion.mjs: turns a per-frame camera log into turn, jolt and lens numbers, and flags frames over a bar.
//
// What it measures, frame by frame (frame i against i-1 and i-2):
//   turn        the angle between the two frames' look directions, degrees a frame
//   turnChange  how much that turn changed from the frame before (a "snap" of the look), degrees
//   jolt        the second difference of the camera's position, |p(i) - 2 p(i-1) + p(i-2)| (world units)
//   fovChange   how much the field of view changed in a frame
//   step        how far the camera moved in a frame (world units)
// mostTurnDegPerFrame, mostTurnChangeDeg and mostJoltUnits are computed the way Riverheart's
// cutscene film tool computes them (tools/cinema/film.mjs, smoothness()), except that the turn into
// frame 1 also counts here. A log with a null pose (no camera that frame) skips the frames it touches.
//
// How to run it (Node 18+, no packages):
//   node camera-motion.mjs POSES.json [--height H] [--fps 60]
//        [--cut-turn DEG] [--cut-step UNITS]                         frames past either are cuts: listed, and left out of the numbers
//        [--max-turn DEG] [--max-turn-change DEG] [--max-jolt UNITS] [--max-fov-change N]   bars: frames over them are listed
//        [--json OUT.json] [--series]                                write the report (with every frame's numbers when --series)
// POSES.json: a JSON array of poses, { "poses": [...] }, { "frames": [{ "pose": ... }] }, or NDJSON (one per line).
// A pose is { "position": {x,y,z}, "target": {x,y,z}, "fov": number }; fov may be left out.
// --height H adds jolt and step as parts of the character's height. A bar may be written as
// "0.05H" (a part of --height). Exit code: 0 when no frame is over a bar given, 1 when one is, 2 on bad input.
//
// Where it came from: the smoothness() function in Riverheart's tools/cinema/film.mjs (TonyG-VT/riverheart,
// main 87bc55b, 2026-11-26), made into a reader for any saved log, with cut handling and bars added.
// Riverheart's own bars live in its tests (test/cinema/cinema.test.ts: look turn under 2.0 degrees a
// frame, turn change under 0.35, acceleration under 0.05 of the character's height, lens change under 0.6); they are
// its choices, not defaults here. Proven by selftest.mjs (known motions, and the same numbers as
// film.mjs's own function on the same poses).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const DEG = 180 / Math.PI;

function unitLook(p) {
    const x = p.target.x - p.position.x, y = p.target.y - p.position.y, z = p.target.z - p.position.z;
    const n = Math.hypot(x, y, z) || 1;
    return { x: x / n, y: y / n, z: z / n };
}

function angle(a, b) {
    const d = a.x * b.x + a.y * b.y + a.z * b.z;
    return Math.acos(Math.max(-1, Math.min(1, d))) * DEG;
}

const ok = (p) => !!p && !!p.position && !!p.target && [p.position.x, p.position.y, p.position.z, p.target.x, p.target.y, p.target.z].every(Number.isFinite);

/** Reads a log's text into an array of poses (null where a frame has none). */
export function readPoses(text) {
    const trimmed = text.trim();
    let items;
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
        try {
            const data = JSON.parse(trimmed);
            items = Array.isArray(data) ? data : data.poses ?? data.frames ?? null;
        } catch {
            items = null;
        }
    }
    if (!items) items = trimmed.split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));
    return items.map((it) => {
        const p = it && it.pose !== undefined ? it.pose : it;
        return ok(p) ? p : null;
    });
}

/**
 * The numbers for a list of poses. options: { cutTurn, cutStep } (frames past either are cuts).
 * Returns { frames, cuts, series, worst } where worst[name] = { value, frame }.
 */
export function measure(poses, options = {}) {
    const n = poses.length;
    const series = { turn: new Array(n).fill(null), turnChange: new Array(n).fill(null), jolt: new Array(n).fill(null), fovChange: new Array(n).fill(null), step: new Array(n).fill(null) };
    const cuts = [];
    const isCut = new Array(n).fill(false);
    for (let i = 1; i < n; i++) {
        const a = poses[i - 1], b = poses[i];
        if (!a || !b) continue;
        const turn = angle(unitLook(a), unitLook(b));
        const step = Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y, b.position.z - a.position.z);
        series.turn[i] = turn;
        series.step[i] = step;
        if (Number.isFinite(a.fov) && Number.isFinite(b.fov)) series.fovChange[i] = Math.abs(b.fov - a.fov);
        if ((options.cutTurn !== undefined && turn > options.cutTurn) || (options.cutStep !== undefined && step > options.cutStep)) {
            isCut[i] = true;
            cuts.push({ frame: i, turn: +turn.toFixed(3), step: +step.toFixed(4) });
        }
    }
    for (let i = 2; i < n; i++) {
        const a = poses[i - 2], b = poses[i - 1], c = poses[i];
        if (!a || !b || !c) continue;
        // a second difference or a change of turn that spans a cut measures the cut, not the move
        if (isCut[i] || isCut[i - 1]) continue;
        series.turnChange[i] = Math.abs(series.turn[i] - series.turn[i - 1]);
        series.jolt[i] = Math.hypot(c.position.x - 2 * b.position.x + a.position.x, c.position.y - 2 * b.position.y + a.position.y, c.position.z - 2 * b.position.z + a.position.z);
    }
    const worst = {};
    for (const [name, values] of Object.entries(series)) {
        let value = null, frame = null;
        values.forEach((x, i) => {
            if (x === null || (isCut[i] && name !== 'step')) return;
            if (value === null || x > value) { value = x; frame = i; }
        });
        worst[name] = { value, frame };
    }
    return { frames: n, cuts, series, worst };
}

function parseBar(text, height) {
    if (text === undefined) return undefined;
    const s = String(text).trim();
    if (/h$/i.test(s)) {
        if (!(height > 0)) throw new Error(`a bar of ${s} needs --height`);
        return Number(s.slice(0, -1)) * height;
    }
    const x = Number(s);
    if (!Number.isFinite(x)) throw new Error(`not a number: ${s}`);
    return x;
}

function main(argv) {
    const args = argv.slice(2);
    const VALUED = new Set(['height', 'fps', 'cut-turn', 'cut-step', 'max-turn', 'max-turn-change', 'max-jolt', 'max-fov-change', 'json']);
    const values = {};
    let file;
    for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a.startsWith('--')) {
            const name = a.slice(2);
            if (VALUED.has(name)) values[name] = args[++i];
            else if (name !== 'series') { console.error(`camera-motion: unknown option ${a}`); return 2; }
        } else if (file === undefined) file = a;
    }
    const opt = (name) => values[name];
    if (!file) {
        console.error('usage: node camera-motion.mjs POSES.json [--height H] [--fps 60] [--cut-turn DEG] [--cut-step UNITS] [--max-turn DEG] [--max-turn-change DEG] [--max-jolt UNITS|NH] [--max-fov-change N] [--json OUT] [--series]');
        return 2;
    }
    let poses;
    try {
        poses = readPoses(readFileSync(file, 'utf8'));
    } catch (error) {
        console.error(`camera-motion: can't read ${file}: ${error.message}`);
        return 2;
    }
    const height = opt('height') === undefined ? undefined : Number(opt('height'));
    const fps = Number(opt('fps') ?? 60);
    let bars;
    try {
        bars = {
            turn: parseBar(opt('max-turn'), height),
            turnChange: parseBar(opt('max-turn-change'), height),
            jolt: parseBar(opt('max-jolt'), height),
            fovChange: parseBar(opt('max-fov-change'), height)
        };
    } catch (error) {
        console.error(`camera-motion: ${error.message}`);
        return 2;
    }
    const cutTurn = opt('cut-turn') === undefined ? undefined : Number(opt('cut-turn'));
    const cutStep = opt('cut-step') === undefined ? undefined : parseBar(opt('cut-step'), height);
    const m = measure(poses, { cutTurn, cutStep });
    const usable = poses.filter(Boolean).length;
    if (usable < 3) {
        console.error(`camera-motion: ${file} has ${usable} usable poses; at least 3 are needed`);
        return 2;
    }
    const at = (frame) => (frame === null ? '' : ` at frame ${frame} (${(frame / fps).toFixed(2)} s)`);
    const fmt = (x, d) => (x === null ? 'none' : x.toFixed(d));
    const w = m.worst;
    const report = {
        file, frames: m.frames, usable, fps, height: height ?? null,
        mostTurnDegPerFrame: w.turn.value === null ? null : +w.turn.value.toFixed(3),
        mostTurnChangeDeg: w.turnChange.value === null ? null : +w.turnChange.value.toFixed(3),
        mostJoltUnits: w.jolt.value === null ? null : +w.jolt.value.toFixed(4),
        mostFovChange: w.fovChange.value === null ? null : +w.fovChange.value.toFixed(3),
        mostStepUnits: w.step.value === null ? null : +w.step.value.toFixed(4),
        worstFrames: { turn: w.turn.frame, turnChange: w.turnChange.frame, jolt: w.jolt.frame, fovChange: w.fovChange.frame, step: w.step.frame },
        cuts: m.cuts,
        bars: {},
        over: {}
    };
    if (height > 0) {
        report.mostJoltHeights = w.jolt.value === null ? null : +(w.jolt.value / height).toFixed(5);
        report.mostStepHeights = w.step.value === null ? null : +(w.step.value / height).toFixed(5);
    }
    console.log(`${file}: ${m.frames} frames (${usable} with a pose)${m.cuts.length ? `, ${m.cuts.length} cut${m.cuts.length > 1 ? 's' : ''} left out (frames ${m.cuts.map((c) => c.frame).join(', ')})` : ''}`);
    console.log(`  most turn       ${fmt(w.turn.value, 3)} deg a frame${at(w.turn.frame)}`);
    console.log(`  most turn change ${fmt(w.turnChange.value, 3)} deg${at(w.turnChange.frame)}`);
    console.log(`  most jolt       ${fmt(w.jolt.value, 4)} units${height > 0 && w.jolt.value !== null ? ` (${(w.jolt.value / height).toFixed(5)} H)` : ''}${at(w.jolt.frame)}`);
    console.log(`  most lens change ${fmt(w.fovChange.value, 3)}${at(w.fovChange.frame)}`);
    console.log(`  most step       ${fmt(w.step.value, 4)} units a frame${at(w.step.frame)}`);
    let broken = 0;
    for (const [name, bar] of Object.entries(bars)) {
        if (bar === undefined) continue;
        report.bars[name] = bar;
        const frames = [];
        m.series[name].forEach((x, i) => { if (x !== null && !(m.cuts.some((c) => c.frame === i)) && x >= bar) frames.push(i); });
        report.over[name] = frames;
        if (frames.length) {
            broken++;
            const shown = frames.slice(0, 20).join(', ') + (frames.length > 20 ? `, ... (${frames.length} in all)` : '');
            console.log(`  OVER ${name} bar ${bar}: frames ${shown}`);
        } else {
            console.log(`  ok   ${name} under ${bar} on every frame`);
        }
    }
    if (args.includes('--series')) report.series = m.series;
    const out = opt('json');
    if (out) writeFileSync(out, JSON.stringify(report, null, 2));
    return broken ? 1 : 0;
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) process.exit(main(process.argv));
