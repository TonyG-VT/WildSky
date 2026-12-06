import {
  fillSlots, loadBeats, loadConfig, loadLines, readJson, runCli, wordCount,
} from './lib/build-common.mjs';

function validNumber(value, label) {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a nonnegative number.`);
  return value;
}

const secondsText = value => String(Number(value.toFixed(2)));
const countLabel = (count, noun) => `${count} ${noun}${count === 1 ? '' : 's'}`;

function exceeds(value, limit) {
  return value - limit > Number.EPSILON * Math.max(1, value, limit) * 4;
}

function measureScene(ctx, cfg, scene, beats, byId, groups, replyBeats, durations) {
  const limits = cfg.pacing;
  const stats = { scene, talkSeconds: 0, longestOffSeconds: 0, longestTalkNoActSeconds: 0, replyMoments: 0, questions: 0 };
  let run;
  let stretch;
  let previousLine;
  let gap;
  // The speech and pause clock carries across beats, while control windows close at each beat end.
  let clock = 0;

  function finishRun() {
    if (run && run.lines > limits.maxRunLines) {
      ctx.find(cfg.beats, run.start, 'one-speaker-run', 'info', `${run.speaker} speaks ${run.lines} lines in a row without a child action.`);
    }
    run = undefined;
  }

  function childAction() {
    finishRun();
    if (stretch) {
      const elapsed = clock - stretch.time;
      stats.longestTalkNoActSeconds = Math.max(stats.longestTalkNoActSeconds, elapsed);
      if (exceeds(elapsed, limits.reportTalkNoActSeconds)) {
        ctx.find(cfg.beats, stretch.start, 'talk-no-act', 'info', `Talk and pauses last ${secondsText(elapsed)} seconds before the next action or scene end.`);
      }
    }
    stretch = undefined;
    previousLine = undefined;
    gap = undefined;
  }

  function advance(seconds, where) {
    stretch ??= { start: where, time: clock };
    clock += seconds;
  }

  function speak(line, where) {
    const text = fillSlots(line);
    const seconds = durations.get(line.id) ?? wordCount(text) / limits.wordsPerSecond;
    stats.talkSeconds += seconds;
    if (text.trimEnd().endsWith('?') && /\bchild(?:ren)?\b/i.test(line.direction?.to ?? '')) stats.questions++;
    // With no pause written between two speakers, the game leaves pacing.defaultGapSeconds, when the config sets one.
    const gapNow = gap ?? (Number.isFinite(limits.defaultGapSeconds) ? limits.defaultGapSeconds : undefined);
    if (previousLine && previousLine.speaker !== line.speaker) {
      if (gap === undefined && gapNow !== undefined) stats.talkSeconds += gapNow;
      if (gapNow === undefined || exceeds(limits.minGapSeconds, gapNow)) {
        ctx.find(cfg.beats, where, 'back-to-back', 'info', `${line.id} follows ${previousLine.id} after ${secondsText(gapNow ?? 0)} seconds between speakers.`);
      }
    }
    if (run?.speaker !== line.speaker) {
      finishRun();
      run = { speaker: line.speaker, start: where, lines: 0 };
    }
    run.lines++;
    previousLine = line;
    gap = undefined;
    advance(seconds, where);
  }

  function speakById(id, where) {
    const line = byId.get(id);
    if (!line) throw new Error(`${cfg.beats}: ${where} names unknown line "${id}".`);
    speak(line, where);
  }

  for (const beat of beats) {
    const windows = [];
    function startOff(seconds, why, where) {
      const limit = validNumber(limits.maxOffSeconds?.[why], `pacing.maxOffSeconds.${why}`);
      windows.push({ why, limit, where, start: clock, seconds: validNumber(seconds, `${cfg.beats}: ${where} control duration`) });
    }
    function finishOff() {
      for (const window of windows) {
        const elapsed = window.seconds + (clock - window.start);
        stats.longestOffSeconds = Math.max(stats.longestOffSeconds, elapsed);
        if (exceeds(elapsed, window.limit)) {
          ctx.find(cfg.beats, window.where, 'controls-off-too-long', 'fail', `Controls are off for ${secondsText(elapsed)} seconds (${window.why}). The limit is ${window.limit} seconds.`);
        }
      }
      windows.length = 0;
    }

    if (beat.controls === 'off') startOff(beat.offSeconds, beat.offKind, beat.id);
    for (const [index, item] of (beat.timeline ?? []).entries()) {
      const where = `${beat.id} timeline[${index}]`;
      if ('line' in item) {
        speakById(item.line, where);
      } else if ('anyOf' in item) {
        const first = groups.get(item.anyOf)?.[0];
        if (!first) throw new Error(`${cfg.beats}: ${where} names unknown group "${item.anyOf}".`);
        speak(first, where);
      } else if ('pause' in item) {
        const pause = validNumber(item.pause, `${cfg.beats}: ${where} pause`);
        advance(pause, where);
        gap = (gap ?? 0) + pause;
      } else if ('does' in item) {
        childAction();
      } else if ('reply' in item) {
        const reply = replyBeats.get(item.reply);
        if (!reply) throw new Error(`${cfg.beats}: ${where} names unknown reply "${item.reply}".`);
        const choice = reply.replies?.[0];
        if (!choice) throw new Error(`${cfg.beats}: ${reply.id} needs at least one reply choice.`);
        childAction();
        stats.replyMoments++;
        const location = `${where} / ${choice.id}`;
        speakById(choice.line, location);
        for (const id of choice.answer ?? []) speakById(id, location);
      } else if (item.controls === 'off') {
        startOff(item.seconds ?? 0, item.why ?? 'other', where);
      } else if (item.controls === 'live') {
        finishOff();
      }
    }
    finishOff();
  }
  childAction();
  return stats;
}

await runCli('pacing', { durations: 'value' }, ctx => {
  const cfg = loadConfig(ctx);
  const limits = cfg.pacing;
  if (!Number.isFinite(limits?.wordsPerSecond) || limits.wordsPerSecond <= 0) {
    throw new Error('Set pacing.wordsPerSecond to a positive number in the config.');
  }
  for (const key of ['minGapSeconds', 'maxRunLines', 'reportTalkNoActSeconds']) {
    validNumber(limits[key], `pacing.${key}`);
  }
  const beats = loadBeats(ctx, cfg);
  const { byId, groups } = loadLines(ctx, cfg);
  const beatsByScene = new Map();
  for (const beat of beats) {
    if (!beatsByScene.has(beat.scene)) beatsByScene.set(beat.scene, []);
    beatsByScene.get(beat.scene).push(beat);
  }
  const replyBeats = new Map(beats.filter(beat => beat.kind === 'reply').map(beat => [beat.id, beat]));
  const durations = new Map();
  if (ctx.options.durations) {
    const recorded = readJson(ctx.path(ctx.options.durations));
    if (!recorded || typeof recorded !== 'object' || Array.isArray(recorded)) throw new Error('--durations must contain a JSON object mapping line ids to seconds.');
    for (const [id, seconds] of Object.entries(recorded)) {
      durations.set(id, validNumber(seconds, `${ctx.options.durations}: ${id}`));
    }
  }

  ctx.infoHeading = 'for the lead';
  ctx.extra.scenes = [];
  for (const [scene, sceneBeats] of beatsByScene) {
    const stats = measureScene(ctx, cfg, scene, sceneBeats, byId, groups, replyBeats, durations);
    ctx.extra.scenes.push(stats);
    ctx.details.push(`${scene}: ${secondsText(stats.talkSeconds)} seconds of talk, longest controls off ${secondsText(stats.longestOffSeconds)} seconds, longest without child action ${secondsText(stats.longestTalkNoActSeconds)} seconds, ${countLabel(stats.replyMoments, 'reply moment')}, ${countLabel(stats.questions, 'question')} to the child`);
  }
});
