// The critic material and the letter key (kit/m1-scoring.yaml visuals.blind, equal_completeness,
// feel.checklist.how; kit/m1-roost.yaml gates.visual_review; kit/harness/DESIGN.md §9.6), on two made-up builds
// whose stills and clip come from ffmpeg's colour and test sources, with each build's name planted in the files'
// metadata: a pack folder holds only lettered files and the prompt, nothing the harness writes or prints puts a
// letter beside a build until the key opens, and the verdicts settle as the spec says (two critics, a third on
// a disagreement, four tries for each verdict needed, a line or item left out for every build alike).

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32 } from 'node:zlib';
import { FFMPEG, gateReview, itemStatus, makePack, openBlockers, openKey, readChecklist, readKey, readPacks, recordVerdict, settle, writeChecklist } from '../../report/letters.mjs';
import { readPng } from '../../report/png.mjs';
import { runReport } from '../../report/report.mjs';
import { loadScoring, loadSpec, reviewLines } from '../../report/spec.mjs';
import { NODE_DIR } from '../../lib/paths.mjs';
import { endLine, scratch, writeKit, writeRun } from './fixtures.mjs';

const FFPROBE = '/opt/homebrew/bin/ffprobe';
const BUILDS = { 'alpha-team-build': 'red', 'beta-team-build': 'blue' };
const NAMES = Object.keys(BUILDS);
const RGB = { red: [255, 0, 0], blue: [0, 0, 255] };

let tmp;
let kit;
let runsRoot;
const spec = loadSpec();
const scoring = loadScoring();
const g14Lines = reviewLines(spec, spec.gates.find((g) => g.number === 14).id);
const G14 = spec.gates.find((g) => g.number === 14).id;

function ff(args) {
  const r = spawnSync(FFMPEG, ['-v', 'error', '-y', ...args], { encoding: 'utf8' });
  assert.equal(r.status, 0, `ffmpeg: ${r.stderr}`);
}

/** A still from ffmpeg's colour source, with a tEXt chunk naming the build planted after IHDR (what the pack must drop). */
function stillPng(path, colour, tag) {
  ff(['-f', 'lavfi', '-i', `color=c=${colour}:s=64x36`, '-frames:v', '1', path]);
  const buf = readFileSync(path);
  const type = Buffer.from('tEXt', 'latin1');
  const data = Buffer.from(`Comment\0made by ${tag}`, 'latin1');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  const at = 8 + 25; // the signature and IHDR
  writeFileSync(path, Buffer.concat([buf.subarray(0, at), len, type, data, crc, buf.subarray(at)]));
}

function chunkTypes(path) {
  const buf = readFileSync(path);
  const out = [];
  for (let off = 8; off + 8 <= buf.length; ) {
    const n = buf.readUInt32BE(off);
    out.push(buf.toString('latin1', off + 4, off + 8));
    off += 12 + n;
  }
  return out;
}

const namesIn = (text) => NAMES.filter((n) => text.includes(n));

before(async () => {
  tmp = scratch('letters');
  kit = await writeKit(tmp.dir);
  runsRoot = join(tmp.dir, 'runs');
  for (const [name, colour] of Object.entries(BUILDS)) {
    // the G14 sweep's stills (a gate pack takes every still of the run)
    const sweep = writeRun(runsRoot, { job: 'check', sequence: 'g14-sweep', build: name, kit, mode: 'check' }, { 'probe/end.ndjson': [endLine({ sequence: 'g14-sweep', mode: 'check' })] });
    mkdirSync(join(sweep.dir, 'capture', 'stills'), { recursive: true });
    const frames = [];
    for (let i = 1; i <= 3; i++) {
      stillPng(join(sweep.dir, 'capture', 'stills', `sweep-${i}.png`), colour, name);
      frames.push({ n: i * 10, still: { file: `stills/sweep-${i}.png`, name: `collision-post-${i}` } });
    }
    writeFileSync(join(sweep.dir, 'capture', 'frames.ndjson'), frames.map((f) => JSON.stringify(f)).join('\n') + '\n');
    // the R1 capture: 12 stills, of which the route file names three for the critics, and a clip
    const cap = writeRun(runsRoot, { job: 'capture', sequence: 'R1-vista', build: name, kit, mode: 'capture' }, { 'probe/end.ndjson': [endLine({ sequence: 'R1-vista', mode: 'capture' })] });
    mkdirSync(join(cap.dir, 'capture', 'stills'), { recursive: true });
    const capFrames = [];
    for (let i = 1; i <= 12; i++) {
      const id = `r1-${String(i).padStart(2, '0')}`;
      stillPng(join(cap.dir, 'capture', 'stills', `${id}.png`), colour, name);
      capFrames.push({ n: i * 30, still: { file: `stills/${id}.png`, name: id } });
    }
    writeFileSync(join(cap.dir, 'capture', 'frames.ndjson'), capFrames.map((f) => JSON.stringify(f)).join('\n') + '\n');
    ff(['-f', 'lavfi', '-i', `testsrc=size=64x36:rate=30:duration=1`, '-metadata', `title=${name}`, '-metadata', `comment=${name}`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', join(cap.dir, 'capture', 'video.mp4')]);
    writeFileSync(join(cap.dir, 'capture.json'), JSON.stringify({ format: 'm1-capture/1', video: { file: 'capture/video.mp4' } }));
  }
});
after(() => tmp?.remove());

const buildList = () => NAMES.map((name) => ({ name, dir: join(runsRoot, name) }));
let jCount = 0;
function judgingDir() {
  jCount += 1;
  const dir = join(tmp.dir, `judging-${jCount}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}
const packsOut = () => join(tmp.dir, `packs-${jCount}`);
const gatePack = (judging) => makePack({ kind: 'gate', gate: 'G14', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data });
const buildOf = (judging, pack, letter) => readKey(judging).find((k) => k.pack === pack && k.letter === letter).build;

describe('a pack: lettered files and the prompt, nothing that names a build', () => {
  test("a gate pack holds the stills saved again with no metadata, under letters drawn afresh, and the review's lines", async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    assert.equal(r.letters.length, 2);
    assert.deepEqual(r.missing, []);
    const files = readdirSync(r.dir).sort();
    assert.deepEqual(files.filter((f) => f !== 'prompt.md').every((f) => /^[A-Z]-\d{2}\.png$/.test(f)), true, files.join(', '));
    assert.equal(files.length, 7);
    for (const f of files) {
      const text = readFileSync(join(r.dir, f), 'latin1');
      assert.deepEqual(namesIn(text), [], `${f} names a build`);
      if (!f.endsWith('.png')) continue;
      const chunks = chunkTypes(join(r.dir, f));
      for (const t of ['tEXt', 'iTXt', 'zTXt', 'tIME', 'eXIf']) assert.ok(!chunks.includes(t), `${f} keeps a ${t} chunk`);
      // the letter's stills are its own build's: the key holds the only link
      const img = readPng(join(r.dir, f));
      const want = RGB[BUILDS[buildOf(judging, r.pack, f[0])]];
      assert.deepEqual([...img.data.subarray(0, 3)].map((x) => Math.round(x / 255) * 255), want);
    }
    const prompt = readFileSync(join(r.dir, 'prompt.md'), 'utf8');
    for (const line of g14Lines) assert.ok(prompt.includes(line), `the prompt lacks the review line: ${line}`);
    assert.match(prompt, /Never name or guess the engine/);
    assert.match(prompt, new RegExp(`${r.letters[0]}-01\\.png`));
    // the key: mode 600, the only place a letter meets a build
    const keyPath = join(judging, 'key.ndjson');
    assert.equal(statSync(keyPath).mode & 0o777, 0o600);
    assert.deepEqual(readKey(judging).map((k) => k.build).sort(), NAMES);
    const packsText = readFileSync(join(judging, 'packs.json'), 'utf8');
    assert.deepEqual(namesIn(packsText), []);
    const p = readPacks(judging).packs[r.pack];
    assert.equal(p.lines, g14Lines.length);
    assert.deepEqual(p.letters, r.letters);
    // a second pack draws its letters afresh, with no record linking them to the first's
    const r2 = await gatePack(judging);
    assert.notEqual(r2.pack, r.pack);
    assert.equal(readKey(judging).length, 4);
  });

  test("a stills pack takes the route file's critic stills; a motion pack re-encodes the clip with its tags gone", async () => {
    const judging = judgingDir();
    const s = await makePack({ kind: 'stills', route: 'R1', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data });
    const files = readdirSync(s.dir).sort();
    assert.deepEqual(files, [...s.letters.flatMap((L) => [`${L}-01.png`, `${L}-02.png`, `${L}-03.png`]), 'prompt.md'].sort());
    assert.equal(readFileSync(join(s.dir, 'prompt.md'), 'utf8').trim(), scoring.prompts.stills.trim());
    assert.equal(readPacks(judging).packs[s.pack].kind, 'stills');
    const m = await makePack({ kind: 'motion', route: 'R1-vista', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data });
    const clips = readdirSync(m.dir).filter((f) => f.endsWith('.mp4')).sort();
    assert.deepEqual(clips, m.letters.map((L) => `${L}.mp4`));
    for (const c of clips) {
      const bytes = readFileSync(join(m.dir, c), 'latin1');
      assert.deepEqual(namesIn(bytes), [], `${c} names a build`);
      const probe = spawnSync(FFPROBE, ['-v', 'error', '-show_entries', 'format_tags:stream=codec_name,pix_fmt', '-of', 'json', join(m.dir, c)], { encoding: 'utf8' });
      const info = JSON.parse(probe.stdout);
      assert.equal(info.streams[0].codec_name, 'h264');
      assert.equal(info.streams[0].pix_fmt, 'yuv420p');
      assert.ok(!info.format?.tags?.title && !info.format?.tags?.comment, JSON.stringify(info.format?.tags));
    }
  });

  test('m1 letters prints the pack and its letters, never a build; --open stays closed while anything is unsettled', () => {
    const judging = judgingDir();
    const env = { ...process.env, M1_HOME: join(tmp.dir, 'home') };
    const m1 = (...a) => spawnSync(process.execPath, [join(NODE_DIR, 'bin', 'm1.mjs'), ...a], { encoding: 'utf8', env, cwd: NODE_DIR });
    const r = m1('letters', '--pack', 'gate', '--gate', 'G14', '--builds', NAMES.map((n) => `${n}=${join(runsRoot, n)}`).join(','), '--out', packsOut(), '--judging', judging, '--kit-data', kit.path);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^pack gate-G14-\S+: 2 lettered build\(s\) \([A-Z], [A-Z]\) in /);
    assert.deepEqual(namesIn(r.stdout + r.stderr), []);
    const open = m1('letters', '--open', '--judging', judging);
    assert.equal(open.status, 3);
    assert.match(open.stdout, /the key stays closed/);
    assert.deepEqual(namesIn(open.stdout + open.stderr), []);
    assert.ok(!existsSync(join(judging, 'key-opened.json')));
  });
});

describe('verdicts: two critics, a third on a disagreement, four tries for each verdict needed', () => {
  test('settle(): the verdict two critics agree on; a third when they disagree; a set-aside critic never counts', () => {
    const v = (critic, result) => ({ critic, result });
    const none = new Set();
    assert.deepEqual(settle([v('a', 'pass'), v('b', 'pass')], none), { result: 'pass', needs: null });
    assert.deepEqual(settle([v('a', 'fail'), v('b', 'fail')], none), { result: 'fail', needs: null });
    assert.deepEqual(settle([v('a', 'pass'), v('b', 'fail')], none), { result: null, needs: 'a third critic (the first two disagree)' });
    assert.deepEqual(settle([v('a', 'pass'), v('b', 'fail'), v('c', 'fail')], none), { result: 'fail', needs: null });
    assert.deepEqual(settle([v('a', 'pass')], none), { result: null, needs: '1 more critic verdict(s)' });
    assert.deepEqual(settle([v('a', 'pass'), v('b', 'pass')], new Set(['a'])), { result: null, needs: '1 more critic verdict(s)' });
    // a critic's later verdict replaces its earlier one
    assert.deepEqual(settle([v('a', 'fail'), v('a', 'pass'), v('b', 'pass')], none), { result: 'pass', needs: null });
    // up to four tries for each verdict still needed, then left out
    const asides = (n) => new Set(Array.from({ length: n }, (_, i) => `s${i}`));
    assert.equal(settle([], asides(7)).result, null);
    assert.equal(settle([], asides(8)).result, 'left-out');
    assert.equal(settle([v('a', 'pass')], asides(3)).result, null);
    assert.equal(settle([v('a', 'pass')], asides(4)).result, 'left-out');
  });

  test("a gate's review: every line kept passes; a disagreement needs the lead until a third critic settles it", async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    const [A, B] = r.letters;
    const say = (letter, line, critic, result) => recordVerdict(judging, { pack: r.pack, letter, gate: 'G14', line, critic, result, reason: 'made up for the test' });
    for (const L of [A, B]) for (let line = 1; line <= g14Lines.length; line++) for (const c of ['critic-1', 'critic-2']) say(L, line, c, L === B && line === 1 && c === 'critic-2' ? 'fail' : 'pass');
    const a = buildOf(judging, r.pack, A);
    const b = buildOf(judging, r.pack, B);
    assert.equal(gateReview(judging, spec, 'G14', G14, a).result, 'pass');
    const waiting = gateReview(judging, spec, 'G14', G14, b);
    assert.equal(waiting.result, 'needs-lead');
    assert.deepEqual(waiting.why, ['line 1: a third critic (the first two disagree)']);
    say(B, 1, 'critic-3', 'fail');
    const failed = gateReview(judging, spec, 'G14', G14, b);
    assert.equal(failed.result, 'fail');
    assert.deepEqual(failed.why, [`line 1 failed: ${g14Lines[0]}`]);
    // the checklist file names builds (it is the harness's own record), but no letter sits beside one
    const cl = readFileSync(join(judging, 'checklist.json'), 'utf8');
    assert.ok(!/"letter"/.test(cl));
  });

  test('a line still without its verdicts after the tries is left out of the review for every build alike', async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    const [A, B] = r.letters;
    const a = buildOf(judging, r.pack, A);
    const b = buildOf(judging, r.pack, B);
    for (let line = 1; line <= g14Lines.length; line++) for (const c of ['critic-1', 'critic-2']) recordVerdict(judging, { pack: r.pack, letter: A, gate: 'G14', line, critic: c, result: 'pass' });
    // B's line 2: one verdict, then four sessions set aside for that build's line
    recordVerdict(judging, { pack: r.pack, letter: B, gate: 'G14', line: 1, critic: 'critic-1', result: 'pass' });
    recordVerdict(judging, { pack: r.pack, letter: B, gate: 'G14', line: 1, critic: 'critic-2', result: 'pass' });
    recordVerdict(judging, { pack: r.pack, letter: B, gate: 'G14', line: 2, critic: 'critic-1', result: 'pass' });
    for (let i = 1; i <= 3; i++) recordVerdict(judging, { pack: r.pack, critic: `retry-${i}`, set_aside: true, letters: [B], line: 2 });
    assert.equal(readChecklist(judging).gates.G14[b].lines['2'].result, null);
    assert.equal(gateReview(judging, spec, 'G14', G14, b).result, 'needs-lead');
    recordVerdict(judging, { pack: r.pack, critic: 'retry-4', set_aside: true, letters: [B], line: 2 });
    const cl = readChecklist(judging);
    assert.equal(cl.gates.G14[b].lines['2'].result, 'left-out');
    assert.equal(cl.gates.G14[a].lines['2'].result, 'left-out', 'left out for every build alike');
    for (const build of [a, b]) {
      const review = gateReview(judging, spec, 'G14', G14, build);
      assert.equal(review.result, 'pass');
      assert.deepEqual(review.values.kept, [1]);
    }
  });

  test("verdicts that don't fit their pack are refused", async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    const unused = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((L) => !r.letters.includes(L));
    const base = { pack: r.pack, letter: r.letters[0], gate: 'G14', line: 1, critic: 'c', result: 'pass' };
    assert.throws(() => recordVerdict(judging, { ...base, letter: unused }), /has no letter/);
    assert.throws(() => recordVerdict(judging, { ...base, result: 'maybe' }), /pass or fail/);
    assert.throws(() => recordVerdict(judging, { ...base, gate: 'G15' }), /is G14's review, not G15/);
    assert.throws(() => recordVerdict(judging, { ...base, line: 0 }), /a line of G14's review/);
    assert.throws(() => recordVerdict(judging, { ...base, line: g14Lines.length + 1 }), /a line of G14's review/);
    assert.throws(() => recordVerdict(judging, { pack: 'no-such-pack', critic: 'c', set_aside: true }), /no pack/);
    assert.throws(() => recordVerdict(judging, { pack: r.pack, critic: 'c', set_aside: true, letters: [unused] }), /has no letter/);
    assert.ok(!existsSync(join(judging, 'verdicts.ndjson')));
  });
});

describe('equal completeness and the key', () => {
  test("a route's pack waits until its items are settled for every build, and needs two eligible builds", async () => {
    const judging = judgingDir();
    const R5 = { kind: 'stills', route: 'R5-tassel', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data };
    await assert.rejects(makePack({ ...R5 }), /R5-tassel's items aren't settled for every scored build, so its pack waits/);
    // K14 settled: passed by one build, failed by the other
    const cl = readChecklist(judging);
    cl.builds[NAMES[0]] = { 'K14-pointing': { measured: { result: 'pass' }, eye: { result: 'pass' } } };
    cl.builds[NAMES[1]] = { 'K14-pointing': { measured: { result: 'fail' }, eye: { result: 'pass' } } };
    writeChecklist(judging, cl);
    assert.equal(itemStatus(cl, NAMES[1], 'K14-pointing', null, scoring).result, 'fail');
    await assert.rejects(makePack({ ...R5 }), /R5-tassel has 1 eligible build\(s\), so it gets no pack/);
    assert.ok(!existsSync(join(judging, 'key.ndjson')));
  });

  test('--open names each letter\'s build once nothing is unsettled', async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    for (const L of r.letters) for (let line = 1; line <= g14Lines.length; line++) for (const c of ['critic-1', 'critic-2']) recordVerdict(judging, { pack: r.pack, letter: L, gate: 'G14', line, critic: c, result: 'pass' });
    const closed = openKey(judging, scoring, NAMES);
    assert.equal(closed.opened, false);
    assert.ok(closed.blockers.some((b) => /gap 51/.test(b)), 'items with no check here keep it closed');
    // every item settled (left out, for the test) for both builds
    const cl = readChecklist(judging);
    for (const b of NAMES) for (const it of scoring.items) for (const part of it.parts.length ? it.parts : [null]) ((cl.builds[b] ??= {})[part ? `${it.id}:${part}` : it.id] = { left_out: 'made up for the test' });
    writeChecklist(judging, cl);
    const opened = openKey(judging, scoring, NAMES);
    assert.equal(opened.opened, true, JSON.stringify(opened.blockers));
    assert.deepEqual(opened.key.map((k) => k.build).sort(), NAMES);
    const file = JSON.parse(readFileSync(join(judging, 'key-opened.json'), 'utf8'));
    assert.equal(file.format, 'm1-key-opened/1');
  });

  test("m1 report reads the recorded verdicts into G14's visual review", async () => {
    const judging = judgingDir();
    const r = await gatePack(judging);
    for (const L of r.letters) for (let line = 1; line <= g14Lines.length; line++) for (const c of ['critic-1', 'critic-2']) recordVerdict(judging, { pack: r.pack, letter: L, gate: 'G14', line, critic: c, result: 'pass' });
    const team = join(tmp.dir, 'team.yaml');
    writeFileSync(team, 'build: {}\n');
    const out = join(tmp.dir, `report-${jCount}`);
    await runReport({ build: NAMES[0], runDirs: [join(runsRoot, NAMES[0])], teamReport: team, allowTest: true, out, kitData: kit.path, judging, log: () => {} });
    const g = JSON.parse(readFileSync(join(out, 'gates', `${G14}.json`), 'utf8'));
    const review = g.checks.find((c) => c.id === 'visual review');
    assert.equal(review.result, 'pass');
    assert.deepEqual(review.values.kept, g14Lines.map((_, i) => i + 1));
    // and the measured parts of the checklist items it judges went into checklist.json
    const cl = readChecklist(judging);
    assert.ok(cl.builds[NAMES[0]]['K14-pointing'].measured);
  });
});

describe('item parts: which part the critics judge, and measured parts this harness has no check for', () => {
  test("K10's timings settle on the measured check alone and its chalking waits for the critics too; K08, K09 and K24 wait for gap 51", () => {
    const b = NAMES[0];
    const cl = { builds: { [b]: { 'K10-rafi:timings': { measured: { result: 'pass' } }, 'K10-rafi:chalking': { measured: { result: 'pass' } }, 'K09-perched-still': { eye: { result: 'pass' } }, 'K08-keys-and-chirps:keys': { eye: { result: 'pass' } }, 'K24-lowest-tier': { eye: { result: 'pass' } } } }, gates: {} };
    assert.deepEqual(itemStatus(cl, b, 'K10-rafi', 'timings', scoring), { settled: true, result: 'pass', why: null });
    const chalking = itemStatus(cl, b, 'K10-rafi', 'chalking', scoring);
    assert.equal(chalking.settled, false);
    assert.match(chalking.why, /K10-rafi:chalking waits for the critics' verdicts/);
    cl.builds[b]['K10-rafi:chalking'].eye = { result: 'fail' };
    assert.equal(itemStatus(cl, b, 'K10-rafi', 'chalking', scoring).result, 'fail');
    for (const [item, part] of [['K09-perched-still', null], ['K08-keys-and-chirps', 'keys'], ['K08-keys-and-chirps', 'chirps'], ['K24-lowest-tier', null]]) {
      const s = itemStatus(cl, b, item, part, scoring);
      assert.equal(s.settled, false, `${item} ${part}`);
      assert.match(s.why, /measured part \(.+\) has no check in this harness yet \(DESIGN gap 51\)/, `${item} ${part}`);
    }
    // a part left out is settled all the same
    cl.builds[b]['K09-perched-still'].left_out = 'made up for the test';
    assert.equal(itemStatus(cl, b, 'K09-perched-still', null, scoring).result, 'left-out');
  });

  test("an item pack is for the part the critics judge: K10's chalking unless told otherwise, never its timings", async () => {
    const judging = judgingDir();
    const promptFile = join(tmp.dir, `rubric-${jCount}.md`);
    writeFileSync(promptFile, 'made up for the test: pass when the chalk meets the board\n');
    const base = { kind: 'item', item: 'K10', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data, promptFile };
    await assert.rejects(makePack({ ...base, part: 'timings' }), /K10-rafi's timings part is measured, not judged by the critics/);
    await assert.rejects(makePack({ ...base, item: 'K13' }), /K13-tassel-never has no part the critics judge/);
    const r = await makePack({ ...base });
    assert.equal(readPacks(judging).packs[r.pack].part, 'chalking');
    assert.ok(readKey(judging).filter((k) => k.pack === r.pack).every((k) => k.part === 'chalking'));
    const L = r.letters[0];
    assert.throws(() => recordVerdict(judging, { pack: r.pack, letter: L, part: 'timings', critic: 'c', result: 'pass' }), /is K10-rafi's chalking part, not timings/);
    for (const c of ['critic-1', 'critic-2']) recordVerdict(judging, { pack: r.pack, letter: L, critic: c, result: 'pass', reason: 'made up for the test' });
    assert.equal(readChecklist(judging).builds[buildOf(judging, r.pack, L)]['K10-rafi:chalking'].eye.result, 'pass');
  });
});

describe("answers: m1 answer keeps a session's answers against its letters", () => {
  test('the file is kept under the pack, the letters it names are noted, nothing names a build, and the pack stops holding the key closed', async () => {
    const judging = judgingDir();
    const s = await makePack({ kind: 'stills', route: 'R1', builds: buildList(), out: packsOut(), judging, scoring, spec, kit: kit.data });
    assert.ok(openBlockers(judging, scoring, NAMES).includes(`pack ${s.pack}: no answers recorded (m1 answer)`));
    const env = { ...process.env, M1_HOME: join(tmp.dir, 'home') };
    const m1 = (...a) => spawnSync(process.execPath, [join(NODE_DIR, 'bin', 'm1.mjs'), ...a], { encoding: 'utf8', env, cwd: NODE_DIR });
    // answers that name none of the pack's letters are refused, and --pack is required
    const none = join(tmp.dir, `answers-none-${jCount}.txt`);
    writeFileSync(none, 'placings: none given\n');
    const refused = m1('answer', '--pack', s.pack, '--file', none, '--judging', judging);
    assert.equal(refused.status, 1, refused.stderr);
    assert.match(refused.stderr, /names none of the pack's letters/);
    const usage = m1('answer', '--file', none, '--judging', judging);
    assert.equal(usage.status, 2, usage.stderr);
    assert.equal(readPacks(judging).packs[s.pack].answers.length, 0);
    // a session's placings, gap and reason
    const file = join(tmp.dir, `answers-${jCount}.txt`);
    writeFileSync(file, `placings: ${s.letters[1]} first, ${s.letters[0]} second\ngap: small\nreason: made up for the test\n`);
    const r = m1('answer', '--pack', s.pack, '--file', file, '--judging', judging);
    assert.equal(r.status, 0, r.stderr);
    const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    assert.match(r.stdout, new RegExp(`^kept .*${esc(s.pack)}-1\\.txt \\(letters named: ${s.letters.join(', ')}\\)`));
    assert.deepEqual(namesIn(r.stdout + r.stderr), []);
    const p = readPacks(judging).packs[s.pack];
    assert.equal(p.answers.length, 1);
    assert.deepEqual(p.answers[0].letters_named, s.letters);
    assert.equal(readFileSync(p.answers[0].file, 'utf8'), readFileSync(file, 'utf8'));
    assert.ok(!openBlockers(judging, scoring, NAMES).some((b) => b.startsWith(`pack ${s.pack}:`)));
  });
});
