#!/usr/bin/env node
// A tiny static file server for a built web game (a Vite dist/ folder, a frozen build's site/, or an
// offline copy). It binds 127.0.0.1 only, tells the browser never to cache (so every run is a first
// visit as far as HTTP goes), answers Range requests (audio and video need them), refuses paths that
// leave the folder, and can answer one "identity" path so a launcher can tell its own server from
// someone else's on the same port. Node's own modules only, so this one file can be copied into an
// offline copy and run there with nothing beside it.
//
//   node serve-static.mjs --dir DIR --port PORT [--host 127.0.0.1] [--identity TEXT] [--identity-path /__identity]
//                         [--log FILE]   (writes one JSON line per request to FILE: t, method, path, file, status, bytes)
//
// Exit codes: 0 stopped by a signal, 1 couldn't start, 2 bad arguments, 3 the port is already in use.
// Imported, startServer({ dir, port, host, identity, identityPath }) resolves to { origin, log, close }.
//
// From Riverheart's tools/perf/serve.mjs (2026-11-24, used by its speed probe and offline packager),
// made general on 2026-11-26 for the playcanvas-web skill: the folder, port, identity text and identity
// path are arguments; the game's name is gone.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const TYPES = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8',
    '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.bin': 'application/octet-stream',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
    '.ktx2': 'image/ktx2', '.basis': 'application/octet-stream', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
    '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac',
    '.mp4': 'video/mp4', '.webm': 'video/webm', '.vtt': 'text/vtt; charset=utf-8',
    '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf'
};

export const contentType = (file) => TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';

/** The file a request path names inside `root` (an absolute folder), or null when it would leave it. */
export function resolveInside(root, pathname) {
    let rel;
    try {
        rel = decodeURIComponent(pathname);
    } catch {
        return null;
    }
    if (rel.includes('\0')) return null;
    const file = path.join(root, rel);
    return file === root || file.startsWith(root + path.sep) ? file : null;
}

/** A Range header against a file's size: { start, end } (inclusive), 'unsatisfiable', or null for the whole file. */
export function parseRange(header, fileSize) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(header ?? '').trim());
    if (!m || (m[1] === '' && m[2] === '')) return null;
    let start, end;
    if (m[1] === '') {
        const last = Number(m[2]);
        if (last === 0) return 'unsatisfiable';
        start = Math.max(0, fileSize - last);
        end = fileSize - 1;
    } else {
        start = Number(m[1]);
        end = m[2] === '' ? fileSize - 1 : Math.min(Number(m[2]), fileSize - 1);
    }
    return start >= fileSize || start > end ? 'unsatisfiable' : { start, end };
}

const statOf = (file) => {
    try {
        return fs.statSync(file);
    } catch {
        return null;
    }
};

/** Serves `dir`. Resolves to { origin, log, close }; rejects with the listen error (EADDRINUSE for a busy port). */
export function startServer({ dir, port, host = '127.0.0.1', identity = null, identityPath = '/__identity', onRequest = null }) {
    const root = path.resolve(dir);
    const log = [];
    const server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        const entry = { t: Date.now(), method: req.method, path: url.pathname, file: null, status: 0, bytes: 0 };
        log.push(entry);
        const done = () => { if (onRequest) onRequest(entry); };
        const plain = (status, text) => {
            entry.status = status;
            res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
            res.end(text);
            done();
        };
        if (req.method !== 'GET' && req.method !== 'HEAD') return plain(405, 'only GET and HEAD');
        if (identity !== null && url.pathname === identityPath) return plain(200, identity);
        let file = resolveInside(root, url.pathname);
        if (!file) return plain(403, 'outside the site');
        let stat = statOf(file);
        if (stat?.isDirectory()) {
            file = path.join(file, 'index.html');
            stat = statOf(file);
        }
        if (!stat?.isFile()) return plain(404, 'not found');
        entry.file = path.relative(root, file).split(path.sep).join('/');
        const headers = { 'content-type': contentType(file), 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
        const range = parseRange(req.headers.range, stat.size);
        if (range === 'unsatisfiable') {
            entry.status = 416;
            res.writeHead(416, { ...headers, 'content-range': `bytes */${stat.size}` });
            res.end();
            return done();
        }
        const start = range ? range.start : 0;
        const end = range ? range.end : stat.size - 1;
        const length = stat.size === 0 ? 0 : end - start + 1;
        entry.status = range ? 206 : 200;
        res.writeHead(entry.status, { ...headers, 'content-length': length, ...(range ? { 'content-range': `bytes ${start}-${end}/${stat.size}` } : {}) });
        if (req.method === 'HEAD' || length === 0) {
            res.end();
            return done();
        }
        entry.bytes = length;
        fs.createReadStream(file, { start, end }).on('error', () => res.destroy()).on('end', done).pipe(res);
    });
    return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
            server.off('error', reject);
            resolve({
                origin: `http://${host}:${port}`,
                log,
                close: () => new Promise((resolveClose) => {
                    server.closeAllConnections();
                    server.close(() => resolveClose());
                })
            });
        });
    });
}

function parseArgs(argv) {
    const o = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) throw new Error(`unexpected argument ${a}`);
        const key = a.slice(2);
        const value = argv[i + 1];
        if (value === undefined || value.startsWith('--')) throw new Error(`--${key} needs a value`);
        o[key] = value;
        i++;
    }
    return o;
}

const runByItself = (() => {
    try {
        return !!process.argv[1] && import.meta.url === pathToFileURL(fs.realpathSync(process.argv[1])).href;
    } catch {
        return false;
    }
})();

if (runByItself) {
    let o;
    try {
        o = parseArgs(process.argv.slice(2));
        if (!o.dir) throw new Error('--dir is needed');
        if (!o.port || !/^\d+$/.test(o.port)) throw new Error('--port is needed (a number)');
        if (!fs.existsSync(o.dir) || !fs.statSync(o.dir).isDirectory()) throw new Error(`${o.dir} is not a folder`);
    } catch (err) {
        console.error(`serve-static: ${err.message}`);
        console.error('usage: node serve-static.mjs --dir DIR --port PORT [--host 127.0.0.1] [--identity TEXT] [--identity-path /__identity] [--log FILE]');
        process.exit(2);
    }
    const logFile = o.log ? path.resolve(o.log) : null;
    const onRequest = logFile ? (e) => fs.appendFileSync(logFile, `${JSON.stringify(e)}\n`) : null;
    startServer({ dir: o.dir, port: Number(o.port), host: o.host ?? '127.0.0.1', identity: o.identity ?? null, identityPath: o['identity-path'] ?? '/__identity', onRequest }).then((s) => {
        console.log(`Serving ${path.resolve(o.dir)} at ${s.origin}/ (pid ${process.pid})`);
        const stop = () => { s.close().then(() => process.exit(0)); };
        for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);
    }, (err) => {
        const busy = err.code === 'EADDRINUSE';
        console.error(busy ? `Port ${o.port} is already in use, so the server can't start.` : `The server couldn't start: ${err.message}`);
        process.exit(busy ? 3 : 1);
    });
}
