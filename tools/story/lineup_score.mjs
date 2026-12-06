import { readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import {
  runCli, readJson, writeJson, numberOption, readerList, readAnswer, compare, proportion, percent,
} from './lib/build-common.mjs';

const spec = {
  rounds: 'many', 'max-picked': 'value', 'min-picks': 'value', 'min-control': 'value', out: 'value',
};

function lineupKey(file) {
  const key = readJson(file);
  if (typeof key?.sceneId !== 'string' || !key.sceneId || typeof key.control !== 'boolean') {
    throw new Error(`${file} needs a sceneId and a boolean control field.`);
  }
  const order = readerList(key.order, `${file} order`);
  const valid = order.length === 3 && order.every(row => [1, 2, 3].includes(row?.n) &&
    typeof row.id === 'string' && ['game', 'ref'].includes(row.role));
  if (!valid || new Set(order.map(row => row.n)).size !== 3) {
    throw new Error(`${file} must list three numbered scenes.`);
  }
  const game = order.filter(row => row.role === 'game');
  if (game.length !== 1 || game[0].id !== key.sceneId) {
    throw new Error(`${file} must identify ${key.sceneId} as its one game scene.`);
  }
  return { sceneId: key.sceneId, control: key.control, gameNumber: game[0].n };
}

function newTally() {
  return { picks: 0, picked: 0, dropped: 0, readers: new Set(), whys: [] };
}

function tallyFolder(folder, key, tally) {
  const files = readdirSync(folder, { withFileTypes: true })
    .filter(entry => entry.isFile() || entry.isSymbolicLink())
    .map(entry => entry.name).filter(name => /^answer-(.+)\.(?:txt|json)$/.test(name)).sort(compare);
  if (!files.length) throw new Error(`${folder} needs at least one answer-READER.txt or answer-READER.json.`);
  for (const name of files) {
    const file = join(folder, name);
    const answer = readAnswer(file, ['pick', 'recognised']);
    const recognised = readerList(answer.recognised, `${file} recognised`);
    if (recognised.some(n => ![1, 2, 3].includes(n))) {
      throw new Error(`${file}: recognised must list scene numbers from 1 to 3.`);
    }
    if (recognised.length) {
      tally.dropped++;
      continue;
    }
    if (![1, 2, 3].includes(answer.pick)) throw new Error(`${file}: pick must be 1, 2 or 3.`);
    if (answer.why !== undefined && typeof answer.why !== 'string') {
      throw new Error(`${file}: write the reader's reason as a string in why.`);
    }
    const reader = name.slice('answer-'.length, name.lastIndexOf('.'));
    tally.picks++;
    tally.readers.add(reader);
    if (answer.pick === key.gameNumber) {
      tally.picked++;
      tally.whys.push({ sceneId: key.sceneId, reader, why: answer.why ?? '' });
    }
  }
}

await runCli('lineup_score', spec, ctx => {
  const folders = ctx.options.rounds;
  if (!folders?.length) throw new Error('Give --rounds one or more round folders.');
  const maxPicked = numberOption(ctx, 'max-picked', 0.45, { min: 0, max: 1 });
  const minPicks = numberOption(ctx, 'min-picks', 30, { min: 0, integer: true });
  const minControl = numberOption(ctx, 'min-control', 0.8, { min: 0, max: 1 });
  const seen = new Set();
  const byScene = new Map();
  const controlTally = newTally();
  let controlRounds = 0;
  for (const dir of folders) {
    const folder = realpathSync(ctx.path(dir));
    if (seen.has(folder)) continue;
    seen.add(folder);
    const key = lineupKey(join(folder, 'key.json'));
    if (key.control) {
      controlRounds++;
      tallyFolder(folder, key, controlTally);
    } else {
      if (!byScene.has(key.sceneId)) byScene.set(key.sceneId, { tally: newTally(), dir });
      tallyFolder(folder, key, byScene.get(key.sceneId).tally);
    }
  }
  const scenes = [];
  let dropped = controlTally.dropped;
  for (const [sceneId, { tally, dir }] of byScene) {
    const { picks, picked, whys } = tally;
    const share = proportion(picked, picks);
    const readers = tally.readers.size;
    let verdict = 'PASS';
    if (picks < minPicks || readers < 2) {
      if (!ctx.off.has('not-enough-picks')) verdict = 'NOT ENOUGH PICKS';
      ctx.find(dir, sceneId, 'not-enough-picks', 'fail',
        `Need ${minPicks} picks from at least two readers. Have ${picks} picks from ${readers}.`);
    } else if (share > maxPicked) {
      if (!ctx.off.has('picked-out')) verdict = 'PICKED OUT';
      ctx.find(dir, sceneId, 'picked-out', 'fail',
        `Readers picked the game scene ${percent(share)} of the time, above ${percent(maxPicked)}.`);
    }
    dropped += tally.dropped;
    scenes.push({ sceneId, picks, picked, share, readers, dropped: tally.dropped, verdict, whys });
    ctx.details.push(`${sceneId}: ${picked}/${picks} picks (${percent(share)}) from ${readers} readers — ${verdict}`);
    for (const { reader, why } of whys) ctx.details.push(`  ${reader}: ${why}`);
  }

  const { picks, picked, whys } = controlTally;
  const share = proportion(picked, picks);
  const controls = { rounds: controlRounds, picks, picked, share, dropped: controlTally.dropped, whys };
  let verdict = 'PASS';
  if (scenes.some(scene => scene.verdict === 'PICKED OUT')) verdict = 'PICKED OUT';
  else if (scenes.some(scene => scene.verdict === 'NOT ENOUGH PICKS')) verdict = 'NOT ENOUGH PICKS';
  if (controlRounds) {
    ctx.details.push(`Controls: ${picked}/${picks} planted scenes picked (${percent(share)})`);
    for (const { sceneId, reader, why } of whys) ctx.details.push(`  ${sceneId} / ${reader}: ${why}`);
    if (share === null || share < minControl) {
      if (!ctx.off.has('control-catch-low')) verdict = 'VOID';
      ctx.find(folders.join(', '), 'controls', 'control-catch-low', 'fail',
        share === null ? 'All control answers were dropped. Collect fresh blind reads.' :
          `Readers picked the planted scene ${percent(share)} of the time. Need at least ${percent(minControl)}.`);
    }
  }
  ctx.details.push(`Dropped ${dropped} ${dropped === 1 ? 'answer' : 'answers'} for recognising a scene.`, verdict);
  Object.assign(ctx.extra, { verdict, scenes, dropped, controls });
  if (ctx.options.out) writeJson(ctx.path(ctx.options.out), ctx.report());
});
