// The proof's own web server, on 127.0.0.1 only (the job's port is 5405). It serves the busiest-scene page,
// the engine's ES build, the scene's model copies, the sky and the three other tabs, and takes the page's
// reports (POST /report), so the same page runs in Chrome (driven by run-chrome.mjs) and in the real Safari
// app (opened by run-safari.mjs), where nothing can drive it: the page plays the whole sequence itself and
// sends its numbers here.
//
// Every response carries cross-origin isolation (COOP and COEP), so performance.now() is fine-grained
// (proof 1's know-how: 5 microseconds instead of 100). Every request is logged, so the run can show it asked
// for nothing outside this server.
//
//   node server.mjs [--port 5405] [--out DIR]      (stand-alone; run-*.mjs start it in-process)
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, appendFileSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..', '..');

const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json', '.glb': 'model/gltf-binary', '.hdr': 'application/octet-stream', '.png': 'image/png',
    '.jpg': 'image/jpeg', '.css': 'text/css', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8'
};

/** URL path prefix -> folder on disk. */
const MOUNTS = [
    ['/engine/', join(ROOT, 'node_modules', 'playcanvas', 'build')],
    ['/page/', join(HERE, 'page')],
    ['/models/', join(HERE, 'out', 'models')],
    ['/sky/', join(HERE, 'library', 'aw-env-sky')],
    ['/tabs/', join(HERE, 'tabs')]
];

function headers(type) {
    return {
        'Content-Type': type,
        'Cache-Control': 'no-store',
        'Cross-Origin-Opener-Policy': 'same-origin',
        'Cross-Origin-Embedder-Policy': 'require-corp',
        'Cross-Origin-Resource-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff'
    };
}

function fileFor(pathname) {
    for (const [prefix, dir] of MOUNTS) {
        if (!pathname.startsWith(prefix)) continue;
        const rel = decodeURIComponent(pathname.slice(prefix.length));
        const full = normalize(join(dir, rel));
        if (!full.startsWith(dir + sep) && full !== dir) return null;
        return full;
    }
    return null;
}

/**
 * Starts the server. Returns { url, origin, close(), reportsDir }.
 * Reports land in OUT/reports/<run>/<kind>.jsonl (one JSON object a line), and every request in OUT/requests.jsonl.
 */
export function startServer({ port = 5405, out = join(HERE, 'out') } = {}) {
    mkdirSync(join(out, 'reports'), { recursive: true });
    const requestLog = join(out, 'requests.jsonl');
    const listeners = new Set();
    const server = createServer((req, res) => {
        const url = new URL(req.url, `http://${req.headers.host || '127.0.0.1'}`);
        const entry = { t: Date.now(), method: req.method, host: req.headers.host, path: url.pathname, ua: (req.headers['user-agent'] || '').slice(0, 160) };
        if (req.method === 'POST' && url.pathname === '/report') {
            const run = (url.searchParams.get('run') || 'unnamed').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
            const kind = (url.searchParams.get('kind') || 'misc').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 40);
            const chunks = [];
            let size = 0;
            req.on('data', (c) => { size += c.length; if (size < 64 * 1024 * 1024) chunks.push(c); });
            req.on('end', () => {
                const body = Buffer.concat(chunks).toString('utf8');
                const dir = join(out, 'reports', run);
                mkdirSync(dir, { recursive: true });
                appendFileSync(join(dir, `${kind}.jsonl`), body.replace(/\n/g, ' ') + '\n');
                entry.status = 204; entry.bytes = size; entry.run = run; entry.kind = kind;
                appendFileSync(requestLog, JSON.stringify(entry) + '\n');
                for (const l of listeners) { try { l({ run, kind, body }); } catch { /* a listener's own problem */ } }
                res.writeHead(204, headers('text/plain')).end();
            });
            return;
        }
        if (req.method !== 'GET' && req.method !== 'HEAD') {
            entry.status = 405;
            appendFileSync(requestLog, JSON.stringify(entry) + '\n');
            res.writeHead(405, headers('text/plain')).end('method not allowed');
            return;
        }
        let pathname = url.pathname;
        if (pathname === '/' || pathname === '/index.html') pathname = '/page/index.html';
        if (pathname === '/done.html') pathname = '/page/done.html';
        const file = fileFor(pathname);
        if (!file || !existsSync(file) || !statSync(file).isFile()) {
            entry.status = 404;
            appendFileSync(requestLog, JSON.stringify(entry) + '\n');
            res.writeHead(404, headers('text/plain')).end('not found');
            return;
        }
        const size = statSync(file).size;
        entry.status = 200; entry.bytes = size;
        appendFileSync(requestLog, JSON.stringify(entry) + '\n');
        res.writeHead(200, { ...headers(TYPES[extname(file)] || 'application/octet-stream'), 'Content-Length': size });
        if (req.method === 'HEAD') { res.end(); return; }
        createReadStream(file).pipe(res);
    });
    return new Promise((resolveStart, reject) => {
        server.once('error', reject);
        server.listen(port, '127.0.0.1', () => {
            resolveStart({
                origin: `http://127.0.0.1:${port}`,
                // the other tabs come from a different site (localhost, not 127.0.0.1), so Chrome and Safari give
                // them processes of their own, as tabs from other sites would have
                tabsOrigin: `http://localhost:${port}`,
                reportsDir: join(out, 'reports'),
                requestLog,
                onReport(fn) { listeners.add(fn); return () => listeners.delete(fn); },
                close: () => new Promise((r) => server.close(() => r()))
            });
        });
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const args = process.argv.slice(2);
    const get = (name, dflt) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : dflt; };
    const port = Number(get('--port', '5405'));
    const out = resolve(get('--out', join(HERE, 'out')));
    const s = await startServer({ port, out });
    writeFileSync(join(out, 'server.pid'), String(process.pid));
    console.log(`serving ${s.origin} (tabs on ${s.tabsOrigin}), reports in ${s.reportsDir}`);
}
