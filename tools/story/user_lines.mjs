import { collapseSpace, findQuote, run } from './lib/checks-common.mjs';

run('user_lines', { log: 'repeat', list: 'flag' }, ctx => {
  const userLines = ctx.lines().filter(({ record }) => record.source === 'user');
  if (ctx.options.list) {
    const ids = userLines.map(({ record }) => record.id);
    ctx.only(ids, { ids });
    return;
  }
  const logs = ctx.options.log.map(file => ctx.readText(file));
  for (const { file, record, where } of userLines) {
    const fail = (check, message) => ctx.add(file, where, check, 'fail', message);
    if (typeof record.userText !== 'string' || !record.userText.trim()) {
      fail('user-line-no-usertext', 'Put the user’s original wording in userText.');
      continue;
    }

    let corrected = record.userText;
    const fixes = record.fixes === undefined ? [] : record.fixes;
    if (!Array.isArray(fixes)) throw new Error(`${file}:${record.id} fixes must be a list of {from, to} objects.`);
    for (const [index, fix] of fixes.entries()) {
      if (typeof fix?.from !== 'string' || !fix.from.length || typeof fix?.to !== 'string') {
        throw new Error(`${file}:${record.id} fix ${index + 1} needs a nonempty from string and a to string.`);
      }
      if (!corrected.includes(fix.from)) {
        fail('fix-not-found', `Fix ${index + 1} could not find "${fix.from}" after earlier fixes. Check its spelling and order.`);
      } else {
        // The callback also preserves literal dollar signs in the replacement.
        corrected = corrected.replace(fix.from, () => fix.to);
      }
    }
    if (typeof record.text !== 'string' || collapseSpace(corrected) !== collapseSpace(record.text)) {
      fail('user-line-changed', 'The text differs from userText after the listed fixes. Restore the wording or correct the fixes.');
    }
    if (logs.length && !logs.some(log => findQuote(log, record.userText).some(match => !match.note))) {
      fail('user-text-not-in-log', 'Could not find userText in the user’s own words in the supplied logs. Check the original quote.');
    }
  }
  const noun = userLines.length === 1 ? 'user line' : 'user lines';
  ctx.finish(`${userLines.length} ${noun}`, { userLineCount: userLines.length });
});
