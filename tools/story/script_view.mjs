import {
  compare, fillSlots, loadBeats, loadConfig, loadLines, loadPeople,
  runCli, wordCount, writeText,
} from './lib/build-common.mjs';

function capitalise(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function beatDescription(beat) {
  const setting = capitalise([beat.where, beat.when].filter(Boolean).join(', '));
  const stop = setting && !/[.!?]$/.test(setting) ? '.' : '';
  return [setting + stop, beat.what].filter(Boolean).join(' ');
}

function sourceNote(source) {
  if (source === 'user') return ' (yours)';
  if (source === 'plan') return ' (plan)';
  return '';
}

await runCli('script_view', { out: 'value', title: 'value' }, ctx => {
  const cfg = loadConfig(ctx);
  const beats = loadBeats(ctx, cfg);
  const { lines, byId, groups } = loadLines(ctx, cfg);
  const people = loadPeople(ctx, cfg);
  const replyBeats = new Map(beats.filter(beat => beat.kind === 'reply').map(beat => [beat.id, beat]));
  const placedReplies = new Set(beats.flatMap(beat => (beat.timeline ?? []).map(item => item.reply)));
  const rate = cfg.pacing?.wordsPerSecond;
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new Error('Set pacing.wordsPerSecond to a positive number in the config.');
  }

  const speakerName = speaker => people?.get(speaker)?.name ?? capitalise(speaker ?? '');
  // a timeline item may give its own example values, so a numbered line shows the number that is true at that moment
  const withExample = (line, example) => example ? { ...line, example: { ...(line.example ?? {}), ...example } } : line;
  const spoken = (line, example) => `**${speakerName(line.speaker)}:** ${fillSlots(withExample(line, example))}${sourceNote(line.source)}`;
  const blocks = [`# ${ctx.options.title ?? 'Story script'}`];
  let pauseSeconds = 0;
  let currentScene;

  function lineById(id, where) {
    const line = byId.get(id);
    if (!line) ctx.find(cfg.beats, where, 'unknown-line', 'fail', `No spoken line has id "${id}".`);
    return line;
  }

  function renderReplies(reply, where) {
    const rows = ['The child can say:', ''];
    for (const choice of reply.replies ?? []) {
      const location = `${where} / ${choice.id}`;
      const child = lineById(choice.line, location);
      const answers = (choice.answer ?? []).map(id => lineById(id, location)).filter(Boolean);
      if (!child) continue;
      let row = `- ${spoken(child)}`;
      if (answers.length) row += `  →  ${spoken(answers[0])}`;
      for (const answer of answers.slice(1)) row += `  \n  →  ${spoken(answer)}`;
      rows.push(row);
    }
    blocks.push(rows.join('\n'));
  }

  function controlsOff(seconds, why) {
    const duration = seconds === undefined ? '' : ` for ${seconds} second${seconds === 1 ? '' : 's'}`;
    blocks.push(`*(the game takes the controls${duration}: ${why ?? 'other'})*`);
  }

  for (const beat of beats) {
    if (beat.scene !== currentScene) {
      currentScene = beat.scene;
      blocks.push(`## ${cfg.sceneTitles?.[currentScene] ?? capitalise(currentScene)}`);
    }
    blocks.push(`### ${beat.title ?? beat.id}`);
    const description = beatDescription(beat);
    if (description) blocks.push(`*${description}*`);
    if (beat.controls === 'off') controlsOff(beat.offSeconds, beat.offKind);

    for (const [index, item] of (beat.timeline ?? []).entries()) {
      const where = `${beat.id} timeline[${index}]`;
      const condition = item.if ? `*(if ${item.if})* ` : '';
      if ('line' in item) {
        const line = lineById(item.line, where);
        if (line) blocks.push(condition + spoken(line, item.example));
      } else if ('anyOf' in item) {
        const versions = groups.get(item.anyOf);
        if (!versions?.length) {
          ctx.find(cfg.beats, where, 'unknown-group', 'fail', `No lines belong to group "${item.anyOf}".`);
        } else if (versions.length === 1) {
          blocks.push(condition + spoken(versions[0]));
        } else {
          const first = versions[0];
          blocks.push(`${condition}**${speakerName(first.speaker)}** (one of ${versions.length} versions; the rest are at the end): ${fillSlots(first)}${sourceNote(first.source)}`);
        }
      } else if ('reply' in item) {
        const reply = replyBeats.get(item.reply);
        if (reply) renderReplies(reply, where);
        else ctx.find(cfg.beats, where, 'unknown-reply', 'fail', `No reply beat has id "${item.reply}".`);
      } else if ('does' in item) {
        blocks.push(`*(${item.does})*`);
      } else if ('pause' in item) {
        if (!Number.isFinite(item.pause) || item.pause < 0) throw new Error(`${cfg.beats}: ${where} needs a nonnegative pause in seconds.`);
        pauseSeconds += item.pause;
        if (item.pause >= 2) blocks.push('*(a pause)*');
      } else if (item.controls === 'off') {
        controlsOff(item.seconds, item.why);
      }
    }
    if (beat.kind === 'reply' && !placedReplies.has(beat.id)) renderReplies(beat, beat.id);
  }

  blocks.push('## Every version');
  for (const [group, versions] of [...groups].sort(([a], [b]) => compare(a, b))) {
    if (versions.length < 2) continue;
    const names = [...new Set(versions.map(line => speakerName(line.speaker)))];
    blocks.push(`### ${group} (${names.join(', ')})`);
    blocks.push(versions.map(line => `- ${spoken(line)}`).join('\n'));
  }

  const words = lines.reduce((sum, line) => sum + wordCount(fillSlots(line)), 0);
  const estimatedMinutes = (words / rate + pauseSeconds) / 60;
  const counts = { beats: beats.length, spokenLines: lines.length, groups: groups.size, words, pauseSeconds, estimatedMinutes };
  blocks.push('## Counts', [
    `- Beats: ${counts.beats}`,
    `- Spoken lines (all versions): ${counts.spokenLines}`,
    `- Groups: ${counts.groups}`,
    `- Words: ${words}`,
    `- Estimated minutes of talk, including pauses: ${estimatedMinutes.toFixed(2)}`,
  ].join('\n'));

  const markdown = blocks.join('\n\n') + '\n';
  Object.assign(ctx.extra, { counts, markdown });
  if (ctx.report().ok) {
    if (ctx.options.out) writeText(ctx.path(ctx.options.out), markdown);
    else ctx.stdout = markdown;
  }
});
