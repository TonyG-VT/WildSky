/**
 * What a build writes about its clips: each clip's word-timings file, the results manifest
 * for the whole batch, and the plain-text batch notes.
 */
import type { CharAlignment, WordTiming } from './alignment.ts';
import { WORDS_SCHEMA } from './alignment.ts';
import type { LoudnessMethod, LoudnessReport, LoudnessTarget } from './loudness.ts';
import type { ResolvedLine, VoiceSettings } from './manifest.ts';
import { isPlainObject } from './manifest.ts';

export const RESULTS_SCHEMA = 'voice-builder/results/1';
export const RAW_SCHEMA = 'voice-builder/raw/1';
export const TOOL = 'voice-builder 0.1.0';

/** Saved next to the audio ElevenLabs sent, in the cache. */
export interface RawMeta {
  readonly schema: typeof RAW_SCHEMA;
  readonly hash: string;
  readonly request: Record<string, unknown>;
  readonly characters: number;
  readonly synthesizedAt: string;
  readonly requestId: string | null;
  readonly characterCost: number | null;
  readonly costHeaders: Readonly<Record<string, string>>;
  readonly rawDurationSeconds: number;
  readonly alignment: CharAlignment | null;
  readonly normalizedAlignment: CharAlignment | null;
}

export function isRawMeta(value: unknown): value is RawMeta {
  return (
    isPlainObject(value) &&
    value.schema === RAW_SCHEMA &&
    typeof value.hash === 'string' &&
    (isPlainObject(value.alignment) || isPlainObject(value.normalizedAlignment))
  );
}

/** <clip>.words.json */
export interface WordsFile {
  readonly schema: typeof WORDS_SCHEMA;
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
  /** What the voice read, from ElevenLabs' normalized alignment ("7" spoken as "seven"), if it sent one. */
  readonly spokenText: string | null;
  readonly voiceId: string;
  readonly model: string;
  readonly settings: VoiceSettings | null;
  readonly seed: number | null;
  readonly take: number;
  readonly number: number | null;
  readonly read: string | null;
  readonly hash: string;
  readonly post: string;
  /** The clip's file name, in the same folder as this file. */
  readonly wav: string;
  readonly sampleRate: number;
  readonly frames: number;
  readonly durationSeconds: number;
  readonly loudness: LoudnessReport;
  readonly words: readonly WordTiming[];
  /** Which alignment the words came from: the text as written, or ElevenLabs' normalized text. */
  readonly alignmentSource: 'alignment' | 'normalized_alignment';
  readonly alignment: CharAlignment;
  readonly requestId: string | null;
  readonly synthesizedAt: string;
  readonly processedAt: string;
}

export type ClipStatus = 'built' | 'reprocessed' | 'up-to-date' | 'not-selected' | 'failed';

export interface ResultRow {
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
  readonly voiceId: string;
  readonly model: string;
  readonly settings: VoiceSettings | null;
  readonly seed: number | null;
  readonly take: number;
  readonly number: number | null;
  readonly read: string | null;
  readonly hash: string;
  readonly status: ClipStatus;
  /** Paths relative to the output folder; null when the clip doesn't exist. */
  readonly wav: string | null;
  readonly words: string | null;
  readonly durationSeconds: number | null;
  readonly wordCount: number | null;
  /** Characters sent to ElevenLabs for this line in this run. */
  readonly charactersSent: number;
  /** Credits ElevenLabs reported for this line's request in this run (character-cost header), if it reported any. */
  readonly creditsReported: number | null;
  /**
   * Credits ElevenLabs reported when it made the saved audio this clip uses, in this run or an
   * earlier one; null if it reported none, or the clip or its saved audio is missing.
   */
  readonly audioCredits: number | null;
  /** When ElevenLabs made that saved audio. */
  readonly audioMadeAt: string | null;
  readonly sharesWith: string | null;
  readonly requestId: string | null;
  readonly loudness: {
    readonly method: LoudnessMethod;
    readonly inputIntegrated: number | null;
    readonly outputIntegrated: number | null;
    readonly outputTruePeak: number | null;
  } | null;
  readonly error: string | null;
}

export interface Results {
  readonly schema: typeof RESULTS_SCHEMA;
  readonly tool: string;
  readonly generatedAt: string;
  readonly source: string;
  readonly outDir: string;
  readonly format: { readonly container: 'wav'; readonly sampleRate: number; readonly channels: number; readonly bitsPerSample: number };
  readonly loudness: LoudnessTarget & { readonly method: string };
  readonly totals: {
    readonly lines: number;
    readonly built: number;
    readonly reprocessed: number;
    readonly upToDate: number;
    readonly notSelected: number;
    readonly failed: number;
    readonly requestsSent: number;
    readonly charactersSent: number;
    /** Sum of the credits ElevenLabs reported in this run; null if no response reported any. */
    readonly creditsReported: number | null;
    /**
     * Sum of the credits reported for all the saved audio these clips use, over every run, each
     * request counted once (lines that share a request share its cost); null if none reported any.
     */
    readonly audioCredits: number | null;
    readonly durationSeconds: number;
  };
  readonly clips: readonly ResultRow[];
}

export function baseRow(line: ResolvedLine, hash: string): Pick<
  ResultRow,
  'id' | 'speaker' | 'text' | 'voiceId' | 'model' | 'settings' | 'seed' | 'take' | 'number' | 'read' | 'hash'
> {
  return {
    id: line.id,
    speaker: line.speaker,
    text: line.text,
    voiceId: line.voiceId,
    model: line.model,
    settings: line.settings,
    seed: line.seed,
    take: line.take,
    number: line.number,
    read: line.read,
    hash,
  };
}

function cell(value: unknown): string {
  if (value === null || value === undefined) return '-';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value).replace(/\s+/g, ' ');
}

/** The plain-text notes kept next to each batch: enough to remake or change any clip. */
export function batchNotes(results: Results): string {
  const t = results.totals;
  const credits = t.creditsReported === null ? 'none reported' : String(t.creditsReported);
  const audio = t.audioCredits === null ? 'none reported' : String(t.audioCredits);
  const lines = [
    `Voice batch, written ${results.generatedAt} by ${results.tool}`,
    `Source: ${results.source}`,
    `Clips: WAV, ${results.format.sampleRate} Hz, ${results.format.channels} channel, ${results.format.bitsPerSample}-bit`,
    `Loudness: ${results.loudness.integrated} LUFS integrated, ${results.loudness.truePeak} dBTP true peak, ` +
      `${results.loudness.range} LU range (${results.loudness.method})`,
    `Lines: ${t.lines} (${t.built} built, ${t.reprocessed} re-processed, ${t.upToDate} up to date, ` +
      `${t.notSelected} not selected, ${t.failed} failed)`,
    `This run: ${t.requestsSent} requests, ${t.charactersSent} characters sent, credits reported: ${credits}`,
    `All the saved audio these clips use, over every run: credits reported: ${audio}`,
    '',
    'id | speaker | voiceId | model | settings | seed | take | status | seconds | text',
  ];
  for (const row of results.clips) {
    lines.push(
      [row.id, row.speaker, row.voiceId, row.model, row.settings, row.seed, row.take, row.status, row.durationSeconds, row.text]
        .map(cell)
        .join(' | '),
    );
  }
  return `${lines.join('\n')}\n`;
}
