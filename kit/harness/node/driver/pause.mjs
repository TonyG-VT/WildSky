// Pausing a run (kit/harness/DESIGN.md §7.10, gap 61; kit/m1-scoring.yaml team_speed.runs): the run's whole
// process tree is suspended without waiting for any process to end, and resumed later.
//
// The tree: every process descended from the run's root (its agent) by parent PID, whatever process group or
// session it is in (Playwright starts each browser as the leader of a group of its own, and an agent may
// start each command in a group of its own), plus every process whose responsible process is in it
// (footprint.py map), and their descendants in turn. The second part catches the helpers launchd starts for
// the run (WebKit's WebContent, GPU and Networking services, whose parent is launchd) only when the agent is
// its own responsible process: otherwise every process the agent starts, and every helper launchd starts for
// them, names the app at the top of the lead's chain (seen 2026-11-02: Playwright's WebKit's services named
// the Claude process that ran the shell). So the runner starts each agent through ownResponsible() below.
//
// suspend: SIGSTOP to parents before children, then the tree is walked again (new children included) until
// no process in it is running. resume: SIGCONT to every process stopped, children before parents.
//
// Only the agent runner of the team-speed runs pauses whole runs; it comes with the sealed add-on after the
// last team's deadline (§7.10, §15). This module is what it uses, and what the stub proof (test/driver-and-measure/
// pause.browser.test.mjs) exercises before 1.0.0.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS } from './defaults.mjs';
import { run, sleep } from './proc.mjs';
import { defaults } from '../lib/paths.mjs';
import { descendants, responsibleMap } from './conditions.mjs';

// `ps -A -o pid=,ppid=,stat=,comm=` → [{ pid, ppid, stat, comm }]
export function parsePsStat(text) {
  const out = [];
  for (const line of text.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.*)$/.exec(line);
    if (m) out.push({ pid: Number(m[1]), ppid: Number(m[2]), stat: m[3], comm: m[4].trim() });
  }
  return out;
}

export async function psStat() {
  const r = await run(TOOLS.ps, ['-A', '-o', 'pid=,ppid=,stat=,comm='], { timeout_ms: 20_000 });
  if (r.code !== 0) throw new Error(`ps failed: ${r.stderr.slice(0, 200)}`);
  return parsePsStat(r.stdout);
}

// The run's tree in parent-first order: [{ pid, ppid, depth, stat, comm, via }], via 'parent' or
// 'responsible'. Processes this module must never stop (itself, its parents, PID 1) are left out.
export function walkTree(procs, roots, respMap = new Map(), never = new Set()) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const kids = new Map();
  for (const p of procs) {
    if (!kids.has(p.ppid)) kids.set(p.ppid, []);
    kids.get(p.ppid).push(p.pid);
  }
  const order = [];
  const seen = new Set();
  const visit = (start, via) => {
    // breadth first from start, so parents come before children
    const queue = [[start, 0, via]];
    while (queue.length) {
      const [pid, depth, how] = queue.shift();
      if (seen.has(pid) || never.has(pid) || pid <= 1) continue;
      const p = byPid.get(pid);
      if (!p) continue;
      seen.add(pid);
      order.push({ pid, ppid: p.ppid, depth, stat: p.stat, comm: p.comm, via: how });
      for (const k of kids.get(pid) || []) queue.push([k, depth + 1, 'parent']);
    }
  };
  for (const r of roots) visit(r, 'root');
  for (;;) {
    let grew = false;
    for (const [pid, resp] of respMap) {
      if (!seen.has(pid) && seen.has(resp) && !never.has(pid) && byPid.has(pid)) {
        visit(pid, 'responsible');
        grew = true;
      }
    }
    if (!grew) break;
  }
  return order;
}

// Processes the pause must never stop: this process and its ancestors.
async function protectedPids(procs) {
  const byPid = new Map(procs.map((p) => [p.pid, p]));
  const out = new Set([process.pid, 1, 0]);
  let p = byPid.get(process.pid);
  while (p && p.ppid > 1 && !out.has(p.ppid)) {
    out.add(p.ppid);
    p = byPid.get(p.ppid);
  }
  return out;
}

const stopped = (stat) => /^T/.test(stat);

function signal(pid, sig) {
  try {
    process.kill(pid, sig);
    return true;
  } catch (err) {
    return err.code === 'ESRCH' ? false : Promise.reject(err);
  }
}

// Suspends every root's tree. Returns a handle: { pids (in the order stopped), rounds, resume() }.
// opts.maxRounds bounds the re-walks; a process that won't stop after them makes suspend throw (after
// resuming what it stopped).
export async function suspendTrees(roots, { maxRounds = 20, settle_ms = 50, log = () => {} } = {}) {
  const order = [];
  const have = new Set();
  let rounds = 0;
  let resp = new Map();
  try { resp = await responsibleMap(); } catch (err) { log({ level: 'warn', msg: `responsible map failed: ${err.message}` }); }
  try {
    for (;;) {
      rounds++;
      const procs = await psStat();
      const never = await protectedPids(procs);
      const tree = walkTree(procs, roots, resp, never);
      let running = 0;
      for (const p of tree) {
        if (!have.has(p.pid)) {
          if (await signal(p.pid, 'SIGSTOP')) {
            have.add(p.pid);
            order.push(p);
          }
          running++;
        } else if (!stopped(p.stat)) {
          running++;
          await signal(p.pid, 'SIGSTOP');
        }
      }
      if (running === 0) break;
      if (rounds >= maxRounds) throw new Error(`the tree still had ${running} running processes after ${rounds} walks`);
      await sleep(settle_ms);
      if (rounds % 5 === 0) {
        try { resp = await responsibleMap(); } catch { /* keep the last map */ }
      }
    }
  } catch (err) {
    await resumePids(order.map((p) => p.pid).reverse());
    throw err;
  }
  return {
    pids: order.map((p) => p.pid),
    procs: order,
    rounds,
    async resume() {
      return resumePids(order.map((p) => p.pid).reverse());
    },
  };
}

// SIGCONT to each pid, in the order given (children first when given suspend's order reversed).
export async function resumePids(pids) {
  let n = 0;
  for (const pid of pids) if (await signal(pid, 'SIGCONT')) n++;
  return n;
}

// Every process of the trees, with whether it is stopped now (for the proof and the record).
export async function treeState(roots) {
  const procs = await psStat();
  let resp = new Map();
  try { resp = await responsibleMap(); } catch { /* parent links only */ }
  const never = await protectedPids(procs);
  return walkTree(procs, roots, resp, never).map((p) => ({ ...p, stopped: stopped(p.stat) }));
}

export { descendants };

// The path of macos/disclaim, compiled from macos/disclaim.c with /usr/bin/cc into <H>/bin/ on first use
// (named by the source's hash, so a changed source compiles again). `<path> COMMAND ARG…` runs COMMAND in its
// own place (same pid) as its own responsible process, which the walk above needs of a run's agent: the runner
// starts each agent as spawn(ownResponsible(), [agent, ...args]).
export async function ownResponsible({ home = defaults().home } = {}) {
  const src = readFileSync(TOOLS.disclaimSource);
  const bin = join(home, 'bin', `disclaim-${createHash('sha256').update(src).digest('hex').slice(0, 12)}`);
  if (existsSync(bin)) return bin;
  mkdirSync(join(home, 'bin'), { recursive: true });
  const tmp = `${bin}.${process.pid}.tmp`;
  const r = await run(TOOLS.cc, ['-O2', '-Wall', '-o', tmp, TOOLS.disclaimSource], { timeout_ms: 120_000 });
  if (r.code !== 0) {
    rmSync(tmp, { force: true });
    throw new Error(`compiling ${TOOLS.disclaimSource} failed: ${(r.stderr || r.stdout).slice(0, 500)}`);
  }
  renameSync(tmp, bin);
  return bin;
}
