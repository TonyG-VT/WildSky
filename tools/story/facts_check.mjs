import { findQuote, run } from './lib/checks-common.mjs';

const kinds = new Set(['person', 'want', 'event', 'place', 'thing', 'rule', 'name']);
const sourceTypes = new Set(['user', 'direction', 'plan', 'contract', 'design', 'proposal']);
const statuses = new Set(['approved', 'proposed', 'rejected']);
const nameStatuses = new Set(['user', 'decided', 'plan', 'approved-proposal', 'proposal', 'coined-never-approved', 'blocked']);
const present = value => typeof value === 'string' && value.trim().length > 0;

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const day = new Date(value + 'T00:00:00Z');
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(value + 'T');
}

function countBy(records, field) {
  const counts = new Map();
  for (const record of records) {
    const value = field(record) || '(missing)';
    counts.set(value, (counts.get(value) || 0) + 1);
  }
  return Object.fromEntries(counts);
}

function printCounts(counts) {
  return Object.entries(counts).map(([key, count]) => `${key}=${count}`).join(', ') || 'none';
}

run('facts_check', { 'list-proposed': 'flag' }, ctx => {
  const { config } = ctx;
  const facts = ctx.records(config.facts, 'facts');
  const names = ctx.records(config.names, 'names');
  const seenIds = new Set();
  const seenNames = new Set();

  function checkQuote(file, quote, userWords, missingId, fail) {
    const matches = findQuote(ctx.readText(file), quote);
    if (!matches.length) {
      fail(missingId, `Could not find "${quote}" in ${file}. Check the wording and punctuation.`);
    } else if (userWords && matches.every(match => match.note)) {
      fail('claude-note', `"${quote}" is in Claude's note at ${file}:${matches[0].line}. Cite the user's own words.`);
    }
  }

  for (const [index, fact] of facts.entries()) {
    const { id, kind, status, source } = fact;
    const where = present(id) ? id : ctx.recordLine(config.facts, 'facts', index);
    const fail = (check, message) => ctx.add(config.facts, where, check, 'fail', message);
    if (!present(id) || !/^[a-z\d.-]+$/.test(id)) {
      fail('bad-id', 'Give this fact an id using only small letters, digits, dots and dashes.');
    }
    if (present(id) && seenIds.has(id)) fail('dup-id', `Another fact already uses "${id}". Give each fact its own id.`);
    seenIds.add(id);
    if (!kinds.has(kind)) fail('bad-kind', `Choose a fact kind from ${[...kinds].join(', ')}.`);
    if (!statuses.has(status)) fail('bad-status', 'Set status to approved, proposed or rejected.');
    if (!present(fact.text)) fail('no-text', 'Write the fact in the text field.');
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      fail('no-source', 'Add a source object giving the origin of this fact.');
      continue;
    }
    if (!sourceTypes.has(source.type)) {
      fail('bad-type', `Choose a source type from ${[...sourceTypes].join(', ')}.`);
    }
    if (source.type === 'proposal') {
      if (!present(source.by) || !present(source.why) || Object.hasOwn(source, 'quote')) {
        fail('no-source', 'Give the proposal a by and a why, and remove any source quote.');
      }
      if (status === 'approved') {
        const approval = fact.approved;
        if (!present(approval?.file) || !present(approval?.words) || !validDate(approval?.date)) {
          fail('proposal-approved-without-words', 'Add approved.file, the user’s approved.words and a valid YYYY-MM-DD approval date.');
        } else {
          checkQuote(approval.file, approval.words, true, 'proposal-approved-without-words', fail);
        }
      }
      continue;
    }
    if (status === 'proposed') fail('proposed-non-proposal', 'Only a proposal source can have proposed status.');
    if (!present(source.file) || !present(source.quote)) {
      fail('no-source', 'Give the source both a file path and an exact quote.');
      continue;
    }
    if (!sourceTypes.has(source.type)) continue;
    const allowed = config.sourceFiles?.[source.type] ?? [];
    if (!Array.isArray(allowed)) throw new Error(`sourceFiles.${source.type} in the config must be a list of paths.`);
    if (!allowed.some(file => ctx.resolve(file) === ctx.resolve(source.file))) {
      fail('file-not-allowed', `${source.file} is not listed under sourceFiles.${source.type} in the config.`);
      continue;
    }
    checkQuote(source.file, source.quote, source.type === 'user', 'quote-missing', fail);
  }

  for (const [index, entry] of names.entries()) {
    const { name, status, source } = entry;
    const where = present(name) ? name : ctx.recordLine(config.names, 'names', index);
    const fail = (check, message) => ctx.add(config.names, where, check, 'fail', message);
    if (seenNames.has(name)) fail('name-dup', `The name "${name}" has more than one entry. Keep one entry for it.`);
    seenNames.add(name);
    if (!nameStatuses.has(status)) fail('name-bad-status', `Choose a name status from ${[...nameStatuses].join(', ')}.`);
    const userChoice = status === 'user' || status === 'decided';
    if (userChoice || status === 'plan') {
      if (!present(source?.file) || !present(source?.quote)) {
        fail('name-no-source', 'Give this name a source file and an exact quote.');
      } else {
        checkQuote(source.file, source.quote, userChoice, 'name-quote-missing', fail);
      }
    } else if ((status === 'proposal' || status === 'approved-proposal') && (!present(source?.by) || !present(source?.why))) {
      fail('name-no-source', 'Say who proposed this name and why in source.by and source.why.');
    }
  }

  const byStatus = countBy(facts, fact => fact.status);
  const bySourceType = countBy(facts, fact => fact.source?.type);
  const rows = [`Facts by status: ${printCounts(byStatus)}`, `Facts by source type: ${printCounts(bySourceType)}`];
  const extra = { factCount: facts.length, nameCount: names.length, byStatus, bySourceType };
  if (ctx.options['list-proposed']) {
    extra.proposedFacts = facts.filter(fact => fact.status === 'proposed').map(({ id, text }) => ({ id, text }));
    extra.proposedNames = names.filter(name => name.status === 'proposal').map(({ name, what }) => ({ name, what }));
    for (const fact of extra.proposedFacts) rows.push(`Proposed fact ${fact.id}: ${fact.text}`);
    for (const name of extra.proposedNames) rows.push(`Proposed name ${name.name}: ${name.what ?? ''}`);
  }
  ctx.finish(`${facts.length} facts, ${names.length} names`, extra, rows);
});
