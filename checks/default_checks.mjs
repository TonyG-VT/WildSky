#!/usr/bin/env node
/**
 * A game's default checks: says where each one stands, runs the scripted ones, and records the verdicts
 * of the ones a role reports (a look, a listen, a check not written as a script yet).
 * The new-game skill copies this file into every new game as checks/default_checks.mjs, next to the game's
 * own copy of the list (test/checks/default-checks.json). It uses Node's built-ins only, so it keeps working
 * when the skill changes.
 *
 *   node checks/default_checks.mjs GAME_DIR [--gate] [--full] [--only=a,b] [--json FILE]
 *   node checks/default_checks.mjs GAME_DIR --report ID --verdict pass|fail --by ROLE --evidence PATH ... [--notes TEXT]
 *
 * For each check in GAME_DIR/test/checks/default-checks.json:
 *   PASS  a scripted check whose commands all exited 0, or a reported check whose report for what is there
 *         now (the build, the story) says pass
 *   FAIL  a scripted command failed, or the report says fail
 *   WAIT  what the check needs isn't there yet (a frozen build in test/checks/config.json, a story file)
 *   MISS  a reported check with no report for what is there now (a new build makes old reports stale)
 *   SKIP  the plan says the check doesn't apply to this game (applies false, with the direction's reason)
 * Reported checks are the ones not written as scripts (status to-write) and the look checks. Their owner
 * runs the skills the check names, then records the verdict with --report; the report holds a fingerprint
 * of what it judged (every test/checks/config.json value the check needs: the files under a path, such as the
 * frozen build, or the value itself), so a changed build, or changed look words, needs a new one. A report
 * waits until everything the check needs is there. A look with a packet (look.packet) is judged through it:
 * its pass needs, among the evidence, the graded.json look_pack.mjs grade wrote for this check and this build,
 * saying it passed ("the user" judges with their own eyes, so their word stands).
 * when_missing "pass": a scripted check with a need that isn't there passes (nothing to check), unless a path
 * in its pass_unless is there with files in it (library/ with no library.lock.json: copies that can't be
 * checked), which fails. Such a check decides for itself whether there's anything to check, so applies false
 * doesn't turn it off.
 * --full (the full gate) fails on FAIL, WAIT and MISS; without it only FAIL fails.
 * Placeholders in run commands: {game} {skills} {library} {library_root} {config.KEY} (from test/checks/config.json,
 * which the roles fill in: the engineer sets "build" when a build is frozen). A config string is a path in the
 * game (or absolute), unless it is a plain number such as "8" and the game has nothing by that name: then it
 * counts as the number.
 * Exit: 0 nothing failed; 1 a check failed; 2 a wrong call or a broken list.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

function usage(message) {
  if (message) console.error(`default checks: ${message}`);
  console.error('usage: node default_checks.mjs GAME_DIR [--gate] [--full] [--only=a,b] [--json FILE]\n       node default_checks.mjs GAME_DIR --report ID --verdict pass|fail --by ROLE --evidence PATH ... [--notes TEXT]');
  process.exit(2);
}

const args = process.argv.slice(2);
let gameArg = null, full = false, only = null, jsonOut = null;
const report = { evidence: [] };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  const value = () => { const v = args[++i]; if (v === undefined) usage(`${a} needs a value`); return v; };
  if (a === '--gate') continue; // the gate's own call; exit codes are the same
  else if (a === '--full') full = true;
  else if (a.startsWith('--only=')) only = a.slice(7).split(',').filter(Boolean);
  else if (a === '--json') jsonOut = value();
  else if (a === '--report') report.id = value();
  else if (a === '--verdict') report.verdict = value();
  else if (a === '--by') report.by = value();
  else if (a === '--evidence') report.evidence.push(value());
  else if (a === '--notes') report.notes = value();
  else if (a === '--help' || a === '-h') usage();
  else if (a.startsWith('--')) usage(`unknown option ${a}`);
  else if (gameArg === null) gameArg = a;
  else usage(`one game folder only (got ${a})`);
}
if (!gameArg) usage('give the game folder');
const game = resolve(gameArg);
// Wiring v3 allows only registered scripts and registry.json in checks/.
// Keep build-checks' checks/{config,logs,reports} tree under test/.
// Library and lock checks still run against the actual game root.
const workspace = join(game, 'test');
const listFile = join(workspace, 'checks', 'default-checks.json');
if (!existsSync(listFile)) usage(`${listFile} is missing: this folder wasn't set up by the new-game skill, or its checks were removed`);

const readJson = (file, fallback) => {
  if (!existsSync(file)) return fallback;
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { usage(`${file} isn't JSON (${e.message})`); }
};
const list = readJson(listFile);
if (list?.format !== 'nerdy-game-default-checks/1' || !Array.isArray(list.checks)) usage(`${listFile} isn't a game's default checks list`);
const config = readJson(join(workspace, 'checks', 'config.json'), {});
const setup = readJson(join(game, 'new-game.json'), {});
const home = homedir();
const skills = process.env.NEW_GAME_SKILLS_DIR || join(home, '.claude', 'skills');
const libraryRoot = setup?.library?.root || join(home, 'Code', 'nerdy-games', 'library');
const libraryCmd = process.env.NEW_GAME_LIBRARY_CMD || join(home, '.local', 'bin', 'library');
const reportsDir = join(workspace, 'checks', 'reports');

const quote = (v) => (/^[A-Za-z0-9_./:=@%+-]+$/.test(String(v)) ? String(v) : `'${String(v).replaceAll("'", "'\\''")}'`);
// A config value: { path } for a string (joined onto the game folder when relative), or { value } for anything
// else, and for a plain number written as a string ("8") when the game has no file or folder by that name.
// null when it isn't set.
const PLAIN_NUMBER = /^\s*[-+]?(\d+(\.\d*)?|\.\d+)\s*$/;
const configEntry = (key) => {
  const v = config?.[key];
  if (v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length)) return null;
  if (typeof v !== 'string') return { value: v };
  const path = isAbsolute(v) ? v : join(workspace, v);
  if (PLAIN_NUMBER.test(v) && !existsSync(path)) return { value: Number(v) };
  return { path };
};
const needMet = (need) => {
  if (need.startsWith('config.')) {
    const e = configEntry(need.slice(7));
    if (e === null) return false;
    return e.path === undefined || existsSync(e.path);
  }
  return existsSync(join(game, need));
};
const fillCommand = (cmd) => cmd.replace(/\{([a-z_.]+)\}/g, (whole, key) => {
  if (key === 'game') return quote(cmd.includes('{skills}/build-checks/') ? workspace : game);
  if (key === 'skills') return quote(skills);
  if (key === 'library_root') return quote(libraryRoot);
  if (key === 'library') return `${quote(libraryCmd)} --root ${quote(libraryRoot)}`;
  if (key.startsWith('config.')) {
    const e = configEntry(key.slice(7));
    if (e === null) throw new Error(`test/checks/config.json has no ${key.slice(7)}`);
    return quote(e.path ?? (typeof e.value === 'object' ? JSON.stringify(e.value) : e.value));
  }
  throw new Error(`unknown placeholder ${whole}`);
});
// A file, or a folder with a file in it (.DS_Store doesn't count).
const hasFiles = (p) => {
  if (!existsSync(p)) return false;
  if (!statSync(p).isDirectory()) return true;
  return readdirSync(p).some((n) => n !== '.DS_Store' && hasFiles(join(p, n)));
};

// The files under a path, as one fingerprint (build-checks scripts/defaults/lib.mjs fingerprint() is the same).
function fingerprintPath(path) {
  const hash = createHash('sha256');
  const add = (p) => {
    const st = statSync(p);
    if (st.isDirectory()) {
      for (const n of readdirSync(p).sort()) if (n !== '.DS_Store' && n !== '.git') add(join(p, n));
    } else {
      hash.update(`${relative(path, p).split(sep).join('/')}\0${createHash('sha256').update(readFileSync(p)).digest('hex')}\n`);
    }
  };
  add(path);
  return hash.digest('hex');
}

// What a reported check judged: every config key it needs, each as a fingerprint (of the files under a path, or
// of the value), in config. key, path and fingerprint are the first one's, as reports always had them.
function subjectOf(check) {
  const keys = (check.needs ?? []).filter((n) => n.startsWith('config.')).map((n) => n.slice(7));
  const prints = {};
  for (const key of keys) {
    const e = configEntry(key);
    if (e === null) prints[key] = null;
    else if (e.path !== undefined) prints[key] = existsSync(e.path) ? fingerprintPath(e.path) : null;
    else prints[key] = createHash('sha256').update(JSON.stringify(e.value)).digest('hex');
  }
  if (!keys.length) return { key: null, path: null, fingerprint: null, config: prints };
  const first = configEntry(keys[0]);
  const path = first?.path !== undefined && existsSync(first.path) ? relative(game, first.path).split(sep).join('/') || '.' : null;
  return { key: keys[0], path, fingerprint: prints[keys[0]], config: prints };
}
// Is a report for what is there now? Every config value the check needs must be as it was judged. A report made
// before reports held them all counts only for a check that needs one config value.
function reportFresh(rep, subject) {
  if (!subject.key) return true;
  const was = rep.subject ?? {};
  if (was.config && typeof was.config === 'object') return Object.keys(subject.config).every((k) => was.config[k] === subject.config[k]);
  return Object.keys(subject.config).length === 1 && was.key === subject.key && was.fingerprint === subject.fingerprint;
}

const ids = list.checks.map((c) => c.id);
const owners = (c) => (Array.isArray(c.owner) ? c.owner : [c.owner]);
const isScripted = (c) => c.status === 'ready' && c.kind !== 'look' && Array.isArray(c.run) && c.run.length > 0;
// A scripted check with when_missing "pass" decides for itself whether there's anything to check, so the plan's
// applies false doesn't turn it off (library-copies: a game with copies always has them checked).
const decidesItself = (c) => isScripted(c) && c.when_missing === 'pass';

// ---- --report: record a role's verdict on one check ----
if (report.id !== undefined) {
  const c = list.checks.find((x) => x.id === report.id);
  if (!c) usage(`no check named ${report.id} (checks: ${ids.join(', ')})`);
  if (isScripted(c)) usage(`${c.id} is a script: the gate runs it, so there is nothing to report by hand`);
  if (!['pass', 'fail'].includes(report.verdict)) usage('--verdict must be pass or fail');
  if (!report.by) usage('--by names who judged it (a role, or "the user")');
  if (report.by !== 'the user' && !owners(c).includes(report.by)) usage(`${c.id} is reported by ${owners(c).join(' or ')} (or "the user"), not ${report.by}`);
  if (!report.evidence.length) usage('--evidence: at least one film, picture, log or report path that shows what was judged');
  const evidencePath = (p) => (isAbsolute(p) ? p : join(game, p));
  const missingEvidence = report.evidence.filter((p) => !existsSync(evidencePath(p)));
  if (missingEvidence.length) usage(`evidence not found: ${missingEvidence.join(', ')}`);
  const notThere = (c.needs ?? []).filter((n) => !needMet(n));
  if (notThere.length) usage(`${c.id} needs ${notThere.join(', ')}${notThere.some((n) => n.startsWith('config.')) ? ' (test/checks/config.json)' : ''}, which ${notThere.length === 1 ? 'isn\'t' : 'aren\'t'} there yet: it is judged on what is there, so report it once ${notThere.length === 1 ? 'it is' : 'they are'}`);
  const subject = subjectOf(c);
  if (subject.key && !subject.fingerprint) usage(`${c.id} judges test/checks/config.json's ${subject.key}, which isn't there yet`);
  // A look with a packet is judged through it: a pass needs the grade look_pack.mjs wrote for this check and build.
  if (c.look?.packet && report.by !== 'the user' && report.verdict === 'pass') {
    const grades = report.evidence.map((p) => {
      try { const j = JSON.parse(readFileSync(evidencePath(p), 'utf8')); return j && typeof j === 'object' && 'check' in j && 'ok' in j ? { file: p, ...j } : null; } catch { return null; }
    }).filter(Boolean);
    const mine = grades.filter((g) => g.check === c.id);
    if (!mine.length) usage(`${c.id} is judged through its packet: a pass needs, as --evidence, the graded.json that look_pack.mjs grade wrote for ${c.id} (${grades.length ? `the graded file given is for ${[...new Set(grades.map((g) => g.check))].join(', ')}` : 'no graded file was given'})`);
    const build = subject.config?.build;
    const stale = build ? mine.filter((g) => g.build !== build) : [];
    if (stale.length) usage(`${stale.map((g) => g.file).join(', ')} graded another build (${String(stale[0].build).slice(0, 12)}; the build now is ${build.slice(0, 12)}): make the packet again and have it judged`);
    const failed = mine.filter((g) => g.ok !== true);
    if (failed.length) usage(`${failed.map((g) => g.file).join(', ')} says the look failed (${(failed[0].findings ?? []).slice(0, 2).join('; ') || 'ok is not true'}), so it can't be reported as a pass`);
  }
  mkdirSync(reportsDir, { recursive: true });
  const out = { check: c.id, verdict: report.verdict, by: report.by, at: new Date().toISOString(), subject,
    question: c.look?.question ?? null, evidence: report.evidence, notes: report.notes ?? null };
  writeFileSync(join(reportsDir, `${c.id}.json`), `${JSON.stringify(out, null, 2)}\n`);
  console.log(`recorded ${c.id}: ${report.verdict} by ${report.by}${subject.key ? ` on ${subject.key} ${subject.path} (${subject.fingerprint.slice(0, 12)})` : ''}`);
  process.exit(0);
}

const badOnly = (only ?? []).filter((id) => !ids.includes(id));
if (badOnly.length) usage(`no check named ${badOnly.join(', ')} (checks: ${ids.join(', ')})`);

const results = [];
for (const c of list.checks) {
  if (only && !only.includes(c.id)) continue;
  const r = { id: c.id, problem: c.problem, owner: owners(c).join(', '), stage: c.stage };
  const missing = (c.needs ?? []).filter((n) => !needMet(n));
  const bar = c.bar_for_this_game ?? c.bar;
  const offAnyway = c.applies === false && decidesItself(c)
    ? ` (applies is false, but ${c.id} decides for itself whether there is anything to check, so it runs: take applies false out)` : '';
  if (c.applies === false && !decidesItself(c)) {
    Object.assign(r, { state: 'SKIP', why: c.applies_why || 'does not apply to this game' });
  } else if (isScripted(c)) {
    const made = missing.length && c.when_missing === 'pass' ? (c.pass_unless ?? []).filter((p) => hasFiles(join(game, p))) : [];
    if (missing.length && c.when_missing === 'pass' && made.length) {
      Object.assign(r, { state: 'FAIL', why: `${missing.join(', ')} isn't there, but ${made.join(', ')} is: what is there can't be checked without it (bring ${missing.join(', ')} back)${offAnyway}` });
    } else if (missing.length && c.when_missing === 'pass') {
      Object.assign(r, { state: 'PASS', why: `nothing to check yet (${missing.join(', ')} not there)${offAnyway}` });
    } else if (missing.length) {
      Object.assign(r, { state: 'WAIT', why: `needs ${missing.join(', ')}${missing.some((m) => m.startsWith('config.')) ? ' (set in test/checks/config.json)' : ''}` });
    } else {
      const started = performance.now();
      const runs = [];
      let ok = true;
      for (const cmd of c.run) {
        let filled;
        try { filled = fillCommand(cmd); } catch (e) { runs.push({ cmd, status: 2, output: e.message }); ok = false; break; }
        const done = spawnSync('/bin/sh', ['-c', filled], { cwd: game, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
        const status = done.status ?? 1;
        runs.push({ cmd: filled, status, output: `${done.stdout ?? ''}${done.stderr ?? ''}`.trim() });
        if (status !== 0) { ok = false; break; }
      }
      Object.assign(r, { state: ok ? 'PASS' : 'FAIL', why: `${ok ? `bar: ${bar}` : `a command failed (bar: ${bar})`}${offAnyway}`, runs,
        seconds: Math.round((performance.now() - started) / 100) / 10 });
    }
  } else {
    // A reported check: a look, a listen, or a check not written as a script yet.
    const who = owners(c).join(' or ');
    const how = c.kind === 'look' && c.look?.question
      ? `${who} looks and reports: ${c.look.question}${c.status !== 'ready' ? ' (not proven yet: no planted case has been through a judge, see its planted)' : ''}`
      : c.status !== 'ready'
        ? `not a script yet: ${who} judges it with ${(c.today ?? []).map((t) => t.skill).join(', ') || 'the skills it names'} and reports`
        : `${who} looks and reports: ${c.look?.question}`;
    if (missing.length) {
      Object.assign(r, { state: 'WAIT', why: `needs ${missing.join(', ')}${missing.some((m) => m.startsWith('config.')) ? ' (set in test/checks/config.json)' : ''}; then ${how}` });
    } else {
      const file = join(reportsDir, `${c.id}.json`);
      const rep = existsSync(file) ? readJson(file, null) : null;
      const subject = subjectOf(c);
      const fresh = rep && reportFresh(rep, subject);
      const changed = rep && !fresh ? Object.keys(subject.config).filter((k) => rep.subject?.config?.[k] !== subject.config[k]) : [];
      if (!rep) Object.assign(r, { state: 'MISS', why: `no report yet: ${how} (--report ${c.id})` });
      else if (!fresh) Object.assign(r, { state: 'MISS', why: `the report (${rep.at}, by ${rep.by}) was for another ${(rep.subject?.config ? changed : [subject.key]).join(' and ') || subject.key}: ${how} again` });
      else Object.assign(r, { state: rep.verdict === 'pass' ? 'PASS' : 'FAIL', why: `reported by ${rep.by}, ${rep.at}${rep.notes ? `: ${rep.notes}` : ''}`, report: rep });
    }
  }
  results.push(r);
}

const width = Math.max(...results.map((r) => r.id.length), 10);
for (const r of results) {
  console.log(`${r.state.padEnd(5)} ${r.id.padEnd(width)}  ${r.why}`);
  if (r.state === 'FAIL') {
    for (const run of r.runs ?? []) {
      console.log(`        $ ${run.cmd}  (exit ${run.status})`);
      for (const line of run.output.split('\n').slice(-25)) if (line) console.log(`          ${line}`);
    }
  }
}
const count = (s) => results.filter((r) => r.state === s).length;
const failed = count('FAIL');
const open = count('WAIT') + count('MISS');
console.log(`default checks: ${results.length}: ${count('PASS')} pass, ${failed} fail, ${count('WAIT')} wait, ${count('MISS')} not reported, ${count('SKIP')} not this game.`);
const bad = failed > 0 || (full && open > 0);
if (full && open > 0) console.log(`Not a full gate: ${open} check${open === 1 ? '' : 's'} can't pass yet (WAIT: what it needs isn't there; MISS: its owner hasn't reported on what is there now).`);
if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify({ game, list: list.list ?? null, full, results, ok: !bad, at: new Date().toISOString() }, null, 1)}\n`);
process.exit(bad ? 1 : 0);
