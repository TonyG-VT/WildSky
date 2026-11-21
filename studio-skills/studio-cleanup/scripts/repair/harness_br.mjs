// Remake the Brotli copies (br/<path>.br) of the kit harness's staged builds from their kept files/, with the
// harness's own settings, and check every file against the build's intake.json. A .br is written only when its size
// matches the manifest, and every .br present is unpacked and compared with its file at the end.
// Usage (Node from fnm): node harness_br.mjs [--check] INTAKE_JSON...   --check only reports, it writes nothing.
// The harness code is read from HARNESS_NODE (default: Aetherwild's kit/harness/node).
import { readFileSync, existsSync, lstatSync, mkdirSync, openSync, writeSync, closeSync, renameSync, constants as F } from 'node:fs';
import { brotliCompressSync, brotliDecompressSync, constants as Z } from 'node:zlib';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
const HN = (process.env.HARNESS_NODE || join(homedir(), 'Code/nerdy-games/aetherwild/kit/harness/node')) + '/server/';
const { isText } = await import(HN + 'headers.mjs');
const { BROTLI, BR_DIR, FILES_DIR } = await import(HN + 'intake.mjs');
const args = process.argv.slice(2); const check = args[0] === '--check'; if (check) args.shift();
let bad = 0, unpacked = 0;
for (const man of args) {
  const dir = dirname(man); const m = JSON.parse(readFileSync(man, 'utf8'));
  const n = { files: 0, br: 0, had: 0, made: 0, wrong: [] };
  for (const f of m.files) {
    n.files++;
    const abs = join(dir, FILES_DIR, ...f.path.split('/'));
    if (!existsSync(abs)) { n.wrong.push('missing file ' + f.path); continue; }
    const data = readFileSync(abs);
    if (data.length !== f.bytes || createHash('sha256').update(data).digest('hex') !== f.sha256) { n.wrong.push('changed file ' + f.path); continue; }
    if (f.br_bytes === null || f.br_bytes === undefined) continue;
    n.br++;
    const dst = join(dir, BR_DIR, ...f.path.split('/')) + '.br';
    if (!(existsSync(dst) && lstatSync(dst).isFile() && lstatSync(dst).size === f.br_bytes)) {
      if (check) { n.wrong.push('no .br for ' + f.path); continue; }
      const out = brotliCompressSync(data, { params: {
        [Z.BROTLI_PARAM_QUALITY]: BROTLI.quality, [Z.BROTLI_PARAM_LGWIN]: BROTLI.window,
        [Z.BROTLI_PARAM_MODE]: isText(f.path) ? Z.BROTLI_MODE_TEXT : Z.BROTLI_MODE_GENERIC,
        [Z.BROTLI_PARAM_SIZE_HINT]: data.length } });
      if (out.length !== f.br_bytes) { n.wrong.push(`size ${out.length} != ${f.br_bytes} for ${f.path}`); continue; }
      mkdirSync(dirname(dst), { recursive: true });
      const tmp = `${dst}.tmp-${process.pid}`;
      const fd = openSync(tmp, F.O_WRONLY | F.O_CREAT | F.O_EXCL | F.O_NOFOLLOW, 0o644);
      try { let off = 0; while (off < out.length) off += writeSync(fd, out, off, out.length - off); } finally { closeSync(fd); }
      renameSync(tmp, dst); n.made++;
    } else n.had++;
    if (brotliDecompressSync(readFileSync(dst)).equals(data)) unpacked++; else n.wrong.push('.br does not unpack to ' + f.path);
  }
  bad += n.wrong.length;
  console.log(`${man.replace(homedir() + '/', '~/')}: ${n.files} files, ${n.br} with .br (${n.had} there, ${n.made} made)` +
    (n.wrong.length ? `, PROBLEMS: ${n.wrong.slice(0, 5).join('; ')}` : ', ok'));
}
console.log(`${unpacked} .br copies unpack to exactly their files`);
process.exit(bad ? 1 : 0);
