// npm run test:browsers (kit/roost-core/DESIGN.md, Tests): every golden case in real browser engines, against
// both builds. Playwright's Chromium, Firefox and WebKit, plus Google Chrome (channel 'chrome'), each launched
// headless with a fresh profile of its own (never the user's), and every one closed at the end.
//
// The page and the two built files are served by request interception at http://localhost:9458/, where
// nothing listens; every other request is refused. In each browser the page:
//   - loads roost-core.js as a classic script and checks it set only M1RoostCore, frozen;
//   - imports roost-core.mjs as an ES module;
//   - runs the whole golden job through runJob in both builds, as JSON text;
//   - runs each case again through createRoost with onCall, and replays the log it made.
// Node then checks each answer against the golden files, and that each browser gave exactly the text
// Node's own run of the job gives, null answers and all.
//
//   node test/browsers.mjs                       all four browsers
//   node test/browsers.mjs --browsers webkit,chrome

import { readFileSync } from 'node:fs';
import { chromium, firefox, webkit } from 'playwright';
import { JS, MJS, asJobCase, compareCase, loadEsm, readGolden } from './helpers.mjs';

const ORIGIN = 'http://localhost:9458';
const ALL = {
  chromium: { type: chromium, options: {} },
  firefox: { type: firefox, options: {} },
  webkit: { type: webkit, options: {} },
  chrome: { type: chromium, options: { channel: 'chrome' } },
};

function arg(name) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>roost-core in this browser</title>
<script>window.__m1before = Object.getOwnPropertyNames(window);</script>
<script src="/roost-core.js"></script>
<script>window.__m1added = Object.getOwnPropertyNames(window).filter((k) => !window.__m1before.includes(k) && !k.startsWith('__m1'));</script>
<script type="module">
import * as esm from '/roost-core.mjs';
window.__m1esm = esm;
window.__m1ready = true;
</script>
</head><body></body></html>
`;

const FILES = {
  '/index.html': { type: 'text/html; charset=utf-8', body: PAGE },
  '/roost-core.js': { type: 'text/javascript; charset=utf-8', body: readFileSync(JS, 'utf8') },
  '/roost-core.mjs': { type: 'text/javascript; charset=utf-8', body: readFileSync(MJS, 'utf8') },
};

/** Runs inside the page. */
async function inPage(jobText) {
  const results = {};
  const replays = {};
  const builds = [
    ['esm', window.__m1esm],
    ['classic', window.M1RoostCore],
  ];
  for (const [name, core] of builds) {
    results[name] = JSON.stringify(core.runJob(JSON.parse(jobText)));
    const bad = [];
    let logs = 0;
    for (const c of JSON.parse(jobText).cases) {
      if (core.runCase(c).threw !== null) continue; // the cases where createRoost throws
      const log = [];
      const r = core.createRoost(Object.assign({}, c.create, { onCall: (e) => log.push(e) }));
      for (const s of c.steps) r.call(s.call, s.args);
      r.call('fly', []); // one last logged call (refused), so the advances skipped at the end come back too
      const rep = core.replay(JSON.parse(JSON.stringify(log)));
      logs += 1;
      if (!rep.ok || JSON.stringify(rep.snapshot) !== JSON.stringify(r.snapshot())) bad.push(`${c.name}: ${JSON.stringify(rep.mismatches).slice(0, 400)}`);
    }
    replays[name] = { logs, bad };
  }
  return {
    userAgent: navigator.userAgent,
    added: window.__m1added,
    frozen: Object.isFrozen(window.M1RoostCore),
    versions: [window.__m1esm.version, window.M1RoostCore.version, window.__m1esm.spec, window.M1RoostCore.spec],
    results,
    replays,
  };
}

async function checkBrowser(name, cases, job, nodeText) {
  const { type, options } = ALL[name];
  const problems = [];
  const errors = [];
  const refused = [];
  let browser;
  let version = '?';
  const started = Date.now();
  try {
    browser = await type.launch({ headless: true, ...options });
    version = browser.version();
    const context = await browser.newContext();
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url());
      const file = url.origin === ORIGIN ? FILES[url.pathname] : undefined;
      if (file) return route.fulfill({ status: 200, contentType: file.type, body: file.body });
      refused.push(route.request().url());
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console error: ${m.text()}`);
    });
    await page.goto(`${ORIGIN}/index.html`);
    await page.waitForFunction(() => window.__m1ready === true, null, { timeout: 30000 });
    const out = await page.evaluate(inPage, JSON.stringify(job));
    if (JSON.stringify(out.added) !== JSON.stringify(['M1RoostCore'])) problems.push(`the classic script added ${JSON.stringify(out.added)} to window`);
    if (!out.frozen) problems.push('M1RoostCore is not frozen');
    if (JSON.stringify(out.versions) !== JSON.stringify(['1.0.0', '1.0.0', cases.spec, cases.spec])) problems.push(`versions ${JSON.stringify(out.versions)}`);
    for (const build of ['esm', 'classic']) {
      const result = JSON.parse(out.results[build]);
      if (result.cases.length !== cases.list.length) problems.push(`${build}: ${result.cases.length} case results for ${cases.list.length} cases`);
      result.cases.forEach((r, i) => {
        const c = cases.list[i];
        const p = compareCase(c, r);
        if (r.name !== c.name) p.push(`named ${r.name}`);
        if (p.length) problems.push(`${build} ${c.name}: ${p.slice(0, 2).join('; ')}`);
      });
      if (out.results[build] !== nodeText) problems.push(`${build}: the job's result text differs from Node's`);
      const rep = out.replays[build];
      if (rep.bad.length) problems.push(...rep.bad.map((b) => `${build} replay ${b}`));
      if (rep.logs !== cases.list.filter((c) => c.create_throws === null).length) problems.push(`${build}: ${rep.logs} logs replayed`);
    }
    await context.close();
    return { name, version, userAgent: out.userAgent, problems: [...problems, ...errors], refused, ms: Date.now() - started, replayed: out.replays.esm.logs };
  } catch (e) {
    return { name, version, problems: [...problems, ...errors, `could not run: ${e.message.split('\n')[0]}`], refused, ms: Date.now() - started };
  } finally {
    if (browser) await browser.close();
  }
}

async function main() {
  const wanted = (arg('--browsers') ?? 'chromium,firefox,webkit,chrome').split(',').filter(Boolean);
  for (const w of wanted) {
    if (!ALL[w]) {
      console.error(`test:browsers: unknown browser ${w}; the choices are ${Object.keys(ALL).join(', ')}`);
      process.exit(2);
    }
  }
  const list = readGolden();
  const esm = await loadEsm();
  const job = { format: 'm1-golden-job/1', id: 'roost-core-browsers', cases: list.map(asJobCase) };
  const nodeText = JSON.stringify(esm.runJob(JSON.parse(JSON.stringify(job))));
  const cases = { list, spec: esm.spec };
  const answers = list.reduce((n, c) => n + c.steps.length, 0);
  console.log(`test:browsers: ${list.length} golden cases (${answers} answers), both builds, in ${wanted.join(', ')}`);
  let failed = 0;
  for (const name of wanted) {
    const r = await checkBrowser(name, cases, job, nodeText);
    const head = `${r.name} ${r.version}`;
    if (r.problems.length === 0) {
      console.log(`  ok    ${head}: every answer matches, both builds give Node's text, ${r.replayed} logs replay (${r.ms} ms)`);
    } else {
      failed += 1;
      console.log(`  FAIL  ${head}: ${r.problems.length} problems (${r.ms} ms)`);
      for (const p of r.problems.slice(0, 20)) console.log(`        ${p}`);
    }
    if (r.refused.length) console.log(`        requests refused (not roost-core's): ${r.refused.slice(0, 5).join(', ')}`);
  }
  if (failed) {
    console.log(`test:browsers: ${failed} of ${wanted.length} browsers failed`);
    process.exit(1);
  }
  console.log(`test:browsers: all ${wanted.length} browsers pass`);
}

await main();
