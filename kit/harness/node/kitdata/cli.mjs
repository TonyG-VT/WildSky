// m1 kit-data [--out FILE] [--check] [--no-placeholder] [--yaml FILE] [--scoring FILE] [--assets DIR]
//             [--routes DIR] [--roost-core DIR] [--placeholder-dir DIR] [--hook-shapes FILE]
//
// Without --check it writes kit-data.json (default H/kit-data.json) when nothing is wrong. With --check it
// writes nothing and exits 1 if anything is wrong or a source is missing with nothing to stand in for it
// (kit/harness/DESIGN.md §3, §12). While kit/assets/ or kit/routes/ is missing, fixtures/placeholder/
// stands in and the data is marked placeholder: true; --no-placeholder makes that a failure too. --scoring is
// the scoring sheet, kit/m1-scoring.yaml beside the --yaml file unless given.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { parseFlags } from '../lib/args.mjs';
import { defaults } from '../lib/paths.mjs';
import { sha256 } from '../lib/util.mjs';
import { generateKitData } from './generate.mjs';

const USAGE = 'kit-data [--out FILE] [--check] [--no-placeholder] [--yaml FILE] [--scoring FILE] [--assets DIR] [--routes DIR] [--roost-core DIR] [--placeholder-dir DIR] [--hook-shapes FILE]';

const FLAGS = {
  out: { type: 'string' },
  check: { type: 'boolean' },
  'no-placeholder': { type: 'boolean' },
  yaml: { type: 'string' },
  scoring: { type: 'string' },
  assets: { type: 'string' },
  routes: { type: 'string' },
  'roost-core': { type: 'string' },
  'placeholder-dir': { type: 'string' },
  'hook-shapes': { type: 'string' },
};

export function kitDataText(data) {
  return JSON.stringify(data, null, 1) + '\n';
}

async function run(argv, io = { out: (s) => process.stdout.write(s), err: (s) => process.stderr.write(s) }) {
  const { values } = parseFlags(argv, FLAGS);
  const r = await generateKitData({
    yaml: values.yaml,
    scoring: values.scoring,
    assets: values.assets,
    routes: values.routes,
    roostCore: values['roost-core'],
    placeholderDir: values['placeholder-dir'],
    hookShapes: values['hook-shapes'],
    allowPlaceholder: !values['no-placeholder'],
  });
  const d = r.data;
  const say = [];
  say.push(`kit data from kit/m1-roost.yaml ${d.hook_version}: ${Object.keys(d.n).length} numbers, ${d.ids.routes.length} routes, ${d.ids.setups.length} setups, ${Object.keys(d.anchors).length} anchors, ${d.edge_points.length} edge points, ${d.golden.length} golden files`);
  if (r.ground) say.push(`ground: ${r.ground.file} (sha256 ${r.ground.sha256})`);
  if (r.placeholder) {
    say.push('PLACEHOLDER: kit/assets/ or kit/routes/ is missing, so fixtures/placeholder/ stands in (placeholder: true). Runs made from this are test runs.');
    if (r.pending.length) say.push(`  not made yet (the probe unit makes them): ${r.pending.join(', ')}`);
  }
  for (const w of r.warnings) say.push(`warning: ${w}`);
  io.out(say.join('\n') + '\n');
  if (r.errors.length) {
    io.err(r.errors.map((e) => `error: ${e.message}`).join('\n') + '\n');
    io.err(`${r.errors.length} problem${r.errors.length === 1 ? '' : 's'}; ${values.check ? 'the check fails' : 'nothing written'}\n`);
    return 1;
  }
  if (values.check) {
    io.out('kit-data --check: no failures\n');
    return 0;
  }
  const out = resolve(values.out ?? defaults().kitData);
  const text = kitDataText(d);
  mkdirSync(dirname(out), { recursive: true });
  const tmp = `${out}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, out);
  io.out(`wrote ${out} (${Buffer.byteLength(text)} bytes, sha256 ${sha256(text)})\n`);
  return 0;
}

export const commands = {
  'kit-data': { usage: USAGE, run },
};
