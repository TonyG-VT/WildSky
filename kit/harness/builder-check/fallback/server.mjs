// builder-check's own build server, used only with `watch.mjs --server fallback`: a stand-in with the same
// interface as the server unit's startBuildServer (kit/harness/DESIGN.md §6.1), for testing builder-check
// before kit/harness/node/server/ exists, and as a fallback. It follows §6.2 (routes) and §6.3 (headers)
// for what builder-check needs. Every result made through it says server: "fallback".
//
// It serves only regular files with one link whose real path is inside the staged copy's files/ folder:
// every part of the path is checked without following links, and anything else is a 404.
import http2 from 'node:http2';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const TYPES = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8', wasm: 'application/wasm', json: 'application/json',
  css: 'text/css; charset=utf-8', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  ktx2: 'image/ktx2', glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream',
  m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
};
const STREAMS = new Set(['env', 'frames', 'phases', 'events', 'state', 'inputs', 'golden', 'log', 'end']);
const MAX_POST_BYTES = 64e6; // §6.2: 413 over 64 MB
const MAX_INFLATED_BYTES = 256e6;
const ALWAYS = {
  'cache-control': 'no-store',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
};

function typeFor(name) {
  const ext = path.extname(name).slice(1).toLowerCase();
  return TYPES[ext] ?? 'application/octet-stream';
}

// URL path → decoded parts, or null when any part is unsafe.
function urlParts(pathname) {
  const raw = pathname === '/' ? ['index.html'] : pathname.slice(1).split('/');
  const parts = [];
  for (const r of raw) {
    let p;
    try {
      p = decodeURIComponent(r);
    } catch {
      return null;
    }
    if (p === '' || p === '.' || p === '..' || /[\\/\0]/.test(p) || Buffer.byteLength(p) > 255) return null;
    parts.push(p);
  }
  return parts.length > 32 ? null : parts;
}

// Open root/parts as a regular file with one link, never through a link. root is a real path.
function openInside(root, parts) {
  let p = root;
  for (let i = 0; i < parts.length; i++) {
    p = path.join(p, parts[i]);
    const st = fs.lstatSync(p, { throwIfNoEntry: false });
    if (!st) return null;
    const last = i === parts.length - 1;
    if (last ? !(st.isFile() && st.nlink === 1) : !st.isDirectory()) return null;
  }
  let real;
  try {
    real = fs.realpathSync(p);
  } catch {
    return null;
  }
  if (!real.startsWith(root + path.sep)) return null;
  let fd;
  try {
    fd = fs.openSync(real, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
  } catch {
    return null;
  }
  const st = fs.fstatSync(fd);
  if (!st.isFile() || st.nlink !== 1) {
    fs.closeSync(fd);
    return null;
  }
  return { fd, size: st.size };
}

function regularFile(p) {
  if (!p) return null;
  const st = fs.statSync(p, { throwIfNoEntry: false });
  return st && st.isFile() ? p : null;
}

export async function startBuildServer({ name = 'build', staged, port, certDir, kitDataPath, probePath, roostCoreDir,
  routesDir, botPath, log = () => {} }) {
  const filesRoot = fs.realpathSync(path.join(staged, 'files'));
  const brDir = path.join(staged, 'br');
  const brRoot = fs.existsSync(brDir) ? fs.realpathSync(brDir) : null;
  const origin = `https://localhost:${port}`;
  const runs = new Map();
  const listeners = [];
  const sessions = new Set();

  const kitFile = (pathname) => {
    if (pathname === '/m1-kit/probe.js') return regularFile(probePath);
    if (pathname === '/m1-kit/kit-data.json') return regularFile(kitDataPath);
    if (pathname === '/m1-kit/bot.json') return regularFile(botPath);
    if (pathname === '/m1-kit/roost-core.mjs') return roostCoreDir ? regularFile(path.join(roostCoreDir, 'roost-core.mjs')) : null;
    const m = /^\/m1-kit\/routes\/([A-Za-z0-9-]{1,64})\.json$/.exec(pathname);
    if (m && routesDir) return regularFile(path.join(routesDir, `${m[1]}.json`));
    return null;
  };

  function send(req, res, status, headers = {}, body = null) {
    res.writeHead(status, { ...ALWAYS, ...headers });
    res.end(req.method === 'HEAD' ? undefined : body ?? undefined);
    return status;
  }

  function serveFd(req, res, opened, type, extra = {}) {
    const { fd, size } = opened;
    const range = req.headers.range;
    let start = 0;
    let end = size - 1;
    let status = 200;
    const headers = { 'content-type': type, ...extra };
    if (range && !extra['content-encoding']) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m || (m[1] === '' && m[2] === '')) {
        fs.closeSync(fd);
        return send(req, res, 416, { 'content-range': `bytes */${size}` });
      }
      if (m[1] === '') {
        start = Math.max(0, size - Number(m[2]));
      } else {
        start = Number(m[1]);
        end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
      }
      if (start > end || start >= size) {
        fs.closeSync(fd);
        return send(req, res, 416, { 'content-range': `bytes */${size}` });
      }
      status = 206;
      headers['content-range'] = `bytes ${start}-${end}/${size}`;
    }
    if (!extra['content-encoding']) headers['accept-ranges'] = 'bytes';
    headers['content-length'] = String(size === 0 ? 0 : end - start + 1);
    res.writeHead(status, { ...ALWAYS, ...headers });
    if (req.method === 'HEAD' || size === 0) {
      fs.closeSync(fd);
      res.end();
      return status;
    }
    const stream = fs.createReadStream(null, { fd, start, end, autoClose: true });
    stream.on('error', () => res.destroy());
    stream.pipe(res);
    return status;
  }

  function handlePost(req, res, url) {
    const run = url.searchParams.get('run');
    const stream = url.searchParams.get('stream');
    const seq = Number(url.searchParams.get('seq'));
    const r = runs.get(run);
    if (!r) return send(req, res, 404);
    if (!STREAMS.has(stream)) return send(req, res, 400);
    if (!Number.isInteger(seq) || seq < 0) return send(req, res, 400);
    const chunks = [];
    let size = 0;
    let over = false;
    req.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > MAX_POST_BYTES) {
        over = true;
        send(req, res, 413);
        req.destroy();
      } else chunks.push(c);
    });
    req.on('end', () => {
      if (over) return;
      if (seq === r.last) return send(req, res, 200); // a retry of the last post
      if (seq !== r.last + 1) return send(req, res, 409);
      let body = Buffer.concat(chunks);
      if (/\bgzip\b/i.test(req.headers['content-encoding'] ?? '')) {
        try {
          body = zlib.gunzipSync(body, { maxOutputLength: MAX_INFLATED_BYTES });
        } catch {
          return send(req, res, 413);
        }
      }
      const raw = body.toString('utf8').split('\n').filter((l) => l.trim() !== '');
      fs.mkdirSync(path.join(r.dir, 'probe'), { recursive: true });
      fs.appendFileSync(path.join(r.dir, 'probe', `${stream}.ndjson`), raw.length ? raw.join('\n') + '\n' : '');
      r.last = seq;
      const lines = [];
      for (const l of raw) {
        try {
          lines.push(JSON.parse(l));
        } catch {
          // a line that isn't JSON is kept in the file and left out here
        }
      }
      for (const fn of listeners) {
        try {
          fn(run, stream, lines);
        } catch {
          // a listener's failure is its own
        }
      }
      return send(req, res, 200);
    });
    return null;
  }

  function handle(req, res) {
    const t = Date.now();
    let status = 0;
    let url;
    try {
      url = new URL(req.url, origin);
    } catch {
      status = send(req, res, 400);
      log({ t, method: req.method, path: String(req.url).slice(0, 512), status, h: req.httpVersion });
      return;
    }
    const pathname = url.pathname;
    try {
      if (req.headers['service-worker'] === 'script') status = send(req, res, 403);
      else if (pathname === '/m1-kit/api/post') {
        status = req.method === 'POST' ? (handlePost(req, res, url) ?? 200) : send(req, res, 405);
      } else if (req.method !== 'GET' && req.method !== 'HEAD') status = send(req, res, 405);
      else if (pathname.startsWith('/m1-kit/')) {
        const file = kitFile(pathname);
        if (!file) status = send(req, res, 404);
        else status = serveFd(req, res, { fd: fs.openSync(file, 'r'), size: fs.statSync(file).size }, typeFor(file));
      } else {
        const parts = urlParts(pathname);
        const opened = parts && openInside(filesRoot, parts);
        if (!opened) status = send(req, res, 404);
        else {
          const accepts = /\bbr\b/.test(req.headers['accept-encoding'] ?? '') && !req.headers.range;
          const br = accepts && brRoot ? openInside(brRoot, [...parts.slice(0, -1), `${parts[parts.length - 1]}.br`]) : null;
          if (br) {
            fs.closeSync(opened.fd);
            status = serveFd(req, res, br, typeFor(parts[parts.length - 1]), { 'content-encoding': 'br' });
          } else status = serveFd(req, res, opened, typeFor(parts[parts.length - 1]));
        }
      }
    } catch (e) {
      if (!res.headersSent) status = send(req, res, 500);
      else res.destroy();
    }
    log({ t, method: req.method, path: pathname.slice(0, 512), status, h: req.httpVersion });
  }

  const server = http2.createSecureServer({
    key: fs.readFileSync(path.join(certDir, 'localhost-key.pem')),
    cert: fs.readFileSync(path.join(certDir, 'localhost.pem')),
    allowHTTP1: true,
  }, handle);
  server.on('session', (s) => {
    sessions.add(s);
    s.on('close', () => sessions.delete(s));
    s.on('error', () => {});
  });
  server.on('secureConnection', (sock) => sock.on('error', () => {}));
  server.on('error', () => {});
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    name,
    origin,
    registerRun({ id, dir }) {
      fs.mkdirSync(dir, { recursive: true });
      runs.set(id, { dir, last: -1 });
    },
    setGoldenJob() {},
    onPost(fn) {
      listeners.push(fn);
    },
    async close() {
      for (const s of sessions) s.destroy();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}
