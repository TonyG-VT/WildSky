// Shared bits for the probe unit's tests (kit/harness/DESIGN.md §14, probe). The probe runs on the test
// fixture page in kit/harness/test/probe/page/ (a fake window.__m1 over a kinematic stand-in of the
// placeholder world, with the real roost-core), served by the server unit's real build server on the
// harness tests' port, with the probe build at /m1-kit/probe.js and kit data made from the repo's YAML.
// Scratch folders go under H/scratch/probe-tests/, never in the repo.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { kitDataText } from '../../kitdata/cli.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { defaults, HARNESS_DIR } from '../../lib/paths.mjs';
import { startBuildServer } from '../../server/build-server.mjs';
import { ensureCerts, PORT, readNdjson } from '../server/helpers.mjs';

export { PORT, readNdjson };

export const PAGE_DIR = join(HARNESS_DIR, 'test', 'probe', 'page');

/** The window kit data asks for (window: 1600 × 900 at dpr 2). */
export const VIEW = { width: 1600, height: 900 };
export const DPR = 2;

export function scratchDir(name) {
  const base = join(defaults().home, 'scratch', 'probe-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * The build server over the fake page, with kit data from the repo's YAML written to dir. `patch(kit)` may
 * change the data first (the tests shorten a few counts, such as n.g10_inputs, so a run takes seconds).
 */
export async function startProbeServer(dir, { port = PORT.build, patch = null } = {}) {
  await ensureCerts();
  const r = await generateKitData();
  if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
  if (patch) patch(r.data);
  const kitPath = join(dir, 'kit-data.json');
  writeFileSync(kitPath, kitDataText(r.data));
  const server = await startBuildServer({
    name: 'probe-test',
    staged: PAGE_DIR,
    plain: true,
    port,
    kitDataPath: kitPath,
    log: join(dir, 'server.ndjson'),
  });
  return { server, kit: r.data, kitPath };
}

/** Waits for fn() to give something truthy, polling every 100 ms, up to ms; resolves with it, or null. */
export async function pollFor(fn, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) return null;
    await new Promise((r) => setTimeout(r, 100));
  }
}

// Chrome (the user's installed Google Chrome, through channel 'chrome'; Playwright gives each launch a fresh
// temporary profile), and Playwright's own WebKit and Firefox. Headless, with Chrome's background traffic off.
const CHROME_ARGS = [
  '--enable-unsafe-webgpu',
  '--enable-gpu',
  '--use-angle=metal',
  '--disable-background-networking',
  '--disable-component-update',
  '--no-first-run',
  '--no-default-browser-check',
];

export function launch(name) {
  if (name === 'chrome') return chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true, args: CHROME_ARGS });
  if (name === 'webkit') return webkit.launch({ headless: true });
  if (name === 'firefox') return firefox.launch({ headless: true });
  throw new Error(`unknown browser ${name}`);
}

/** A context at the kit's window, held to the build origin (anything else is aborted and noted). */
export async function newContext(browser, server, extra = {}) {
  const context = await browser.newContext({ viewport: VIEW, deviceScaleFactor: DPR, ...extra });
  const blocked = [];
  await context.route('**', (route) => {
    const u = new URL(route.request().url());
    if (u.origin === server.origin) return route.continue();
    blocked.push(u.href);
    return route.abort('blockedbyclient');
  });
  context.blocked = blocked;
  return context;
}

let runCount = 0;

/**
 * Registers a run and opens the fake page with the switches in `query` (an object or a string). Resolves
 * once the end line is posted (or `ms` passes): { id, dir, page, end, lines(stream, load), console, errors }.
 */
export async function runPage(context, server, dir, query, { label = 'run', ms = 60_000, keepOpen = false, beforeGoto = null, path = '/' } = {}) {
  const id = `${label}-${process.pid}-${++runCount}`;
  const runDir = join(dir, 'runs', id);
  server.registerRun({ id, dir: runDir });
  const q = new URLSearchParams(typeof query === 'string' ? query : Object.entries(query).map(([k, v]) => [k, String(v)]));
  q.set('m1-run', id);
  let ended = null;
  let off = () => {};
  const endSeen = new Promise((resolve) => {
    off = server.onPost((runId, stream, lines) => {
      if (runId === id && stream === 'end') {
        ended = lines[0] ?? null;
        off();
        resolve(ended);
      }
    });
  });
  const page = await context.newPage();
  const consoleLines = [];
  const errors = [];
  page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(String(e && e.stack ? e.stack : e)));
  if (beforeGoto) await beforeGoto(page);
  await page.goto(`${server.origin}${path}?${q.toString()}`);
  // the timer is cleared once the end comes, so a long allowance doesn't hold the test process open after
  let timerId = null;
  const timer = new Promise((resolve) => {
    timerId = setTimeout(() => resolve(null), ms);
  });
  const end = await Promise.race([endSeen, timer]);
  clearTimeout(timerId);
  off();
  if (!keepOpen) await page.close();
  return {
    id,
    dir: runDir,
    page,
    end,
    lines: (stream, load = 1) => readNdjson(join(runDir, 'probe', load === 1 ? `${stream}.ndjson` : `${stream}.load${load}.ndjson`)),
    console: consoleLines,
    errors,
    done: async () => {
      if (!page.isClosed()) await page.close();
      await server.unregisterRun(id);
    },
  };
}

/** A one-line account of a run, for assertion messages. */
export function said(run) {
  const log = run.lines('log').slice(-12);
  return JSON.stringify({ end: run.end, log, errors: run.errors.slice(0, 5), console: run.console.slice(-8) }).slice(0, 6000);
}
