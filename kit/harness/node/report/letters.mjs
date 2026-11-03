// Critic material and the letter key (kit/m1-scoring.yaml visuals.blind, equal_completeness, feel.checklist.how;
// kit/m1-roost.yaml gates.visual_review; kit/harness/DESIGN.md §9.6). Everything lives in H/judging/:
//
//   key.ndjson        mode 600: one line per lettered build in each pack { pack, kind, route, item, part, gate,
//                     letter, build }. Nothing else the harness writes or prints puts a letter beside a build
//                     until m1 letters --open.
//   packs.json        each pack's kind, target, letters, folder and answers, never its builds
//   verdicts.ndjson   each critic's verdict against a pack and letter, and each set-aside session
//   checklist.json    each checklist item's result for each build, part by part: what the harness measured
//                     (m1 report writes it) and what the critics' verdicts settled (by the key, here)
//
// A pack folder is the empty scratch folder a critic session runs in: its lettered files and its prompt, no
// more. Stills are saved again by ffmpeg as plain PNGs with no metadata; videos are re-encoded with one fixed set
// of settings (H.264, CRF 14, -map_metadata -1), the same for every build. Letters are drawn afresh for every
// pack with crypto.randomInt.

import { spawnSync } from 'node:child_process';
import { randomInt, randomBytes } from 'node:crypto';
import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { expandRunDirs, loadRunMeta } from './inputs.mjs';
import { routeFile } from './kit.mjs';
import { selectRuns, pick } from './select.mjs';
import { reviewLines, SpecError } from './spec.mjs';
import { FAIL, LEAD, PASS, readJsonIf } from './util.mjs';

export const FFMPEG = '/opt/homebrew/bin/ffmpeg';
export const KINDS = ['stills', 'motion', 'feel', 'item', 'gate', 'recognize'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

// ---- the judging folder ------------------------------------------------------------------------------------------

export function judgingFiles(dir) {
  return { dir, key: join(dir, 'key.ndjson'), packs: join(dir, 'packs.json'), verdicts: join(dir, 'verdicts.ndjson'), checklist: join(dir, 'checklist.json'), answers: join(dir, 'answers') };
}

const readNd = (path) =>
  existsSync(path)
    ? readFileSync(path, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          try {
            return JSON.parse(l);
          } catch {
            return null;
          }
        })
        .filter(Boolean)
    : [];

export function readKey(dir) {
  return readNd(judgingFiles(dir).key);
}

export function readPacks(dir) {
  const p = readJsonIf(judgingFiles(dir).packs);
  return p && !p.__unreadable && p.packs ? p : { format: 'm1-packs/1', packs: {} };
}

function writePacks(dir, packs) {
  writeFileSync(judgingFiles(dir).packs, `${JSON.stringify(packs, null, 1)}\n`);
}

export function readChecklist(dir) {
  const c = readJsonIf(judgingFiles(dir).checklist);
  return c && !c.__unreadable && c.builds ? c : { format: 'm1-checklist/1', builds: {} };
}

export function writeChecklist(dir, c) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(judgingFiles(dir).checklist, `${JSON.stringify(c, null, 1)}\n`);
}

function appendKey(dir, lines) {
  const f = judgingFiles(dir).key;
  mkdirSync(dir, { recursive: true });
  appendFileSync(f, lines.map((l) => `${JSON.stringify(l)}\n`).join(''), { mode: 0o600 });
  chmodSync(f, 0o600);
}

// ---- which items need eyes, and when an item is settled -------------------------------------------------------------

/**
 * The items with parts the critics judge (feel.checklist.how: "The parts that need eyes (in K10, K14 and K20 to
 * K24, and … as K08 and K09 do for Yawn)"), read from the sheet's words: a Set of short ids.
 */
export function eyeItems(scoring) {
  const how = String(scoring.doc?.feel?.checklist?.how ?? '');
  const m = /parts that need eyes \(([^)]*(?:\([^)]*\)[^)]*)*)\)/.exec(how);
  if (!m) throw new SpecError('feel.checklist.how', 'no "The parts that need eyes (…)" clause: the pattern in report/letters.mjs needs updating to the new words');
  const out = new Set();
  for (const r of m[1].matchAll(/K(\d+) to K(\d+)/g)) for (let k = Number(r[1]); k <= Number(r[2]); k++) out.add(`K${String(k).padStart(2, '0')}`);
  for (const k of m[1].matchAll(/K(\d+)/g)) out.add(`K${k[1]}`);
  // the harness's own lists below name parts of the sheet's items: a part the sheet no longer gives stops the run
  const items = Array.isArray(scoring.items) ? scoring.items : [];
  for (const [k, named] of [...Object.entries(EYE_PARTS), ...Object.entries(UNCHECKED_PARTS).map(([s, o]) => [s, Object.keys(o).filter((p) => p !== 'null')])]) {
    const it = items.find((x) => x.short === k);
    if (it && named.some((p) => !it.parts.includes(p))) throw new SpecError(`feel.checklist.items[${it.id}]`, `report/letters.mjs names ${k}'s part(s) ${named.join(', ')}, but the sheet gives ${it.parts.join(', ') || 'none'}: update EYE_PARTS and UNCHECKED_PARTS to its new words`);
  }
  return out;
}

/** The parts m1 report measures (DESIGN §9.5 and G1's tally events for K10's chalking): item short id → part (null = the item) → the checks. */
export const MEASURED_PARTS = {
  K10: { chalking: ['G1-roost-end-to-end: tally-events'], timings: ['k10'] },
  K13: { null: ['k13'] },
  K14: { null: ['k14'] },
  K19: { null: ['k19', 'captions'] },
};

/**
 * Of an item with parts, the parts the critics judge, where feel.checklist.how names the item but not the part:
 * K08's eye clause sits in its keys part ("Yawn's key … is judged by eye instead … (the keys part)") and K10's
 * in its chalking part ("his chalk touching the board"); K08's chirps and K10's timings are events, which the
 * silent, captionless captures can't show (equal_completeness). An item with parts that isn't listed has every
 * part judged by eye.
 */
export const EYE_PARTS = { K08: ['keys'], K10: ['chalking'] };

/**
 * Measured clauses of items the critics also judge that this harness has no check for yet (DESIGN gap 51): such
 * a part stays unsettled whatever the critics say, so no route pack and no key opening runs ahead of it. Item
 * short id → part (null = the item) → what is measured.
 */
export const UNCHECKED_PARTS = {
  K08: { keys: 'key_angle over R2 and R3', chirps: 'each chirp as its Gearling starts following and as it perches' },
  K09: { null: 'positions and facings over R3 and the G1 runs' },
  K24: { null: "G1's lowest-tier run ending the same way" },
};

/** Whether the critics judge this item, or this part of it (feel.checklist.how and EYE_PARTS). */
export function eyeNeededFor(scoring, short, part) {
  if (!eyeItems(scoring).has(short)) return false;
  return !part || !EYE_PARTS[short] || EYE_PARTS[short].includes(part);
}

export const itemKey = (item, part) => (part ? `${item}:${part}` : item);

/**
 * Whether an item (or one part of it) is settled for a build, and its result: { settled, result, why }. It is
 * settled when it is left out, or when every source it needs has a final result: the harness's measured part
 * where m1 report measures one, and the critics' verdicts where the item needs eyes. An item with neither has
 * measured parts this harness has no check for yet (DESIGN gap 51).
 */
export function itemStatus(checklist, build, item, part, scoring) {
  const short = /^(K\d+)/.exec(item)?.[1] ?? item;
  const e = checklist.builds?.[build]?.[itemKey(item, part)] ?? checklist.builds?.[build]?.[item] ?? {};
  if (e.left_out) return { settled: true, result: 'left-out', why: e.left_out };
  const unchecked = part ? UNCHECKED_PARTS[short]?.[part] : UNCHECKED_PARTS[short] ? Object.values(UNCHECKED_PARTS[short]).join('; ') : null;
  if (unchecked) return { settled: false, result: null, why: `${itemKey(item, part)}'s measured part (${unchecked}) has no check in this harness yet (DESIGN gap 51)` };
  const measuredNeeded = !!MEASURED_PARTS[short]?.[part ?? 'null'] || (!part && !!MEASURED_PARTS[short]);
  const eyeNeeded = eyeNeededFor(scoring, short, part);
  if (!measuredNeeded && !eyeNeeded) return { settled: false, result: null, why: `${itemKey(item, part)}'s measured parts have no check in this harness yet (DESIGN gap 51)` };
  const parts = [];
  if (measuredNeeded) parts.push(['measured', e.measured?.result ?? null]);
  if (eyeNeeded) parts.push(['eye', e.eye?.result ?? null]);
  const open = parts.filter(([, r]) => r === null || r === undefined || r === LEAD);
  if (open.length) return { settled: false, result: null, why: `${itemKey(item, part)} waits for ${open.map(([k]) => (k === 'eye' ? "the critics' verdicts" : "m1 report's measured part")).join(' and ')}` };
  const kept = parts.filter(([, r]) => r !== 'left-out');
  // an item whose every part is left out drops out of the checklist for every build alike (feel.checklist.how)
  if (!kept.length) return { settled: true, result: 'left-out', why: `${itemKey(item, part)} is left out for every build alike` };
  return { settled: true, result: kept.some(([, r]) => r === FAIL) ? FAIL : PASS, why: null };
}

// ---- verdicts: two critics, a third on a disagreement, set-asides with four tries ------------------------------------

/**
 * The verdict for one target (a build's item part, or a build's gate line) from its sessions' verdicts:
 * { result: pass | fail | left-out | null, needs: what is missing }.
 */
export function settle(verdicts, setAsides) {
  const by = new Map();
  for (const v of verdicts) if (!setAsides.has(v.critic)) by.set(v.critic, v.result);
  const vals = [...by.values()];
  const pass = vals.filter((x) => x === PASS).length;
  const fail = vals.filter((x) => x === FAIL).length;
  const needed = vals.length >= 2 && pass && fail ? 3 : 2;
  if (pass >= 2 && (vals.length === 2 || pass > fail)) return { result: PASS, needs: null };
  if (fail >= 2 && (vals.length === 2 || fail > pass)) return { result: FAIL, needs: null };
  const missing = needed - vals.length;
  if (setAsides.size >= 4 * Math.max(1, missing)) return { result: 'left-out', needs: null };
  return { result: null, needs: needed === 3 ? 'a third critic (the first two disagree)' : `${missing} more critic verdict(s)` };
}

/**
 * Recomputes every critic-settled result in checklist.json from verdicts.ndjson and the key. A set-aside session
 * counts against what it was set aside for: every build (no letters), some builds (letters), or, in a gate's
 * review, one build's line (a letter and a line). A gate line or an item part that one build loses after its
 * tries is left out for every build alike (gates.visual_review; feel.checklist.how).
 */
export function recomputeEye(dir) {
  const key = readKey(dir);
  const verdicts = readNd(judgingFiles(dir).verdicts);
  const checklist = readChecklist(dir);
  checklist.gates ??= {};
  const targets = new Map();
  const asides = new Map();
  const packs = readPacks(dir).packs;
  for (const v of verdicts) {
    if (v.set_aside) {
      for (const k of key.filter((x) => x.pack === v.pack && (!v.letters || v.letters.includes(x.letter)))) {
        const ts = [];
        if (k.gate) {
          for (let line = 1; line <= (packs[k.pack]?.lines ?? 0); line++) if (!v.line || v.line === line) ts.push(`gate|${k.gate}|${k.build}|${line}`);
        } else ts.push(`item|${itemKey(k.item, k.part)}|${k.build}`);
        for (const t of ts) {
          if (!asides.has(t)) asides.set(t, new Set());
          asides.get(t).add(v.critic);
          // a target with set-aside sessions and no verdict yet still counts its tries
          if (!targets.has(t)) targets.set(t, []);
        }
      }
      continue;
    }
    const k = key.find((x) => x.pack === v.pack && x.letter === v.letter);
    if (!k) continue;
    const t = v.gate ? `gate|${v.gate}|${k.build}|${v.line}` : `item|${itemKey(v.item ?? k.item, v.part ?? k.part ?? null)}|${k.build}`;
    if (!targets.has(t)) targets.set(t, []);
    targets.get(t).push(v);
  }
  const leftOut = new Set(); // gate|G|line or item|what
  for (const [t, vs] of targets) {
    const [kind, what, build, line] = t.split('|');
    const s = settle(vs, asides.get(t) ?? new Set());
    if (kind === 'gate') {
      const g = ((checklist.gates[what] ??= {})[build] ??= { lines: {} });
      g.lines[line] = { result: s.result, needs: s.needs, sessions: vs.length };
      if (s.result === 'left-out') leftOut.add(`gate|${what}|${line}`);
    } else {
      const e = ((checklist.builds[build] ??= {})[what] ??= {});
      e.eye = { result: s.result, needs: s.needs, sessions: vs.length };
      if (s.result === 'left-out') leftOut.add(`item|${what}`);
    }
  }
  // left out for one build after its tries: left out for every build alike
  for (const lo of leftOut) {
    const [kind, what, line] = lo.split('|');
    if (kind === 'gate') {
      const builds = new Set([...Object.keys(checklist.gates[what] ?? {}), ...key.filter((k) => k.gate === what).map((k) => k.build)]);
      for (const b of builds) {
        const g = ((checklist.gates[what] ??= {})[b] ??= { lines: {} });
        const was = g.lines[line];
        if (was?.result !== 'left-out') g.lines[line] = { result: 'left-out', needs: null, sessions: was?.sessions ?? 0, why: 'left out for every build alike: another build\'s line ran out of tries' };
      }
    } else {
      const builds = new Set([...Object.keys(checklist.builds), ...key.filter((k) => k.item && itemKey(k.item, k.part) === what).map((k) => k.build)]);
      for (const b of builds) {
        const e = ((checklist.builds[b] ??= {})[what] ??= {});
        if (e.eye?.result !== 'left-out') e.eye = { result: 'left-out', needs: null, sessions: e.eye?.sessions ?? 0, why: 'left out for every build alike: another build ran out of tries' };
      }
    }
  }
  writeChecklist(dir, checklist);
  return checklist;
}

/** A gate's visual review for one build from the recorded verdicts (G14, G15): { result, values, why }, or null when no verdict exists. */
export function gateReview(dir, spec, gateTag, gateId, build) {
  const c = readChecklist(dir);
  const g = c.gates?.[gateTag]?.[build];
  const lines = reviewLines(spec, gateId);
  if (!g) return null;
  const kept = [];
  const open = [];
  const failed = [];
  lines.forEach((text, i) => {
    const r = g.lines?.[String(i + 1)];
    if (!r || r.result === null) open.push(`line ${i + 1}: ${r?.needs ?? 'no verdicts'}`);
    else if (r.result !== 'left-out') {
      kept.push(i + 1);
      if (r.result === FAIL) failed.push(`line ${i + 1} failed: ${text}`);
    }
  });
  const values = { lines: lines.length, kept, recorded: g.lines };
  if (failed.length) return { result: FAIL, values, why: failed };
  if (open.length) return { result: LEAD, values, why: open };
  return { result: PASS, values, why: null };
}

// ---- material -----------------------------------------------------------------------------------------------------

/** One build's latest runs (void runs left out), from its runs folder. */
async function buildRuns(dir) {
  const metas = await Promise.all(expandRunDirs([dir]).map((d) => loadRunMeta(d)));
  return selectRuns(metas).chosen;
}

function stillsOf(run, names = null) {
  const frames = readNd(join(run.dir, 'capture', 'frames.ndjson'));
  return frames.filter((f) => f.still?.file && (!names || names.includes(f.still.name))).map((f) => join(run.dir, 'capture', f.still.file));
}

function videoOf(run) {
  const cap = readJsonIf(join(run.dir, 'capture.json'));
  const f = cap?.video?.file;
  return f && existsSync(join(run.dir, f)) ? join(run.dir, f) : null;
}

/** The material for one build in a pack: { files: [path], missing: [why] }. */
function materialFor(kind, opts, runs, kit) {
  const files = [];
  const missing = [];
  const capture = (route, tier) => pick(runs, { job: 'capture', sequence: route, ...(tier ? { tier } : {}) }).at(-1) ?? null;
  const routeStills = (route) => {
    const r = capture(route);
    if (!r) return void missing.push(`no ${route} capture run`);
    const names = routeFile(kit, route)?.critic_stills ?? null;
    const s = stillsOf(r, names);
    if (!s.length) missing.push(`the ${route} capture has no stills${names ? ` named ${names.join(', ')}` : ''}`);
    files.push(...s);
  };
  const routeVideo = (route) => {
    const r = capture(route);
    const v = r ? videoOf(r) : null;
    if (!v) missing.push(`no ${route} capture video`);
    else files.push(v);
  };
  if (kind === 'stills') routeStills(opts.route);
  else if (kind === 'motion') routeVideo(opts.route);
  else if (kind === 'recognize') routeStills(opts.route ?? 'R1-vista');
  else if (kind === 'feel') {
    routeVideo('R7-playthrough');
    routeVideo('R8-help');
    missing.push("the six feel clips aren't cut yet (kit/m1-scoring.yaml feel.critics.material gives their events, not their cut points)");
  } else if (kind === 'item') {
    for (const route of opts.itemRoutes ?? []) {
      routeStills(route);
      routeVideo(route);
    }
  } else if (kind === 'gate') {
    const seq = opts.gate === 'G14' ? 'g14-sweep' : 'g15-close';
    const r = pick(runs, { job: 'check', sequence: seq, browser: 'chrome' }).at(-1);
    if (!r) missing.push(`no ${seq} run in Chrome`);
    else {
      const s = stillsOf(r);
      if (!s.length) missing.push(`the ${seq} run saved no stills`);
      files.push(...s);
    }
  }
  return { files, missing };
}

/** Saves a still again as a plain PNG with no metadata, or re-encodes a video with the fixed settings. */
export function resave(src, dest) {
  const video = /\.(mp4|webm|mov|mkv)$/i.test(src);
  const args = video
    ? ['-v', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', dest]
    : ['-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact', '-frames:v', '1', '-update', '1', dest];
  const r = spawnSync(FFMPEG, args, { encoding: 'utf8', timeout: 600000 });
  if (r.status !== 0) throw new Error(`ffmpeg couldn't save ${basename(src)} again: ${String(r.stderr || r.error?.message || r.status).slice(0, 300)}`);
}

/** Distinct letters for n builds, drawn afresh (crypto.randomInt). */
export function drawLetters(n) {
  if (n > LETTERS.length) throw new Error(`a pack holds at most ${LETTERS.length} builds`);
  const pool = [...LETTERS];
  const out = [];
  for (let i = 0; i < n; i++) out.push(pool.splice(randomInt(pool.length), 1)[0]);
  return out;
}

function promptFor(kind, opts, scoring) {
  if (opts.promptFile) return readFileSync(opts.promptFile, 'utf8');
  if (kind === 'stills' || kind === 'recognize') return scoring.prompts.stills;
  if (kind === 'motion') return scoring.prompts.motion;
  if (kind === 'feel') return scoring.prompts.feel;
  return null;
}

/**
 * m1 letters --pack: makes one critic session's folder. opts: { kind, route, gate, item, part, builds: [{ name, dir }],
 * out, judging, scoring, spec, kit, promptFile, attemptOf }. Gives { pack, dir, letters, missing }.
 */
export async function makePack(opts) {
  const { kind, scoring, spec, kit } = opts;
  if (!KINDS.includes(kind)) throw new Error(`no pack kind ${kind}`);
  const checklist = readChecklist(opts.judging);
  let builds = opts.builds;
  const refusals = [];
  if (kind === 'stills' || kind === 'motion') {
    if (!opts.route) throw new Error('--route is needed for a stills or motion pack');
    const route = scoring.routes.find((r) => r.route === opts.route || r.route.startsWith(`${opts.route}-`))?.route;
    if (!route) throw new Error(`visuals.routes has no ${opts.route}`);
    opts.route = route;
    const needs = scoring.needs[route] ?? [];
    const eligible = [];
    for (const b of builds) {
      const st = needs.map((n) => ({ n, s: itemStatus(checklist, b.name, n.item, n.part, scoring) }));
      const open = st.filter((x) => !x.s.settled);
      if (open.length) refusals.push(...open.map((x) => `${b.name}: ${x.s.why}`));
      else if (st.every((x) => x.s.result !== FAIL)) eligible.push(b);
    }
    if (refusals.length) throw new Error(`${route}'s items aren't settled for every scored build, so its pack waits (equal_completeness):\n  ${refusals.slice(0, 20).join('\n  ')}`);
    if (eligible.length < 2) throw new Error(`${route} has ${eligible.length} eligible build(s), so it gets no pack: ${eligible.length === 1 ? 'the one eligible build takes a share of 1 on it' : 'every build takes 0 on it'} (visuals.points)`);
    builds = eligible;
  }
  if (kind === 'item') {
    if (!opts.item) throw new Error('--item is needed for an item pack');
    const it = scoring.items.find((x) => x.id === opts.item || x.short === opts.item);
    if (!it) throw new Error(`feel.checklist.items has no ${opts.item}`);
    opts.item = it.id;
    if (opts.part && !it.parts.includes(opts.part)) throw new Error(`${it.id} has no part ${opts.part} (its parts: ${it.parts.join(', ') || 'none'})`);
    if (!eyeItems(scoring).has(it.short)) throw new Error(`${it.id} has no part the critics judge (feel.checklist.how)`);
    const eyeParts = it.parts.filter((p) => eyeNeededFor(scoring, it.short, p));
    if (opts.part && !eyeParts.includes(opts.part)) throw new Error(`${it.id}'s ${opts.part} part is measured, not judged by the critics (its part the critics judge: ${eyeParts.join(', ')})`);
    // an item with parts is judged part by part, so its pack is for one part: the one the critics judge, if one
    if (!opts.part && it.parts.length) {
      if (eyeParts.length !== 1) throw new Error(`${it.id} has parts: give --part (${eyeParts.join(' or ')})`);
      opts.part = eyeParts[0];
    }
    opts.itemRoutes = Object.entries(scoring.needs).filter(([, ns]) => ns.some((n) => n.item === it.id)).map(([r]) => r);
    if (!opts.itemRoutes.length && !opts.promptFile) throw new Error(`the spec names no material for ${it.id}'s eye part (no visuals route needs it): pass --prompt FILE and make its material by hand`);
    if (!opts.promptFile) throw new Error(`${it.id}'s rubric isn't in kit/m1-scoring.yaml yet (feel.checklist.how: "a written pass-or-fail rubric for that item, fixed with this sheet at 1.0.0"): pass it with --prompt FILE`);
  }
  if (kind === 'gate' && !['G14', 'G15'].includes(opts.gate)) throw new Error('--gate G14 or G15 is needed for a gate pack');
  const runsBy = new Map();
  for (const b of builds) runsBy.set(b.name, await buildRuns(b.dir));
  const pack = `${kind}${opts.route ? `-${opts.route}` : opts.gate ? `-${opts.gate}` : opts.item ? `-${opts.item}${opts.part ? `-${opts.part}` : ''}` : ''}-${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')}-${randomBytes(2).toString('hex')}`;
  const dir = resolve(opts.out, pack);
  if (existsSync(dir) && readdirSync(dir).length) throw new Error(`${dir} isn't empty`);
  mkdirSync(dir, { recursive: true });
  const letters = drawLetters(builds.length);
  const missing = [];
  const keyLines = [];
  const files = {};
  builds.forEach((b, i) => {
    const L = letters[i];
    const m = materialFor(kind, opts, runsBy.get(b.name), kit);
    missing.push(...m.missing.map((x) => `${L}: ${x}`));
    let s = 0;
    let v = 0;
    files[L] = [];
    for (const f of m.files) {
      const video = /\.(mp4|webm|mov|mkv)$/i.test(f);
      const name = video ? `${L}${++v > 1 ? `-${v}` : ''}.mp4` : `${L}-${String(++s).padStart(2, '0')}.png`;
      resave(f, join(dir, name));
      files[L].push(name);
    }
    keyLines.push({ pack, kind, route: opts.route ?? null, item: opts.item ?? null, part: opts.part ?? null, gate: opts.gate ?? null, letter: L, build: b.name });
  });
  let prompt = promptFor(kind, opts, scoring);
  const gateLines = kind === 'gate' ? reviewLines(spec, spec.gates.find((g) => g.number === (opts.gate === 'G14' ? 14 : 15))?.id).length : null;
  if (kind === 'gate' && !opts.promptFile) {
    const id = spec.gates.find((g) => g.number === (opts.gate === 'G14' ? 14 : 15))?.id;
    const lines = reviewLines(spec, id);
    prompt = [
      `These are frames from ${letters.length === 1 ? 'one build' : `${letters.length} builds`} of the same short piece of a 3D game. Each build is named by a letter, and its files start with it (${[...letters].sort().map((L) => `${L}-01.png …`).join(', ')}).`,
      'For each build, judge each line below pass or fail on its frames, and give a reason for each verdict. Never name or guess the engine a build was made with.',
      '',
      ...lines.map((l, i) => `${i + 1}. ${l}`),
      '',
      '(kit/m1-roost.yaml gates.visual_review: the review prompt is fixed with that file at 1.0.0; until then this text is made from the gate\'s review lines.)',
    ].join('\n');
  }
  if (!prompt) throw new Error(`no prompt for a ${kind} pack in the spec: pass --prompt FILE`);
  writeFileSync(join(dir, 'prompt.md'), `${prompt.trim()}\n`);
  appendKey(opts.judging, keyLines);
  const packs = readPacks(opts.judging);
  packs.packs[pack] = { kind, route: opts.route ?? null, item: opts.item ?? null, part: opts.part ?? null, gate: opts.gate ?? null, lines: gateLines, letters: [...letters].sort(), files, dir, made: new Date().toISOString(), attempt_of: opts.attemptOf ?? null, missing, answers: [] };
  writePacks(opts.judging, packs);
  return { pack, dir, letters: [...letters].sort(), missing };
}

/** m1 verdict: one critic's verdict, recorded against its pack and letter; or a set-aside session. */
export function recordVerdict(dir, v) {
  const packs = readPacks(dir);
  const p = packs.packs[v.pack];
  if (!p) throw new Error(`no pack ${v.pack} in ${judgingFiles(dir).packs}`);
  const lineOk = (n) => Number.isInteger(n) && n >= 1 && n <= (p.lines ?? 0);
  if (v.set_aside) {
    if (v.letters) for (const L of v.letters) if (!p.letters.includes(L)) throw new Error(`pack ${v.pack} has no letter ${L}`);
    if (v.line !== undefined && v.line !== null) {
      if (p.kind !== 'gate') throw new Error(`--line sets a session aside for one line of a gate's review; pack ${v.pack} is a ${p.kind} pack`);
      if (!lineOk(v.line)) throw new Error(`--line is a line of ${p.gate}'s review, 1 to ${p.lines}`);
    }
  } else {
    if (!p.letters.includes(v.letter)) throw new Error(`pack ${v.pack} has no letter ${v.letter}`);
    if (![PASS, FAIL].includes(v.result)) throw new Error('--result is pass or fail');
    if (p.kind === 'gate') {
      if (v.gate !== p.gate) throw new Error(`pack ${v.pack} is ${p.gate}'s review, not ${v.gate ?? 'an item'}`);
      if (!lineOk(v.line)) throw new Error(`--line is a line of ${p.gate}'s review, 1 to ${p.lines}`);
    } else if (p.kind === 'item') {
      if (v.item && v.item !== p.item && !p.item.startsWith(`${v.item}-`)) throw new Error(`pack ${v.pack} is ${p.item}'s, not ${v.item}`);
      if (v.part && p.part && v.part !== p.part) throw new Error(`pack ${v.pack} is ${p.item}'s ${p.part} part, not ${v.part}`);
      v.item = p.item;
      v.part = v.part ?? p.part;
    } else throw new Error(`a ${p.kind} pack gets answers (m1 answer), not verdicts`);
  }
  mkdirSync(dir, { recursive: true });
  appendFileSync(judgingFiles(dir).verdicts, `${JSON.stringify({ ...v, at: new Date().toISOString() })}\n`);
  return recomputeEye(dir);
}

/** m1 answer: a session's placings, gaps and reasons, or its scores, kept against its letters (the points are gap 51). */
export function recordAnswer(dir, pack, file) {
  const packs = readPacks(dir);
  const p = packs.packs[pack];
  if (!p) throw new Error(`no pack ${pack}`);
  if (!existsSync(file)) throw new Error(`${file} doesn't exist`);
  const text = readFileSync(file, 'utf8');
  const named = p.letters.filter((L) => new RegExp(`\\b${L}\\b`).test(text));
  if (!named.length) throw new Error(`${file} names none of the pack's letters (${p.letters.join(', ')})`);
  const out = judgingFiles(dir).answers;
  mkdirSync(out, { recursive: true });
  const dest = join(out, `${pack}-${p.answers.length + 1}${extname(file) || '.txt'}`);
  copyFileSync(file, dest);
  p.answers.push({ file: dest, letters_named: named, at: new Date().toISOString() });
  writePacks(dir, packs);
  return { file: dest, letters_named: named };
}

/** What still keeps the key closed: packs without answers or verdicts, and checklist items unsettled for a scored build. */
export function openBlockers(dir, scoring, builds) {
  const packs = readPacks(dir);
  const checklist = recomputeEye(dir);
  const out = [];
  for (const [id, p] of Object.entries(packs.packs)) {
    if (['stills', 'motion', 'feel', 'recognize'].includes(p.kind) && !p.answers.length) out.push(`pack ${id}: no answers recorded (m1 answer)`);
    if (p.kind === 'item') {
      for (const k of readKey(dir).filter((x) => x.pack === id)) {
        const e = checklist.builds?.[k.build]?.[itemKey(k.item, k.part)]?.eye;
        if (!e || e.result === null) out.push(`pack ${id} letter ${k.letter}: ${e?.needs ?? 'no verdicts'}`);
      }
    }
    if (p.kind === 'gate') {
      for (const k of readKey(dir).filter((x) => x.pack === id)) {
        const g = checklist.gates?.[p.gate]?.[k.build];
        if (!g) out.push(`pack ${id} letter ${k.letter}: no verdicts`);
        else for (const [n, r] of Object.entries(g.lines)) if (r.result === null) out.push(`pack ${id} letter ${k.letter} line ${n}: ${r.needs}`);
      }
    }
  }
  for (const b of builds) for (const it of scoring.items) {
    const parts = it.parts.length ? it.parts : [null];
    for (const part of parts) {
      const s = itemStatus(checklist, b, it.id, part, scoring);
      if (!s.settled) out.push(`${s.why} (a scored build)`);
    }
  }
  return [...new Set(out)];
}

/** m1 letters --open: the whole key, once nothing keeps it closed. */
export function openKey(dir, scoring, builds) {
  const blockers = openBlockers(dir, scoring, builds);
  if (blockers.length) return { opened: false, blockers };
  const key = readKey(dir);
  writeFileSync(join(dir, 'key-opened.json'), `${JSON.stringify({ format: 'm1-key-opened/1', opened: new Date().toISOString(), key }, null, 1)}\n`);
  return { opened: true, key };
}
