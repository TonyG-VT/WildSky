// The machine lock (kit/harness/DESIGN.md §7.10; measurement.machine): H/machine.lock holds
// { holder, kind, since, pid, host } while a measured run, capture, check run, Safari report or team-speed
// check uses the machine, and every other m1 command that uses the machine waits for it. kind is one of
// 'measured' | 'capture' | 'check' | 'safari' | 'speed-check'.
//
// - The file is made with O_EXCL ('wx'), so two takers can't both win.
// - A lock whose pid no longer runs on this Mac (a crashed holder) is stale: the next taker removes it and says
//   so. A lock written on another host (a shared H) is never taken as stale: its pid means nothing here.
// - Within one process the lock is re-entrant: `m1 rotate` and `m1 safari --builds` hold it for their whole
//   stretch, and the runs inside take it again without waiting for themselves.
// - `pid` and `host` are the driver's additions to the design's three fields (Changes during build), so a
//   stale lock can be told from a live one.
import { openSync, writeSync, closeSync, readFileSync, unlinkSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { hostname } from 'node:os';
import { defaults } from '../lib/paths.mjs';
import { sleep } from './proc.mjs';

export const LOCK_KINDS = Object.freeze(['measured', 'capture', 'check', 'safari', 'speed-check']);

export function lockPath(home = defaults().home) {
  return join(home, 'machine.lock');
}

export function readLock(path = lockPath()) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    return { unreadable: String(err.message || err).slice(0, 200) };
  }
}

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

// The locks this process holds, by path: { count, kind, holder }.
const mine = new Map();

function tryCreate(path, body) {
  let fd;
  try {
    fd = openSync(path, 'wx', 0o644);
  } catch (err) {
    if (err.code === 'EEXIST') return false;
    throw err;
  }
  try {
    writeSync(fd, JSON.stringify(body) + '\n');
  } finally {
    closeSync(fd);
  }
  return true;
}

// Takes the lock, waiting while another holder has it. Resolves a handle with release(). onWait(lock) is
// called once when the wait starts (and again whenever the holder changes), so the command can say who holds
// it. wait_ms: give up after this long (Infinity by default: m1 commands wait for it).
export async function acquire({ kind, holder, path = lockPath(), wait_ms = Infinity, poll_ms = 1000, onWait = () => {}, onStale = () => {} }) {
  if (!LOCK_KINDS.includes(kind)) throw new RangeError(`lock kind must be one of ${LOCK_KINDS.join(', ')}, not ${kind}`);
  const held = mine.get(path);
  if (held) {
    held.count++;
    return handle(path, held);
  }
  mkdirSync(dirname(path), { recursive: true });
  const body = { holder: String(holder).slice(0, 300), kind, since: new Date().toISOString(), pid: process.pid, host: hostname() };
  const t0 = Date.now();
  let lastSeen = null;
  for (;;) {
    if (tryCreate(path, body)) {
      const entry = { count: 1, kind, holder: body.holder, body };
      mine.set(path, entry);
      return handle(path, entry);
    }
    const cur = readLock(path);
    if (cur && !cur.unreadable && Number.isInteger(cur.pid) && (cur.host === undefined || cur.host === hostname()) && !pidAlive(cur.pid)) {
      onStale(cur);
      try { unlinkSync(path); } catch { /* another taker removed it first */ }
      continue;
    }
    const key = JSON.stringify(cur);
    if (key !== lastSeen) {
      lastSeen = key;
      onWait(cur);
    }
    if (Date.now() - t0 >= wait_ms) {
      const err = new Error(`the machine lock is held by ${cur ? `${cur.holder} (${cur.kind}, since ${cur.since})` : 'someone'}`);
      err.code = 'LOCKED';
      err.lock = cur;
      throw err;
    }
    await sleep(poll_ms);
  }
}

function handle(path, entry) {
  let released = false;
  return {
    path,
    kind: entry.kind,
    holder: entry.holder,
    release() {
      if (released) return;
      released = true;
      entry.count--;
      if (entry.count > 0) return;
      mine.delete(path);
      const cur = readLock(path);
      if (cur && cur.pid === process.pid) {
        try { unlinkSync(path); } catch { /* gone already */ }
      }
    },
  };
}

// Runs fn while holding the lock.
export async function withLock(opts, fn) {
  const h = await acquire(opts);
  try {
    return await fn(h);
  } finally {
    h.release();
  }
}

// Whether this process holds the lock at path.
export function holding(path = lockPath()) {
  return mine.has(path);
}

// Removes every lock this process holds (on exit after a signal).
export function releaseAll() {
  for (const [path] of mine) {
    const cur = readLock(path);
    if (cur && cur.pid === process.pid && existsSync(path)) {
      try { unlinkSync(path); } catch { /* gone */ }
    }
  }
  mine.clear();
}
