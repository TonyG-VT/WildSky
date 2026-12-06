import { run } from './lib/checks-common.mjs';

run('facts_gate', { changed: 'many', 'list-proposed': 'flag' }, ctx => {
  const facts = ctx.records(ctx.config.facts, 'facts');
  const factsById = new Map(facts.map(fact => [fact.id, fact]));
  const lines = ctx.lines();
  const changed = new Set(ctx.options.changed);
  const listProposed = ctx.options['list-proposed'];
  const beats = changed.size || listProposed ? ctx.records(ctx.config.beats, 'beats') : [];

  if (changed.size) {
    function affected(record, field) {
      if (!Array.isArray(record[field])) return [];
      return [...new Set(record[field].filter(id => changed.has(id)))];
    }
    const affectedLines = [];
    const affectedBeats = [];
    const rows = [];
    for (const { file, record } of lines) {
      const ids = affected(record, 'facts');
      if (ids.length) {
        affectedLines.push({ file, id: record.id, text: record.text, facts: ids });
        rows.push(`Line ${record.id} (${ids.join(', ')}): ${record.text}`);
      }
    }
    for (const beat of beats) {
      const ids = affected(beat, 'sources');
      if (ids.length) {
        affectedBeats.push({ file: ctx.config.beats, id: beat.id, title: beat.title, sources: ids });
        rows.push(`Beat ${beat.id} (${ids.join(', ')}): ${beat.title}`);
      }
    }
    ctx.finish(`${affectedLines.length} affected lines, ${affectedBeats.length} affected beats`,
      { changed: [...changed], lines: affectedLines, beats: affectedBeats }, rows);
    return;
  }

  const proposed = new Map();
  if (listProposed) {
    for (const { id, text, status } of facts) {
      if (status === 'proposed') proposed.set(id, { id, text, lines: [], beats: [] });
    }
    for (const beat of beats) {
      if (!Array.isArray(beat.sources)) continue;
      for (const id of new Set(beat.sources)) proposed.get(id)?.beats.push(beat.id);
    }
  }
  for (const { file, record: line, where } of lines) {
    if (!Array.isArray(line.facts)) {
      ctx.add(file, where, 'facts-not-a-list', 'fail', 'Make facts a list of fact ids. Use [] for a line that uses none.');
      continue;
    }
    for (const id of new Set(line.facts)) {
      const fact = factsById.get(id);
      if (!fact) {
        ctx.add(file, where, 'unknown-fact', 'fail', `Fact "${id}" does not appear in ${ctx.config.facts}.`);
      } else if (fact.status === 'rejected') {
        ctx.add(file, where, 'rejected-fact', 'fail', `This line relies on rejected fact "${id}". Revise the line or its fact list.`);
      } else if (fact.status === 'proposed') {
        ctx.add(file, where, 'proposed-fact', 'warn', `This line relies on "${id}", which still needs approval.`);
        proposed.get(id)?.lines.push(line.id);
      }
    }
  }

  const rows = [];
  const extra = { lineCount: lines.length };
  if (listProposed) {
    extra.proposedFacts = [...proposed.values()];
    for (const fact of extra.proposedFacts) {
      rows.push(`${fact.id}: ${fact.text} | lines: ${fact.lines.join(', ') || 'none'} | beats: ${fact.beats.join(', ') || 'none'}`);
    }
  }
  ctx.finish(`${lines.length} lines`, extra, rows);
});
