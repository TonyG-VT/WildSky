// Child processes for the driver: short commands with a time limit, the macOS helpers, and long-running
// samplers whose NDJSON lines arrive as they come. Every child is killed when the driver closes it.
import { spawn } from 'node:child_process';
import { TOOLS } from './defaults.mjs';

// Runs a command and resolves { code, stdout, stderr }. It never throws for a non-zero exit; it rejects
// only when the command can't start or runs past timeout_ms (then it is killed).
export function run(cmd, args, { timeout_ms = 60_000, input = null, env = null, cwd = undefined, binary = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], env: env ? { ...process.env, ...env } : process.env, cwd });
    const out = [], err = [];
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      child.kill('SIGKILL');
      reject(new Error(`${cmd} ${args.join(' ')} ran past ${timeout_ms} ms`));
    }, timeout_ms);
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); reject(e); } });
    child.on('close', (code, signal) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const buf = Buffer.concat(out);
      resolve({ code: code ?? (signal ? 128 : 1), signal, stdout: binary ? '' : buf.toString('utf8'), stdoutBuffer: buf, stderr: Buffer.concat(err).toString('utf8') });
    });
    if (input != null) child.stdin.end(input); else child.stdin.end();
  });
}

export async function python(script, args, opts = {}) {
  const r = await run(TOOLS.python, ['-I', script, ...args.map(String)], opts);
  if (r.code !== 0) throw new Error(`${script} ${args.join(' ')} exited ${r.code}: ${r.stderr.slice(0, 500)}`);
  return JSON.parse(r.stdout);
}

// footprint.py (DESIGN.md §7.3, §12).
export const footprint = {
  sample: (pids) => (pids.length ? python(TOOLS.footprint, ['sample', ...pids], { timeout_ms: 20_000 }) : Promise.resolve({})),
  responsible: (pid) => python(TOOLS.footprint, ['list', '--responsible', pid], { timeout_ms: 30_000 }),
  find: (name) => python(TOOLS.footprint, ['find', '--name', name], { timeout_ms: 30_000 }),
};

// Starts a child that prints NDJSON and calls onLine(obj) for each line. stop() ends it with SIGTERM
// (SIGKILL after grace_ms) and resolves once it has exited.
export function ndjsonChild(cmd, args, onLine, { grace_ms = 3000 } = {}) {
  const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let buf = '';
  const errs = [];
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try { onLine(JSON.parse(line)); } catch { /* a torn or foreign line is skipped */ }
    }
  });
  child.stderr.on('data', (d) => { if (errs.length < 50) errs.push(String(d)); });
  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  child.on('error', () => {});
  return {
    child,
    exited,
    stderr: () => errs.join(''),
    async stop() {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGTERM');
        const t = setTimeout(() => child.kill('SIGKILL'), grace_ms);
        await exited;
        clearTimeout(t);
      }
      return exited;
    },
  };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
