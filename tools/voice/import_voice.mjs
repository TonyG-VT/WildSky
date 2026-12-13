// Import picked voice recordings into the game: content/voice/index.json (format aetherwild/voice-index/1, read by
// src/audio/voice-index.ts on lane/game-shell) and one Opus file per recording under content/voice/clips/.
//
//   node tools/voice/import_voice.mjs FINAL.json [--out content/voice]
//
// FINAL.json (written by the voices job beside its recordings, ~/ai-runs/aetherwild-demo/voices/roost-standin/):
//   { "made", "from_lines", "voices": { speaker: { voiceId, label } },
//     "clips": [ { "clip", "line", "number" (or null), "take" (1-3), "speaker", "text", "wav", "words" } ] }
// The WAV masters and the voice builder's words files stay outside the repo (the voices-and-sounds skill: "WAV masters
// stay outside the repo"); only the web copies and the index come in.
//
// What the index holds, per line id (the story room's ids):
//   - a line with no number: its recording at level "early" (the shell's one caption level);
//   - a numbered line: slots ["N"], one recording per number ({ v: { N: 4 }, f }). The caption text may say {N} or
//     {n}; the game passes the same number for both (values { N: 4, n: 4 }). pickClip matches on N;
//   - the Skywright's numbered lines have three takes: ids <line>, <line>.t2, <line>.t3 (the same words, other takes),
//     so a long count doesn't loop one recording (the lesson's LINE_KINDS: "two or three takes each").
// Every web copy is Opus 48 kbps in .ogg with the bitexact flags (a re-run changes no bytes), after a 4 ms fade-in and
// an 8 ms fade-out (no click at a clip's edge), at the masters' loudness (-23 LUFS, set by the voice builder).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const finalFile = args[0];
const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : 'content/voice';
if (!finalFile) { console.error('usage: node tools/voice/import_voice.mjs FINAL.json [--out content/voice]'); process.exit(2); }
const FF = existsSync('/opt/homebrew/bin/ffmpeg') ? '/opt/homebrew/bin/ffmpeg' : 'ffmpeg';
const final = JSON.parse(readFileSync(finalFile, 'utf8'));
const round = (x) => Math.round(x * 1000) / 1000;

const clips = {};
const lines = {};
const byHash = new Map();
const problems = [];

function addClip(c) {
  const wavBytes = readFileSync(c.wav);
  const hash = createHash('sha1').update(wavBytes).digest('hex');
  const rel = `clips/${c.speaker}/${c.clip}.ogg`;
  if (byHash.has(hash)) return byHash.get(hash);
  const words = JSON.parse(readFileSync(c.words, 'utf8'));
  const d = words.durationSeconds;
  if (!(d > 0)) problems.push(`${c.clip}: no length in ${c.words}`);
  clips[rel] = {
    d: round(d),
    // [text, word, start, end, wordStart, wordEnd, charStart, charEnd], as the library's words.ts names them;
    // times clamped to the recording (ElevenLabs can time the last mark past the end: voices-and-sounds pitfall)
    w: (words.words ?? []).map((w) => [w.text, w.word, round(Math.min(w.start, d)), round(Math.min(w.end, d)),
      round(Math.min(w.wordStart, d)), round(Math.min(w.wordEnd, d)), w.charStart, w.charEnd]),
  };
  byHash.set(hash, rel);
  const to = join(outDir, rel);
  mkdirSync(dirname(to), { recursive: true });
  const fadeOut = Math.max(0, d - 0.008).toFixed(3);
  execFileSync(FF, ['-v', 'error', '-y', '-i', c.wav, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
    '-af', `afade=t=in:st=0:d=0.004,afade=t=out:st=${fadeOut}:d=0.008`,
    '-c:a', 'libopus', '-b:a', '48k', '-vbr', 'on', '-ar', '48000', '-ac', '1', to]);
  return rel;
}

rmSync(join(outDir, 'clips'), { recursive: true, force: true });
for (const c of final.clips) {
  const f = addClip(c);
  const id = c.number == null || c.take === 1 ? c.line : `${c.line}.t${c.take}`;
  const entry = (lines[id] ??= { speaker: c.speaker, levels: { early: c.number == null ? { clips: [] } : { slots: ['N'], clips: [] } } });
  if (entry.speaker !== c.speaker) problems.push(`${id}: two speakers (${entry.speaker}, ${c.speaker})`);
  const level = entry.levels.early;
  if (c.number == null) level.clips.push({ f });
  else level.clips.push({ v: { N: c.number }, f });
}
for (const [id, line] of Object.entries(lines)) {
  const level = line.levels.early;
  if (level.slots) level.clips.sort((a, b) => a.v.N - b.v.N);
  if (!level.slots && level.clips.length !== 1) problems.push(`${id}: ${level.clips.length} recordings for one line`);
}
const index = {
  schema: 'aetherwild/voice-index/1',
  note: 'Made by tools/voice/import_voice.mjs from the voices job\'s picks. Don\'t edit: run it again.',
  // the voices job's roost voices were stand-ins; a FINAL.json for picked voices says standIn: false
  standIn: final.standIn ?? true,
  made: final.made,
  fromLines: final.from_lines,
  voices: final.voices,
  lines,
  numbers: {},
  clips,
};
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'index.json'), JSON.stringify(index, null, 1) + '\n');
console.log(`import_voice: ${Object.keys(lines).length} lines, ${final.clips.length} recordings in ${byHash.size} files -> ${outDir}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
