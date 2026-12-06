// Shared bits for the server unit's tests: scratch folders under H (never in the repo), the test ports
// (DESIGN.md §2: 9459 is the harness tests'; these tests also borrow 9446 to 9449, which no test run of the
// harness uses at the same time), HTTP/2 and HTTP/1.1 clients that check the mkcert certificate, and small
// builders for test builds.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http2 from 'node:http2';
import https from 'node:https';
import { dirname, join } from 'node:path';
import { defaults } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { kitDataText } from '../../kitdata/cli.mjs';
import { loadCert, makeCerts } from '../../server/tls.mjs';

export const PORT = {
  build: Number(process.env.M1_TEST_PORT_BUILD ?? 9459),
  tabs: Number(process.env.M1_TEST_PORT_TABS ?? 9449),
  proxy: Number(process.env.M1_TEST_PORT_PROXY ?? 9448),
  upstream: Number(process.env.M1_TEST_PORT_UPSTREAM ?? 9447),
  build2: Number(process.env.M1_TEST_PORT_BUILD2 ?? 9446),
};

export function scratch(name) {
  const base = join(defaults().home, 'scratch', 'server-tests');
  mkdirSync(base, { recursive: true });
  const dir = mkdtempSync(join(base, `${name}-`));
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) };
}

// The mkcert certificate in H/certs, made by "m1 certs" when it isn't there yet.
export async function ensureCerts() {
  const d = defaults();
  try {
    await loadCert(d.certDir);
  } catch {
    await makeCerts({ dir: d.certDir, mkcert: d.mkcert });
  }
  return d.certDir;
}

// The mkcert root's public certificate, so the test client checks the server's chain as a browser does.
let caCache;
export function mkcertCa() {
  if (caCache !== undefined) return caCache;
  caCache = null;
  try {
    const root = execFileSync(defaults().mkcert, ['-CAROOT'], { encoding: 'utf8' }).trim();
    const pem = join(root, 'rootCA.pem');
    if (existsSync(pem)) caCache = readFileSync(pem);
  } catch {
    caCache = null;
  }
  return caCache;
}

export function tlsTrust() {
  const ca = mkcertCa();
  if (!ca) throw new Error("mkcert's root certificate wasn't found (mkcert -CAROOT)");
  return { ca };
}

// One request over HTTP/2. Resolves { status, headers, body: Buffer, alpn }.
export function h2request(origin, path, { method = 'GET', headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const session = http2.connect(origin, tlsTrust());
    session.on('error', reject);
    const req = session.request({ ':method': method, ':path': path, ...headers });
    const chunks = [];
    let head = null;
    req.on('response', (h) => (head = h));
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const alpn = session.alpnProtocol;
      session.close();
      const h = { ...head };
      const status = h[':status'];
      delete h[':status'];
      resolve({ status, headers: h, body: Buffer.concat(chunks), alpn });
    });
    req.on('error', (err) => {
      session.close();
      reject(err);
    });
    if (body !== null) req.end(body);
    else req.end();
  });
}

// One request over HTTP/1.1 (the servers allow it for tools). With hold: true the body is never sent:
// the request's headers go out and the answer is read, then the connection is dropped.
export function h1request(origin, path, { method = 'GET', headers = {}, body = null, hold = false } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(path, origin);
    const req = https.request(
      { ...tlsTrust(), hostname: u.hostname, port: u.port, path: `${u.pathname}${u.search}`, method, headers, agent: false, ALPNProtocols: ['http/1.1'] },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), httpVersion: res.httpVersion });
          if (hold) req.destroy();
        });
        res.on('error', reject);
      },
    );
    req.on('error', (err) => (hold && err.code === 'ECONNRESET' ? null : reject(err)));
    if (hold) req.flushHeaders();
    else if (body !== null) req.end(body);
    else req.end();
  });
}

export const ALWAYS_HEADERS = {
  'cache-control': 'no-store',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
};

export function writeTree(root, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = join(root, ...rel.split('/'));
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content);
  }
  return root;
}

export function readNdjson(path) {
  if (!existsSync(path)) return [];
  return readFileSync(path, 'utf8')
    .split('\n')
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

export async function waitFor(fn, { ms = 5000, step = 25, what = 'the condition' } = {}) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, step));
  }
}

// Bytes that no compressor can shrink (a seeded generator, so every run makes the same file).
export function noise(n, seed = 1) {
  let a = seed >>> 0;
  const out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    out[i] = ((t ^ (t >>> 14)) >>> 0) & 0xff;
  }
  return out;
}

// Text that Brotli makes much smaller.
export function wordy(n) {
  const words = ['gear', 'roost', 'tassel', 'perch', 'chime', 'count', 'spring', 'brass', 'island', 'wind'];
  let s = '';
  for (let i = 0; s.length < n; i++) s += `${words[(i * 7) % words.length]}${i % 13 === 0 ? '\n' : ' '}`;
  return s.slice(0, n);
}

// The kit data for the repo's YAML, written to dir/kit-data.json.
export async function writeKitData(dir) {
  const r = await generateKitData();
  if (r.errors.length) throw new Error(`kit data failed: ${r.errors.map((e) => e.message).join('; ')}`);
  const path = join(dir, 'kit-data.json');
  writeFileSync(path, kitDataText(r.data));
  return { path, data: r.data };
}
