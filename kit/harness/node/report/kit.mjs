// What every part of the report reads besides the runs: kit data (§3), the route files it names, the harness's
// own working answers (gap-numbers.json), the engine names (G11) and the scene (§9.2). All of it is read at
// run time, so a change to the spec reaches the report through `m1 kit-data` with no code change.

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { fromRepo } from '../lib/paths.mjs';
import { gapNumbers, loadScene, SceneUnavailable, standInScene } from '../vis/visible.mjs';
import { readJsonIf, sha256File } from './util.mjs';

export const ENGINE_NAMES = fileURLToPath(new URL('./engine-names.json', import.meta.url));

/**
 * Kit data for a report: the file --kit-data names, or else the copy the runs carry (each run folder has the
 * kit-data.json it was served). Gives { kit, path, sha256, problems[] }; problems name runs whose copy differs.
 */
export function loadKit({ kitData = null, runs = [] } = {}) {
  const problems = [];
  let path = kitData;
  if (!path) {
    // a test run's copy may carry --test-overrides, so a real run's copy is taken first
    const withKit = [...runs.filter((r) => r.kitPath && !r.test), ...runs.filter((r) => r.kitPath && r.test)];
    if (!withKit.length) return { kit: null, path: null, sha256: null, problems: ['no kit data: pass --kit-data, or runs that carry kit-data.json'] };
    path = withKit[0].kitPath;
  }
  if (!existsSync(path)) return { kit: null, path, sha256: null, problems: [`kit data ${path} doesn't exist`] };
  const kit = readJsonIf(path);
  if (!kit || kit.__unreadable) return { kit: null, path, sha256: null, problems: [`kit data ${path} isn't readable JSON`] };
  const sha = sha256File(path);
  // run.json's kit_data_sha256 names the kit data the run was made from (a test run's served copy differs by its overrides)
  const shaOf = (r) => r.meta?.kit_data_sha256 ?? r.kitSha ?? null;
  const differ = runs.filter((r) => shaOf(r) && shaOf(r) !== sha);
  if (differ.length) problems.push(`${differ.length} run(s) were served other kit data than ${path}: ${differ.slice(0, 5).map((r) => r.id).join(', ')}`);
  return { kit, path, sha256: sha, problems };
}

/** A route file kit data names (route_files: R1-vista … R9-busiest, g14, g15-<moment>), or null. */
export function routeFile(kit, name) {
  const rel = kit?.route_files?.[name];
  if (typeof rel !== 'string') return null;
  const doc = readJsonIf(fromRepo(rel));
  return doc && !doc.__unreadable ? doc : null;
}

/** The G15 moments kit data names: the route_files keys g15-<moment>. */
export function g15Moments(kit) {
  return Object.keys(kit?.route_files ?? {}).filter((k) => /^g15-/.test(k)).sort();
}

/** bot.json (kit data bot_file), or null. */
export function botFile(kit) {
  if (typeof kit?.bot_file !== 'string') return null;
  const doc = readJsonIf(fromRepo(kit.bot_file));
  return doc && !doc.__unreadable ? doc : null;
}

/** G11's engine names (engine-names.json, gap 47). */
export function engineNames(path = ENGINE_NAMES) {
  const doc = JSON.parse(readFileSync(path, 'utf8'));
  return Array.isArray(doc.names) ? doc.names.map(String) : [];
}

/**
 * The scene for visibility and contact (§9.2): from kit data and kit/assets/, or, for the stand-in build only,
 * from its world.json (--stand-in-scene). Gives { scene, why }: why says what's missing when there is none.
 */
export function sceneFor(kit, { assetsDir = null, standIn = null, numbers = gapNumbers() } = {}) {
  try {
    if (standIn) {
      const world = readJsonIf(standIn);
      if (!world || world.__unreadable) return { scene: null, why: [`the stand-in scene ${standIn} isn't readable`] };
      return { scene: standInScene(world, { numbers }), why: null };
    }
    return { scene: loadScene(kit, assetsDir, { numbers }), why: null };
  } catch (err) {
    if (err instanceof SceneUnavailable) return { scene: null, why: err.missing };
    return { scene: null, why: [`the scene didn't load: ${String(err?.message ?? err).slice(0, 300)}`] };
  }
}

export { gapNumbers };
