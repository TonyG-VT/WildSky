// The build server in real browsers (DESIGN.md §14, server: "HTTP/2 in Chrome and WebKit"): Google Chrome
// (channel 'chrome', a fresh temporary profile, headless) held to the guard proxy by the §6.5 flags, and
// Playwright's WebKit with Playwright's proxy and the §6.5 routes. A test build's page checks
// crossOriginIsolated and the protocol, fetches a file the intake compressed, and posts its results the way
// the probe does (NDJSON, gzip through CompressionStream, then one post uncompressed); the test checks the
// response headers, the request log and the saved lines. The tabs page loads through the proxy, and another
// origin is blocked.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, webkit } from 'playwright';
import { startBuildServer } from '../../server/build-server.mjs';
import { intake } from '../../server/intake.mjs';
import { startGuardProxy } from '../../server/proxy.mjs';
import { startTabsServer } from '../../server/tabs-server.mjs';
import { ALWAYS_HEADERS, ensureCerts, PORT, readNdjson, scratch, waitFor, wordy, writeKitData, writeTree } from './helpers.mjs';

const APP = wordy(200_000);

// The test build's page. It does what the probe will do with the server, and leaves its findings in
// window.__done.
const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>server test build</title></head>
<body><p>server test build</p>
<script>
(async () => {
  const out = { coi: self.crossOriginIsolated === true, sab: typeof SharedArrayBuffer === 'function' };
  const nav = performance.getEntriesByType('navigation')[0];
  out.nav = nav ? nav.nextHopProtocol : null;
  const r = await fetch('/app.js');
  const text = await r.text();
  await new Promise((done) => setTimeout(done, 50));
  const e = performance.getEntriesByName(new URL('/app.js', location.href).href)[0];
  out.app = { status: r.status, enc: r.headers.get('content-encoding'), length: text.length,
    encoded: e ? e.encodedBodySize : null, decoded: e ? e.decodedBodySize : null, proto: e ? e.nextHopProtocol : null };
  const run = new URL(location.href).searchParams.get('m1-run');
  const post = (stream, seq, body, headers) => fetch('/m1-kit/api/post?run=' + run + '&load=1&stream=' + stream + '&seq=' + seq,
    { method: 'POST', headers: Object.assign({ 'content-type': 'application/x-ndjson' }, headers), body });
  const lines = [{ ua: navigator.userAgent, coi: out.coi, nav: out.nav }, { second: true }].map((l) => JSON.stringify(l)).join('\\n') + '\\n';
  const gz = await new Response(new Blob([lines]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  const p1 = await post('env', 0, gz, { 'content-encoding': 'gzip' });
  out.post1 = { status: p1.status, body: await p1.json() };
  const again = await post('env', 0, gz, { 'content-encoding': 'gzip' });
  out.repeat = { status: again.status, body: await again.json() };
  const p2 = await post('log', 1, JSON.stringify({ level: 'info', msg: 'uncompressed, as the pagehide post is' }) + '\\n', {});
  out.post2 = { status: p2.status };
  try {
    await fetch('https://127.0.0.1:${PORT.tabs}/article.html', { mode: 'no-cors' });
    out.crossOrigin = 'loaded';
  } catch (err) {
    out.crossOrigin = 'blocked';
  }
  window.__done = out;
})().catch((err) => { window.__done = { error: String(err && err.stack || err) }; });
</script></body></html>
`;

let tmp;
let server;
let tabs;
let proxy;
const proxyLog = () => join(tmp.dir, 'proxy.ndjson');

before(async () => {
  tmp = scratch('browsers');
  await ensureCerts();
  writeTree(join(tmp.dir, 'src', 'game'), { 'index.html': PAGE, 'app.js': APP });
  await intake({ src: join(tmp.dir, 'src', 'game'), dest: join(tmp.dir, 'staged') });
  const kit = await writeKitData(tmp.dir);
  writeFileSync(join(tmp.dir, 'probe.js'), '/* a stand-in for kit/harness/probe.js */\n');
  server = await startBuildServer({
    name: 'B', staged: join(tmp.dir, 'staged'), port: PORT.build, kitDataPath: kit.path,
    probePath: join(tmp.dir, 'probe.js'), log: join(tmp.dir, 'server.ndjson'),
  });
  tabs = await startTabsServer({ port: PORT.tabs, log: join(tmp.dir, 'tabs.ndjson') });
  proxy = await startGuardProxy({ port: PORT.proxy, allow: [`localhost:${PORT.build}`, `127.0.0.1:${PORT.tabs}`], log: proxyLog() });
});

after(async () => {
  await proxy?.close();
  await tabs?.close();
  await server?.close();
  tmp?.remove();
});

const LAUNCH = {
  chrome: () =>
    chromium.launch({
      channel: 'chrome',
      headless: true,
      chromiumSandbox: true,
      args: [
        `--proxy-server=http://127.0.0.1:${PORT.proxy}`,
        '--proxy-bypass-list=<-loopback>',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
        '--disable-background-networking',
        '--disable-component-update',
        '--no-first-run',
        '--no-default-browser-check',
      ],
    }),
  webkit: () => webkit.launch({ headless: true, proxy: { server: `http://127.0.0.1:${PORT.proxy}` } }),
};

// WebKit's own guard (§6.5): only the build and tabs origins, and no WebSockets. Playwright's WebKit on
// macOS never sends loopback through the proxy, whatever its bypass setting (tried: none, '<-loopback>' and
// ''), so for loopback this route is the only guard; other hosts meet both.
const aborted = [];
async function guardWebKit(context) {
  const allowed = new Set([`https://localhost:${PORT.build}`, `https://127.0.0.1:${PORT.tabs}`]);
  await context.route('**', (route) => {
    const u = new URL(route.request().url());
    if (allowed.has(u.origin)) return route.continue();
    aborted.push(u.origin);
    return route.abort('blockedbyclient');
  });
  await context.routeWebSocket('**', (ws) => ws.close());
}

for (const name of ['chrome', 'webkit']) {
  describe(`${name}`, () => {
    let browser;
    let context;
    let found;
    let docHeaders;
    let appHeaders;
    let mark;
    const runId = `browser-${name}`;
    const runDir = () => join(tmp.dir, 'runs', 'B', runId);

    before(async () => {
      server.registerRun({ id: runId, dir: runDir() });
      mark = readNdjson(proxyLog()).length;
      browser = await LAUNCH[name]();
      context = await browser.newContext();
      if (name === 'webkit') await guardWebKit(context);
      const page = await context.newPage();
      page.on('response', async (r) => {
        const path = new URL(r.url()).pathname;
        if (path === '/') docHeaders = await r.allHeaders();
        if (path === '/app.js') appHeaders = await r.allHeaders();
      });
      await page.goto(`${server.origin}/?m1-run=${runId}`);
      await page.waitForFunction(() => window.__done, null, { timeout: 30_000 });
      found = await page.evaluate(() => window.__done);
      await page.close();
    });

    after(async () => {
      await browser?.close();
      await server.unregisterRun(runId);
    });

    test('the page is cross-origin isolated and loaded over HTTP/2', () => {
      assert.equal(found.error, undefined, found.error);
      assert.equal(found.coi, true);
      assert.equal(found.sab, true);
      // Chrome reports the protocol to the page; WebKit leaves nextHopProtocol empty, so there the server's
      // own log below is the check (as it is for both).
      if (name === 'chrome') assert.equal(found.nav, 'h2');
      else assert.ok(found.nav === 'h2' || found.nav === '', found.nav);
      for (const [k, v] of Object.entries(ALWAYS_HEADERS)) assert.equal(docHeaders[k], v, k);
      assert.equal(docHeaders['content-type'], 'text/html; charset=utf-8');
      for (const k of Object.keys(docHeaders)) assert.ok(!k.startsWith('content-security-policy'), k);
      const log = readNdjson(join(runDir(), 'server.ndjson'));
      assert.ok(log.length >= 4, `${log.length} requests logged for the run`);
      assert.deepEqual([...new Set(log.map((l) => l.proto))], ['h2']);
    });

    test('a file the intake compressed arrives as Brotli', () => {
      assert.equal(found.app.status, 200);
      assert.equal(found.app.length, APP.length);
      assert.equal(appHeaders['content-encoding'], 'br');
      for (const [k, v] of Object.entries(ALWAYS_HEADERS)) assert.equal(appHeaders[k], v, k);
      const line = readNdjson(join(runDir(), 'server.ndjson')).find((l) => l.path === '/app.js');
      assert.equal(line.enc, 'br');
      assert.ok(line.bytes < APP.length / 4, `${line.bytes} bytes sent for ${APP.length}`);
      if (found.app.encoded && found.app.decoded) assert.ok(found.app.encoded < found.app.decoded, JSON.stringify(found.app));
    });

    test("the page's posts are saved: gzip through CompressionStream, a retry, and uncompressed", () => {
      assert.equal(found.post1.status, 200);
      assert.deepEqual(found.post1.body, { ok: true, load: 1, seq: 0, lines: 2 });
      assert.equal(found.repeat.status, 200);
      assert.equal(found.repeat.body.repeat, true);
      assert.equal(found.post2.status, 200);
      const env = readNdjson(join(runDir(), 'probe', 'env.ndjson'));
      assert.equal(env.length, 2);
      assert.equal(env[0].coi, true);
      assert.equal(env[0].nav, found.nav);
      assert.deepEqual(env[1], { second: true });
      assert.equal(readNdjson(join(runDir(), 'probe', 'log.ndjson'))[0].msg, 'uncompressed, as the pagehide post is');
      const idx = readNdjson(join(runDir(), 'probe', 'posts.ndjson'));
      assert.deepEqual(idx.map((p) => [p.stream, p.seq, p.enc]), [['env', 0, 'gzip'], ['log', 1, 'identity']]);
    });

    test('a fetch from the build to another origin is blocked by its own headers', () => {
      assert.equal(found.crossOrigin, 'blocked');
    });

    test('the tabs page loads through the guard and makes no requests of its own', async () => {
      const page = await context.newPage();
      const asked = [];
      page.on('request', (r) => asked.push(r.url()));
      const res = await page.goto(`https://127.0.0.1:${PORT.tabs}/gallery.html`);
      assert.equal(res.status(), 200);
      await page.waitForTimeout(300);
      assert.deepEqual(asked, [`https://127.0.0.1:${PORT.tabs}/gallery.html`]);
      assert.equal(await page.evaluate(() => self.crossOriginIsolated), true);
      assert.equal(await page.evaluate(() => document.querySelectorAll('canvas').length), 30);
      await page.close();
    });

    test('another origin, and the build under another name, are blocked', async () => {
      for (const url of ['https://example.invalid/', `https://127.0.0.1:${PORT.build}/`]) {
        const page = await context.newPage();
        await assert.rejects(page.goto(url, { timeout: 15_000 }), url);
        await page.close();
      }
      const lines = readNdjson(proxyLog()).slice(mark);
      if (name === 'chrome') {
        for (const target of ['example.invalid:443', `127.0.0.1:${PORT.build}`]) {
          assert.ok(lines.some((l) => l.method === 'CONNECT' && l.target === target && l.allowed === false), `the proxy denied ${target}`);
        }
      } else {
        assert.ok(aborted.includes('https://example.invalid'));
        assert.ok(aborted.includes(`https://127.0.0.1:${PORT.build}`));
      }
    });

    test(name === 'chrome' ? 'every connection went through the guard proxy' : 'nothing but the two origins went past the guard', () => {
      const lines = readNdjson(proxyLog()).slice(mark).filter((l) => l.method === 'CONNECT');
      const allowedTargets = [...new Set(lines.filter((l) => l.allowed === true).map((l) => l.target))].sort();
      if (name === 'chrome') {
        assert.deepEqual(allowedTargets, [`127.0.0.1:${PORT.tabs}`, `localhost:${PORT.build}`].sort());
      } else {
        assert.deepEqual(allowedTargets, [], 'WebKit reaches loopback directly, not through the proxy');
        const served = readNdjson(join(runDir(), 'server.ndjson')).filter((l) => l.host);
        assert.deepEqual(served, [], 'every request the build origin saw was for localhost:<port>');
      }
    });
  });
}
