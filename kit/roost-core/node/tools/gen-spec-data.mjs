// Writes kit/roost-core/src/spec-data.ts from kit/m1-roost.yaml (read through spec.mjs).
//   node tools/gen-spec-data.mjs            write it
//   node tools/gen-spec-data.mjs --check    exit 1 if the committed file no longer matches the YAML
//   --yaml PATH                             read another copy of the YAML

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSpec, ROOST_CORE_DIR, DEFAULT_YAML } from './spec.mjs';

export const SPEC_DATA_PATH = resolve(ROOST_CORE_DIR, 'src', 'spec-data.ts');

const j = (v) => JSON.stringify(v);

export function renderSpecData(s) {
  const out = [];
  const add = (...lines) => out.push(...lines);
  add(
    `// Generated from kit/m1-roost.yaml ${s.version} by kit/roost-core/node/tools/gen-spec-data.mjs. Do not edit by`,
    '// hand: after the YAML changes, run `npm run build` in kit/roost-core/node. `npm test` fails while this file',
    '// no longer matches the YAML. Each value names the YAML path it was read from.',
    '',
    "import type { Group, On, RunawayGroup } from './types';",
    '',
    `/** ${s.paths.version} */`,
    `export const SPEC_VERSION = ${j(s.version)};`,
    '',
    `/** ${s.paths.perchCount} */`,
    `export const PERCH_COUNT = ${s.perchCount};`,
    '',
    `/** ${s.paths.gearlings}, in id order */`,
    `export const GEARLING_IDS: readonly string[] = ${j(s.gearlings)};`,
    '',
    `/** ${s.paths.perches}, in fill order */`,
    `export const PERCH_IDS: readonly string[] = ${j(s.perches)};`,
    '',
    `/** ${s.paths.homeAtStart}: they take the first perches in fill order */`,
    `export const HOME_AT_START: readonly string[] = ${j(s.homeAtStart)};`,
    '',
    `/** ${s.paths.groups} */`,
    'export const GROUPS: { readonly [G in Group]: readonly string[] } = {',
  );
  for (const [k, v] of Object.entries(s.groups)) add(`  ${j(k)}: ${j(v)},`);
  add(
    '};',
    '',
    `/** ${s.paths.runawayGroups}: the runaway groups, in their tie order */`,
    `export const RUNAWAY_GROUPS: readonly RunawayGroup[] = ${j(s.runawayGroups)};`,
    '',
    `/** ${s.paths.roofGroup}: the group whose goal point is anchor.trellis_bottom while the player is on the ground */`,
    `export const ROOF_GROUP: RunawayGroup = ${j(s.roofGroup)};`,
    '',
    `/** ${s.paths.lines} */`,
    `export const LINE_IDS: readonly string[] = ${j(s.lines)};`,
    '',
    `/** ${s.paths.tasselPrefix} */`,
    `export const TASSEL_LINE_PREFIX = ${j(s.tasselPrefix)};`,
    '',
    '/** whole milliseconds, read from seconds in the YAML:',
  );
  for (const k of Object.keys(s.timings)) add(` *   ${k}: ${s.paths[k]}`);
  add(' */', 'export const TIMINGS_MS = {');
  for (const [k, v] of Object.entries(s.timings)) add(`  ${k}: ${v},`);
  add(
    '} as const;',
    '',
    `/** ${s.paths.levels}: an offer starts at attention; attention and strategy play once; scaffold, steps and together last */`,
    'export const LEVELS = {',
  );
  for (const [k, v] of Object.entries(s.levels)) add(`  ${k}: ${v},`);
  add(
    '} as const;',
    '',
    `/** ${s.paths.anchors}: the anchors askWay and helpTarget point at */`,
    `export const ANCHOR_ROOST = ${j(s.anchors.roost)};`,
    `export const ANCHOR_TRELLIS_BOTTOM = ${j(s.anchors.trellis_bottom)};`,
    '',
    `/** ${s.paths.places}: where the player can be; the first is the ground, where the roof group's goal point is the trellis's foot */`,
    `export const PLAYER_PLACES: readonly On[] = ${j(s.places)};`,
    '',
    `/** ${s.paths.refusalsKept}: how many refusals snapshot() keeps */`,
    `export const REFUSALS_KEPT = ${s.refusalsKept};`,
    '',
    `/** ${s.paths.setups}, in the YAML's order */`,
    'export const SETUP_DATA: { readonly [name: string]: { readonly offers: boolean; readonly calls: readonly (readonly [string, ...unknown[]])[] } } = {',
  );
  for (const [k, v] of Object.entries(s.setups)) add(`  ${j(k)}: { offers: ${v.offers}, calls: ${j(v.calls)} },`);
  add('};', '');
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

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
