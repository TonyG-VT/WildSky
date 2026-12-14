// Check the imported voice against the game, the caption line files and the roost bank.
//
//   node tools/voice/check_voice.mjs [--index content/voice/index.json] [--lines DIR] [--shell FILE] [--lesson DIR]
//       [--bank-out FILE]
//
//   --lines   the content/lines folder (default: this repo's content/lines when it has the roost files)
//   --shell   the game shell's src/audio/voice-index.ts (default: this repo's, else ../aetherwild-game-shell's)
//   --lesson  the lesson package packages/roost-lesson (default: this repo's, else ../aetherwild-lesson's)
//   --bank-out  also write the line bank (kind -> variants with lengths in ms) built from the index
//
// Checks, each printed with PASS or FAIL:
//   1. the shell's checkVoiceIndex finds no problem (the page plays no voice from an index that fails it);
//   2. every recording the index names is there, and it is a real Ogg file;
//   3. every roost line in roost.lines.json and roost-story.lines.json validates in player format when using
//      everyLevel.text, and has its recording(s) saying its current words;
//   4. the roost line bank is complete: uses the legacy packages/roost-lesson bankProblems check when the index
//      holds legacy rafi.dawn.* ids, or checks the Parts 0-6 opening roost bank (numbered counts 1-10, 8-variant
//      retry pools, Tassel help pools, legal mapped ids roost.plus0/roost.plus707, wait, top, bottom) when the
//      index holds the opening script bank.
import { existsSync, readFileSync, writeFileSync, openSync, readSync, closeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '..', '..');
const helpers = resolve(repo, '..');
const arg = (name, dflt) => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : dflt; };
const pick = (...c) => c.find((p) => p && existsSync(p));
const indexFile = arg('--index', join(repo, 'content/voice/index.json'));
const linesDir = arg('--lines', pick(join(repo, 'content/lines/roost.lines.json') && join(repo, 'content/lines'), join(helpers, 'aetherwild-story-room/content/lines')));
const shellFile = arg('--shell', pick(join(repo, 'src/audio/voice-index.ts'), join(helpers, 'aetherwild-game-shell/src/audio/voice-index.ts')));
const lessonDir = arg('--lesson', pick(join(repo, 'packages/roost-lesson'), join(helpers, 'aetherwild-lesson/packages/roost-lesson')));
const validateFile = pick(join(repo, 'library/rh-reading-lines/validate.ts'));
const bankOut = arg('--bank-out', null);
const voiceDir = dirname(indexFile);
const index = JSON.parse(readFileSync(indexFile, 'utf8'));
let failed = 0;
const report = (ok, what, detail = []) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}`);
  for (const d of detail.slice(0, 25)) console.log(`     ${d}`);
  if (detail.length > 25) console.log(`     ... and ${detail.length - 25} more`);
  if (!ok) failed++;
};

// 1. the shell's own check
{
  const { checkVoiceIndex } = await import(pathToFileURL(shellFile).href);
  const problems = checkVoiceIndex(index);
  report(problems.length === 0, `the game shell's checkVoiceIndex (${shellFile})`, problems);
}

// 2. files
{
  const bad = [];
  for (const f of Object.keys(index.clips)) {
    const p = join(voiceDir, f);
    if (!existsSync(p)) { bad.push(`${f}: missing`); continue; }
    const fd = openSync(p, 'r'); const b = Buffer.alloc(4); readSync(fd, b, 0, 4, 0); closeSync(fd);
    if (b.toString('latin1') !== 'OggS') bad.push(`${f}: not an Ogg file`);
  }
  report(bad.length === 0, `${Object.keys(index.clips).length} recordings present as Ogg`, bad);
}

// 3. lines and words (supports both player format everyLevel.text and legacy story-room text)
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const fill = (t, n) => t.replace(/\{N\}/g, WORDS[n][0].toUpperCase() + WORDS[n].slice(1)).replace(/\{n\}/g, WORDS[n]);
const norm = (t) => t.replace(/\[[^\]]*\]/g, ' ').replace(/[^A-Za-z0-9' ]+/g, ' ').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
const textOf = (l) => (typeof l?.everyLevel?.text === 'string' ? l.everyLevel.text : l.text);
const NUMBERED = {
  'rafi.dawn.chalk.01': [3], 'rafi.count.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'rafi.thats-how-many.01': [3, 4, 5, 6, 7, 8, 9, 10],
  'rafi.example.start.01': [3], 'rafi.example.last.01': [4, 5], 'rafi.welcome-back.01': [3, 4, 5, 6, 7, 8, 9], 'rafi.welcome-back.02': [10],
  'sky.count.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'sky.think.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'sky.tell.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};
{
  const bad = [];
  let n = 0;
  const validator = validateFile ? (await import(pathToFileURL(validateFile).href)).validateLinesFile : null;
  if (!linesDir) bad.push('no line files found (--lines)');
  else for (const fn of ['roost.lines.json', 'roost-story.lines.json']) {
    const data = JSON.parse(readFileSync(join(linesDir, fn), 'utf8'));
    if (validator && data.lines.some((l) => l.everyLevel)) {
      const checked = validator(data);
      for (const issue of checked.fileIssues) bad.push(`${fn}: ${issue.path}: ${issue.message}`);
      for (const [idx, issues] of checked.lineIssues.entries()) {
        for (const issue of issues) bad.push(`${fn}[${idx}]: ${issue.path}: ${issue.message}`);
      }
    }
    for (const l of data.lines) {
      if ((l.scene ?? data.scene) !== 'roost') continue;
      n++;
      const ids = l.speaker === 'child' && NUMBERED[l.id] ? [l.id, `${l.id}.t2`, `${l.id}.t3`] : [l.id];
      for (const id of ids) {
        const line = index.lines[id];
        if (!line) { bad.push(`${id}: no recording`); continue; }
        if (line.speaker !== l.speaker) bad.push(`${id}: speaker ${line.speaker}, the line says ${l.speaker}`);
        const level = line.levels.early;
        const lineText = textOf(l);
        const want = NUMBERED[l.id] ? NUMBERED[l.id].map((k) => [k, fill(lineText, k)]) : [[null, lineText]];
        for (const [k, text] of want) {
          const clip = k == null ? level.clips[0] : level.clips.find((c) => c.v?.N === k);
          if (!clip) { bad.push(`${id}${k == null ? '' : ` ${k}`}: no recording`); continue; }
          const said = index.clips[clip.f].w.map((w) => w[0]).join(' ');
          if (norm(said) !== norm(text)) bad.push(`${id}${k == null ? '' : ` ${k}`}: recording says "${said}", the line now says "${text}"`);
        }
      }
    }
  }
  report(bad.length === 0, `${n} roost lines validate and each have their recordings saying their current words`, bad);
}

// 4. the roost bank (legacy packages/roost-lesson kinds OR Parts 0-6 opening roost bank)
{
  const isOpeningBank = Boolean(index.lines['4.01'] && index.lines['4.06'] && index.lines['roost.plus0']);
  if (!isOpeningBank) {
    const { bankProblems } = await import(pathToFileURL(join(lessonDir, 'src/lines.ts')).href);
    const { LINE_KINDS } = await import(pathToFileURL(join(lessonDir, 'src/data.ts')).href);
    const bank = {};
    for (const [id, line] of Object.entries(index.lines)) {
      const kind = id.replace(/\.t\d$/, '').replace(/\.\d\d$/, '');
      if (!(kind in LINE_KINDS)) continue;
      const level = line.levels.early;
      const entry = (bank[kind] ??= {});
      if (level.slots) {
        entry.byNumber ??= {};
        for (const c of level.clips) (entry.byNumber[c.v.N] ??= []).push({ id, ms: Math.round(index.clips[c.f].d * 1000) });
      } else {
        (entry.variants ??= []).push({ id, ms: Math.round(index.clips[level.clips[0].f].d * 1000) });
      }
    }
    const problems = bankProblems(bank, 8);
    report(problems.length === 0, `the lesson's bankProblems on the bank made from the index (${Object.keys(bank).length} kinds)`, problems);
    if (bankOut) { writeFileSync(bankOut, JSON.stringify(bank, null, 1) + '\n'); console.log(`wrote ${bankOut}`); }
  } else {
    const problems = [];
    const bank = {};
    const msOf = (id, n = null) => {
      const line = index.lines[id];
      if (!line) return 0;
      const clips = line.levels.early.clips;
      const c = n == null ? clips[0] : clips.find((x) => x.v?.N === n);
      return c && index.clips[c.f] ? Math.round(index.clips[c.f].d * 1000) : 0;
    };
    const NUMS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    // Numbered banks (Boy count/think/sure 1-10 + Rafi worked example 4-5 + mirrored aliases)
    const OPENING_NUMS = {
      '4.06': NUMS, '4.08': NUMS, '4.09': NUMS, '4.23': [4, 5],
      '4.26': NUMS, '4.35': NUMS, '4.36': NUMS,
    };
    for (const [id, nums] of Object.entries(OPENING_NUMS)) {
      const byNumber = {};
      for (const n of nums) {
        const ms = msOf(id, n);
        if (ms < 1) problems.push(`${id} ${n}: missing or empty recording`);
        else byNumber[n] = [{ id: `${id}.n${n}`, ms }];
      }
      bank[id] = { byNumber };
    }
    // Repeating Rafi & Tassel pools (base + .v1..vK)
    const POOLS = {
      '4.11': 8, '4.25': 8, '4.27': 8, '4.28': 8, '4.29': 8, '4.31': 8,
      '4.37': 8, '4.38': 8, '4.39': 8, '4.40': 8, '4.41': 8, '4.42': 4, '4.43': 8,
      'pending': 8,
      '4.T01': 8, '4.T02': 3, '4.T03': 5, '4.T04': 4, '4.T05': 5,
      '4.T06': 2, '4.T07': 2, '4.T09': 3, '4.T10': 3, '4.T11': 8, '4.T12': 7,
      'top': 1, 'bottom': 3,
    };
    for (const [base, want] of Object.entries(POOLS)) {
      const variants = [];
      for (let i = 0; i < want; i++) {
        const id = i === 0 ? base : `${base}.v${i}`;
        const ms = msOf(id);
        if (ms < 1) problems.push(`${base}: missing variant ${id}`);
        else variants.push({ id, ms });
      }
      bank[base] = { variants };
    }
    // Key story & legal mapped ids
    for (const id of ['roost.plus0', 'roost.plus707', 'wait', '4.01', '4.03', '4.17', '4.49', '4.56', '4.57', '4.60', '4.61']) {
      const ms = msOf(id);
      if (ms < 1) problems.push(`${id}: missing or empty recording`);
      else bank[id] = { variants: [{ id, ms }] };
    }
    if ('+0' in index.lines || '+707' in index.lines) {
      problems.push('illegal script ids +0/+707 still present in voice index (expected roost.plus0/roost.plus707)');
    }
    report(problems.length === 0, `the opening roost bank (${Object.keys(bank).length} pools/banks, 6 numbered x 10 + 4.23 [4,5], all retry & Tassel pools, legal ids roost.plus0/roost.plus707)`, problems);
    if (bankOut) { writeFileSync(bankOut, JSON.stringify(bank, null, 1) + '\n'); console.log(`wrote ${bankOut}`); }
  }
}
process.exit(failed ? 1 : 0);
