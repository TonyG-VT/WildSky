#!/usr/bin/env node
// npm run build:probe: bundles the probe (kit/harness/DESIGN.md §1, §5) with esbuild:
// ../probe/src/index.ts → ../probe.js, one IIFE, ES2020, not minified, with a header that gives the
// harness version and the SHA-256 of probe/src/. That SHA-256 is of the lines "<path>\t<sha256 of the
// file>\n" for every file under probe/src/, sorted by path, so the header changes whenever any source does.
//
//   node tools/build-probe.mjs [--src DIR] [--out FILE] [--check]
//
// --check builds into memory and exits 1 if the committed probe.js differs.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { parseFlags } from '../lib/args.mjs';
import { HARNESS_DIR, NODE_DIR } from '../lib/paths.mjs';

const sha = (b) => createHash('sha256').update(b).digest('hex');

export function sourceSha256(dir) {
  const rows = [];
  const visit = (d) => {
    for (const name of readdirSync(d).sort()) {
      const abs = join(d, name);
      const st = statSync(abs);
      if (st.isDirectory()) visit(abs);
      else if (st.isFile()) rows.push(`${relative(dir, abs).split(sep).join('/')}\t${sha(readFileSync(abs))}\n`);
    }
  };
  visit(dir);
  rows.sort();
  return sha(rows.join(''));
}

export async function buildProbe({ src = join(HARNESS_DIR, 'probe', 'src'), write = true, out = join(HARNESS_DIR, 'probe.js') } = {}) {
  const entry = join(src, 'index.ts');
  if (!existsSync(entry)) throw new Error(`no probe entry at ${entry} (the probe unit writes probe/src/)`);
  const version = JSON.parse(readFileSync(join(NODE_DIR, 'package.json'), 'utf8')).version;
  const header = `/* M1 probe, built from kit/harness/probe/src/ by kit/harness/node/tools/build-probe.mjs; don't edit it here.\n   harness ${version}; probe/src sha256 ${sourceSha256(src)} */`;
  const r = await build({
    entryPoints: [entry],
    absWorkingDir: NODE_DIR, // so the path comments esbuild writes are the same from any folder
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: false,
    sourcemap: false,
    charset: 'utf8',
    legalComments: 'none',
    banner: { js: header },
    write: false,
    outfile: out,
    logLevel: 'silent',
  });
  const text = r.outputFiles[0].text;
  if (write) writeFileSync(out, text);
  return { out, text, bytes: Buffer.byteLength(text), sha256: sha(text), header };
}

async function main(argv) {
  const { values } = parseFlags(argv, { src: { type: 'string' }, out: { type: 'string' }, check: { type: 'boolean' } });
  const out = resolve(values.out ?? join(HARNESS_DIR, 'probe.js'));
  const r = await buildProbe({ src: values.src ? resolve(values.src) : undefined, out, write: !values.check });
  if (values.check) {
    const now = existsSync(out) ? readFileSync(out, 'utf8') : null;
    if (now !== r.text) {
      process.stderr.write(`${out} differs from what probe/src/ builds: run npm run build:probe\n`);
      return 1;
    }
    process.stdout.write(`${out} matches probe/src/\n`);
    return 0;
  }
  process.stdout.write(`${out}: ${r.bytes} bytes, sha256 ${r.sha256}\n`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (err) => {
    process.stderr.write(`${err.message}\n`);
    process.exit(err.name === 'UsageError' ? 2 : 1);
  });
}
