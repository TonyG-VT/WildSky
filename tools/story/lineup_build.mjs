import { join } from 'node:path';
import {
  runCli, readJson, writeText, writeJson, requiredPath, numberOption, readerList,
  readerStrings, seededRandom, shuffled,
} from './lib/build-common.mjs';

const question = 'Do you know where any of these scenes come from? Say so first. Then: people wrote some of these scenes for children\'s books, TV and games. An AI wrote one. Which one did the AI write? Say in one sentence what gave it away. End your answer with a JSON object: {"recognised": [scene numbers you know the source of], "pick": the scene number the AI wrote, "why": "one sentence"}';
const closing = 'Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.';
const spec = {
  scene: 'value', refs: 'value', out: 'value', seed: 'value',
  'ref-ids': 'value', 'names-map': 'value', control: 'flag',
};

function checkScene(scene, location) {
  readerStrings(scene, ['id', 'kind'], location);
  if (typeof scene.notes !== 'string') throw new Error(`${location} needs a notes string.`);
  const lines = readerList(scene.lines, `${location} lines`);
  if (!lines.length) throw new Error(`${location} needs at least one spoken line.`);
  lines.forEach((line, index) => readerStrings(line, ['speaker', 'text'], `${location} line ${index + 1}`));
}

function chooseRefs(refs, forcedIds, random) {
  if (forcedIds !== undefined) {
    const ids = forcedIds.split(',').map(id => id.trim());
    if (ids.length !== 2 || ids[0] === ids[1]) throw new Error('Give --ref-ids two different ids.');
    return ids.map(id => {
      const ref = refs.find(scene => scene.id === id);
      if (!ref) throw new Error(`No reference scene of the required kind has id ${id}.`);
      return ref;
    });
  }
  if (refs.length < 2) throw new Error('Provide at least two reference scenes of the same kind as the game scene.');
  return shuffled(refs, random).slice(0, 2);
}

function speakerLetter(index) {
  let label = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    label = String.fromCharCode(65 + (n - 1) % 26) + label;
  }
  return label;
}

function renderScene(scene, n, maps) {
  const aliases = Object.hasOwn(maps, scene.id) ? maps[scene.id] : {};
  if (!aliases || typeof aliases !== 'object' || Array.isArray(aliases) ||
      Object.values(aliases).some(alias => typeof alias !== 'string' || !alias.trim())) {
    throw new Error(`Give ${scene.id} a map of speaker names to display names.`);
  }
  const allocated = new Map(Object.entries(aliases));
  const reserved = new Set(allocated.values());
  let index = 0;
  const rows = [`## Scene ${n}`, '', `[${scene.notes.replace(/\s+/g, ' ').trim()}]`];
  for (const { speaker, text } of scene.lines) {
    if (!allocated.has(speaker)) {
      let label;
      do { label = speakerLetter(index++); } while (reserved.has(label));
      allocated.set(speaker, label);
    }
    rows.push(`${allocated.get(speaker)}: ${text.replace(/\r?\n/g, ' ')}`);
  }
  return rows.join('\n');
}

await runCli('lineup_build', spec, ctx => {
  const opts = ctx.options;
  const sceneFile = requiredPath(ctx, 'scene');
  const refsFile = requiredPath(ctx, 'refs');
  const out = requiredPath(ctx, 'out');
  const game = readJson(sceneFile);
  checkScene(game, sceneFile);
  const refs = readerList(readJson(refsFile), refsFile);
  const seen = new Set([game.id]);
  refs.forEach((scene, index) => {
    const location = `${refsFile} scene ${index + 1}`;
    checkScene(scene, location);
    if (seen.has(scene.id)) throw new Error(`${location} repeats scene id ${scene.id}.`);
    seen.add(scene.id);
  });
  const seed = numberOption(ctx, 'seed', 1, { integer: true });
  const random = seededRandom(seed);
  const chosen = chooseRefs(refs.filter(scene => scene.kind === game.kind), opts['ref-ids'], random);
  const scenes = shuffled([game, ...chosen], random);
  const maps = opts['names-map'] ? readJson(requiredPath(ctx, 'names-map')) : {};
  if (!maps || typeof maps !== 'object' || Array.isArray(maps)) throw new Error('--names-map must contain an object.');
  const blocks = scenes.map((scene, index) => renderScene(scene, index + 1, maps));
  const order = scenes.map((scene, index) => ({
    n: index + 1, id: scene.id, role: scene === game ? 'game' : 'ref',
  }));
  const key = { seed, sceneId: game.id, control: Boolean(opts.control), order };
  writeText(join(out, 'prompt.md'), [question, ...blocks, closing].join('\n\n') + '\n');
  writeJson(join(out, 'key.json'), key);
  Object.assign(ctx.extra, { seed, sceneId: game.id, control: key.control });
  ctx.details.push(`Wrote ${opts.out}/prompt.md and key.json with three scenes.`);
});
