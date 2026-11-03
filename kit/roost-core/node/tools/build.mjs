// Builds roost-core's shipped files from kit/roost-core/src/ (kit/roost-core/DESIGN.md, Shipping):
//   roost-core.mjs   an ES2020 module with no imports (esbuild)
//   roost-core.js    a classic script that sets only globalThis.M1RoostCore (esbuild)
//   roost-core.d.ts  the types, as one file (tsc 7.0.2 writes the declarations; this joins types.d.ts and index.d.ts)
// Each carries a header with roost-core's version, the YAML version and the SHA-256 of src/. None is minified.
//
//   node tools/build.mjs           write the three files
//   node tools/build.mjs --check   exit 1 if a committed file isn't what src/ builds to now

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { ROOST_CORE_DIR } from './spec.mjs';

const NODE_DIR = resolve(ROOST_CORE_DIR, 'node');
export const SRC_DIR = resolve(ROOST_CORE_DIR, 'src');
export const OUT = {
  mjs: resolve(ROOST_CORE_DIR, 'roost-core.mjs'),
  js: resolve(ROOST_CORE_DIR, 'roost-core.js'),
  dts: resolve(ROOST_CORE_DIR, 'roost-core.d.ts'),
};

const API = ['version', 'spec', 'IDS', 'TIMINGS', 'SETUPS', 'createRoost', 'runCase', 'runJob', 'replay', 'logToCase'];

/** SHA-256 over src/'s .ts files in name order: each file's name, a NUL, its bytes, a NUL. */
export function srcHash() {
  const h = createHash('sha256');
  for (const name of readdirSync(SRC_DIR).filter((f) => f.endsWith('.ts')).sort()) {
    h.update(name);
    h.update('\0');
    h.update(readFileSync(join(SRC_DIR, name)));
    h.update('\0');
  }
  return h.digest('hex');
}

function sourceConstant(file, name) {
  const text = readFileSync(join(SRC_DIR, file), 'utf8');
  const m = text.match(new RegExp(`export const ${name}(?::[^=]+)? = "([^"]+)";|export const ${name}(?::[^=]+)? = '([^']+)';`));
  if (!m) throw new Error(`build: can't find ${name} in src/${file}`);
  return m[1] ?? m[2];
}

function header(kind, version, spec, hash) {
  return [
    `// roost-core ${version} (${kind}), from kit/m1-roost.yaml ${spec}. src/ sha256 ${hash}`,
    '// Built from kit/roost-core/src/ by kit/roost-core/node/tools/build.mjs; do not edit. kit/roost-core/DESIGN.md is the design.',
  ].join('\n');
}

async function bundle(options) {
  const r = await esbuild.build({
    bundle: true,
    write: false,
    target: 'es2020',
    platform: 'neutral',
    minify: false,
    charset: 'utf8',
    legalComments: 'none',
    logLevel: 'silent',
    absWorkingDir: ROOST_CORE_DIR,
    ...options,
  });
  if (r.errors.length || r.warnings.length) throw new Error(`build: esbuild said ${JSON.stringify([...r.errors, ...r.warnings]).slice(0, 2000)}`);
  return r.outputFiles[0].text;
}

/** tsc writes the declarations into a temporary folder; this joins them into one file with no imports. */
function declarations(head) {
  const tmp = mkdtempSync(join(tmpdir(), 'roost-core-dts-'));
  try {
    const out = join(tmp, 'out');
    const cfg = join(tmp, 'tsconfig.json');
    writeFileSync(
      cfg,
      JSON.stringify({
        extends: join(NODE_DIR, 'tsconfig.json'),
        compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: out, rootDir: SRC_DIR },
        include: [join(SRC_DIR, '*.ts')],
      }),
    );
    execFileSync(join(NODE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', cfg], { stdio: 'pipe' });
    const types = readFileSync(join(out, 'types.d.ts'), 'utf8');
    let index = readFileSync(join(out, 'index.d.ts'), 'utf8');
    index = index.replace(/^import type \{[^}]*\} from '\.\/types';\n/m, '').replace(/^export type \{[^}]*\} from '\.\/types';\n/m, '');
    if (/\bfrom ['"]|\bimport\(|\brequire\(/.test(types + index)) throw new Error("build: the declarations still import something; index.ts may only use types from './types'");
    const text = `${head}\n// The classic script roost-core.js sets globalThis.M1RoostCore, whose type is RoostCoreApi below.\n\n${types.trimEnd()}\n\n${index.trimEnd()}\n`;
    // The joined file must stand alone.
    const check = join(tmp, 'check');
    mkdirSync(check);
    writeFileSync(join(check, 'roost-core.d.ts'), text);
    writeFileSync(join(check, 'use.ts'), "import { createRoost, type Roost, type RoostCoreApi } from './roost-core';\nexport const make: (o: Parameters<typeof createRoost>[0]) => Roost = createRoost;\nexport type Api = RoostCoreApi;\n");
    writeFileSync(
      join(check, 'tsconfig.json'),
      JSON.stringify({ compilerOptions: { target: 'es2020', lib: ['es2020'], types: [], module: 'esnext', moduleResolution: 'bundler', strict: true, noEmit: true, skipLibCheck: false }, include: ['*.ts'] }),
    );
    execFileSync(join(NODE_DIR, 'node_modules', '.bin', 'tsc'), ['-p', join(check, 'tsconfig.json')], { stdio: 'pipe' });
    return text;
  } catch (e) {
    const more = e.stdout ? `\n${e.stdout}${e.stderr ?? ''}` : '';
    throw new Error(`build: tsc failed: ${e.message}${more}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export async function buildAll() {
  const version = sourceConstant('core.ts', 'VERSION');
  const spec = sourceConstant('spec-data.ts', 'SPEC_VERSION');
  const hash = srcHash();
  const mjs = await bundle({ entryPoints: [join(SRC_DIR, 'index.ts')], format: 'esm', banner: { js: header('ES module', version, spec, hash) } });
  const js = await bundle({
    stdin: {
      contents: `import { ${API.join(', ')} } from './index';\nglobalThis.M1RoostCore = Object.freeze({ ${API.join(', ')} });\n`,
      resolveDir: SRC_DIR,
      sourcefile: 'classic-entry.ts',
      loader: 'ts',
    },
    format: 'iife',
    banner: { js: header('classic script: sets globalThis.M1RoostCore', version, spec, hash) },
  });
  if (/^\s*(import|export)\b/m.test(mjs.replace(/^export \{[\s\S]*?\};\s*$/m, ''))) throw new Error('build: roost-core.mjs has an import');
  const dts = declarations(header('types', version, spec, hash));
  return { mjs, js, dts };
}

async function main() {
  const check = process.argv.includes('--check');
  let built;
  try {
    built = await buildAll();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  const stale = [];
  for (const k of Object.keys(OUT)) {
    if (check) {
      const have = existsSync(OUT[k]) ? readFileSync(OUT[k], 'utf8') : null;
      if (have !== built[k]) stale.push(OUT[k]);
    } else {
      writeFileSync(OUT[k], built[k]);
      console.log(`build: wrote ${OUT[k]}`);
    }
  }
  if (check) {
    if (stale.length) {
      console.error(`build: these no longer match src/: ${stale.join(', ')}. Run \`npm run build\` in kit/roost-core/node, then rerun the tests.`);
      process.exit(1);
    }
    console.log('build: roost-core.mjs, roost-core.js and roost-core.d.ts match src/');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
