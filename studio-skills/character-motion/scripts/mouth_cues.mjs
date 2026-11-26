#!/usr/bin/env node
/**
 * Mouth cues from voice recordings, for lip-sync in a game.
 *
 *   node mouth_cues.mjs rhubarb  OUT.json AUDIO...   Rhubarb Lip Sync's mouth letters (A-H, X) for speech
 *   node mouth_cues.mjs loudness OUT.json AUDIO...   how open a mouth is (0 shut, 1 half, 2 open) from loudness,
 *                                                    for wordless sounds (chirps, grunts, a creature)
 * Options:
 *   --root DIR     keys in OUT.json are paths relative to DIR (default: the current folder)
 *   --check        change nothing; list recordings with no cues or old ones (their bytes changed) and cues
 *                  for recordings that are gone; exit 1 if there are any (use it as a test in the gate)
 *   --all          run every recording again, not only new or changed ones
 *   --jobs N       recordings run at once (default 6)
 *   --sync         also print, per recording, when the sound starts and ends and when the cues open and shut
 *                  (a quick screen before the film check; it is not the film check)
 *   loudness only: --hop 0.01 --span 0.02 --half 0.18 --open 0.5 --hold 0.07 --shortest 0.03 (seconds and
 *                  shares of the sound's loudest moment, see below)
 * Speech text: if a file with the same name and .txt next to a recording exists, it goes to Rhubarb as
 * --dialogFile (Rhubarb then knows the words, not only the sound).
 *
 * Output: {"schema": "mouth-cues/1", "tool": ..., "clips": {"<file>": {"h": <first 10 of sha1>, "m": "<letters>",
 * "t": [<start of each letter, in hundredths of a second>]}}}. The last letter runs to the end of the recording.
 * A recording is run again only when its bytes change (its sha1).
 *
 * Needs rhubarb (~/.local/bin, 1.14.0) and ffmpeg (/opt/homebrew/bin). Rhubarb reads WAV, so each file is
 * unpacked to a 16 kHz mono WAV first.
 *
 * Loudness: RMS every --hop over --span; under --half of the loudest moment the mouth is shut (0), from
 * --open it is open (2), half (1) between. The mouth stays as open as its widest in the last --hold seconds
 * (a peep can be shorter than the eye catches), a stretch shorter than --shortest takes the wider of its
 * neighbours ("a mouth that flickers reads as a fault"), and every sound ends shut.
 *
 * From: ~/Code/nerdy-games/riverheart/tools/actors/mouth-cues.mjs (Riverheart, main, 2026-11-25), made general
 * for the character-motion skill (2026-11-26): files and output as arguments, both modes in one tool, --sync added.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";

const argv = process.argv.slice(2);
const mode = argv[0];
if (!["rhubarb", "loudness"].includes(mode) || !argv[1]) {
  console.error("usage: node mouth_cues.mjs rhubarb|loudness OUT.json AUDIO... [--root DIR] [--check] [--all] [--jobs N] [--sync]");
  process.exit(2);
}
const outFile = resolve(argv[1]);
const flags = new Set(["--check", "--all", "--sync"]);
const valued = new Set(["--root", "--jobs", "--hop", "--span", "--half", "--open", "--hold", "--shortest"]);
const opt = {};
const audio = [];
for (let i = 2; i < argv.length; i++) {
  if (flags.has(argv[i])) opt[argv[i]] = true;
  else if (valued.has(argv[i])) opt[argv[i]] = argv[++i];
  else audio.push(resolve(argv[i]));
}
const root = resolve(opt["--root"] ?? ".");
const AT_ONCE = Number(opt["--jobs"] ?? 6);
const L = {
  hop: Number(opt["--hop"] ?? 0.01), span: Number(opt["--span"] ?? 0.02), rate: 16000,
  half: Number(opt["--half"] ?? 0.18), open: Number(opt["--open"] ?? 0.5),
  hold: Number(opt["--hold"] ?? 0.07), shortest: Number(opt["--shortest"] ?? 0.03),
};

const find = (name, places) => places.map((p) => join(p, name)).find((p) => existsSync(p)) ?? name;
const RHUBARB = find("rhubarb", [join(homedir(), ".local", "bin")]);
const FFMPEG = find("ffmpeg", ["/opt/homebrew/bin", "/usr/local/bin"]);
const hashOf = (path) => createHash("sha1").update(readFileSync(path)).digest("hex").slice(0, 10);
const keyOf = (path) => relative(root, path);

function run(command, commandArgs) {
  return new Promise((ok, fail) => {
    const child = spawn(command, commandArgs, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (c) => { err += c; });
    child.on("error", fail);
    child.on("close", (code) => (code === 0 ? ok() : fail(new Error(`${command} exited ${code}: ${err.slice(-400)}`))));
  });
}

/** RMS loudness every hop over span, from a 16 kHz mono decode. */
function loudnessOf(path) {
  const got = spawnSync(FFMPEG, ["-v", "error", "-i", path, "-ac", "1", "-ar", String(L.rate), "-f", "s16le", "-"], { maxBuffer: 1 << 28 });
  if (got.status !== 0) throw new Error(`ffmpeg could not read ${path}: ${String(got.stderr).slice(-300)}`);
  const pcm = got.stdout, count = pcm.length >> 1;
  const hop = Math.round(L.hop * L.rate), span = Math.round(L.span * L.rate);
  const loud = [];
  for (let from = 0; from + span <= count; from += hop) {
    let sum = 0;
    for (let k = 0; k < span; k++) {
      const v = pcm.readInt16LE((from + k) * 2) / 32768;
      sum += v * v;
    }
    loud.push(Math.sqrt(sum / span));
  }
  return { loud, seconds: count / L.rate };
}

function loudnessCues(path) {
  const { loud } = loudnessOf(path);
  const peak = Math.max(1e-6, ...loud);
  const level = loud.map((v) => (v >= L.open * peak ? 2 : v >= L.half * peak ? 1 : 0));
  const holdHops = Math.round(L.hold / L.hop);
  const held = level.map((_, i) => {
    let most = 0;
    for (let k = Math.max(0, i - holdHops + 1); k <= i; k++) most = Math.max(most, level[k]);
    return most;
  });
  const least = Math.round(L.shortest / L.hop);
  for (let from = 0; from < held.length;) {
    let to = from;
    while (to < held.length && held[to] === held[from]) to++;
    if (to - from < least) held.fill(Math.max(from > 0 ? held[from - 1] : 0, to < held.length ? held[to] : 0), from, to);
    from = to;
  }
  held.push(0); // it ends shut
  let m = "";
  const t = [];
  for (let i = 0; i < held.length; i++) {
    if (i > 0 && held[i] === held[i - 1]) continue;
    m += String(held[i]);
    t.push(Math.round(i * L.hop * 100));
  }
  return { m, t };
}

const before = existsSync(outFile) ? JSON.parse(readFileSync(outFile, "utf8")) : { clips: {} };
const keys = audio.map(keyOf);
const todo = [];
const clips = {};
for (const path of audio) {
  const key = keyOf(path), h = hashOf(path), had = before.clips?.[key];
  if (!opt["--all"] && had && had.h === h) clips[key] = had;
  else todo.push({ path, key, h });
}

if (opt["--check"]) {
  const gone = Object.keys(before.clips ?? {}).filter((k) => !keys.includes(k));
  for (const { key } of todo) console.log(`no cues, or old ones: ${key}`);
  for (const key of gone) console.log(`cues for a recording that is gone: ${key}`);
  console.log(`mouth-cues ${mode}: ${audio.length} recordings, ${todo.length} to run, ${gone.length} to drop`);
  process.exit(todo.length + gone.length > 0 ? 1 : 0);
}

const work = mkdtempSync(join(tmpdir(), "mouth-cues-"));
const failed = [];
async function one({ path, key, h }, n) {
  if (mode === "loudness") {
    clips[key] = { h, ...loudnessCues(path) };
    return;
  }
  const wav = join(work, `${n}.wav`), out = join(work, `${n}.json`);
  await run(FFMPEG, ["-v", "error", "-y", "-i", path, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav]);
  const rhubarbArgs = ["-q", "-f", "json", "-o", out];
  const text = path.replace(/\.[^.\/]+$/, "") + ".txt";
  if (existsSync(text)) rhubarbArgs.push("--dialogFile", text);
  await run(RHUBARB, [...rhubarbArgs, wav]);
  const cues = JSON.parse(readFileSync(out, "utf8")).mouthCues;
  clips[key] = { h, m: cues.map((c) => c.value).join(""), t: cues.map((c) => Math.round(c.start * 100)) };
  for (const f of [wav, out]) rmSync(f, { force: true });
}
let next = 0;
async function worker() {
  while (next < todo.length) {
    const n = next++;
    try {
      await one(todo[n], n);
    } catch (err) {
      failed.push(`${todo[n].key}: ${err.message}`);
    }
  }
}
await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, worker));
rmSync(work, { recursive: true, force: true });

const rows = Object.keys(clips).sort().map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(clips[k])}`).join(",\n");
const tool = mode === "rhubarb" ? "Rhubarb Lip Sync 1.14.0" : `loudness ${JSON.stringify(L)}`;
writeFileSync(outFile, `{\n "schema": "mouth-cues/1",\n "mode": ${JSON.stringify(mode)},\n "tool": ${JSON.stringify(tool)},\n "clips": {\n${rows}\n }\n}\n`);
console.log(`mouth-cues ${mode}: ${Object.keys(clips).length} recordings in ${outFile} (${todo.length - failed.length} run now)`);

if (opt["--sync"]) {
  const rest = mode === "rhubarb" ? new Set(["X"]) : new Set(["0"]);
  for (const path of audio) {
    const c = clips[keyOf(path)];
    if (!c) continue;
    const { loud, seconds } = loudnessOf(path);
    const peak = Math.max(1e-6, ...loud);
    const on = loud.map((v) => v >= 0.1 * peak);
    const first = on.indexOf(true), last = on.lastIndexOf(true);
    const opens = [...c.m].map((x, i) => [x, c.t[i] / 100]).filter(([x]) => !rest.has(x));
    const firstOpen = opens.length ? opens[0][1] : null;
    const lastShutIdx = [...c.m].findLastIndex((x) => !rest.has(x));
    const shut = lastShutIdx >= 0 ? (c.t[lastShutIdx + 1] ?? Math.round(seconds * 100)) / 100 : null;
    const s0 = first * L.hop, s1 = (last + 1) * L.hop + L.span;
    console.log(`sync ${keyOf(path)}: sound ${s0.toFixed(2)}-${Math.min(seconds, s1).toFixed(2)} s; mouth opens ${firstOpen?.toFixed(2)} s (${firstOpen === null ? "-" : (firstOpen - s0).toFixed(2)} after), shuts ${shut?.toFixed(2)} s (${shut === null ? "-" : (Math.min(seconds, s1) - shut).toFixed(2)} before the sound ends)`);
  }
}
if (failed.length) {
  for (const f of failed) console.error(`failed: ${f}`);
  process.exit(1);
}
