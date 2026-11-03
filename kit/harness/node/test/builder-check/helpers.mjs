// Shared bits for the builder-check unit's tests (kit/harness/DESIGN.md §10, §14): scratch folders under
// H/scratch/builder-check-tests/ (never in the repo), stand-in team clones holding a copy of the mock build,
// kit data made from the repo's YAML, and the watcher run as a child process, the way the lead runs it.
//
// Ports (§2): builder-check's own, 9450 (server) and 9451 (proxy) by default, or M1_TEST_PORT_BC and the one
// after it. The driver unit's browser tests use 9450 to 9457 too, so the two units' browser tests can't run at
// the same time (tools/test.mjs runs one file at a time).
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaults, HARNESS_DIR } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { kitDataText } from '../../kitdata/cli.mjs';

export const WATCH = join(HARNESS_DIR, 'builder-check', 'watch.mjs');
export const SAFEIO = join(HARNESS_DIR, 'builder-check', 'safeio.py');
export const PYTHON = '/opt/homebrew/bin/python3';
export const MOCK_DIST = join(HARNESS_DIR, 'fixtures', 'mock-build', 'dist');

const BASE = Number(process.env.M1_TEST_PORT_BC ?? 9450);
if (!(BASE >= 9440 && BASE + 1 <= 9459)) throw new Error(`M1_TEST_PORT_BC must be 9440 to 9458 (got ${BASE})`);
export const PORT = Object.freeze({ server: BASE, proxy: BASE + 1 });

export function scratch(name) {
  const base = join(defaults().home, 'scratch', 'builder-check-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

let kitOnce = null;
export async function kitData() {
  if (!kitOnce) {
    const r = await generateKitData();
    if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
    kitOnce = r.data;
  }
  return kitOnce;
}

// Kit data from the repo's YAML, written to dir/kit-data.json.
export async function kitFile(dir) {
  const path = join(dir, 'kit-data.json');
  writeFileSync(path, kitDataText(await kitData()));
  return path;
}

// A stand-in team clone: <dir>/clone with engine-tests/<team>/<build>/ holding a copy of the mock build (its
// top folder only; csp-wide/ is left out) and an empty local/m1-check/.
export function makeClone(dir, { team = 'team-a', build = 'mock', from = MOCK_DIST } = {}) {
  const clone = join(dir, 'clone');
  const buildDir = join(clone, 'engine-tests', team, build);
  mkdirSync(join(clone, 'local', 'm1-check'), { recursive: true });
  mkdirSync(join(clone, 'engine-tests', team), { recursive: true });
  cpSync(from, buildDir, { recursive: true, filter: (src) => !src.includes(`${from}/csp-wide`) || from.endsWith('csp-wide') });
  return { clone, team, buildDir };
}

export function request(fields = {}) {
  return { format: 'm1-builder-check/1', id: 'check-1', build_dir: 'mock', page: 'index.html', tier: 'top', setup: null, route: null, seconds: 10, ...fields };
}

// Writes the request the way a team should: to a temporary name, then renamed into place.
export function writeRequest(clone, body) {
  const dir = join(clone, 'local', 'm1-check');
  mkdirSync(dir, { recursive: true });
  const text = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  writeFileSync(join(dir, '.request.tmp'), text);
  execFileSync('/bin/mv', [join(dir, '.request.tmp'), join(dir, 'request.json')]);
}

export function readResult(clone, name) {
  const p = join(clone, 'local', 'm1-check', 'results', name, 'result.json');
  return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null;
}

// Runs the watcher as a child process. Resolves { code, stdout, stderr }; kills it after timeout_ms.
export function runWatcher(args, { timeout_ms = 300_000, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [WATCH, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    const t = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`the watcher ran past ${timeout_ms} ms\n${stdout}\n${stderr}`));
    }, timeout_ms);
    child.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, stdout, stderr });
    });
  });
}

// The flags every test run of the watcher shares: everything inside the test's scratch folder.
export function watchArgs(s, clone, kitPath, more = []) {
  return [
    '--clone', clone, '--team', 'team-a', '--port', String(PORT.server), '--proxy-port', String(PORT.proxy),
    '--once', '--poll-ms', '300', '--out', join(s, 'out'), '--kit-data', kitPath, '--profiles', join(s, 'profiles'),
    '--lock', join(s, 'machine.lock'), ...more,
  ];
}
