import { countLabel, noteLines, run, stopWords, words } from './lib/checks-common.mjs';

function normalized(word) {
  return word.toLowerCase().replace(/\p{P}/gu, '');
}

const stops = new Set([...stopWords].map(normalized));

function tokens(text) {
  return words(text).filter(word => !word.startsWith('{')).map(normalized);
}

// Keep the line number of every word, including words after a multi-line slot.
function indexDocuments(ctx, files, userOnly = false) {
  const byFirstFour = new Map();
  const byFirstWord = new Map();
  for (const file of files) {
    const source = ctx.readText(file);
    const excluded = userOnly ? noteLines(source) : new Set();
    const withoutSlots = source.replace(/\{[^{}]*\}/gu, slot => slot.replace(/[^\r\n]/gu, ' '));
    const document = { file, words: [], lineNumbers: [] };
    for (const [index, line] of withoutSlots.split(/\r\n|[\n\r]/u).entries()) {
      for (const word of tokens(line)) {
        document.words.push(word);
        document.lineNumbers.push(index + 1);
      }
    }
    for (let start = 0; start < document.words.length; start++) {
      if (excluded.has(document.lineNumbers[start])) continue;
      const position = { document, start };
      const first = document.words[start];
      if (!byFirstWord.has(first)) byFirstWord.set(first, []);
      byFirstWord.get(first).push(position);
      if (start + 4 > document.words.length) continue;
      const key = document.words.slice(start, start + 4).join(' ');
      if (!byFirstFour.has(key)) byFirstFour.set(key, []);
      byFirstFour.get(key).push(position);
    }
  }
  return { byFirstFour, byFirstWord };
}

// Compare only occurrences with the same prefix. Among equal longest matches,
// cite the first occurrence in the configured document order.
function longestMatch(index, phrase, offset, minLength) {
  const remaining = phrase.length - offset;
  if (!remaining || remaining < minLength) return;
  const candidates = remaining >= 4
    ? index.byFirstFour.get(phrase.slice(offset, offset + 4).join(' '))
    : index.byFirstWord.get(phrase[offset]);
  let best;
  for (const { document, start } of candidates ?? []) {
    let length = 0;
    while (length < remaining && phrase[offset + length] === document.words[start + length]) length++;
    if (length >= minLength && (!best || length > best.length)) {
      best = { length, file: document.file, line: document.lineNumbers[start] };
      if (length === remaining) break;
    }
  }
  return best;
}

function findRuns(ctx, row, design, user) {
  const { file, record, where } = row;
  const phrase = tokens(record.text);
  if (!phrase.length) return;
  if (record.source === 'plan') {
    const match = longestMatch(design, phrase, 0, phrase.length);
    if (match) {
      if (!longestMatch(user, phrase, 0, phrase.length)) {
        ctx.add(file, where, 'plan-line', 'info',
          `The plan supplies this whole line at ${match.file}:${match.line} (“${phrase.join(' ')}”).`);
      }
      return;
    }
  }
  let coveredUntil = 0;
  for (let start = 0; start + 4 <= phrase.length; start++) {
    const match = longestMatch(design, phrase, start, 4);
    if (!match || start + match.length <= coveredUntil) continue;
    coveredUntil = start + match.length;
    const run = phrase.slice(start, coveredUntil);
    const stopCount = run.filter(word => stops.has(word)).length;
    if (stopCount >= run.length * 0.75 || longestMatch(user, run, 0, run.length)) continue;
    ctx.add(file, where, 'design-leak', 'warn',
      `Review “${run.join(' ')}”, also in ${match.file}:${match.line}.`);
  }
}

function fileList(paths, field) {
  if (paths === undefined) return [];
  if (!Array.isArray(paths) || !paths.every(path => typeof path === 'string' && path.trim())) {
    throw new Error(`${field} must be a list of file paths.`);
  }
  return paths;
}

run('design_leak', {}, ctx => {
  const paths = fileList(ctx.config.designFiles, 'designFiles');
  const userPaths = fileList(ctx.config.sourceFiles?.user, 'sourceFiles.user');
  const design = indexDocuments(ctx, paths);
  const user = indexDocuments(ctx, userPaths, true);
  const lines = ctx.lines();
  const screens = ctx.screens();
  for (const row of [...lines, ...screens]) findRuns(ctx, row, design, user);
  ctx.finish([countLabel(lines.length, 'line'), countLabel(screens.length, 'screen text'),
    countLabel(paths.length, 'design file')].join(', '), {
    lines: lines.length, screenTexts: screens.length, designFiles: paths.length
  });
});
