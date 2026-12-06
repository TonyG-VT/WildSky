// Check the imported voice against the game, the story room's lines and the lesson.
//
//   node tools/voice/check_voice.mjs [--index content/voice/index.json] [--lines DIR] [--shell FILE] [--lesson DIR]
//       [--bank-out FILE]
//
//   --lines   the story room's content/lines (default: this repo's content/lines when it has the roost files)
//   --shell   the game shell's src/audio/voice-index.ts (default: this repo's, else ../aetherwild-game-shell's)
//   --lesson  the lesson package packages/roost-lesson (default: this repo's, else ../aetherwild-lesson's)
//   --bank-out  also write the lesson's line bank (kind -> variants with lengths in ms) built from the index
//
// Checks, each printed with PASS or FAIL:
//   1. the shell's checkVoiceIndex finds no problem (the page plays no voice from an index that fails it);
//   2. every recording the index names is there, and it is a real Ogg file;
//   3. every roost line in the story room's files has its recording(s), each number its own; a recording's words are
//      the line's current words with the number spelled out (a changed line can't keep an old recording);
//   4. the lesson's bankProblems (packages/roost-lesson/src/lines.ts) finds nothing missing in the bank made from the
//      index (minRepeats 8: "at least 8 versions of each kind of line").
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

// 3. lines and words
const WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const fill = (t, n) => t.replace(/\{N\}/g, WORDS[n][0].toUpperCase() + WORDS[n].slice(1)).replace(/\{n\}/g, WORDS[n]);
const norm = (t) => t.replace(/\[[^\]]*\]/g, ' ').replace(/[^A-Za-z0-9' ]+/g, ' ').toLowerCase().split(/\s+/).filter(Boolean).join(' ');
const NUMBERED = {
  'rafi.dawn.chalk.01': [3], 'rafi.count.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'rafi.thats-how-many.01': [3, 4, 5, 6, 7, 8, 9, 10],
  'rafi.example.start.01': [3], 'rafi.example.last.01': [4, 5], 'rafi.welcome-back.01': [3, 4, 5, 6, 7, 8, 9], 'rafi.welcome-back.02': [10],
  'sky.count.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'sky.think.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'sky.tell.01': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
};
{
  const bad = [];
  let n = 0;
  if (!linesDir) bad.push('no story room line files found (--lines)');
  else for (const fn of ['roost.lines.json', 'roost-story.lines.json']) {
    const data = JSON.parse(readFileSync(join(linesDir, fn), 'utf8'));
    for (const l of data.lines) {
      if ((l.scene ?? data.scene) !== 'roost') continue;
      n++;
      const ids = l.speaker === 'child' && NUMBERED[l.id] ? [l.id, `${l.id}.t2`, `${l.id}.t3`] : [l.id];
      for (const id of ids) {
        const line = index.lines[id];
        if (!line) { bad.push(`${id}: no recording`); continue; }
        if (line.speaker !== l.speaker) bad.push(`${id}: speaker ${line.speaker}, the line says ${l.speaker}`);
        const level = line.levels.early;
        const want = NUMBERED[l.id] ? NUMBERED[l.id].map((k) => [k, fill(l.text, k)]) : [[null, l.text]];
        for (const [k, text] of want) {
          const clip = k == null ? level.clips[0] : level.clips.find((c) => c.v?.N === k);
          if (!clip) { bad.push(`${id}${k == null ? '' : ` ${k}`}: no recording`); continue; }
          const said = index.clips[clip.f].w.map((w) => w[0]).join(' ');
          if (norm(said) !== norm(text)) bad.push(`${id}${k == null ? '' : ` ${k}`}: recording says "${said}", the line now says "${text}"`);
        }
      }
    }
  }
  report(bad.length === 0, `${n} roost lines each have their recordings, saying their current words`, bad);
}

// 4. the lesson's bank
{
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
}
process.exit(failed ? 1 : 0);
