import { extname } from 'node:path';
import { run, sentences, words } from './lib/checks-common.mjs';

const blocked = entry => ['blocked', 'coined-never-approved'].includes(entry.status);
const slot = /\{[^{}]*\}/gu;
const wordChars = '[\\p{L}\\p{M}\\p{N}_]';

function phrasePattern(phrases, flags) {
  const alternatives = phrases.map(phrase => phrase.trim().split(/\s+/u)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+'));
  return new RegExp(`(?<!${wordChars})(?:${alternatives.join('|')})(?!${wordChars})`, flags);
}

function compileForms(names) {
  const forms = [];
  const blockedForms = [];
  for (const entry of names) {
    if (typeof entry?.name !== 'string' || !entry.name.trim()) continue;
    const aliases = Array.isArray(entry.forms) ? entry.forms : [];
    const spellings = [...new Set([entry.name, ...aliases])]
      .filter(form => typeof form === 'string' && form.trim()).sort((a, b) => b.length - a.length);
    for (const form of spellings) {
      forms.push({ entry, length: form.length, exact: phrasePattern([form], 'gu') });
    }
    if (blocked(entry)) blockedForms.push({ entry, pattern: phrasePattern(spellings, 'giu') });
  }
  return { forms: forms.sort((a, b) => b.length - a.length), blockedForms };
}

// Reserve the longest spellings first, even when a shorter alias starts earlier.
function nameSpans(sentence, forms) {
  const spans = [];
  for (const { entry, exact } of forms) {
    for (const match of sentence.matchAll(exact)) {
      const start = match.index;
      const end = start + match[0].length;
      if (!spans.some(span => span.start < end && start < span.end)) spans.push({ start, end, entry });
    }
  }
  return spans.sort((a, b) => a.start - b.start);
}

// Search each blocked name independently so an overlapping approved name cannot hide it.
function blockedHits(text, blockedForms) {
  const hits = [];
  for (const { entry, pattern } of blockedForms) {
    for (const match of text.matchAll(pattern)) hits.push({ start: match.index, entry });
  }
  return hits.sort((a, b) => a.start - b.start);
}

run('names_gate', { built: 'value' }, ctx => {
  const { forms, blockedForms } = compileForms(ctx.records(ctx.config.names, 'names'));
  const ordinary = new Set(ctx.config.ordinaryCapitals ?? []);
  const usage = new Map();
  const candidates = [];
  const unknown = new Set();

  function count(entry, file, where) {
    if (!usage.has(entry)) usage.set(entry, { count: 0, texts: new Set(), file, where });
    const stat = usage.get(entry);
    stat.count++;
    stat.texts.add(JSON.stringify([file, where]));
  }

  function checkBlocked(text, file, id) {
    const reported = new Map();
    let line = 1;
    let nextBreak = text.indexOf('\n');
    for (const hit of blockedHits(text, blockedForms)) {
      if (id === undefined) {
        while (nextBreak !== -1 && nextBreak < hit.start) {
          line++;
          nextBreak = text.indexOf('\n', nextBreak + 1);
        }
      }
      const where = id ?? line;
      count(hit.entry, file, where);
      if (reported.get(hit.entry) === where) continue;
      reported.set(hit.entry, where);
      ctx.add(file, where, 'blocked-name', 'fail', `Remove "${hit.entry.name}" (${hit.entry.status}).`);
    }
  }

  function maskNames(visible, file, where) {
    let masked = '';
    let cursor = 0;
    for (const span of nameSpans(visible, forms)) {
      const { entry } = span;
      if (!blocked(entry)) count(entry, file, where);
      if (entry.inLines === false) {
        ctx.add(file, where, 'name-not-for-lines', 'fail', `Remove "${entry.name}" from player-facing text (inLines is false).`);
      }
      masked += visible.slice(cursor, span.start) + ' name ';
      cursor = span.end;
    }
    return (masked + visible.slice(cursor)).replaceAll('\uFFFC', ' slot ');
  }

  function scanSentence(sentence, file, where) {
    for (const [index, word] of words(sentence).entries()) {
      if (!/^\p{Lu}/u.test(word) || ordinary.has(word) || word === 'I' || /^I['’]/u.test(word)) continue;
      candidates.push({ word, file, where, first: index === 0 });
      if (index > 0) unknown.add(word);
    }
  }

  const texts = [...ctx.lines(), ...ctx.screens()];
  for (const { record, file, where } of texts) {
    if (typeof record?.text !== 'string') throw new Error(`${file}: ${record?.id ?? 'record'} needs text as a string.`);
    // Keep a slot opaque, including punctuation and capital letters inside it.
    const visible = record.text.replace(slot, '\uFFFC');
    checkBlocked(visible, file, where);
    const masked = maskNames(visible, file, where);
    for (const sentence of sentences(masked)) scanSentence(sentence, file, where);
  }
  for (const { word, file, where, first } of candidates) {
    if (!first || unknown.has(word)) ctx.add(file, where, 'unknown-name', 'fail',
      `Check "${word}". Add the name or an ordinary capital, or correct its spelling.`);
  }
  if (ctx.options.built) {
    const extensions = new Set(['.js', '.html', '.json', '.txt']);
    const files = ctx.files(ctx.options.built, name => extensions.has(extname(name).toLowerCase()), { recursive: true });
    for (const file of files) checkBlocked(ctx.readText(file), file);
  }
  const namesUsed = [];
  for (const [entry, stat] of usage) {
    const texts = stat.texts.size;
    namesUsed.push({ name: entry.name, status: entry.status, count: stat.count, texts });
    if (entry.status === 'proposal') ctx.add(stat.file, stat.where, 'proposed-name', 'warn',
      `"${entry.name}" is proposed and appears in ${texts} ${texts === 1 ? 'text' : 'texts'}.`);
  }
  namesUsed.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  const details = namesUsed.map(({ name, status, count }) => `${name} (${status}): ${count}`);
  ctx.finish(`${texts.length} texts, ${namesUsed.length} names used`, { namesUsed }, details);
});
