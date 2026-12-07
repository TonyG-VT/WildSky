import { run } from './lib/checks-common.mjs';

const kinds = new Set(['beat', 'moment', 'reply']);
const offKinds = new Set(['camera', 'fall', 'other']);
const requiredText = [
  'id', 'kind', 'scene', 'title', 'where', 'when', 'what', 'whyNow',
  'childDoes', 'controls', 'howKnows', 'lesson', 'silentTwin', 'camera',
];
const text = value => typeof value === 'string' && value.trim() !== ''
  && !/^(?:TBD|TODO|\?|\.\.\.)$/i.test(value.trim());
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const list = value => Array.isArray(value) ? value : [];
const nonempty = value => Array.isArray(value) && value.length > 0;

function checkRequired(beat, index, fail) {
  const need = (field, valid) => {
    if (!valid) fail('blank-field', `Fill in ${field}.`);
  };
  for (const field of requiredText) need(field, text(beat[field]));
  for (const field of ['who', 'sources']) {
    need(field, nonempty(beat[field]) && beat[field].every(text));
  }
  need('cause', object(beat.cause) && Object.keys(beat.cause).length > 0);
  need('talkNoControlSeconds', Number.isFinite(beat.talkNoControlSeconds));
  need('timeline', nonempty(beat.timeline));
  need('enters', Array.isArray(beat.enters));
  need('knows', Array.isArray(beat.knows) && beat.knows.every(text)
    && (index === 0 || beat.knows.length > 0));
  if (beat.kind === 'moment') {
    need('trigger', text(beat.trigger));
    need('from', text(beat.from));
    need('stopsPlay', typeof beat.stopsPlay === 'boolean');
  }
  if (beat.kind === 'reply') {
    need('asker', text(beat.asker));
    need('replies', nonempty(beat.replies));
  }
}

function checkCause(cause, earlier, fail) {
  switch (cause?.type) {
    case 'child':
      if (!text(cause.of)) fail('no-cause', 'Describe the child action in cause.of.');
      break;
    case 'beat':
      if (!earlier.has(cause.of)) fail('no-cause', `Set cause.of to an earlier record id. Found "${cause.of ?? ''}".`);
      break;
    case 'timer':
      if (!text(cause.reason)) fail('no-cause', 'Explain the wait in cause.reason.');
      break;
    default:
      fail('no-cause', 'Set cause.type to child, beat or timer and describe the cause.');
  }
}

function checkPeople(beat, seen, people, fail, warn) {
  for (const person of new Set(list(beat.who).filter(text))) {
    if (person === 'child') continue;
    if (people && !people.has(person)) warn('unknown-person', `Add a person card for "${person}" or correct who.`);
    if (seen.has(person)) continue;
    seen.add(person);
    const meeting = list(beat.enters).some(entry =>
      entry?.who === person && text(entry.how) && text(entry.why));
    if (!meeting) fail('first-talk-no-meeting', `Explain how and why "${person}" enters on their first appearance.`);
  }
  for (const [index, ask] of list(beat.asks).entries()) {
    if (![ask?.who, ask?.what, ask?.why].every(text)) {
      fail('ask-no-why', `Fill in who, what and why for asks item ${index + 1}.`);
    }
  }
}

function checkMoment(beat, fail) {
  if (!text(beat.trigger)) fail('moment-no-trigger', 'Describe what triggers the moment.');
  if (beat.stopsPlay !== false) fail('moment-stops-play', 'Set stopsPlay to false so the child can keep playing.');
  if (!/^(want|habit|math):/.test(beat.from ?? '')) {
    fail('moment-no-source', 'Start from with want:, habit: or math:.');
  }
}

function checkReplies(beat, fail) {
  const replies = list(beat.replies);
  if (![2, 3].includes(replies.length)) fail('reply-count', `Provide two or three replies. Found ${replies.length}.`);
  const intents = new Set();
  for (const [index, reply] of replies.entries()) {
    const label = reply?.id ?? index + 1;
    if (text(reply?.intent)) {
      const intent = reply.intent.toLowerCase().replace(/\s+/gu, '');
      if (intents.has(intent)) fail('reply-same-intent', `Give reply "${label}" a distinct intent. "${reply.intent}" repeats an earlier choice.`);
      intents.add(intent);
    }
    if (!text(reply?.line) || !nonempty(reply?.answer) || !reply.answer.every(text)) {
      fail('reply-no-answer', `Give reply "${label}" a line id and at least one answer line id.`);
    }
  }
}

function checkOff(kind, seconds, limits, label, fail) {
  if (!offKinds.has(kind) || !Number.isFinite(seconds)) {
    fail('controls-off-no-kind', `${label} needs a duration in seconds and a kind of camera, fall or other.`);
    return;
  }
  if (Number.isFinite(limits[kind]) && seconds > limits[kind]) {
    fail('controls-off-too-long', `${label} lasts ${seconds}s. The ${kind} limit is ${limits[kind]}s.`);
  }
}

const timelineForms = {
  // `example` (optional): slot values for this moment, so a numbered line shows the number that is true here
  line: { fields: ['line', 'if', 'example'], valid: item => text(item.line) && (!('if' in item) || text(item.if)) && (!('example' in item) || object(item.example)) },
  anyOf: { fields: ['anyOf', 'if'], valid: item => text(item.anyOf) && (!('if' in item) || text(item.if)) },
  pause: { fields: ['pause'], valid: item => Number.isFinite(item.pause) && item.pause >= 0 },
  does: { fields: ['does'], valid: item => text(item.does) },
  controls: {
    fields: ['controls', 'why', 'seconds'],
    valid: item => item.controls === 'live' || (item.controls === 'off' && offKinds.has(item.why) && Number.isFinite(item.seconds)),
  },
  reply: { fields: ['reply'], valid: item => text(item.reply) },
};

function checkTimeline(beat, refs, limits, fail) {
  for (const [index, item] of list(beat.timeline).entries()) {
    const label = `Timeline item ${index + 1}`;
    const keys = object(item) ? Object.keys(item) : [];
    const form = timelineForms[keys.find(key => Object.hasOwn(timelineForms, key))];
    if (item?.controls === 'off') checkOff(item.why, item.seconds, limits, label, fail);
    if (!form || !keys.every(key => form.fields.includes(key)) || !form.valid(item)) {
      fail('bad-timeline-item', `${label} needs a valid line, anyOf, pause, does, controls or reply entry.`);
      continue;
    }
    if (item.line && refs.lines && !refs.lines.has(item.line)) {
      fail('unknown-line', `${label} refers to missing line "${item.line}".`);
    }
    if (item.anyOf && refs.groups && !refs.groups.has(item.anyOf)) {
      fail('unknown-group', `${label} refers to missing group "${item.anyOf}".`);
    }
    if (item.reply && !refs.replies.has(item.reply)) {
      fail('unknown-reply', `${label} refers to "${item.reply}", which needs a reply record.`);
    }
  }
}

run('beat_check', { 'no-lines': 'flag' }, ctx => {
  const { config } = ctx;
  const beats = ctx.records(config.beats, 'beats');
  const facts = new Set(ctx.records(config.facts, 'facts').map(f => f?.id));
  const personFiles = config.people && ctx.files(config.people, name => name.endsWith('.json'), { optional: true });
  const people = personFiles ? new Set(personFiles.map(file => ctx.readJson(file)?.id)) : null;
  if (!people) ctx.note('people folder missing; skipped unknown-person');
  const refs = { replies: new Set(beats.filter(b => b?.kind === 'reply').map(b => b.id)) };
  if (ctx.options['no-lines']) {
    ctx.note('--no-lines; skipped line and group references');
  } else {
    const files = ctx.lineFiles(true);
    if (files.length) {
      const lines = ctx.lines(files);
      refs.lines = new Set(lines.map(({ record }) => record.id));
      refs.groups = new Set(lines.map(({ record }) => record.group));
    } else {
      ctx.note('no lines files; skipped line and group references');
    }
  }
  const earlier = new Set();
  const seenPeople = new Set();
  const sceneSeconds = Object.create(null);
  const controlsOff = [];
  const limits = config.pacing?.maxOffSeconds ?? {};
  for (const [index, record] of beats.entries()) {
    const beat = record ?? {};
    const where = text(beat.id) ? beat.id : ctx.recordLine(config.beats, 'beats', index);
    const fail = (id, message) => ctx.add(config.beats, where, id, 'fail', message);
    const warn = (id, message) => ctx.add(config.beats, where, id, 'warn', message);
    checkRequired(beat, index, fail);
    if (!kinds.has(beat.kind)) fail('bad-kind', 'Set kind to beat, moment or reply.');
    if (earlier.has(beat.id)) fail('dup-id', `Give this record a unique id. "${beat.id}" was already used.`);
    checkCause(beat.cause, earlier, fail);
    if (text(beat.id)) earlier.add(beat.id);
    if (Object.hasOwn(beat, 'trip') && !text(beat.trip?.changes)) {
      fail('trip-changes-nothing', 'Describe what changes because of this trip.');
    }
    checkPeople(beat, seenPeople, people, fail, warn);
    if (beat.kind === 'moment') checkMoment(beat, fail);
    if (beat.kind === 'reply') checkReplies(beat, fail);
    if (beat.controls === 'off') {
      controlsOff.push(where);
      checkOff(beat.offKind, beat.offSeconds, limits, 'Controls off', fail);
    }
    checkTimeline(beat, refs, limits, fail);
    for (const source of list(beat.sources)) {
      if (!facts.has(source)) fail('unknown-fact', `Source "${source}" needs an entry in the facts file.`);
    }
    if (text(beat.scene)) {
      sceneSeconds[beat.scene] ??= 0;
      if (Number.isFinite(beat.talkNoControlSeconds)) sceneSeconds[beat.scene] += beat.talkNoControlSeconds;
    }
  }
  const details = Object.entries(sceneSeconds).map(([scene, seconds]) => `${scene} talk without control: ${seconds}s`);
  details.push(`Records with controls off: ${controlsOff.join(', ') || 'none'}`);
  ctx.finish(`${beats.length} records`, { sceneSeconds, controlsOff }, details);
});
