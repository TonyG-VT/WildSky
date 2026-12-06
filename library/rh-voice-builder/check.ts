/**
 * Checks finished clips: each WAV's format and length, its word timings against that length,
 * the words against where speech actually starts and ends in the audio (ffmpeg silencedetect),
 * and its loudness against the target. Errors mean a clip is broken; warnings are worth a listen.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CharAlignment, WordTiming } from './alignment.ts';
import { validateAlignment } from './alignment.ts';
import { RESULTS_FILE, readJsonMaybe } from './files.ts';
import { run, tail } from './ffmpeg.ts';
import type { LoudnessTarget } from './loudness.ts';
import { measureLoudness } from './loudness.ts';
import { isPlainObject } from './manifest.ts';
import { describeWav, isFinalFormat, parseWav } from './wav.ts';

export interface TimingCheck {
  readonly errors: string[];
  readonly warnings: string[];
}

/** Gaps bigger than these are worth a warning. */
export const LIMITS = {
  /** Seconds between the first word's start (or the last word's end) and where the audio's speech starts (or ends). */
  speechEdge: 0.3,
  /** Seconds of audio after the last word ends. */
  tail: 2.0,
  /** LU away from the target loudness. */
  loudness: 1.0,
  /** dB over the target true peak. */
  truePeak: 0.5,
} as const;

const EPSILON = 0.001;

/** Where a word's letters start and end (wordStart, wordEnd), or its whole span in an older file without them. */
function lettersStart(w: WordTiming): number {
  return typeof w.wordStart === 'number' ? w.wordStart : w.start;
}
function lettersEnd(w: WordTiming): number {
  return typeof w.wordEnd === 'number' ? w.wordEnd : w.end;
}

/** Checks word timings against the clip's length. */
export function checkWordTimings(words: readonly WordTiming[], durationSeconds: number, text?: string): TimingCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const spoken = words.filter((w) => w.word !== '');
  if (spoken.length === 0 && (text === undefined || /[\p{L}\p{N}]/u.test(text))) errors.push('no word timings');
  let previousStart = Number.NEGATIVE_INFINITY;
  for (const [i, w] of words.entries()) {
    const label = `word ${i + 1} "${w.text}"`;
    if (!(w.start >= 0)) errors.push(`${label} starts before 0`);
    if (!(w.end >= w.start)) errors.push(`${label} ends (${w.end}) before it starts (${w.start})`);
    if (w.start + EPSILON < previousStart) errors.push(`${label} starts (${w.start}) before the word before it (${previousStart})`);
    if (w.end > durationSeconds + 0.01) errors.push(`${label} ends at ${w.end} s, after the clip ends (${durationSeconds.toFixed(3)} s)`);
    if (typeof w.wordStart !== 'number' || typeof w.wordEnd !== 'number') {
      errors.push(`${label} has no wordStart and wordEnd`);
    } else if (w.end >= w.start && !(w.start - EPSILON <= w.wordStart && w.wordStart <= w.wordEnd + EPSILON && w.wordEnd <= w.end + EPSILON)) {
      errors.push(`${label} has its letters at ${w.wordStart}-${w.wordEnd}, outside the word's ${w.start}-${w.end}`);
    }
    previousStart = Math.max(previousStart, w.start);
  }
  const last = spoken.at(-1);
  if (last !== undefined && durationSeconds - lettersEnd(last) > LIMITS.tail) {
    warnings.push(`${(durationSeconds - lettersEnd(last)).toFixed(2)} s of audio after the last word`);
  }
  return { errors, warnings };
}

export interface Silence {
  readonly start: number;
  /** Null when the silence runs to the end of the file. */
  readonly end: number | null;
}

/** Reads ffmpeg silencedetect output. */
export function parseSilences(stderr: string): Silence[] {
  const silences: Silence[] = [];
  let open: number | null = null;
  for (const line of stderr.split('\n')) {
    const start = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (start?.[1] !== undefined) {
      open = Math.max(0, Number(start[1]));
      continue;
    }
    const end = /silence_end:\s*(-?[\d.]+)/.exec(line);
    if (end?.[1] !== undefined) {
      silences.push({ start: open ?? 0, end: Number(end[1]) });
      open = null;
    }
  }
  if (open !== null) silences.push({ start: open, end: null });
  return silences;
}

/** Where speech starts and ends, from the silences: after a silence at the very start, before one that reaches the end. */
export function speechBounds(silences: readonly Silence[], durationSeconds: number, edge = 0.02): { start: number; end: number } {
  let start = 0;
  let end = durationSeconds;
  const first = silences[0];
  if (first !== undefined && first.start <= edge) start = first.end ?? durationSeconds;
  const last = silences.at(-1);
  if (last !== undefined && (last.end === null || last.end >= durationSeconds - edge) && last.start > start) end = last.start;
  return { start, end: Math.max(start, end) };
}

/**
 * Pauses in the middle of the audio should fall on a space or punctuation in the alignment.
 * For each silence of at least `minPause` seconds away from the clip's edges, finds the
 * character the timings place at the silence's midpoint; a letter or digit there means the
 * timings have a word being spoken while the audio is silent.
 */
export function pauseMismatches(alignment: CharAlignment, silences: readonly Silence[], durationSeconds: number, minPause = 0.15, edge = 0.02): string[] {
  const found: string[] = [];
  const starts = alignment.character_start_times_seconds;
  const ends = alignment.character_end_times_seconds;
  for (const silence of silences) {
    const end = silence.end ?? durationSeconds;
    if (silence.start <= edge || end >= durationSeconds - edge || end - silence.start < minPause) continue;
    const middle = (silence.start + end) / 2;
    const index = starts.findIndex((start, i) => start <= middle && middle < (ends[i] ?? start));
    const char = index < 0 ? '' : (alignment.characters[index] ?? '');
    if (/[\p{L}\p{N}]/u.test(char)) {
      found.push(`the audio is silent at ${middle.toFixed(2)} s, but the timings have "${char}" (character ${index + 1}) spoken then`);
    }
  }
  return found;
}

export interface ClipCheck {
  readonly id: string;
  readonly wav: string;
  readonly ok: boolean;
  readonly errors: string[];
  readonly warnings: string[];
  readonly durationSeconds: number | null;
  /** When the first word's letters start and the last word's letters end (wordStart, wordEnd). */
  readonly firstWordStart: number | null;
  readonly lastWordEnd: number | null;
  readonly speechStart: number | null;
  readonly speechEnd: number | null;
  readonly integrated: number | null;
  readonly truePeak: number | null;
}

export interface CheckOptions {
  readonly ffmpeg: string | null;
  readonly target: LoudnessTarget;
  readonly speech: boolean;
  readonly loudness: boolean;
  /** silencedetect's threshold, dB. */
  readonly noiseDb?: number;
}

function round(value: number, places = 3): number {
  const f = 10 ** places;
  return Math.round(value * f) / f;
}

async function checkOne(outDir: string, row: Record<string, unknown>, options: CheckOptions): Promise<ClipCheck> {
  const id = typeof row.id === 'string' ? row.id : '(no id)';
  const wavRel = typeof row.wav === 'string' ? row.wav : '';
  const errors: string[] = [];
  const warnings: string[] = [];
  const result = {
    id,
    wav: wavRel,
    durationSeconds: null as number | null,
    firstWordStart: null as number | null,
    lastWordEnd: null as number | null,
    speechStart: null as number | null,
    speechEnd: null as number | null,
    integrated: null as number | null,
    truePeak: null as number | null,
  };
  const done = (): ClipCheck => ({ ...result, ok: errors.length === 0, errors, warnings });
  if (typeof row.wav !== 'string' || typeof row.words !== 'string') {
    errors.push('results.json lists no clip for this line');
    return done();
  }
  const wavPath = join(outDir, row.wav);
  let duration: number;
  try {
    const info = parseWav(await readFile(wavPath));
    if (!isFinalFormat(info)) errors.push(`clip is ${describeWav(info)}, not 48000 Hz mono 16-bit PCM`);
    duration = info.durationSeconds;
    result.durationSeconds = round(duration);
  } catch (error) {
    errors.push(`clip unreadable: ${error instanceof Error ? error.message : String(error)}`);
    return done();
  }
  const words = await readJsonMaybe(join(outDir, row.words));
  if (!isPlainObject(words) || !Array.isArray(words.words)) {
    errors.push('word timings file is missing or damaged');
    return done();
  }
  if (typeof words.durationSeconds === 'number' && Math.abs(words.durationSeconds - duration) > 0.002) {
    errors.push(`word timings say ${words.durationSeconds} s but the clip is ${duration.toFixed(3)} s`);
  }
  const list = words.words as WordTiming[];
  const timing = checkWordTimings(list, duration, typeof words.text === 'string' ? words.text : undefined);
  errors.push(...timing.errors);
  warnings.push(...timing.warnings);
  const spoken = list.filter((w) => w.word !== '');
  const firstSpoken = spoken[0];
  const lastSpoken = spoken.at(-1);
  result.firstWordStart = firstSpoken === undefined ? null : lettersStart(firstSpoken);
  result.lastWordEnd = lastSpoken === undefined ? null : lettersEnd(lastSpoken);

  if (options.ffmpeg !== null && options.speech) {
    const noise = options.noiseDb ?? -50;
    const found = await run(options.ffmpeg, ['-hide_banner', '-nostats', '-nostdin', '-i', wavPath, '-af', `silencedetect=noise=${noise}dB:d=0.08`, '-f', 'null', '-']);
    if (found.code !== 0) warnings.push(`silence check failed: ${tail(found.stderr, 2)}`);
    else {
      const silences = parseSilences(found.stderr);
      const bounds = speechBounds(silences, duration);
      try {
        warnings.push(...pauseMismatches(validateAlignment(words.alignment), silences, duration));
      } catch {
        warnings.push('the character alignment in the word timings file is missing or damaged');
      }
      result.speechStart = round(bounds.start);
      result.speechEnd = round(bounds.end);
      if (result.firstWordStart !== null && Math.abs(bounds.start - result.firstWordStart) > LIMITS.speechEdge) {
        warnings.push(`speech starts at ${bounds.start.toFixed(2)} s but the first word at ${result.firstWordStart.toFixed(2)} s`);
      }
      if (result.lastWordEnd !== null && Math.abs(bounds.end - result.lastWordEnd) > LIMITS.speechEdge) {
        warnings.push(`speech ends at ${bounds.end.toFixed(2)} s but the last word at ${result.lastWordEnd.toFixed(2)} s`);
      }
    }
  }
  if (options.ffmpeg !== null && options.loudness) {
    try {
      const stats = await measureLoudness(options.ffmpeg, wavPath, options.target);
      result.integrated = Number.isFinite(stats.inputI) ? round(stats.inputI, 2) : null;
      result.truePeak = Number.isFinite(stats.inputTP) ? round(stats.inputTP, 2) : null;
      if (result.integrated !== null && Math.abs(result.integrated - options.target.integrated) > LIMITS.loudness) {
        warnings.push(`loudness ${result.integrated} LUFS, target ${options.target.integrated}`);
      }
      if (result.truePeak !== null && result.truePeak > options.target.truePeak + LIMITS.truePeak) {
        warnings.push(`true peak ${result.truePeak} dBTP, limit ${options.target.truePeak}`);
      }
    } catch (error) {
      warnings.push(`loudness check failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return done();
}

/** Checks every clip results.json lists in an output folder. */
export async function checkClips(outDir: string, options: CheckOptions): Promise<ClipCheck[]> {
  const results = await readJsonMaybe(join(outDir, RESULTS_FILE));
  if (!isPlainObject(results) || !Array.isArray(results.clips)) throw new Error(`no readable ${RESULTS_FILE} in ${outDir}`);
  const checks: ClipCheck[] = [];
  for (const row of results.clips as unknown[]) {
    if (!isPlainObject(row)) continue;
    if (row.status === 'not-selected' && row.wav === null) continue;
    checks.push(await checkOne(outDir, row, options));
  }
  return checks;
}
