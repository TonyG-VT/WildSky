import { countLabel, groupLines, run, words } from './lib/checks-common.mjs';

const fields = new Set(['speaker', 'intent', 'kind', 'scene', 'group']);
const types = new Set(['minVersions', 'maxWords', 'noNumbers', 'noDigits', 'banned', 'oneSpelling']);
const numberWords = new Set((
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen ' +
  'sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred'
).split(' '));

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function ruleError(type, rule) {
  if (type === 'oneSpelling') {
    if (!Array.isArray(rule) || !rule.length || !rule.every(isWord)) {
      return 'Supply a list of spellings with the preferred word first.';
    }
    return;
  }
  if (!isObject(rule) || !isObject(rule.match)) return 'Supply a match object.';
  for (const [key, value] of Object.entries(rule.match)) {
    if (!fields.has(key) || typeof value !== 'string' || !value.trim()) {
      return `Use a speaker, intent, kind, scene or group with a string value in match (check "${key}").`;
    }
  }
  const limit = { minVersions: 'min', maxWords: 'max' }[type];
  if (limit && (!Number.isInteger(rule[limit]) || rule[limit] < 0)) {
    return `Supply a non-negative integer for ${limit}.`;
  }
  if (type === 'banned' && !isWord(rule.word)) return 'Supply the whole word to ban.';
}

function isWord(value) {
  return typeof value === 'string' && /^[\p{L}\p{N}][\p{L}\p{M}\p{N}'’\p{Pd}]*$/u.test(value);
}

function matches(record, match) {
  return Object.entries(match).every(([key, value]) =>
    value === '*' ? Object.hasOwn(record, key) : record[key] === value);
}

function wordKey(word) {
  return word.toLowerCase().replaceAll('’', "'");
}

function wholeWord(word) {
  const literal = wordKey(word).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${literal}(?![\\p{L}\\p{M}\\p{N}])`, 'giu');
}

function prepared(row) {
  const tokens = words(row.record.text);
  const literalText = String(row.record.text ?? '').replace(/\{[^{}]*\}/gu, ' ').replaceAll('’', "'");
  return { ...row, tokens, keys: tokens.map(wordKey), literalText };
}

function reportWords(ctx, row, check, reason, terms) {
  if (terms.length === 0) return;
  const found = [...new Set(terms)].join(', ');
  ctx.add(row.file, row.where, check, 'fail', `${reason} “${found}”.`);
}

function checkRule(ctx, type, rule, rows, screens) {
  if (type === 'oneSpelling') {
    const [preferred, ...variants] = rule.map(wordKey);
    const unwanted = variants.filter(word => word !== preferred).map(wholeWord);
    for (const row of [...rows, ...screens]) {
      const found = unwanted.flatMap(pattern => row.literalText.match(pattern) ?? []);
      reportWords(ctx, row, 'spelling', `Use “${rule[0]}” in place of`, found);
    }
    return;
  }
  const selected = rows.filter(({ record }) => matches(record, rule.match));
  if (type === 'minVersions') {
    for (const [group, members] of groupLines(selected)) {
      if (members.length < rule.min) {
        ctx.add(members[0].file, group, 'too-few-versions', 'fail',
          `Group ${group} has ${members.length} matching lines and needs at least ${rule.min}.`);
      }
    }
    return;
  }
  const banned = type === 'banned' ? wholeWord(rule.word) : null;
  for (const row of selected) {
    if (type === 'maxWords' && row.tokens.length > rule.max) {
      ctx.add(row.file, row.where, 'too-many-words', 'fail',
        `Use at most ${rule.max} words. Found ${row.tokens.length} in “${row.record.text}”.`);
    } else if (type === 'noNumbers') {
      const found = row.tokens.filter((word, i) =>
        word.startsWith('{') || /\p{Nd}/u.test(word) || numberWords.has(row.keys[i]));
      reportWords(ctx, row, 'has-number', 'Remove the number or slot', found);
    } else if (type === 'noDigits') {
      const found = row.tokens.filter(word => !word.startsWith('{') && /\p{Nd}/u.test(word));
      reportWords(ctx, row, 'has-digit', 'Remove the digits in', found);
    } else if (type === 'banned') {
      reportWords(ctx, row, 'banned-word', 'Replace the banned word', row.literalText.match(banned) ?? []);
    }
  }
}

run('game_rules_lines', {}, ctx => {
  const rows = ctx.lines().map(prepared);
  const screens = ctx.screens().map(prepared);
  for (const [group, members] of groupLines(rows)) {
    const seen = new Map();
    for (const { file, where, keys } of members) {
      const key = keys.map(word => word.replace(/\p{P}/gu, '')).join(' ');
      if (seen.has(key)) {
        ctx.add(file, where, 'duplicate-in-group', 'fail',
          `Give this line different wording. It repeats ${seen.get(key)} in group ${group}.`);
      } else {
        seen.set(key, where);
      }
    }
  }
  const rules = ctx.config.lineRules === undefined ? {} : ctx.config.lineRules;
  const badRule = (where, message) => ctx.add(ctx.configFile, where, 'bad-rule', 'fail', message);
  if (!isObject(rules)) {
    badRule('lineRules', 'Supply an object of named line rules.');
  } else {
    for (const [type, entries] of Object.entries(rules)) {
      if (!types.has(type) || !Array.isArray(entries)) {
        badRule(`lineRules.${type}`, `Use a supported rule name and a list of rules. Check “${type}”.`);
        continue;
      }
      for (const [index, rule] of entries.entries()) {
        const error = ruleError(type, rule);
        if (error) badRule(`lineRules.${type}[${index}]`, error);
        else checkRule(ctx, type, rule, rows, screens);
      }
    }
  }
  ctx.finish(`${countLabel(rows.length, 'line')}, ${countLabel(screens.length, 'screen text')}`, {
    lines: rows.length, screenTexts: screens.length
  });
});
