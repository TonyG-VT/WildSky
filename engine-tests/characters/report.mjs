#!/usr/bin/env node
// Gathers the proof's results (out/*.json) into out/REPORT.md: every mark with its numbers, and the films with
// their shake check. Judgement (whose fault a miss is) is written by hand in RESULTS.md beside it.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, 'out');
const read = (name) => { const f = path.join(OUT, name + '.json'); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; };
const lines = [];
const say = (s = '') => lines.push(s);
const yes = (b) => (b === true ? 'pass' : b === false ? 'FAIL' : b === null || b === undefined ? 'not run' : String(b));

say('# Engine proof 1, characters: results');
say();
say(`Made ${new Date().toISOString()} by report.mjs from engine-tests/characters/out/.`);
say();
const load = read('p1_load');
if (load) say(`Device: ${load.device?.deviceType} (isWebGPU ${load.device?.isWebGPU}), ${load.device?.renderer}, engine ${load.device?.engine}; load average at the run ${load.loadavg}.`);
say();
say('## P1. The rigs on WebGPU');
const fs1 = ['skywright', 'rafi'].map((id) => read(`p1_faithful-${id}`)?.result);
const gpu = read('p1_gpu')?.result, cost = read('p1_cost')?.result;
say(`- 1. WebGPU: ${yes(load?.device?.isWebGPU)}`);
say(`- 2. Load whole: ${yes(load && Object.values(load.result.characters).every((c) => c.bones === 82 && c.allCurvesBound) && !load.pageErrors.length)}`);
say(`- 3. Faithful playback: ${yes(fs1.every((r) => r?.pass))} (worst ${fs1.map((r) => r ? `${r.id} ${r.worstMm} mm / ${r.worstDeg} deg over ${r.frames} frames` : 'not run').join('; ')})`);
say(`- 4. GPU skinning: ${yes(gpu?.pass)} (worst IoU ${gpu?.worstIou})`);
say(`- 5. Cost: ${yes(cost?.pass)} (20 characters: animation and palette ${cost?.animAndPaletteMsP95} ms p95, frame ${cost?.frameMsP95} ms p95, ${cost?.over17} frames over 17 ms, GPU ${cost?.gpuMsP50} ms p50)`);
say();
say('## P2. Feet on slopes');
for (const tag of ['skywright', 'rafi', 'sky_full', 'rafi_full', 'rafi-shared', 'skywright-shared']) {
    const r = read(`p2_slopes-${tag}`)?.result;
    if (!r) { say(`- ${tag}: not run`); continue; }
    say(`- ${tag}: ${Object.entries(r.marks).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}`);
    for (const x of r.list.filter((x) => Object.values(x.marks).some((v) => v === false))) {
        say(`  - ${x.clip} ${x.slope} deg ${x.dir}: fails ${Object.entries(x.marks).filter(([, v]) => v === false).map(([k]) => k).join(', ')}; contact ${x.contactMm.join('..')} mm, tilt ${x.tiltWorstDeg} deg, slide ${x.slideWorstMm} mm, added pitch/roll ${x.addPitchWorstDeg}/${x.addRollWorstDeg} deg (slope turn ${x.slopePitchWorstDeg}/${x.slopeRollWorstDeg}; file tilt ${x.fileTiltDeg.L}/${x.fileTiltDeg.R}), leg share ${x.legShareWorst}, knee ${x.kneeOffWorstDeg} deg, joint jump ${x.jointJumpWorstDeg} deg, hip step ${x.dropStepWorstMm} mm`);
    }
}
say();
say('## P3. Hands on the trellis rungs');
for (const tag of ['p3_climb', 'p3_climb-keys']) {
    const r = read(tag)?.result;
    if (!r) { say(`- ${tag}: not run`); continue; }
    say(`- ${tag === 'p3_climb' ? 'at 60 frames a second' : "on the clip's own keys (30 a second)"}: ${Object.entries(r.marks).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}; grip misses ${r.gripMissFrames} of ${r.heldHandFrames} held hand-frames, worst inside ${r.worstInsideHeldMm} mm, palm ${r.worstPalmGapMm} mm, fingers ${JSON.stringify(r.worstFingerGapMm)}; clearance worst ${r.clearWorstMm} mm (${r.clearWhere?.clip} ${r.clearWhere?.part}); drift ${JSON.stringify(r.drift)}; worst join excess ${r.worstJoinExcessMm} mm`);
}
say();
say('## P4. Hands on the barrel');
for (const tag of ['skywright', 'rafi-shared']) {
    const r = read(`p4_push-${tag}`)?.result;
    if (!r) { say(`- ${tag}: not run`); continue; }
    say(`- ${tag}: ${Object.entries(r.marks).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}; hand misses ${r.handContactMissFrames}, inside ${r.worstInsideMm} mm, palm ${r.worstPalmGapMm} mm, fingers ${JSON.stringify(r.worstFingerGapMm)}, other skin ${r.otherSkinWorstMm} mm, palm drift ${JSON.stringify(r.palmDriftMm)} mm, elbow ${r.elbowBendDeg.join('..')} deg (up ${r.elbowUpFrames}, back ${r.elbowBackFrames}), arm share ${r.armShareWorst}, feet misses ${r.feetContactMissFrames}, boot ${r.bootDeepestMm} mm, slide ${r.feetSlideMm} mm`);
}
say();
say("## P5. The mantle's root motion");
for (const tag of ['skywright', 'rafi-shared']) {
    const r = read(`p5_mantle-${tag}`)?.result;
    if (!r) { say(`- ${tag}: not run`); continue; }
    say(`- ${tag}: ${Object.entries(r.marks).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}; lossless ${r.losslessWorstMm} mm, pop ${r.popWorstMm} mm, fade slide ${JSON.stringify(r.fadeSlideMm)} mm, feet at the end ${JSON.stringify(r.feetEndMm)} mm, ledge ${r.ledgeInWorstMm} mm, palm misses ${r.palmMissFrames} of ${r.palmFrames}`);
}
say();
say('## P6. Clips shared by both rigs');
const p6 = read('p6_shared')?.result;
if (!p6) say('- not run');
else for (const p of p6.pairs) {
    say(`- ${p.from} to ${p.to} (hip ratio ${p.hipRatio}): ${Object.entries(p.marks).map(([k, v]) => `${k} ${yes(v)}`).join(', ')}; worst bone length ${Math.max(...p.perClip.map((c) => c.boneLengthWorstMm))} mm, worst direction ${Math.max(...p.perClip.map((c) => c.directionWorstDeg))} deg over ${p.clips} clips; hand poses ${p.hands.length}, others moved at most ${Math.max(...p.hands.map((h) => h.othersMovedDeg))} deg`);
}
say();
say('## Films');
for (const f of ['rigs', 'slopes', 'climb', 'barrel', 'mantle', 'shared']) {
    const r = read(`film-${f}`)?.result;
    if (!r) { say(`- ${f}: not made`); continue; }
    const sh = Array.isArray(r.shake) ? r.shake[0] : null;
    say(`- ${f}: ${r.film}, ${r.seconds} s, shake ${sh ? `${sh.verdict} (fps ${sh.fps}, jitter ${sh.jitter}, reversals ${sh.reversals_per_s} a second, repeated ${sh.repeated})` : JSON.stringify(r.shake).slice(0, 120)}`);
}
fs.writeFileSync(path.join(OUT, 'REPORT.md'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
