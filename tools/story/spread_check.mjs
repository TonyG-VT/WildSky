import { countLabel, groupLines, run, sentences, stopWords, words } from './lib/checks-common.mjs';

const defaults = { minGroupSize: 3, sameOpenerShare: 0.34, pairOverlapWarn: 0.7, groupOverlapFail: 0.6 };

function thresholds(config) {
  const result = { ...defaults, ...config.spread };
  if (!Number.isInteger(result.minGroupSize) || result.minGroupSize < 1) {
    throw new Error('spread.minGroupSize must be a positive integer.');
  }
  for (const key of ['sameOpenerShare', 'pairOverlapWarn', 'groupOverlapFail']) {
    const value = result[key];
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`spread.${key} must be a number from 0 through 1.`);
    }
  }
  return result;
}

function describeLine({ file, record, where }) {
  const tokens = words(record.text).map(word =>
    word.startsWith('{') ? '{slot}' : word.toLowerCase().replaceAll('’', "'"));
  const shape = sentences(record.text).map(sentence => {
    const length = words(sentence).length;
    const band = length <= 3 ? '1–3' : length <= 7 ? '4–7' : '8+';
    const mark = sentence.match(/([.!?])[^\p{L}\p{N}.!?]*$/u)?.[1] ?? '.';
    return band + mark;
  }).join(' ');
  const content = new Set(tokens.filter(word => !stopWords.has(word))
    .map(word => word === '{slot}' ? word : word.replace(/\p{P}/gu, '')));
  return { file, where, content, opener: tokens[0], length: tokens.length, shape };
}

function overlap(left, right) {
  let shared = 0;
  for (const word of left) {
    if (right.has(word)) shared++;
  }
  const union = left.size + right.size - shared;
  return union ? shared / union : 0;
}

function checkGroup(ctx, group, rows, limits) {
  const lines = rows.map(describeLine);
  const eligible = lines.length >= limits.minGroupSize;
  const file = lines[0].file;
  const openers = new Map();
  let highestOverlap = 0;
  let similarPairs = 0;
  for (const [index, line] of lines.entries()) {
    if (line.opener) openers.set(line.opener, (openers.get(line.opener) ?? 0) + 1);
    for (let j = 0; j < index; j++) {
      const other = lines[j];
      const score = overlap(line.content, other.content);
      highestOverlap = Math.max(highestOverlap, score);
      if (score >= limits.groupOverlapFail) similarPairs++;
      if (eligible && score >= limits.pairOverlapWarn) {
        ctx.add(line.file, line.where, 'near-copy', 'warn',
          `Check the wording shared with ${other.where} in ${group} (overlap ${score.toFixed(2)}).`);
      }
    }
  }
  if (eligible) {
    for (const [opener, count] of openers) {
      if (count >= 3 && count > limits.sameOpenerShare * lines.length) {
        ctx.add(file, group, 'same-opener', 'fail',
          `${count} of ${lines.length} lines start with “${opener}”. Vary their openings.`);
      }
    }
    const pairs = lines.length * (lines.length - 1) / 2;
    if (similarPairs > pairs / 2) {
      ctx.add(file, group, 'one-sentence-reworded', 'fail',
        `${similarPairs} of ${pairs} pairs have word overlap of at least ${limits.groupOverlapFail}. Give the lines more distinct wording.`);
    }
    if (lines.length >= 4 && lines.every(line => line.shape === lines[0].shape)) {
      ctx.add(file, group, 'same-shape', 'warn',
        `All ${lines.length} lines have the same word-count bands and sentence end marks (${lines[0].shape}).`);
    }
    const lengths = lines.map(line => line.length);
    const shortest = Math.min(...lengths);
    const longest = Math.max(...lengths);
    if (lines.length >= 5 && longest - shortest <= 1) {
      ctx.add(file, group, 'flat-lengths', 'warn',
        `All ${lines.length} lines are between ${shortest} and ${longest} words long.`);
    }
  }
  return { group, size: lines.length, openers: Object.fromEntries(openers), highestOverlap };
}

run('spread_check', {}, ctx => {
  const limits = thresholds(ctx.config);
  const groups = [];
  const rows = [];
  for (const [group, members] of groupLines(ctx.lines())) {
    const summary = checkGroup(ctx, group, members, limits);
    groups.push(summary);
    const openers = Object.entries(summary.openers).map(([word, count]) => `${word} (${count})`);
    rows.push(`${group}  ${countLabel(members.length, 'line')}, openers ${openers.join(', ') || '(none)'}, highest pair overlap ${summary.highestOverlap.toFixed(2)}`);
  }
  ctx.finish(countLabel(groups.length, 'group'), { groups }, rows);
});
