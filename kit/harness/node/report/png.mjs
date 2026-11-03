// A small PNG reader for G11's screencast check (kit/harness/DESIGN.md §9.3, gap 47): 8-bit greyscale, grey
// with alpha, RGB, RGBA and palette images, not interlaced, which is what Chrome's screencast and
// screenshots write. Gives { width, height, channels: 4, data: Uint8Array RGBA }.

import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function readPng(path) {
  const buf = readFileSync(path);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw new Error(`${path} isn't a PNG`);
  let off = 8;
  let ihdr = null;
  let palette = null;
  let trns = null;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') ihdr = { width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], colour: data[9], interlace: data[12] };
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (!ihdr) throw new Error(`${path} has no IHDR`);
  if (ihdr.depth !== 8) throw new Error(`${path}: bit depth ${ihdr.depth} isn't read here`);
  if (ihdr.interlace) throw new Error(`${path}: interlaced PNGs aren't read here`);
  const chans = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ihdr.colour];
  if (!chans) throw new Error(`${path}: colour type ${ihdr.colour} isn't read here`);
  const raw = inflateSync(Buffer.concat(idat));
  const { width: w, height: h } = ihdr;
  const stride = w * chans;
  const px = new Uint8Array(w * h * chans);
  let prev = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const ft = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= chans ? cur[x - chans] : 0;
      const b = prev[x];
      const c = x >= chans ? prev[x - chans] : 0;
      let v = line[x];
      if (ft === 1) v += a;
      else if (ft === 2) v += b;
      else if (ft === 3) v += (a + b) >> 1;
      else if (ft === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (ft !== 0) throw new Error(`${path}: bad filter ${ft} on row ${y}`);
      cur[x] = v & 0xff;
    }
    prev = cur;
  }
  const out = new Uint8Array(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++) {
    if (ihdr.colour === 6) {
      out[j++] = px[i * 4];
      out[j++] = px[i * 4 + 1];
      out[j++] = px[i * 4 + 2];
      out[j++] = px[i * 4 + 3];
    } else if (ihdr.colour === 2) {
      out[j++] = px[i * 3];
      out[j++] = px[i * 3 + 1];
      out[j++] = px[i * 3 + 2];
      out[j++] = 255;
    } else if (ihdr.colour === 0) {
      out[j++] = px[i];
      out[j++] = px[i];
      out[j++] = px[i];
      out[j++] = 255;
    } else if (ihdr.colour === 4) {
      out[j++] = px[i * 2];
      out[j++] = px[i * 2];
      out[j++] = px[i * 2];
      out[j++] = px[i * 2 + 1];
    } else {
      const k = px[i];
      out[j++] = palette ? palette[k * 3] : 0;
      out[j++] = palette ? palette[k * 3 + 1] : 0;
      out[j++] = palette ? palette[k * 3 + 2] : 0;
      out[j++] = trns && k < trns.length ? trns[k] : 255;
    }
  }
  return { width: w, height: h, channels: 4, data: out };
}

/** '#rrggbb' or '#rgb' as [r, g, b], or null. */
export function parseHex(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? '').trim());
  if (!m) return null;
  const s = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}

/** How many pixels of an image differ from a colour by more than tol in any channel, and the first such pixel. */
export function offColour(img, rgb, tol) {
  let off = 0;
  let first = null;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (Math.abs(d[i] - rgb[0]) > tol || Math.abs(d[i + 1] - rgb[1]) > tol || Math.abs(d[i + 2] - rgb[2]) > tol) {
      off++;
      if (!first) first = { x: (i / 4) % img.width, y: Math.floor(i / 4 / img.width), rgb: [d[i], d[i + 1], d[i + 2]] };
    }
  }
  return { off, first, pixels: d.length / 4 };
}
