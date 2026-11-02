// The tabs origin, https://127.0.0.1:9441: the three other tabs a warm run keeps open (kit/m1-roost.yaml
// measurement.warm_runs: "the harness's fixed local pages: a long article, an image gallery and a page with
// a looping animation"; DESIGN.md §6.2). It is a different site from every build (localhost), so the tabs
// never share a process or storage with the build.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defaults } from '../lib/paths.mjs';
import { checkPort } from '../lib/ports.mjs';
import { cut, isoNow, ndjsonSink } from '../lib/util.mjs';
import { contentType } from './headers.mjs';
import { decodePath, listenSecure, memEntry, sendBuffer, sendError, tlsOptions } from './serve-common.mjs';
import { loadCert } from './tls.mjs';

export const TAB_PAGES = Object.freeze(['article.html', 'gallery.html', 'animation.html']);

export async function startTabsServer(opts = {}) {
  const d = defaults();
  const port = checkPort(opts.port, 'port');
  const pagesDir = opts.pagesDir ?? d.pages;
  const origin = `https://127.0.0.1:${port}`;
  const log = ndjsonSink(opts.log ?? null);
  const pages = new Map();
  for (const name of TAB_PAGES) {
    const abs = join(pagesDir, name);
    if (!existsSync(abs)) throw new Error(`tab page missing: ${abs} (make it with "node server/gen-tabs.mjs")`);
    pages.set(`/${name}`, memEntry(readFileSync(abs), contentType(name), abs));
  }

  function handler(req, res) {
    const t0 = process.hrtime.bigint();
    let path = String(req.url);
    res.on('close', () => {
      const sent = res.m1Info;
      log({
        t: isoNow(),
        ms: Math.round(Number(process.hrtime.bigint() - t0) / 1e5) / 10,
        proto: req.httpVersion === '2.0' ? 'h2' : `http/${req.httpVersion}`,
        method: cut(String(req.method)),
        path: cut(path),
        status: sent?.status ?? res.statusCode,
        bytes: sent?.bytes ?? 0,
        enc: sent?.enc ?? 'identity',
      });
    });
    try {
      if (req.headers['service-worker'] !== undefined) return sendError(req, res, 403, 'service workers are refused');
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(req, res, 405, 'GET or HEAD only', { allow: 'GET, HEAD' });
      const url = new URL(req.url, origin);
      path = url.pathname;
      let p;
      try {
        p = decodePath(url.pathname);
      } catch {
        return sendError(req, res, 400, 'bad path');
      }
      const entry = pages.get(p);
      if (!entry) return sendError(req, res, 404, 'not found');
      return sendBuffer(req, res, entry);
    } catch (err) {
      if (!res.headersSent) return sendError(req, res, 500, 'server error');
      res.destroy();
    }
  }

  const tls = await loadCert(opts.certDir ?? d.certDir);
  const listener = await listenSecure({ port, hosts: ['127.0.0.1'], options: tlsOptions(tls), handler });
  log({ t: isoNow(), kind: 'start', origin, pages: TAB_PAGES });
  return {
    origin,
    port,
    urls: TAB_PAGES.map((n) => `${origin}/${n}`),
    pages: Object.fromEntries([...pages].map(([p, e]) => [p, { sha256: e.sha256, bytes: e.bytes }])),
    async close() {
      await listener.close();
      await log.close();
    },
  };
}
