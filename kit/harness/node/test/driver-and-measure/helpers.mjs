// Shared bits for the driver-and-measure unit's tests (kit/harness/DESIGN.md §14): scratch folders under
// H/scratch/driver-tests/ (never in the repo), kit data made from the repo's YAML, the mock build built into a
// scratch folder of its own (so the mock unit's own dist/ can change under it), and the m1 command line run as
// a child process, the way the lead runs it.
//
// Ports (§2): M1_TEST_PORT_DRIVER (default 9450) and the seven after it: build A +3, build B +4, tabs +5,
// proxy +6, spare +7. tools/test.mjs runs one test file at a time.
//
// This Mac is busy with other work while the tests run (Blender, Codex), so the runs here use relaxed idle
// limits (--idle-cpu 100 --idle-gpu 100 --idle-window 1): the idle check and the other-work watch still run
// and are recorded, but can't fail. With M1_TEST_IDLE=real the runs use the driver's own limits instead (a
// run waits until the Mac is idle), for proving the pause on a quiet Mac:
//   M1_TEST_IDLE=real node --test test/driver-and-measure/pause.browser.test.mjs
// Every run is marked test: true (placeholder kit data, --test-overrides).
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { defaults, NODE_DIR, HARNESS_DIR } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { kitDataText } from '../../kitdata/cli.mjs';
import { ensureCerts } from '../server/helpers.mjs';

export { ensureCerts };

const BASE = Number(process.env.M1_TEST_PORT_DRIVER ?? 9450);
if (!(BASE >= 9440 && BASE + 7 <= 9459)) throw new Error(`M1_TEST_PORT_DRIVER must be 9440 to 9452 (got ${BASE})`);
export const PORT = Object.freeze({ a: BASE + 3, b: BASE + 4, tabs: BASE + 5, proxy: BASE + 6, spare: BASE + 7 });

export function scratch(name) {
  const base = join(defaults().home, 'scratch', 'driver-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

// The test overrides every job run here is served (shorter soak, one repetition, quicker memory rounds and
// G10/G6 counts): never the numbers a check compares against.
export const SHORT = Object.freeze({ n: { soak_ms: 5000, soak_every_ms: 2000, repeats: 1, mem_every_ms: 2000, loss_wait_ms: 20000, g10_inputs: 12, g10_falls: 4, g10_jumps: 2 } });

let kitOnce = null;
// Kit data from the repo's YAML, written to dir/kit-data.json, with SHORT in dir/short.json.
export async function kitFiles(dir, more = null) {
  if (!kitOnce) {
    const r = await generateKitData();
    if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
    kitOnce = r.data;
  }
  const kitPath = join(dir, 'kit-data.json');
  writeFileSync(kitPath, kitDataText(kitOnce));
  const over = more ? merge(structuredClone(SHORT), more) : SHORT;
  const shortPath = join(dir, 'short.json');
  writeFileSync(shortPath, JSON.stringify(over, null, 1));
  return { kitPath, shortPath, kit: kitOnce };
}

function merge(a, b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return b;
  const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
  for (const [k, v] of Object.entries(b)) out[k] = merge(out[k], v);
  return out;
}

let mockOnce = null;
// The mock build, built once per test process into a scratch folder (fixtures/mock-build/build.mjs).
export async function mockBuild() {
  if (mockOnce && existsSync(join(mockOnce, 'index.html'))) return mockOnce;
  const s = scratch('mock');
  const { buildMock } = await import('../../../fixtures/mock-build/build.mjs');
  await buildMock({ out: join(s.dir, 'staged') });
  mockOnce = join(s.dir, 'staged');
  return mockOnce;
}

// The flags every test run passes: its own runs, profiles and lock, the test ports, relaxed idle limits
// (unless M1_TEST_IDLE=real).
export const REAL_IDLE = process.env.M1_TEST_IDLE === 'real';
export function commonFlags(dir, { kitPath, shortPath }) {
  return ['--kit-data', kitPath, '--test-overrides', shortPath, '--runs', join(dir, 'runs'), '--profiles', join(dir, 'profiles'),
    '--lock', join(dir, 'machine.lock'), '--tabs-port', String(PORT.tabs), '--proxy-port', String(PORT.proxy),
    ...(REAL_IDLE ? [] : ['--idle-cpu', '100', '--idle-gpu', '100', '--idle-window', '1']), '--plain'];
}

// Runs `node bin/m1.mjs …` and resolves { code, out } (stdout and stderr together).
export function m1(args, { timeout_ms = 1_800_000, env = {} } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [join(NODE_DIR, 'bin', 'm1.mjs'), ...args], { cwd: NODE_DIR, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const t = setTimeout(() => { child.kill('SIGTERM'); reject(new Error(`m1 ${args[0]} ran past ${timeout_ms} ms:\n${out.slice(-3000)}`)); }, timeout_ms);
    child.on('close', (code) => { clearTimeout(t); resolve({ code, out }); });
  });
}

// The run folders of a build, oldest first, with run.json read.
export function runsOf(dir, build) {
  const base = join(dir, 'runs', build);
  if (!existsSync(base)) return [];
  return readdirSync(base).filter((n) => existsSync(join(base, n, 'run.json'))).sort().map((n) => ({ dir: join(base, n), json: JSON.parse(readFileSync(join(base, n, 'run.json'), 'utf8')) }));
}

export function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

export function readNdjson(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

export const FFMPEG = '/opt/homebrew/bin/ffmpeg';
export const FFPROBE = '/opt/homebrew/bin/ffprobe';
export const PYTHON = '/opt/homebrew/bin/python3';
export { HARNESS_DIR, NODE_DIR };
