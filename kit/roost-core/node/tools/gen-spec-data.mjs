// Writes kit/roost-core/src/spec-data.ts from kit/m1-roost.yaml (through spec.mjs).
//   node tools/gen-spec-data.mjs            write it
//   node tools/gen-spec-data.mjs --check    exit 1 if the committed file no longer matches the YAML
//   --yaml PATH                             read another copy of the YAML

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { readSpec, ROOST_CORE_DIR, DEFAULT_YAML } from './spec.mjs';

export const SPEC_DATA_PATH = resolve(ROOST_CORE_DIR, 'src', 'spec-data.ts');

const j = (v) => JSON.stringify(v);

export function renderSpecData(s) {
  const out = [];
  out.push('// Generated from kit/m1-roost.yaml by kit/roost-core/node/tools/gen-spec-data.mjs. Do not edit by hand:');
  out.push('// after the YAML changes, run `npm run build` in kit/roost-core/node. `npm test` fails while this file');
  out.push('// no longer matches the YAML. Each value names the YAML path it was read from.');
  out.push('');
  out.push(`/** ${s.paths.version} */`);
  out.push(`export const SPEC_VERSION = ${j(s.version)};`);
  out.push('');
  out.push(`/** ${s.paths.perchCount} */`);
  out.push(`export const PERCH_COUNT = ${s.perchCount};`);
  out.push('');
  out.push(`/** ${s.paths.gearlings}, in id order */`);
  out.push(`export const GEARLING_IDS: readonly string[] = ${j(s.gearlings)};`);
  out.push('');
  out.push(`/** ${s.paths.perches}, in fill order */`);
  out.push(`export const PERCH_IDS: readonly string[] = ${j(s.perches)};`);
  out.push('');
  out.push(`/** ${s.paths.homeAtStart}: they take the first perches in fill order */`);
  out.push(`export const HOME_AT_START: readonly string[] = ${j(s.homeAtStart)};`);
  out.push('');
  out.push(`/** ${s.paths.groups} */`);
  out.push('export const GROUPS = {');
  for (const [k, v] of Object.entries(s.groups)) out.push(`  ${j(k)}: ${j(v)},`);
  out.push('} as const;');
  out.push('');
  out.push(`/** ${s.paths.runawayGroups}: the runaway groups, in their tie order */`);
  out.push(`export const RUNAWAY_GROUPS = ${j(s.runawayGroups)} as const;`);
  out.push('');
  out.push(`/** ${s.paths.lines} */`);
  out.push(`export const LINE_IDS: readonly string[] = ${j(s.lines)};`);
  out.push('');
  out.push(`/** ${s.paths.tasselPrefix} */`);
  out.push(`export const TASSEL_LINE_PREFIX = ${j(s.tasselPrefix)};`);
  out.push('');
  out.push('/** whole milliseconds, read from seconds in the YAML:');
  for (const k of Object.keys(s.timings)) out.push(` *   ${k}: ${s.paths[k]}`);
  out.push(' */');
  out.push('export const TIMINGS_MS = {');
  for (const [k, v] of Object.entries(s.timings)) out.push(`  ${k}: ${v},`);
  out.push('} as const;');
  out.push('');
  out.push(`/** ${s.paths.levels}: attention and strategy play once; scaffold, steps and together last */`);
  out.push('export const LEVELS = {');
  for (const [k, v] of Object.entries(s.levels)) out.push(`  ${k}: ${v},`);
  out.push('} as const;');
  out.push('');
  out.push(`/** ${s.paths.anchors}: the anchors askWay and helpTarget point at */`);
  out.push(`export const ANCHOR_ROOST = ${j(s.anchors.roost)};`);
  out.push(`export const ANCHOR_TRELLIS_BOTTOM = ${j(s.anchors.trellis_bottom)};`);
  out.push('');
  out.push(`/** ${s.paths.roofGroup}: the group whose goal point is the trellis's foot while the player is on the ground */`);
  out.push(`export const ROOF_GROUP = ${j(s.roofGroup)};`);
  out.push('');
  out.push(`/** ${s.paths.places}: where the player can be */`);
  out.push(`export const PLAYER_PLACES: readonly string[] = ${j(s.places)};`);
  out.push('');
  out.push(`/** ${s.paths.refusalsKept}: how many refusals snapshot() keeps */`);
  out.push(`export const REFUSALS_KEPT = ${s.refusalsKept};`);
  out.push('');
  out.push(`/** ${s.paths.setups}, in the YAML's order */`);
  out.push('export const SETUP_DATA: Record<string, { offers: boolean; calls: [string, ...string[]][] }> = {');
  for (const [k, v] of Object.entries(s.setups)) out.push(`  ${j(k)}: { offers: ${v.offers}, calls: ${j(v.calls)} },`);
  out.push('};');
  out.push('');
  return out.join('\n');
}

function main() {
  const args = process.argv.slice(2);
  const yi = args.indexOf('--yaml');
  const yamlPath = yi >= 0 ? resolve(args[yi + 1]) : DEFAULT_YAML;
  let text;
  try {
    text = renderSpecData(readSpec(yamlPath));
  } catch (e) {
    console.error(`gen-spec-data: ${e.message}`);
    process.exit(1);
  }
  if (args.includes('--check')) {
    const have = existsSync(SPEC_DATA_PATH) ? readFileSync(SPEC_DATA_PATH, 'utf8') : '';
    if (have !== text) {
      console.error('gen-spec-data: src/spec-data.ts no longer matches kit/m1-roost.yaml. Run `npm run build` in kit/roost-core/node, then rerun the tests.');
      process.exit(1);
    }
    console.log('gen-spec-data: src/spec-data.ts matches kit/m1-roost.yaml');
    return;
  }
  writeFileSync(SPEC_DATA_PATH, text);
  console.log(`gen-spec-data: wrote ${SPEC_DATA_PATH}`);
}

main();
