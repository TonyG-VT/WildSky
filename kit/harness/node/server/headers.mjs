// The headers every response gets, for every build (kit/m1-roost.yaml measurement.server: "with the same
// headers for every build, cross-origin isolation included"; kit/harness/DESIGN.md §6.3).
import { extname } from 'node:path';

// Sent on every response, build files, harness files, errors and API answers alike. Never a CSP header:
// a build sets its own policy in a meta tag (gates, G9-network).
export const ALWAYS = Object.freeze({
  'cache-control': 'no-store',
  'cross-origin-opener-policy': 'same-origin',
  'cross-origin-embedder-policy': 'require-corp',
  'cross-origin-resource-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  vary: 'accept-encoding',
});

// Content type by file extension (DESIGN.md §6.3); anything else is application/octet-stream.
export const CONTENT_TYPES = Object.freeze({
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  wasm: 'application/wasm',
  json: 'application/json',
  css: 'text/css; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  ktx2: 'image/ktx2',
  glb: 'model/gltf-binary',
  gltf: 'model/gltf+json',
  bin: 'application/octet-stream',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  wav: 'audio/wav',
  svg: 'image/svg+xml',
  txt: 'text/plain; charset=utf-8',
});

export const OCTET = 'application/octet-stream';

// Types compressed with Brotli's text mode at intake (DESIGN.md §6.4).
export const TEXT_EXTS = new Set(['html', 'js', 'mjs', 'json', 'css', 'svg', 'txt', 'gltf']);

export function extOf(path) {
  return extname(path).slice(1).toLowerCase();
}

export function contentType(path) {
  return CONTENT_TYPES[extOf(path)] ?? OCTET;
}

export function isText(path) {
  return TEXT_EXTS.has(extOf(path));
}

export function baseHeaders(type) {
  return { ...ALWAYS, 'content-type': type };
}

// Whether an Accept-Encoding value accepts br: an explicit "br" with q > 0, or "*" with q > 0 and no
// explicit "br;q=0".
export function acceptsBrotli(header) {
  if (!header) return false;
  let star = false;
  for (const part of String(header).split(',')) {
    const [token, ...params] = part.trim().split(';');
    const name = token.trim().toLowerCase();
    if (!name) continue;
    let q = 1;
    for (const p of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(p);
      if (m) q = Number(m[1]);
    }
    if (name === 'br') return q > 0;
    if (name === '*') star = q > 0;
  }
  return star;
}

// Parses a Range header against a size. Returns:
//   null                     no usable single range: serve the whole file (absent, malformed, several ranges)
//   { unsatisfiable: true }  answer 416
//   { start, end }           inclusive byte positions, answer 206
export function parseRange(header, size) {
  if (header === undefined || header === null) return null;
  const m = /^\s*bytes\s*=\s*(.+)$/i.exec(String(header));
  if (!m) return null;
  const specs = m[1].split(',').map((s) => s.trim()).filter(Boolean);
  if (specs.length !== 1) return null; // several ranges: the whole file, which RFC 9110 allows
  const r = /^(\d*)\s*-\s*(\d*)$/.exec(specs[0]);
  if (!r || (r[1] === '' && r[2] === '')) return null;
  if (r[1] === '') {
    const suffix = Number(r[2]);
    if (suffix === 0 || size === 0) return { unsatisfiable: true };
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(r[1]);
  if (r[2] !== '' && Number(r[2]) < start) return null; // invalid: ignored, as RFC 9110 says
  if (start >= size) return { unsatisfiable: true }; // "bytes=100-" on 100 bytes included
  return { start, end: r[2] === '' ? size - 1 : Math.min(Number(r[2]), size - 1) };
}
