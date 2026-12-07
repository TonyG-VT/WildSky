// Diagnostic: the rAF timestamps' own steadiness in a browser on this Mac, with nothing else on the page (page/raf.html).
//   node engine-tests/frametime/diag-raf.mjs [--headless] [--channel chrome] [--seconds 10]
import { chromium, webkit } from 'playwright';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.mjs';
import { loadavg } from './samplers.mjs';
const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const headless = args.includes('--headless');
const get = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const channel = get('--channel', 'chrome');
const seconds = Number(get('--seconds', '10'));
const server = await startServer({ port: Number(get('--port', '5405')), out: join(HERE, 'out') });
const profile = join(tmpdir(), `proof-frametime-diag-${Date.now()}`);
mkdirSync(profile, { recursive: true });
const engine = get('--engine', 'chrome');
let wk = null;
const ctx = engine === 'webkit' ? await (async () => { wk = await webkit.launch({ headless }); return wk.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 }); })() : await chromium.launchPersistentContext(profile, { channel, headless, viewport: headless ? { width: 1600, height: 900 } : null, ...(headless ? { deviceScaleFactor: 2 } : {}),
  args: ['--no-first-run', '--no-default-browser-check', ...(headless ? ['--enable-gpu', '--use-angle=metal'] : ['--window-position=0,40', '--window-size=1600,1000'])],
  ignoreDefaultArgs: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
try {
  const page = ctx.pages()[0] || await ctx.newPage();
  await page.goto(`${server.origin}/page/raf.html`);
  await page.waitForTimeout(1500);
  const before = loadavg();
  const { iv, lag } = await page.evaluate((s) => window.__raf.take(s), seconds);
  const bins = [[0, 16], [16, 16.5], [16.5, 16.9], [16.9, 17], [17, 17.5], [17.5, 20], [20, 30], [30, 1e9]];
  const sorted = [...iv].sort((a, b) => a - b);
  const q = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  console.log(JSON.stringify({ engine, channel, headless, load: before, n: iv.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), under17: iv.filter((v) => v < 17).length / iv.length,
    bins: bins.map(([a, b]) => [`${a}-${b}`, iv.filter((v) => v >= a && v < b).length]), lag_p50: [...lag].sort((a, b) => a - b)[lag.length >> 1], first: iv.slice(0, 30).map((v) => +v.toFixed(2)) }));
} finally {
  await ctx.close();
  if (wk) await wk.close();
  await server.close();
  rmSync(profile, { recursive: true, force: true });
}
