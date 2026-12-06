import { join } from 'node:path';
import {
  readJson, readText, writeJson, writeText, runCli, requiredPath, numberOption,
  readerList, readerStrings, seededRandom, shuffled,
} from './lib/build-common.mjs';

const spec = {
  items: 'value', bad: 'value', good: 'value', template: 'value', out: 'value',
  'n-bad': 'value', 'n-good': 'value', seed: 'value', exclude: 'value',
  'hide-speakers': 'flag', kinds: 'value',
};

function loadItems(file, role) {
  const fields = ['id', 'context', 'speaker', 'text', role === 'real' ? 'scene' : 'kind'];
  const seen = new Set();
  return readerList(readJson(file), file).map((item, index) => {
    readerStrings(item, fields, `${file} item ${index + 1}`);
    if (seen.has(item.id)) throw new Error(`${file} repeats item id ${item.id}.`);
    seen.add(item.id);
    return { ...item, role };
  });
}

function pickControls(items, count, role, random) {
  if (count > items.length) {
    throw new Error(`Need ${count} ${role} controls, but only ${items.length} are eligible.`);
  }
  return shuffled(items, random).slice(0, count);
}

// Fill the gaps around the real items once each before allowing adjacent controls.
function placeControls(real, controls, random) {
  const gaps = Array.from({ length: real.length + 1 }, () => []);
  const order = shuffled(gaps.keys(), random);
  controls.forEach((control, i) => gaps[order[i % gaps.length]].push(control));
  const result = [...gaps[0]];
  real.forEach((item, i) => result.push(item, ...gaps[i + 1]));
  return result;
}

await runCli('round_build', spec, ctx => {
  const opts = ctx.options;
  const out = requiredPath(ctx, 'out');
  const template = readText(requiredPath(ctx, 'template'));
  if (!template.includes('{{ITEMS}}')) throw new Error('Include {{ITEMS}} in the template.');
  const seed = numberOption(ctx, 'seed', 1, { integer: true });
  const random = seededRandom(seed);
  const counts = ['bad', 'good'].map(role =>
    numberOption(ctx, `n-${role}`, 5, { integer: true, min: 0 }));
  const [nBad, nGood] = counts;
  const exclude = new Set();
  if (opts.exclude) {
    const file = requiredPath(ctx, 'exclude');
    for (const id of readerList(readJson(file), file)) {
      if (typeof id !== 'string') throw new Error(`${file} must list control ids as strings.`);
      exclude.add(id);
    }
  }
  const kinds = opts.kinds && new Set(opts.kinds.split(',').map(kind => kind.trim()));
  const real = loadItems(requiredPath(ctx, 'items'), 'real');
  const bad = loadItems(requiredPath(ctx, 'bad'), 'bad')
    .filter(item => !exclude.has(item.id) && (!kinds || kinds.has(item.kind)));
  const good = loadItems(requiredPath(ctx, 'good'), 'good').filter(item => !exclude.has(item.id));
  const controls = shuffled([
    ...pickControls(bad, nBad, 'bad', random), ...pickControls(good, nGood, 'good', random),
  ], random);
  const items = placeControls(real, controls, random);

  const blocks = [];
  const key = { seed, nBad, nGood, items: [] };
  let scene;
  for (const [index, item] of items.entries()) {
    const nextScene = item.role === 'real' ? item.scene : scene ?? real[0]?.scene;
    if (nextScene !== scene) {
      scene = nextScene;
      blocks.push(`## ${scene}`);
    }
    const n = `L${String(index + 1).padStart(3, '0')}`;
    const { id, role, kind = null, speaker, text } = item;
    key.items.push({ n, id, role, kind, speaker, text });
    const label = opts['hide-speakers'] ? '' : ` (${speaker})`;
    blocks.push(`${n} [${item.context}]${label}: ${text}`);
  }

  writeText(join(out, 'prompt.md'), template.replaceAll('{{ITEMS}}', () => blocks.join('\n\n')));
  writeJson(join(out, 'key.json'), key);
  Object.assign(ctx.extra, { seed, nReal: real.length, nBad, nGood, items: items.length });
  ctx.details.push(`Wrote ${opts.out}/prompt.md and key.json with ${real.length} real lines, ${nBad} bad controls and ${nGood} good controls.`);
});
