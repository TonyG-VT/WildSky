import { compare, duplicateIds, jsonText, lineHash, loadConfig, loadLines, loadPeople,
  matchesFile, runCli, writeText } from './lib/build-common.mjs';

await runCli('index_build', { check: 'flag' }, ctx => {
  const config = loadConfig(ctx);
  const { lines, byId } = loadLines(ctx, config);
  const people = loadPeople(ctx, config);
  duplicateIds(ctx, lines, byId);
  const rows = [];
  for (const line of lines) {
    const { id, speaker, scene, group, source, text, file } = line;
    if (typeof speaker !== 'string' || !speaker.trim()) {
      ctx.find(file, id, 'no-speaker', 'fail', 'Give this line a speaker id.');
    } else if (people && !people.has(speaker)) {
      ctx.find(file, id, 'speaker-no-card', 'warn', `Add a people card for "${speaker}" or correct the speaker id.`);
    }
    if (typeof text !== 'string' || !text.trim()) {
      ctx.find(file, id, 'no-text', 'fail', 'Add the spoken words to the text field.');
    }
    rows.push({ id, speaker, scene, group, source, text, hash: lineHash(speaker, text), file });
  }
  rows.sort((a, b) => compare(a.id, b.id));
  const index = jsonText({ format: 'story-room/index@1', lines: rows });
  const out = ctx.path(config.index);
  if (ctx.options.check) {
    if (!matchesFile(out, index)) {
      ctx.find(config.index, 'file', 'index-stale', 'fail', 'Run index_build.mjs to refresh the line index.');
    }
  } else if (ctx.report().ok) {
    writeText(out, index);
  }
  ctx.extra.lineCount = rows.length;
  ctx.extra.file = config.index;
});
