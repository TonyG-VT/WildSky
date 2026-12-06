/**
 * Even loudness across clips: ffmpeg's loudnorm filter (EBU R128), in two passes.
 * Pass 1 measures each clip; pass 2 applies those measurements with linear=true, so a clip
 * gets one fixed gain whenever that reaches the target without passing the true-peak limit,
 * and loudnorm's dynamic mode only when it can't. The report says which one each clip got.
 */
import { rename, rm } from 'node:fs/promises';
import { run, tail } from './ffmpeg.ts';
import { SAMPLE_RATE } from './wav.ts';

export interface LoudnessTarget {
  /** Integrated loudness, LUFS. */
  readonly integrated: number;
  /** Maximum true peak, dBTP. */
  readonly truePeak: number;
  /** Loudness range, LU (used only if loudnorm falls back to dynamic mode). */
  readonly range: number;
}

/**
 * -23 LUFS integrated (EBU R128), -1.5 dBTP true peak, 11 LU range. ElevenLabs speech measured
 * 16-20 dB from its true peak to its loudness, so -23 is a target nearly every clip reaches with
 * one fixed gain under the -1.5 dBTP limit: clips come out even and their dynamics untouched.
 * The game's mixer sets the playback level. README.md has the measurements.
 */
export const DEFAULT_TARGET: LoudnessTarget = { integrated: -23, truePeak: -1.5, range: 11 };

/** Below this a clip counts as silent and is not normalized (EBU R128's absolute gate). */
export const SILENCE_LUFS = -70;

export function targetProblems(target: LoudnessTarget): string[] {
  const problems: string[] = [];
  if (!(target.integrated >= -70 && target.integrated <= -5)) problems.push('integrated loudness must be from -70 to -5 LUFS');
  if (!(target.truePeak >= -9 && target.truePeak <= 0)) problems.push('true peak must be from -9 to 0 dBTP');
  if (!(target.range >= 1 && target.range <= 50)) problems.push('loudness range must be from 1 to 50 LU');
  return problems;
}

export interface LoudnormStats {
  readonly inputI: number;
  readonly inputTP: number;
  readonly inputLRA: number;
  readonly inputThresh: number;
  readonly outputI: number;
  readonly outputTP: number;
  readonly outputLRA: number;
  readonly outputThresh: number;
  readonly normalizationType: string;
  readonly targetOffset: number;
}

function loudnormNumber(value: unknown, name: string): number {
  if (typeof value === 'number') return value;
  if (typeof value !== 'string') throw new Error(`loudnorm output has no ${name}`);
  const text = value.trim().toLowerCase();
  if (text === '-inf') return Number.NEGATIVE_INFINITY;
  if (text === 'inf' || text === '+inf') return Number.POSITIVE_INFINITY;
  const n = Number(text);
  if (Number.isNaN(n)) throw new Error(`loudnorm output has a bad ${name}: ${value}`);
  return n;
}

/** Reads the JSON block loudnorm prints at the end of ffmpeg's error output. */
export function parseLoudnormOutput(stderr: string): LoudnormStats {
  const blocks = stderr.match(/\{[^{}]*"input_i"[^{}]*\}/g);
  const last = blocks?.at(-1);
  if (last === undefined) throw new Error(`ffmpeg printed no loudnorm measurements:\n${tail(stderr)}`);
  const data = JSON.parse(last) as Record<string, unknown>;
  return {
    inputI: loudnormNumber(data.input_i, 'input_i'),
    inputTP: loudnormNumber(data.input_tp, 'input_tp'),
    inputLRA: loudnormNumber(data.input_lra, 'input_lra'),
    inputThresh: loudnormNumber(data.input_thresh, 'input_thresh'),
    outputI: loudnormNumber(data.output_i, 'output_i'),
    outputTP: loudnormNumber(data.output_tp, 'output_tp'),
    outputLRA: loudnormNumber(data.output_lra, 'output_lra'),
    outputThresh: loudnormNumber(data.output_thresh, 'output_thresh'),
    normalizationType: typeof data.normalization_type === 'string' ? data.normalization_type : 'unknown',
    targetOffset: loudnormNumber(data.target_offset, 'target_offset'),
  };
}

function fixed(value: number, min: number, max: number): string {
  const clamped = Math.min(max, Math.max(min, Number.isFinite(value) ? value : value > 0 ? max : min));
  return clamped.toFixed(2);
}

function targetPart(target: LoudnessTarget): string {
  return `I=${target.integrated}:TP=${target.truePeak}:LRA=${target.range}`;
}

export function measureFilter(target: LoudnessTarget): string {
  return `loudnorm=${targetPart(target)}:print_format=json`;
}

export function applyFilter(target: LoudnessTarget, measured: LoudnormStats): string {
  return [
    `loudnorm=${targetPart(target)}`,
    `measured_I=${fixed(measured.inputI, -99, 0)}`,
    `measured_TP=${fixed(measured.inputTP, -99, 99)}`,
    `measured_LRA=${fixed(measured.inputLRA, 0, 99)}`,
    `measured_thresh=${fixed(measured.inputThresh, -99, 0)}`,
    `offset=${fixed(measured.targetOffset, -99, 99)}`,
    'linear=true',
    'print_format=json',
  ].join(':');
}

/** 48 kHz mono 16-bit WAV with no metadata, so the same input always gives the same bytes. */
const OUTPUT_ARGS = [
  '-ar', String(SAMPLE_RATE), '-ac', '1', '-c:a', 'pcm_s16le',
  '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-f', 'wav',
];

export async function measureLoudness(ffmpeg: string, file: string, target: LoudnessTarget = DEFAULT_TARGET): Promise<LoudnormStats> {
  const result = await run(ffmpeg, ['-hide_banner', '-nostats', '-nostdin', '-i', file, '-af', measureFilter(target), '-f', 'null', '-']);
  if (result.code !== 0) throw new Error(`ffmpeg could not measure ${file}:\n${tail(result.stderr)}`);
  return parseLoudnormOutput(result.stderr);
}

export type LoudnessMethod = 'linear' | 'dynamic' | 'none (silent)';

export interface LoudnessReport {
  readonly method: LoudnessMethod;
  readonly target: LoudnessTarget;
  readonly input: { readonly integrated: number | null; readonly truePeak: number | null; readonly range: number | null };
  readonly output: { readonly integrated: number | null; readonly truePeak: number | null };
}

function finiteOrNull(value: number): number | null {
  return Number.isFinite(value) ? Math.round(value * 100) / 100 : null;
}

/** Measures `input`, then writes `output` at the target loudness as 48 kHz mono 16-bit WAV. */
export async function evenLoudness(ffmpeg: string, input: string, output: string, target: LoudnessTarget): Promise<LoudnessReport> {
  const measured = await measureLoudness(ffmpeg, input, target);
  const silent = !Number.isFinite(measured.inputI) || measured.inputI <= SILENCE_LUFS;
  const temp = `${output}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  const args = ['-hide_banner', '-nostats', '-nostdin', '-y', '-i', input];
  if (!silent) args.push('-af', applyFilter(target, measured));
  args.push(...OUTPUT_ARGS, temp);
  const result = await run(ffmpeg, args);
  if (result.code !== 0) {
    await rm(temp, { force: true });
    throw new Error(`ffmpeg could not even the loudness of ${input}:\n${tail(result.stderr)}`);
  }
  await rename(temp, output);
  const input_ = { integrated: finiteOrNull(measured.inputI), truePeak: finiteOrNull(measured.inputTP), range: finiteOrNull(measured.inputLRA) };
  if (silent) return { method: 'none (silent)', target, input: input_, output: { integrated: null, truePeak: null } };
  const applied = parseLoudnormOutput(result.stderr);
  return {
    method: applied.normalizationType === 'linear' ? 'linear' : 'dynamic',
    target,
    input: input_,
    output: { integrated: finiteOrNull(applied.outputI), truePeak: finiteOrNull(applied.outputTP) },
  };
}
