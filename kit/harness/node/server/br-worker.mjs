// One file per message, for intake.mjs: its SHA-256, and its Brotli form at the quality and window intake.mjs
// sets (DESIGN.md §6.4: quality 11, window 24, text mode for text types). The .br file is written only when
// it is strictly smaller than the file.
import { parentPort } from 'node:worker_threads';
import { brotliCompressSync, constants as Z } from 'node:zlib';
import { createHash } from 'node:crypto';
import { mkdirSync, openSync, readFileSync, renameSync, writeSync, closeSync, constants as F } from 'node:fs';
import { dirname } from 'node:path';

parentPort.on('message', ({ id, src, dst, text, quality, window }) => {
  try {
    const data = readFileSync(src);
    const sha256 = createHash('sha256').update(data).digest('hex');
    const out = brotliCompressSync(data, {
      params: {
        [Z.BROTLI_PARAM_QUALITY]: quality,
        [Z.BROTLI_PARAM_LGWIN]: window,
        [Z.BROTLI_PARAM_MODE]: text ? Z.BROTLI_MODE_TEXT : Z.BROTLI_MODE_GENERIC,
        [Z.BROTLI_PARAM_SIZE_HINT]: data.length,
      },
    });
    let brBytes = null;
    if (out.length < data.length) {
      mkdirSync(dirname(dst), { recursive: true });
      const tmp = `${dst}.tmp-${process.pid}-${id}`;
      const fd = openSync(tmp, F.O_WRONLY | F.O_CREAT | F.O_EXCL | F.O_NOFOLLOW, 0o644);
      try {
        let off = 0;
        while (off < out.length) off += writeSync(fd, out, off, out.length - off);
      } finally {
        closeSync(fd);
      }
      renameSync(tmp, dst);
      brBytes = out.length;
    }
    parentPort.postMessage({ id, bytes: data.length, sha256, brBytes });
  } catch (err) {
    parentPort.postMessage({ id, error: String(err && err.stack ? err.stack : err) });
  }
});
