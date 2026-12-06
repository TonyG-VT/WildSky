import {
  readJson, writeJson, runCli, requiredPath, numberOption, readerList, readerStrings,
  readAnswer, proportion, percent,
} from './lib/build-common.mjs';

const spec = {
  key: 'value', answer: 'value', mode: 'value', 'min-catch': 'value', 'max-false': 'value',
  'min-overall': 'value', 'min-speaker': 'value', out: 'value',
};

function flagScore(ctx, items, answer) {
  const flags = new Map();
  for (const row of readerList(answer.flagged, 'flagged')) {
    readerStrings(row, ['n', 'why'], 'Each flagged line');
    flags.set(row.n, row.why);
  }
  const bad = items.filter(item => item.role === 'bad');
  const good = items.filter(item => item.role === 'good');
  const missed = bad.filter(item => !flags.has(item.n));
  const falseFlags = good.filter(item => flags.has(item.n));
  const caught = bad.length - missed.length;
  const badShare = proportion(caught, bad.length);
  const goodShare = proportion(falseFlags.length, good.length);
  const minCatch = numberOption(ctx, 'min-catch', 0.9, { min: 0, max: 1 });
  const maxFalse = numberOption(ctx, 'max-false', 0.1, { min: 0, max: 1 });
  if (badShare === null || badShare < minCatch) {
    ctx.find(ctx.options.answer, 'bad controls', 'bad-catch-low', 'fail',
      badShare === null ? 'Include bad controls to measure catches.' :
        `Caught ${percent(badShare)}. The round needs at least ${percent(minCatch)}.`);
  }
  if (goodShare === null || goodShare > maxFalse) {
    ctx.find(ctx.options.answer, 'good controls', 'good-false-high', 'fail',
      goodShare === null ? 'Include good controls to measure false flags.' :
        `Flagged ${percent(goodShare)}. The round allows at most ${percent(maxFalse)}.`);
  }
  const realFlagged = items.filter(item => item.role === 'real' && flags.has(item.n))
    .map(({ n, id, text }) => ({ n, id, text, why: flags.get(n) }));
  const verdict = ctx.report().fails ? 'VOID' : 'COUNTS';
  Object.assign(ctx.extra, {
    mode: 'flags', verdict,
    bad: { caught, total: bad.length, share: badShare, missed },
    good: { flagged: falseFlags.length, total: good.length, share: goodShare, items: falseFlags },
    realFlagged,
  });
  ctx.details.push(`Bad controls caught: ${caught}/${bad.length} (${percent(badShare)})`);
  for (const item of missed) ctx.details.push(`Missed ${item.n} ${item.id} (${item.kind})`);
  ctx.details.push(`Good controls flagged: ${falseFlags.length}/${good.length} (${percent(goodShare)})`);
  for (const item of falseFlags) ctx.details.push(`Flagged ${item.n} ${item.id} (${item.kind})`);
  ctx.details.push(verdict);
  for (const item of realFlagged) ctx.details.push(`${item.n} ${item.id} — ${item.text} — ${item.why}`);
}

function whoScore(ctx, items, answer) {
  const guesses = answer.speakers;
  if (!guesses || typeof guesses !== 'object' || Array.isArray(guesses) ||
      Object.values(guesses).some(value => typeof value !== 'string')) {
    throw new Error('The speakers field must map line numbers to speaker names.');
  }
  const minOverall = numberOption(ctx, 'min-overall', 0.8, { min: 0, max: 1 });
  const minSpeaker = numberOption(ctx, 'min-speaker', 0.7, { min: 0, max: 1 });
  const totals = new Map();
  const wrong = [];
  for (const item of items) {
    const speaker = item.speaker.trim().toLowerCase();
    if (!totals.has(speaker)) totals.set(speaker, { speaker: item.speaker, right: 0, total: 0 });
    const row = totals.get(speaker);
    row.total++;
    const guess = Object.hasOwn(guesses, item.n) ? guesses[item.n] : null;
    if (guess?.trim().toLowerCase() === speaker) row.right++;
    else wrong.push({ n: item.n, id: item.id, speaker: item.speaker, guess });
  }
  const right = items.length - wrong.length;
  const share = proportion(right, items.length);
  if (share < minOverall) {
    ctx.find(ctx.options.answer, 'overall', 'overall-low', 'fail',
      `Identified ${percent(share)} of lines. The round needs at least ${percent(minOverall)}.`);
  }
  ctx.details.push(`Overall: ${right}/${items.length} (${percent(share)})`);
  const perSpeaker = [...totals.values()];
  for (const row of perSpeaker) {
    row.share = row.right / row.total;
    ctx.details.push(`${row.speaker}: ${row.right}/${row.total} (${percent(row.share)})`);
    if (row.share < minSpeaker) {
      ctx.find(ctx.options.answer, row.speaker, 'speaker-low', 'fail',
        `Identified ${percent(row.share)} of this speaker's lines. The round needs at least ${percent(minSpeaker)}.`);
    }
  }
  const verdict = ctx.report().fails ? 'FAIL' : 'PASS';
  Object.assign(ctx.extra, { mode: 'who', verdict, right, total: items.length, share, perSpeaker, wrong });
  ctx.details.push(verdict);
  for (const item of wrong) {
    ctx.details.push(`${item.n} ${item.id} — expected ${item.speaker}, reader guessed ${item.guess ?? '(no guess)'}`);
  }
}

await runCli('round_score', spec, ctx => {
  const mode = ctx.options.mode ?? 'flags';
  if (!['who', 'flags'].includes(mode)) throw new Error('--mode must be flags or who.');
  const keyFile = requiredPath(ctx, 'key');
  const items = readerList(readJson(keyFile)?.items, `${keyFile} items`);
  if (!items.length) throw new Error(`${keyFile} has no lines to score.`);
  const seen = new Set();
  for (const item of items) {
    readerStrings(item, ['n', 'id', 'role', 'speaker', 'text'], 'Each key item');
    if (!['real', 'bad', 'good'].includes(item.role)) throw new Error(`Unknown role for ${item.n}.`);
    if (seen.has(item.n)) throw new Error(`Duplicate line number ${item.n} in ${keyFile}.`);
    seen.add(item.n);
  }
  const answer = readAnswer(requiredPath(ctx, 'answer'), [mode === 'flags' ? 'flagged' : 'speakers']);
  if (mode === 'flags') flagScore(ctx, items, answer);
  else whoScore(ctx, items, answer);
  if (ctx.options.out) writeJson(ctx.path(ctx.options.out), ctx.report());
});
