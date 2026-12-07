#!/usr/bin/env node
// story_view.mjs: writes the story as plain Markdown from the people's cards, the beats and the facts.
// It is what the user reads at a checkpoint, and what fresh readers get for the story checks.
//
//   node tools/story/story_view.mjs [--root DIR] [--config FILE] [--intro FILE] [--out FILE]
//        [--controls FILE --key FILE --seed N]
//
// --intro FILE     Markdown put at the top (the story in short, written by the story builder).
// --controls FILE  a JSON list of planted beats [{ id, kind, title, where, who, text }] to mix in among the
//                  real beats (for a reader round); --key FILE then gets which numbered beats were planted.
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = (name, fallback = null) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : fallback; };
const root = path.resolve(opt('root', '.'));
const cfg = JSON.parse(fs.readFileSync(path.resolve(root, opt('config', 'tools/story/story.config.json')), 'utf8'));
const read = rel => JSON.parse(fs.readFileSync(path.resolve(root, rel), 'utf8'));
const beats = read(cfg.beats).beats;
const lineText = new Map();
const lineSpeaker = new Map();
for (const f of fs.readdirSync(path.resolve(root, 'content/lines')).filter(f => f.endsWith('.lines.json')))
  for (const l of JSON.parse(fs.readFileSync(path.resolve(root, 'content/lines', f), 'utf8')).lines) { lineText.set(l.id, l.text); lineSpeaker.set(l.id, l.speaker); }
const facts = read(cfg.facts).facts;
const peopleDir = path.resolve(root, cfg.people);
const people = Object.fromEntries(fs.readdirSync(peopleDir).filter(f => f.endsWith('.json')).map(f => {
  const c = JSON.parse(fs.readFileSync(path.join(peopleDir, f), 'utf8')); return [c.id, c];
}));
const proposed = new Set(facts.filter(f => f.status === 'proposed').map(f => f.id));
const name = id => id === 'child' ? 'the child' : (people[id]?.name ?? id);
// in a beat's "There:" list the Gearlings are whichever of them are in that beat, so the list says "Gearlings", not "the ten"
const there = id => id === 'gearlings' ? 'Gearlings' : name(id);
const list = (xs, and = 'and') => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${and} ${xs.at(-1)}`;
// the copy for the reader rounds (--controls) has no list of suggestions, so it has no marks pointing at one
const mark = ids => !args.includes('--controls') && (ids ?? []).some(id => proposed.has(id)) ? ' *(includes my suggestions)*' : '';

// a small seeded generator, so the same seed always gives the same mix
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const out = [];
const introFile = opt('intro');
if (introFile) out.push(fs.readFileSync(path.resolve(root, introFile), 'utf8').trim(), '');

out.push('## The people', '');
const order = ['child', 'tassel', 'gale', 'rafi', 'gearlings', 'mara', 'plum', 'orin', 'bea', 'townsfolk'];
for (const id of order) {
  const c = people[id]; if (!c) continue;
  out.push(`**${c.name[0].toUpperCase()}${c.name.slice(1)}.** ${c.five.who.text}${mark(c.five.who.facts)}`);
  out.push(`- What they want, and why: ${c.five.wantAndWhy.text}${mark(c.five.wantAndWhy.facts)}`);
  out.push(`- What they do about it: ${c.five.does.text}${mark(c.five.does.facts)}`);
  out.push(`- What the child does: ${c.five.childDoes.text}${mark(c.five.childDoes.facts)}`);
  out.push(`- What changes: ${c.five.changes.text}${mark(c.five.changes.facts)}`, '');
}

// the beats, with planted controls mixed in when asked
let items = beats.map(b => ({ real: true, b }));
const controlsFile = opt('controls');
const key = [];
if (controlsFile) {
  const controls = JSON.parse(fs.readFileSync(path.resolve(root, controlsFile), 'utf8'));
  const rand = rng(Number(opt('seed', '1')));
  for (const c of controls) {
    // put each planted beat after a real beat of the scene it names (or anywhere in the roost), never first
    const spots = items.map((it, i) => ({ it, i })).filter(({ it }) => it.real && it.b.kind !== 'reply' && (!c.scene || it.b.scene === c.scene));
    const at = spots[Math.floor(rand() * spots.length)].i;
    items.splice(at + 1, 0, { real: false, c });
  }
}
out.push('## What happens, beat by beat', '');
const sceneTitles = cfg.sceneTitles ?? {};
let scene = null, n = 0;
for (const it of items) {
  n += 1;
  const tag = `B${String(n).padStart(2, '0')}`;
  if (it.real) {
    const b = it.b;
    if (b.scene !== scene) { scene = b.scene; out.push(`### ${sceneTitles[scene] ?? scene}`, ''); }
    out.push(`**${tag}. ${b.title}${/[.?!]$/.test(b.title) ? '' : '.'}** *${b.where[0].toUpperCase()}${b.where.slice(1)}, ${b.when}. There: ${list(b.who.map(there))}.*`);
    out.push(`- What happens: ${b.what}${mark(b.sources)}`);
    const follows = beats.find(x => x.id === b.cause.of)?.title;
    out.push(`- Why now: ${b.whyNow} What sets it off: ${b.cause.type === 'child' ? b.cause.of : b.cause.type === 'beat' ? `it follows "${follows ?? b.cause.of}"` : `a wait (${b.cause.reason})`}.`);
    if (b.tie) out.push(`- Why it is in the story: ${b.tie}`);
    for (const e of b.enters ?? []) out.push(`- How ${name(e.who)} ${['gearlings', 'townsfolk'].includes(e.who) ? 'come' : 'comes'} in: ${e.how}, because ${e.why}.`);
    out.push(`- What the child does: ${b.childDoes}. How they know what to do: ${b.howKnows}`);
    for (const a of b.asks ?? []) out.push(`- ${name(a.who)[0].toUpperCase()}${name(a.who).slice(1)} asks the child to ${a.what}, because ${a.why}.`);
    if (b.kind === 'reply') {
      // each thing the child can say, with what the asker answers
      const who = `${name(b.asker)[0].toUpperCase()}${name(b.asker).slice(1)}`;
      out.push(`- The child can pick one of these to say, or say nothing. Each is answered:`);
      const cap = s => `${s[0].toUpperCase()}${s.slice(1)}`;
      for (const r of b.replies) out.push(`  - "${lineText.get(r.line) ?? r.line}" ${(r.answer ?? []).map((a, i) => `${i === 0 ? `${who} answers` : `Then ${cap(name(lineSpeaker.get(a) ?? b.asker))} says`}: "${lineText.get(a) ?? a}"`).join(' ')}`);
    }
    if (b.lesson && b.lesson !== 'none') out.push(`- What it teaches: ${b.lesson}`);
    if (b.controls === 'off') out.push(`- The game takes the controls for ${b.offSeconds} seconds (${b.offKind}).`);
    out.push(`- With the sound off: ${b.silentTwin}`, '');
    key.push({ n: tag, id: b.id, role: 'real' });
  } else {
    const c = it.c;
    out.push(`**${tag}. ${c.title}.** *${c.where}. There: ${c.who}.*`);
    out.push(`- What happens: ${c.text}`, '');
    key.push({ n: tag, id: c.id, role: 'planted', kind: c.kind });
  }
}

if (!controlsFile) {
  out.push('## What I added that the user never said', '');
  out.push('Each of these is my suggestion. Nothing is built from it until the user says yes.', '');
  facts.filter(f => f.status === 'proposed').forEach((f, i) => out.push(`${i + 1}. ${f.text} *(Why: ${f.source.why}.)*`));
  out.push('');
}

const text = out.join('\n');
const outFile = opt('out');
if (outFile) fs.writeFileSync(path.resolve(root, outFile), text); else process.stdout.write(text);
const keyFile = opt('key');
if (keyFile) fs.writeFileSync(path.resolve(root, keyFile), JSON.stringify({ seed: Number(opt('seed', '1')), beats: key }, null, 1));
console.error(`story_view: ${beats.length} beats, ${key.filter(k => k.role === 'planted').length} planted, ${text.split(/\s+/).length} words`);
