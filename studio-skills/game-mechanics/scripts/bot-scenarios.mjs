#!/usr/bin/env node
/**
 * Bot scenarios: plays data-driven bot scenarios against a game's engine-free rules in Node, on the
 * game's own clock, and checks what happened. Nothing here knows a game: an adapter module gives it
 * the game (see references/bot-scenarios.md in the game-mechanics skill for the adapter, the scenario
 * format, the checks and the report).
 *
 *   node bot-scenarios.mjs --adapter ADAPTER.mjs --scenarios DIR [--report FILE] [--only id,id] [--json]
 *
 * Built-in bots: solver (right answers), misser (one named mistake on a first try, then right),
 * guesser (seeded, never looks at the answer), dodger (acts only through touchables()/touch(), touches
 * everything it may in a seeded shuffle, over and over, and never answers). Any bot can wait
 * `quietMs` of game time before each answer.
 *
 * Rules that make quiet failures loud:
 *   - a sitting that is still going after setup.limitMs of game time is "stuck", and stuck fails
 *     (a dodger is expected not to finish: reaching the limit is "gave up", not stuck);
 *   - an error or a refused answer fails;
 *   - a skip fails unless index.json declares it, and a declared skip fails once the content can
 *     offer it again (adapter.unmet() says why it can't);
 *   - a misser whose mistake no question offers is "not-offered", which fails;
 *   - a "never" check fails unless its witness scenario makes the same predicate true in this run,
 *     so "the dodger never wins" can't pass on a task nobody can win.
 * The report has no times or dates, is written only after a whole run (not with --only), whole or
 * not at all (.part then rename), and not at all when nothing changed, so it can live in git.
 * Exit code: 0 all passed, 1 a scenario failed, 2 usage or format error.
 *
 * Written 2026-11-26 for the studio's game-mechanics skill, from the method of Riverheart's
 * test/bots/scenarios.ts and scenarios.test.ts (92 scenarios, 107 plays, 0 stuck in Build 4); the
 * dodger and the witness rule are new here (Riverheart had neither; see the skill's pitfalls).
 * Proven by scripts/selftest.mjs on the toy game in scripts/example/.
 */
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRng } from './rng.mjs';

export const BOTS = ['solver', 'misser', 'guesser', 'dodger'];
export const CHECKS = ['event', 'predicate', 'never'];

class FormatError extends Error {}

/** True when `actual` has every field of `expected` (lists: every expected entry is matched by some actual one). */
export function hasFields(actual, expected) {
  if (Array.isArray(expected)) return Array.isArray(actual) && expected.every((x) => actual.some((y) => hasFields(y, x)));
  if (expected !== null && typeof expected === 'object') {
    if (actual === null || typeof actual !== 'object') return false;
    return Object.entries(expected).every(([k, v]) => hasFields(actual[k], v));
  }
  return actual === expected;
}

/** Reads and checks the scenario folder: index.json plus the files it lists. */
export function loadScenarios(dir, adapter) {
  const indexPath = join(dir, 'index.json');
  if (!existsSync(indexPath)) throw new FormatError(`no index.json in ${dir}`);
  const index = JSON.parse(readFileSync(indexPath, 'utf8'));
  if (!Array.isArray(index.files)) throw new FormatError('index.json: files must be a list');
  const skipped = new Map((index.skipped ?? []).map((s) => [s.id, s.why]));
  const onDisk = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'index.json' && !f.endsWith('.schema.json')).sort();
  const listed = [...index.files].sort();
  if (JSON.stringify(onDisk) !== JSON.stringify(listed)) throw new FormatError(`index.json lists ${JSON.stringify(listed)} but the folder has ${JSON.stringify(onDisk)}`);
  const problems = [];
  const scenarios = [];
  for (const file of listed) {
    const data = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    if (data.v !== 1 || !Array.isArray(data.scenarios)) { problems.push(`${file}: needs "v": 1 and a scenarios list`); continue; }
    for (const sc of data.scenarios) {
      const at = `${file}: ${sc?.id ?? '(no id)'}`;
      if (typeof sc?.id !== 'string' || sc.id === '') problems.push(`${at}: id is missing`);
      if (!BOTS.includes(sc?.bot?.kind)) problems.push(`${at}: bot.kind must be one of ${BOTS.join(', ')}`);
      if (sc?.bot?.kind === 'misser' && typeof sc.bot.mistake !== 'string') problems.push(`${at}: a misser needs bot.mistake`);
      if (!Array.isArray(sc?.expect) || sc.expect.length === 0) problems.push(`${at}: expect must list at least one check`);
      for (const c of sc?.expect ?? []) {
        if (!CHECKS.includes(c.check)) problems.push(`${at}: unknown check ${c.check}`);
        if ((c.check === 'predicate' || c.check === 'never') && typeof adapter.predicates?.[c.name] !== 'function') problems.push(`${at}: the adapter has no predicate ${c.name}`);
        if (c.check === 'never' && (typeof c.witness !== 'string' || c.witness === sc.id)) problems.push(`${at}: a never check needs a witness: another scenario that makes ${c.name} true`);
      }
      scenarios.push({ ...sc, file });
    }
  }
  const ids = scenarios.map((s) => s.id);
  for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push(`id ${id} is used twice`);
  for (const sc of scenarios) for (const c of sc.expect ?? []) if (c.check === 'never' && !ids.includes(c.witness)) problems.push(`${sc.id}: witness ${c.witness} is not a scenario`);
  for (const id of skipped.keys()) if (!ids.includes(id)) problems.push(`index.json skips ${id}, which is not a scenario`);
  if (problems.length > 0) throw new FormatError(problems.join('\n'));
  return { scenarios, skipped };
}

const settle = () => new Promise((r) => setImmediate(r));
const dateOf = (first, day) => new Date(Date.parse(`${first}T00:00:00Z`) + (day - 1) * 86_400_000).toISOString().slice(0, 10);
const matches = (adapter, ask, where) => !where || (adapter.matches ? adapter.matches(ask, where) : hasFields(ask, where));

/** One play: setup.days sittings on one store, with one bot. */
async function playOnce(adapter, sc, variant, seed) {
  const setup = sc.setup ?? {};
  const bot = sc.bot;
  const limitMs = setup.limitMs ?? 7_200_000;
  const stepMs = setup.stepMs ?? 100;
  const store = adapter.createStore ? await adapter.createStore({ scenario: sc, variant, seed }) : {};
  const play = { variant, seed, sittings: 0, finished: 0, stuck: 0, gaveUp: 0, errors: [], made: [], offered: bot.kind !== 'misser', events: [] };
  let guessState = (seed ?? 1) >>> 0;
  const guess = (ask) => {
    guessState = (Math.imul(guessState, 1664525) + 1013904223) >>> 0;
    const [lo, hi] = adapter.range ? adapter.range(ask) : [0, bot.top ?? 10];
    return lo + Math.floor((guessState / 0x100000000) * (hi - lo + 1));
  };
  let target = null;
  let wrongLeft = bot.times ?? 1;
  const answerFor = (ask) => {
    if (bot.kind === 'guesser') return guess(ask);
    if (bot.kind === 'misser') {
      const wrong = adapter.mistake?.(ask, bot.mistake);
      if (target === null && (ask.tries ?? 0) === 0 && wrong !== undefined && matches(adapter, ask, bot.where)) {
        target = ask.id;
        play.offered = true;
        play.made.push({ mistake: bot.mistake, ask: ask.id });
      }
      if (target === ask.id && wrongLeft > 0) { wrongLeft--; return wrong ?? adapter.mistake?.(ask, bot.mistake); }
    }
    return adapter.right(ask);
  };
  const dodgeRng = createRng(`${sc.id}/dodger/${seed ?? 1}`);
  for (let day = 1; day <= (setup.days ?? 1); day++) {
    const sitting = await adapter.startSitting({ scenario: sc, variant, seed, day, date: dateOf(setup.firstDate ?? '2026-01-01', day), store });
    play.sittings++;
    const start = sitting.now();
    const firstSeen = new Map();
    let queue = [];
    let ended = false, failed = false;
    for (let i = 0; i < Math.ceil(limitMs / stepMs) * 4 + 1000 && sitting.now() - start <= limitMs; i++) {
      await settle();
      const st = sitting.state();
      if (st.error) { play.errors.push(`day ${day}: ${st.error}`); failed = true; break; }
      if (st.ended) { ended = true; break; }
      const ask = st.ask ?? null;
      if (bot.kind === 'dodger') {
        if (queue.length === 0) {
          const avoid = new Set(ask && adapter.realWork ? adapter.realWork(ask) : []);
          queue = dodgeRng.shuffle(sitting.touchables().filter((id) => !avoid.has(id)));
        }
        if (queue.length > 0 && sitting.touch(queue[0])) queue.shift();
      } else if (ask) {
        const key = `${ask.id}#${ask.tries ?? 0}`;
        if (!firstSeen.has(key)) firstSeen.set(key, sitting.now());
        if (sitting.now() >= firstSeen.get(key) + (bot.quietMs ?? 0)) {
          const out = sitting.answer(answerFor(ask));
          if (!out.accepted) { play.errors.push(`day ${day}: the answer to ${ask.id} was refused: ${out.reason}`); failed = true; break; }
          continue;
        }
      }
      await sitting.advance(stepMs);
    }
    if (ended) play.finished++;
    else if (!failed) { if (bot.kind === 'dodger') play.gaveUp++; else play.stuck++; }
    play.events = sitting.events();
    await sitting.close?.();
  }
  return play;
}

function runCheck(adapter, c, play) {
  if (c.check === 'event') {
    const n = play.events.filter((e) => hasFields(e, c.where ?? {})).length;
    if (c.none === true) return n === 0 ? null : `${n} events matched ${JSON.stringify(c.where)}, not none`;
    if (c.count !== undefined && n !== c.count) return `${n} events matched ${JSON.stringify(c.where)}, not ${c.count}`;
    const atLeast = c.atLeast ?? (c.count === undefined ? 1 : 0);
    return n >= atLeast ? null : `${n} events matched ${JSON.stringify(c.where)}, not at least ${atLeast}`;
  }
  if (c.check === 'predicate') {
    const got = adapter.predicates[c.name](play);
    return got === c.is ? null : `${c.name} is ${got}, not ${c.is}`;
  }
  return adapter.predicates[c.name](play) ? `${c.name} was true` : null; // never: the witness half is checked after the run
}

/** Plays every scenario (or those in `only`, plus their witnesses). Returns { results, report }. */
export async function runScenarios(adapter, { scenarios, skipped }, only) {
  const want = only ? new Set(only) : null;
  if (want) for (const sc of scenarios) if (want.has(sc.id)) for (const c of sc.expect) if (c.check === 'never') want.add(c.witness);
  const results = new Map();
  const truth = new Map(); // `${scenario id}|${predicate}` -> made true on some play
  for (const sc of scenarios) {
    if (want && !want.has(sc.id)) continue;
    const base = { id: sc.id, bot: sc.bot.kind };
    const reason = adapter.unmet ? adapter.unmet(sc) : null;
    if (skipped.has(sc.id)) {
      results.set(sc.id, reason === null
        ? { ...base, status: 'fail', why: 'declared skipped, but the content can offer it now: run it and take it out of index.json' }
        : { ...base, status: 'skip', why: skipped.get(sc.id) });
      continue;
    }
    if (reason !== null) { results.set(sc.id, { ...base, status: 'fail', why: `skipped but not declared in index.json: ${reason}` }); continue; }
    const tally = { plays: 0, sittings: 0, finished: 0, stuck: 0, gaveUp: 0, errors: 0 };
    const failed = [];
    const made = [];
    let offered = true;
    const seeds = sc.bot.kind === 'guesser' || sc.bot.kind === 'dodger' ? sc.setup?.seeds ?? [1] : [undefined];
    for (const variant of sc.setup?.variants ?? [null]) {
      for (const seed of seeds) {
        const p = await playOnce(adapter, sc, variant, seed);
        const at = [variant === null ? '' : `variant ${JSON.stringify(variant)}`, seed === undefined ? '' : `seed ${seed}`].filter(Boolean).join(' ') || 'the play';
        tally.plays++; tally.sittings += p.sittings; tally.finished += p.finished; tally.stuck += p.stuck; tally.gaveUp += p.gaveUp;
        if (p.errors.length > 0) { tally.errors++; failed.push({ check: 'no-errors', at, why: p.errors.slice(0, 3).join('; ') }); }
        if (p.stuck > 0) failed.push({ check: 'not-stuck', at, why: `${p.stuck} sitting(s) still going after ${sc.setup?.limitMs ?? 7_200_000} ms of game time` });
        if (!p.offered) offered = false;
        made.push(...p.made.map((m) => m.mistake));
        for (const name of Object.keys(adapter.predicates ?? {})) if (adapter.predicates[name](p)) truth.set(`${sc.id}|${name}`, true);
        for (const c of sc.expect) {
          const why = runCheck(adapter, c, p);
          if (why !== null) failed.push({ check: c.check === 'never' ? `never ${c.name}` : c.check, at, why });
        }
      }
    }
    const extra = made.length > 0 ? { made: [...new Set(made)].sort() } : {};
    if (!offered) results.set(sc.id, { ...base, status: 'not-offered', why: `no question offered the mistake ${sc.bot.mistake}`, ...tally, ...extra });
    else results.set(sc.id, { ...base, status: failed.length > 0 ? 'fail' : 'pass', ...tally, ...(failed.length > 0 ? { failed } : {}), ...extra });
  }
  // The witness rule: "never X" means something only if X happens to someone in this run.
  for (const sc of scenarios) {
    const r = results.get(sc.id);
    if (!r || r.status === 'skip') continue;
    for (const c of sc.expect.filter((x) => x.check === 'never')) {
      const w = results.get(c.witness);
      const why = !w || w.status === 'skip' ? `its witness ${c.witness} did not run`
        : !truth.get(`${c.witness}|${c.name}`) ? `vacuous: its witness ${c.witness} never made ${c.name} true, so "never" proves nothing here` : null;
      if (why) Object.assign(r, { status: r.status === 'not-offered' ? r.status : 'fail', failed: [...(r.failed ?? []), { check: `never ${c.name}`, at: 'the run', why }] });
    }
  }
  const list = scenarios.filter((s) => results.has(s.id)).map((s) => results.get(s.id));
  const count = (status) => list.filter((r) => r.status === status).length;
  const sum = (k) => list.reduce((n, r) => n + (r[k] ?? 0), 0);
  const report = {
    schema: 'bot-report/1',
    scenarios: { total: list.length, passed: count('pass'), failed: count('fail'), skipped: count('skip'), notOffered: count('not-offered') },
    plays: sum('plays'), sittings: sum('sittings'), finished: sum('finished'), stuck: sum('stuck'), gaveUp: sum('gaveUp'), errors: sum('errors'),
    results: list,
  };
  return { results: list, report };
}

/** Writes the report whole, and only when it changed. Returns 'written' or 'unchanged'. */
export function writeReport(file, report) {
  const text = `${JSON.stringify(report, null, 2)}\n`;
  if (existsSync(file) && readFileSync(file, 'utf8') === text) return 'unchanged';
  writeFileSync(`${file}.part`, text);
  renameSync(`${file}.part`, file);
  return 'written';
}

async function main(argv) {
  const o = { only: null, json: false };
  try {
    for (let k = 0; k < argv.length; k++) {
      const a = argv[k];
      const value = () => { const v = argv[++k]; if (v === undefined) throw new FormatError(`${a} needs a value`); return v; };
      if (a === '--adapter') o.adapter = value();
      else if (a === '--scenarios') o.scenarios = value();
      else if (a === '--report') o.report = value();
      else if (a === '--only') o.only = value().split(',').filter(Boolean);
      else if (a === '--json') o.json = true;
      else throw new FormatError(`unknown argument ${a}`);
    }
    if (!o.adapter || !o.scenarios) throw new FormatError('give --adapter and --scenarios');
    const adapter = await import(pathToFileURL(resolve(o.adapter)).href);
    for (const fn of ['startSitting', 'right']) if (typeof adapter[fn] !== 'function') throw new FormatError(`the adapter must export ${fn}()`);
    const loaded = loadScenarios(o.scenarios, adapter);
    if (o.only) for (const id of o.only) if (!loaded.scenarios.some((s) => s.id === id)) throw new FormatError(`--only: no scenario ${id}`);
    const { results, report } = await runScenarios(adapter, loaded, o.only);
    if (o.json) console.log(JSON.stringify(report, null, 2));
    else {
      for (const r of results) {
        const head = `${r.status.toUpperCase().padEnd(11)} ${r.id}`;
        const tail = r.status === 'skip' || r.why ? `  (${r.why})` : `  plays ${r.plays}, finished ${r.finished}, stuck ${r.stuck}, gave up ${r.gaveUp}`;
        console.log(head + tail);
        for (const f of r.failed ?? []) console.log(`            ${f.check} at ${f.at}: ${f.why}`);
      }
      const s = report.scenarios;
      console.log(`bot-scenarios: ${s.total} scenarios: ${s.passed} passed, ${s.failed} failed, ${s.skipped} skipped, ${s.notOffered} not offered; ${report.plays} plays, ${report.stuck} stuck, ${report.errors} with errors`);
    }
    if (o.report) console.log(o.only ? 'bot-scenarios: --only run, report left alone' : `bot-scenarios: report ${writeReport(o.report, report)}: ${o.report}`);
    return report.scenarios.failed + report.scenarios.notOffered === 0 ? 0 : 1;
  } catch (e) {
    if (!(e instanceof FormatError)) throw e;
    console.error(`bot-scenarios: ${e.message}`);
    console.error('usage: node bot-scenarios.mjs --adapter ADAPTER.mjs --scenarios DIR [--report FILE] [--only id,id] [--json]');
    return 2;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = await main(process.argv.slice(2));
}
