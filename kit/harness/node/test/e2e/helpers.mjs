// Shared bits for the mock build's end-to-end tests (kit/harness/DESIGN.md §11 and §14): the mock build
// (fixtures/mock-build/dist, built fresh by these tests) served by the server unit's real build server, with
// the real probe build at /m1-kit/probe.js and kit data made from the repo's YAML, driven in headless Chrome
// and Playwright's WebKit through the probe's own switches. The tests read the probe's streams back from the
// run folders and judge them with checks.mjs. Scratch folders go under H/scratch/e2e-tests/, never in the
// repo; a test removes its runs' folders once its assertions pass, so a failing test's runs stay to look at.
//
// Ports: up to four runs at a time, each with its own server, on M1_TEST_PORT_E2E (default 9442) and the
// three after it: build origins (DESIGN.md §2) that no other test file uses, and tools/test.mjs runs one
// test file at a time. Every browser and server a run starts is closed when the run ends.
import { readFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';
import { kitDataText } from '../../kitdata/cli.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { defaults, fromRepo, HARNESS_DIR, KIT_DIR, NODE_DIR } from '../../lib/paths.mjs';
import { startBuildServer } from '../../server/build-server.mjs';
import { ensureCerts, h2request, readNdjson } from '../server/helpers.mjs';
import { launch, newContext, pollFor, runPage, said } from '../probe/helpers.mjs';
import { readRunDir } from './checks.mjs';
import { mockScene } from './scene.mjs';

export { h2request, launch, newContext, pollFor, readNdjson, runPage, said };

export const MOCK_DIR = join(HARNESS_DIR, 'fixtures', 'mock-build');
export const MOCK_DIST = join(MOCK_DIR, 'dist');
export const E2E_PORT = Number(process.env.M1_TEST_PORT_E2E ?? 9442);
export const E2E_PORTS = [E2E_PORT, E2E_PORT + 1, E2E_PORT + 2, E2E_PORT + 3];
if (!(E2E_PORT >= 9440 && E2E_PORT + 3 <= 9459)) throw new Error(`M1_TEST_PORT_E2E must be 9440 to 9456 (got ${E2E_PORT})`);

export function scratchDir(name) {
  const base = join(defaults().home, 'scratch', 'e2e-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

let built = null;
/** Builds the mock build once per test process (npm run build:mock does the same), from the repo's kit data. */
export async function buildMockOnce() {
  if (!built) {
    const { buildMock } = await import('../../../fixtures/mock-build/build.mjs');
    built = await buildMock({ out: MOCK_DIST });
  }
  return built;
}

let fixed = null;
/**
 * What the checks judge by, read once: the kit data as the repo's YAML makes it (never the shortened copy a
 * run is served), the mock's world (its stand-in shapes), the scene made from it, G14's route file, the bot
 * file, the R route files, the mock's test report, the engine names G11 looks for, roost-core and its golden
 * folder, and the roost-core calls a build may make (kit/m1-roost.yaml roost_core.interface, by name).
 */
export async function fixtures() {
  if (fixed) return fixed;
  await buildMockOnce();
  const r = await generateKitData();
  if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
  const kit = r.data;
  const world = JSON.parse(readFileSync(join(MOCK_DIST, 'world.json'), 'utf8'));
  fixed = {
    kit,
    world,
    scene: mockScene(world),
    g14: JSON.parse(readFileSync(fromRepo(kit.route_files.g14), 'utf8')),
    bot: JSON.parse(readFileSync(fromRepo(kit.bot_file), 'utf8')),
    routes: Object.fromEntries(kit.ids.routes.map((id) => [id, JSON.parse(readFileSync(fromRepo(kit.route_files[id]), 'utf8'))])),
    reportText: readFileSync(join(MOCK_DIST, 'm1-report.yaml'), 'utf8'),
    engineNames: JSON.parse(readFileSync(join(NODE_DIR, 'report', 'engine-names.json'), 'utf8')).names,
    RC: await import('../../../../roost-core/roost-core.mjs'),
    goldenDir: join(KIT_DIR, 'roost-core', 'golden'),
    roostCalls: YAML.parse(readFileSync(join(KIT_DIR, 'm1-roost.yaml'), 'utf8')).roost_core.interface.map((c) => c.call.replace(/\(.*$/, '')),
  };
  return fixed;
}

/**
 * The kit-data patch the e2e runs are served: shorter counts and waits so each run takes seconds or a few
 * minutes, never the numbers a check compares against (those stay the kit's own, from fixtures()).
 */
export function shortKit(kit, more = {}) {
  const n = kit.n;
  Object.assign(n, {
    g10_inputs: Math.min(n.g10_inputs, 12),
    g10_falls: Math.min(n.g10_falls, 4),
    g10_jumps: Math.min(n.g10_jumps ?? 2, 2),
    loss_wait_ms: Math.min(n.loss_wait_ms, 20_000),
    soak_ms: Math.min(n.soak_ms, 20_000),
    soak_every_ms: Math.min(n.soak_every_ms, 7_000),
    ...more,
  });
  return kit;
}

/**
 * The build server over the mock build, on port, with kit data from the repo's YAML (patched by patch(kit)
 * when given) written to dir.
 */
export async function startMockServer(dir, { port = E2E_PORT, patch = shortKit, staged = MOCK_DIST, name = 'mock-e2e' } = {}) {
  await ensureCerts();
  const r = await generateKitData();
  if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
  if (patch) patch(r.data);
  const kitPath = join(dir, `kit-data-${port}.json`);
  writeFileSync(kitPath, kitDataText(r.data));
  const server = await startBuildServer({ name, staged, plain: true, port, kitDataPath: kitPath, log: join(dir, `server-${port}.ndjson`) });
  return { server, kit: r.data, kitPath };
}

/**
 * Exposes window.__m1driver in a Chrome context the way the driver does (DESIGN.md §5.10), with the one
 * message these tests need: crash-gpu, turned into CDP Browser.crashGpuProcess (a real GPU process loss,
 * which reaches every page of that browser, so each such run has a browser of its own). Every other
 * message is acknowledged and recorded.
 */
export async function exposeCrashDriver(context) {
  const seen = [];
  await context.exposeBinding('__m1driver', async (source, msg) => {
    const type = msg && typeof msg.type === 'string' ? msg.type : null;
    seen.push({ t: Date.now(), type });
    if (type !== 'crash-gpu') return { ok: true };
    try {
      const cdp = await context.browser().newBrowserCDPSession();
      try {
        await cdp.send('Browser.crashGpuProcess');
      } finally {
        await cdp.detach().catch(() => {});
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, why: String(err && err.message ? err.message : err).slice(0, 200) };
    }
  });
  return seen;
}

/**
 * Headless Chrome's user agent with "HeadlessChrome/" read as "Chrome/": the probe takes a browser for
 * Chrome by /\bChrome\/\d/ (probe/src/index.ts), which "HeadlessChrome/" doesn't match, and only in Chrome
 * does it lose the device through the driver's crash-gpu rather than __m1.loseDevice() (§5.7).
 */
export async function chromeUserAgent(browser) {
  const c = await browser.newContext();
  try {
    const p = await c.newPage();
    return (await p.evaluate(() => navigator.userAgent)).replace('HeadlessChrome/', 'Chrome/');
  } finally {
    await c.close();
  }
}

/** The page's title, its visible text and the words in its attributes a person meets (G11, gap 47). */
export async function pageWords(page) {
  return page.evaluate(() => ({
    title: document.title,
    text: document.body ? document.body.innerText : '',
    attrs: [...document.querySelectorAll('[title],[alt],[aria-label],[placeholder]')].flatMap((el) => ['title', 'alt', 'aria-label', 'placeholder'].map((a) => el.getAttribute(a)).filter(Boolean)),
  }));
}

/**
 * One run of the mock build, with a server and a browser of its own, closed at the end:
 *   route, and { browser: 'chrome' | 'webkit', port, query (more switches), path ('/' or '/csp-wide/'),
 *   more (kit.n for the served kit data), crash (Chrome: the crash-gpu driver and a Chrome user agent),
 *   ms (how long to wait for the end line), beforeGoto(page), during(page) (after the end, page still open) }
 * gives { run (checks.mjs's readRunDir), end, blocked, console, errors, seen, extra, remove() }.
 */
export async function mockRun(route, opts = {}) {
  const { browser: browserName = 'chrome', port = E2E_PORT, query = {}, path = '/', more = {}, crash = false, ms = 300_000, beforeGoto = null, during = null } = opts;
  const label = opts.label ?? route;
  const s = scratchDir(label);
  const { server } = await startMockServer(s.dir, { port, patch: (k) => shortKit(k, more) });
  let browser = null;
  try {
    browser = await launch(browserName);
    const ua = crash && browserName === 'chrome' ? await chromeUserAgent(browser) : null;
    const context = await newContext(browser, server, ua ? { userAgent: ua } : {});
    const seen = crash ? await exposeCrashDriver(context) : null;
    const r = await runPage(context, server, s.dir, route === null ? { ...query } : { route, ...query }, { label, ms, path, beforeGoto, keepOpen: !!during });
    const extra = during && !r.page.isClosed() ? await during(r.page) : null;
    await r.done();
    const blocked = [...context.blocked];
    await context.close();
    const run = readRunDir(r.dir);
    return { run, end: r.end, blocked, console: r.console, errors: r.errors, seen, extra, dir: r.dir, remove: s.remove, said: () => said(r) };
  } finally {
    if (browser) await browser.close().catch(() => {});
    await server.close().catch(() => {});
  }
}

/**
 * Runs tasks (each a function of a port) at most four at a time, each on a port of its own from E2E_PORTS.
 * Gives their results in order; a task that throws gives { error }.
 */
export async function onPorts(tasks, width = E2E_PORTS.length) {
  const free = E2E_PORTS.slice(0, width);
  const out = new Array(tasks.length);
  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const i = next++;
      const port = free.shift();
      try {
        out[i] = await tasks[i](port);
      } catch (error) {
        out[i] = { error };
      } finally {
        free.push(port);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, tasks.length) }, worker));
  return out;
}

/**
 * A test that needs a part another unit of the 1.0.0 follow-up brings (the probe's R10-bakery sequence, say) is
 * written as the work list says it will be and skipped with why, until M1_E2E_PENDING=run, which the
 * integration step sets to run them: test(name, { skip: pending('why') }, fn).
 */
export const RUN_PENDING = process.env.M1_E2E_PENDING === 'run';
export function pending(why) {
  return RUN_PENDING ? false : `pending: ${why} (M1_E2E_PENDING=run runs it)`;
}

/**
 * Walks the player along points with puppet.walk from a fresh setup, through the hook in the page itself (no
 * sequence of the probe's), recording state() once a frame until the walk settles; gives { settled, frames }
 * for checks.mjs's framesRun. Only the fields the state-only checks read are kept.
 */
export async function walkInPage(page, { setup, points, speed, timeoutMs = 120_000 }) {
  return page.evaluate(
    async ({ setup, points, speed, timeoutMs }) => {
      const h = window.__m1;
      h.setup(setup);
      const frames = [];
      let on = true;
      const keep = (s) => ({ frame: s.frame, time_ms: s.time_ms, started: s.started, player: s.player, camera: s.camera, vis_points: s.vis_points, bodies: s.bodies, gearlings: s.gearlings, tassel: s.tassel });
      const rec = () => {
        if (!on) return;
        const s = h.state();
        if (s) frames.push(JSON.parse(JSON.stringify(keep(s))));
        requestAnimationFrame(rec);
      };
      requestAnimationFrame(rec);
      const settled = await Promise.race([h.puppet.walk(points, speed), new Promise((res) => setTimeout(() => res('test-timeout'), timeoutMs))]);
      await new Promise((res) => setTimeout(res, 300));
      on = false;
      return { settled, frames };
    },
    { setup, points, speed, timeoutMs },
  );
}

/** One line about a check result, for assertion messages. */
export function told(check, r) {
  const where = r?.dir ? ` (run ${r.dir})` : '';
  return `${check.name}: ${check.pass ? 'pass' : 'FAIL'} ${JSON.stringify(check.fails).slice(0, 1500)} ${JSON.stringify(check.info ?? {}).slice(0, 400)}${where}`;
}

/** Throws a run's error from onPorts, so a test fails on it with its message. */
export function ok(r) {
  if (r && r.error) throw r.error;
  return r;
}
