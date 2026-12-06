import path from 'node:path';
import { filesIn, loadConfig, readJson, runCli } from './lib/build-common.mjs';

const status = done => done ? 'done' : 'pending';

await runCli('stale_report', { 'voice-index': 'value', 'fail-on-pending': 'flag' }, ctx => {
  const config = loadConfig(ctx);
  const rows = readJson(ctx.path(config.index))?.lines;
  if (!Array.isArray(rows)) throw new Error(`${config.index}: expected an index with a lines list.`);
  const index = new Map(rows.map(line => [line.id, line]));
  let voices;
  if (ctx.options['voice-index']) {
    const data = readJson(ctx.path(ctx.options['voice-index']));
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('--voice-index needs an object mapping line ids to voice records.');
    }
    voices = new Map(Object.entries(data));
  }
  ctx.extra.changes = [];
  for (const name of filesIn(ctx.path(config.changes), '.json')) {
    const file = path.join(config.changes, name);
    const data = readJson(ctx.path(file));
    for (const change of Array.isArray(data) ? data : [data]) {
      if (typeof change?.id !== 'string' || typeof change.new !== 'string') {
        throw new Error(`${file}: each change needs a line id and its new text.`);
      }
      const { id, date } = change;
      const line = index.get(id);
      const voice = voices?.get(id);
      const stages = {
        indexed: status(line?.text === change.new),
        recorded: voices ? status(typeof line?.hash === 'string' && line.hash === voice?.hash) : 'not known',
        timed: voices ? status(voice?.timings === true) : 'not known',
        cued: voices ? status(voice?.cues === true) : 'not known',
        heard: voices ? status(voice?.heard === true) : 'not known'
      };
      ctx.extra.changes.push({ id, date, ...stages });
      const entries = Object.entries(stages);
      ctx.details.push(`${id} (${date}): ${entries.map(([stage, state]) => stage + ' ' + state).join(', ')}`);
      const pending = entries.filter(([, state]) => state === 'pending').map(([stage]) => stage);
      if (pending.length && ctx.options['fail-on-pending']) {
        ctx.find(file, id, 'change-pending', 'fail', `Pending work for this change: ${pending.join(', ')}.`);
      }
    }
  }
});
