/**
 * Reads a PNG (8-bit RGB or RGBA, not interlaced: what Playwright's screenshots are) into pixels, with Node's own
 * zlib, so a browser test can measure its pictures without a picture package.
 */
import { inflateSync } from 'node:zlib';

export interface Picture {
    readonly width: number;
    readonly height: number;
    /** RGBA, 4 bytes a pixel, rows from the top. */
    readonly rgba: Uint8Array;
}

export function readPng(file: Uint8Array): Picture {
    const sig = [137, 80, 78, 71, 13, 10, 26, 10];
    if (!sig.every((b, i) => file[i] === b)) throw new Error('not a PNG');
    const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
    let at = 8, width = 0, height = 0, depth = 0, colour = 0, interlace = 0;
    const idat: Uint8Array[] = [];
    while (at < file.length) {
        const len = view.getUint32(at);
        const type = String.fromCharCode(file[at + 4]!, file[at + 5]!, file[at + 6]!, file[at + 7]!);
        const data = file.subarray(at + 8, at + 8 + len);
        if (type === 'IHDR') {
            const d = new DataView(data.buffer, data.byteOffset, data.byteLength);
            width = d.getUint32(0); height = d.getUint32(4); depth = data[8]!; colour = data[9]!; interlace = data[12]!;
        } else if (type === 'IDAT') idat.push(data);
        else if (type === 'IEND') break;
        at += 12 + len;
    }
    if (depth !== 8 || (colour !== 2 && colour !== 6) || interlace !== 0) throw new Error(`PNG kind not read here (depth ${depth}, colour ${colour}, interlace ${interlace})`);
    const channels = colour === 6 ? 4 : 3;
    const raw = inflateSync(Buffer.concat(idat));
    const stride = width * channels;
    const rows = new Uint8Array(height * stride);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)]!;
        const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
        for (let x = 0; x < stride; x++) {
            const a = x >= channels ? rows[y * stride + x - channels]! : 0;
            const b = y > 0 ? rows[(y - 1) * stride + x]! : 0;
            const c = x >= channels && y > 0 ? rows[(y - 1) * stride + x - channels]! : 0;
            let v = line[x]!;
            if (filter === 1) v += a;
            else if (filter === 2) v += b;
            else if (filter === 3) v += (a + b) >> 1;
            else if (filter === 4) {
                const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
                v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
            }
            rows[y * stride + x] = v & 255;
        }
    }
    const rgba = new Uint8Array(width * height * 4);
    for (let i = 0; i < width * height; i++) {
        rgba[i * 4] = rows[i * channels]!;
        rgba[i * 4 + 1] = rows[i * channels + 1]!;
        rgba[i * 4 + 2] = rows[i * channels + 2]!;
        rgba[i * 4 + 3] = channels === 4 ? rows[i * channels + 3]! : 255;
    }
    return { width, height, rgba };
}

/** Mean Rec. 709 gray of a box (or the whole picture), 0 to 255. */
export function meanGray(p: Picture, box?: { x: number; y: number; w: number; h: number }): number {
    const b = box ?? { x: 0, y: 0, w: p.width, h: p.height };
    let sum = 0, n = 0;
    for (let y = b.y; y < b.y + b.h; y++) {
        for (let x = b.x; x < b.x + b.w; x++) {
            const i = (y * p.width + x) * 4;
            sum += 0.2126 * p.rgba[i]! + 0.7152 * p.rgba[i + 1]! + 0.0722 * p.rgba[i + 2]!;
            n++;
        }
    }
    return sum / Math.max(1, n);
}

/** Share of pixels (0 to 1) that differ by more than `by` levels in any channel. */
export function changedShare(a: Picture, b: Picture, by = 6): number {
    if (a.width !== b.width || a.height !== b.height) throw new Error('pictures of different sizes');
    let n = 0;
    for (let i = 0; i < a.rgba.length; i += 4) {
        if (Math.abs(a.rgba[i]! - b.rgba[i]!) > by || Math.abs(a.rgba[i + 1]! - b.rgba[i + 1]!) > by || Math.abs(a.rgba[i + 2]! - b.rgba[i + 2]!) > by) n++;
    }
    return n / (a.width * a.height);
}
