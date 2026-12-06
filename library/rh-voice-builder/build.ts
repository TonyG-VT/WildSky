/**
 * The build: plan every line, call ElevenLabs only for lines whose request is new,
 * save what it sends, even the loudness with ffmpeg, write word timings, and write the
 * results manifest and batch notes. A dry run stops after the plan and touches nothing.
 */
import { mkdir, readFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { alignmentToWords, spokenText, WORDS_SCHEMA } from './alignment.ts';
import type { TtsClient, TtsRequest } from './eleven.ts';
import type { Layout } from './files.ts';
import { NOTES_FILE, RESULTS_FILE, clipFiles, mapPool, rawFiles, readJsonMaybe, writeFileAtomic, writeJsonAtomic } from './files.ts';
import { postHash, requestFields } from './hash.ts';
import type { LoudnessTarget } from './loudness.ts';
import { evenLoudness } from './loudness.ts';
import type { ResolvedLine } from './manifest.ts';
import { isPlainObject } from './manifest.ts';
import type { BuildPlan, PlannedLine } from './plan.ts';
import { planBuild } from './plan.ts';
import type { RawMeta, ResultRow, Results, WordsFile } from './results.ts';
import { RAW_SCHEMA, RESULTS_SCHEMA, TOOL, baseRow, batchNotes, isRawMeta } from './results.ts';
import { FINAL_FORMAT, isFinalFormat, describeWav, parseWav, wavFromApiAudio } from './wav.ts';

export interface BuildOptions {
  readonly layout: Layout;
  readonly target: LoudnessTarget;
  /** Path to ffmpeg; may be null only for a dry run. */
  readonly ffmpeg: string | null;
  readonly dryRun: boolean;
  /** Call ElevenLabs again even when the same request is already saved (spends credits). */
  readonly force: boolean;
  readonly only: ReadonlySet<string> | null;
  readonly concurrency: number;
  /** Refuse to start if the build would send more characters than this. */
  readonly maxCharacters: number | null;
  /** Makes the API client. Called only when a request has to be sent, so dry runs never need the key. */
  readonly client: () => TtsClient;
  readonly log: (message: string) => void;
  /** Where the lines came from, for the results manifest. */
  readonly source: string;
  /** Called with the plan before anything is sent or written. */
  readonly onPlan?: (plan: BuildPlan) => void;
  readonly now?: () => Date;
}

export interface BuildOutcome {
  readonly plan: BuildPlan;
  /** Null on a dry run. */
  readonly results: Results | null;
  readonly failed: number;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function ttsRequest(line: ResolvedLine): TtsRequest {
  return {
    voiceId: line.voiceId,
    text: line.text,
    model: line.model,
    settings: line.settings,
    outputFormat: line.outputFormat,
    seed: line.seed,
    language: line.language,
    previousText: line.previousText,
    nextText: line.nextText,
    textNormalization: line.textNormalization,
  };
}

async function synthesizeToCache(client: TtsClient, item: PlannedLine, layout: Layout, now: () => Date): Promise<RawMeta> {
  const response = await client.synthesize(ttsRequest(item.line));
  if (response.alignment === null && response.normalizedAlignment === null) {
    throw new Error('ElevenLabs sent no character alignment');
  }
  const wav = wavFromApiAudio(response.audio, item.line.outputFormat);
  const info = parseWav(wav);
  const meta: RawMeta = {
    schema: RAW_SCHEMA,
    hash: item.hash,
    request: requestFields(item.line),
    characters: item.characters,
    synthesizedAt: now().toISOString(),
    requestId: response.requestId,
    characterCost: response.characterCost,
    costHeaders: response.costHeaders,
    rawDurationSeconds: info.durationSeconds,
    alignment: response.alignment,
    normalizedAlignment: response.normalizedAlignment,
  };
  const raw = rawFiles(layout, item.hash);
  await writeFileAtomic(raw.wav, wav);
  await writeJsonAtomic(raw.meta, meta);
  return meta;
}

async function processClip(ffmpeg: string, item: PlannedLine, post: string, options: BuildOptions, now: () => Date): Promise<WordsFile> {
  const raw = rawFiles(options.layout, item.hash);
  const meta = await readJsonMaybe(raw.meta);
  if (!isRawMeta(meta)) throw new Error(`saved response ${raw.meta} is missing or damaged; run with --force --only ${item.line.id}`);
  const files = clipFiles(options.layout, item.line.clip);
  await mkdir(dirname(files.wav), { recursive: true });
  const loudness = await evenLoudness(ffmpeg, raw.wav, files.wav, options.target);
  const info = parseWav(await readFile(files.wav));
  if (!isFinalFormat(info)) throw new Error(`ffmpeg wrote ${describeWav(info)}, not 48 kHz mono 16-bit`);
  const alignmentSource = meta.alignment !== null ? 'alignment' : 'normalized_alignment';
  const alignment = meta.alignment ?? meta.normalizedAlignment;
  if (alignment === null) throw new Error('saved response has no alignment');
  const line = item.line;
  const record: WordsFile = {
    schema: WORDS_SCHEMA,
    id: line.id,
    speaker: line.speaker,
    text: line.text,
    spokenText: spokenText(meta.normalizedAlignment),
    voiceId: line.voiceId,
    model: line.model,
    settings: line.settings,
    seed: line.seed,
    take: line.take,
    number: line.number,
    read: line.read,
    hash: item.hash,
    post,
    wav: basename(files.wav),
    sampleRate: info.sampleRate,
    frames: info.frames,
    durationSeconds: Math.round(info.durationSeconds * 1e6) / 1e6,
    loudness,
    words: alignmentToWords(alignment, { duration: info.durationSeconds }),
    alignmentSource,
    alignment,
    requestId: meta.requestId,
    synthesizedAt: meta.synthesizedAt,
    processedAt: now().toISOString(),
  };
  await writeJsonAtomic(files.words, record);
  return record;
}

function isWordsFile(value: unknown): value is WordsFile {
  return isPlainObject(value) && value.schema === WORDS_SCHEMA && Array.isArray(value.words) && typeof value.durationSeconds === 'number';
}

function clipFields(layout: Layout, line: ResolvedLine, record: WordsFile): Pick<ResultRow, 'wav' | 'words' | 'durationSeconds' | 'wordCount' | 'requestId' | 'loudness'> {
  const files = clipFiles(layout, line.clip);
  return {
    wav: relative(layout.outDir, files.wav),
    words: relative(layout.outDir, files.words),
    durationSeconds: Math.round(record.durationSeconds * 1000) / 1000,
    wordCount: record.words.filter((w) => w.word !== '').length,
    requestId: record.requestId,
    loudness: {
      method: record.loudness.method,
      inputIntegrated: record.loudness.input.integrated,
      outputIntegrated: record.loudness.output.integrated,
      outputTruePeak: record.loudness.output.truePeak,
    },
  };
}

const NO_CLIP = { wav: null, words: null, durationSeconds: null, wordCount: null, requestId: null, loudness: null } as const;
const NO_AUDIO = { audioCredits: null, audioMadeAt: null } as const;

export async function runBuild(lines: readonly ResolvedLine[], options: BuildOptions): Promise<BuildOutcome> {
  const now = options.now ?? (() => new Date());
  const post = postHash(options.target);
  const plan = await planBuild(lines, options.layout, { post, force: options.force, only: options.only });
  options.onPlan?.(plan);
  if (options.dryRun) return { plan, results: null, failed: 0 };

  if (options.maxCharacters !== null && plan.characters > options.maxCharacters) {
    throw new Error(`This build would send ${plan.characters} characters, more than --max-chars ${options.maxCharacters}. Nothing was sent.`);
  }
  const ffmpeg = options.ffmpeg;
  if (ffmpeg === null) throw new Error('ffmpeg is needed to build clips');

  // 1. Send each new request once.
  const toSend = plan.items.filter((item) => item.action === 'synthesize');
  const sent = new Map<string, RawMeta>();
  const sendErrors = new Map<string, string>();
  if (toSend.length > 0) {
    const client = options.client();
    await mapPool(toSend, options.concurrency, async (item) => {
      try {
        const meta = await synthesizeToCache(client, item, options.layout, now);
        sent.set(item.hash, meta);
        const credits = meta.characterCost === null ? '' : `, ${meta.characterCost} credits reported`;
        options.log(`  received ${item.line.id} (${item.characters} characters${credits})`);
      } catch (error) {
        sendErrors.set(item.hash, errorText(error));
        options.log(`  FAILED ${item.line.id}: ${errorText(error)}`);
      }
    });
  }

  // 2. Even the loudness and write word timings for every clip that needs it.
  const toProcess = plan.items.filter((item) => item.action === 'synthesize' || item.action === 'share' || item.action === 'reprocess');
  const made = new Map<string, WordsFile>();
  const processErrors = new Map<string, string>();
  await mapPool(toProcess, options.concurrency, async (item) => {
    const sendError = sendErrors.get(item.hash);
    if (sendError !== undefined) {
      processErrors.set(item.line.id, item.action === 'share' ? `its shared request (${item.sharesWith}) failed: ${sendError}` : sendError);
      return;
    }
    try {
      const record = await processClip(ffmpeg, item, post, options, now);
      made.set(item.line.id, record);
      options.log(`  wrote ${item.line.id} (${record.durationSeconds.toFixed(2)} s, ${record.loudness.method})`);
    } catch (error) {
      processErrors.set(item.line.id, errorText(error));
      options.log(`  FAILED ${item.line.id}: ${errorText(error)}`);
    }
  });

  // 3. One row per line, whether or not it was touched in this run.
  /** What the saved audio a clip uses cost, and when it was made: this run's response, or the saved one. */
  const audioFields = async (item: PlannedLine): Promise<Pick<ResultRow, 'audioCredits' | 'audioMadeAt'>> => {
    const saved = sent.get(item.hash) ?? (await readJsonMaybe(rawFiles(options.layout, item.hash).meta));
    if (!isRawMeta(saved) || saved.hash !== item.hash) return NO_AUDIO;
    return { audioCredits: saved.characterCost, audioMadeAt: saved.synthesizedAt };
  };
  const rows: ResultRow[] = [];
  for (const item of plan.items) {
    const base = baseRow(item.line, item.hash);
    const meta = item.action === 'synthesize' ? sent.get(item.hash) : undefined;
    const runFields = {
      charactersSent: item.action === 'synthesize' ? item.characters : 0,
      creditsReported: meta?.characterCost ?? null,
      sharesWith: item.sharesWith,
    };
    const error = processErrors.get(item.line.id);
    if (error !== undefined) {
      rows.push({ ...base, ...NO_CLIP, ...runFields, ...NO_AUDIO, status: 'failed', error });
      continue;
    }
    const fresh = made.get(item.line.id);
    if (fresh !== undefined) {
      const status = item.action === 'reprocess' ? 'reprocessed' : 'built';
      rows.push({ ...base, ...clipFields(options.layout, item.line, fresh), ...runFields, ...(await audioFields(item)), status, error: null });
      continue;
    }
    const existing = await readJsonMaybe(clipFiles(options.layout, item.line.clip).words);
    const status = item.action === 'not-selected' ? 'not-selected' : 'up-to-date';
    const clip = isWordsFile(existing) && existing.hash === item.hash ? clipFields(options.layout, item.line, existing) : NO_CLIP;
    const audio = clip.wav === null ? NO_AUDIO : await audioFields(item);
    rows.push({ ...base, ...clip, ...runFields, ...audio, status, error: null });
  }

  const reported = rows.map((r) => r.creditsReported).filter((c): c is number => c !== null);
  const audioByRequest = new Map<string, number>();
  for (const r of rows) if (r.audioCredits !== null) audioByRequest.set(r.hash, r.audioCredits);
  const count = (status: ResultRow['status']): number => rows.filter((r) => r.status === status).length;
  const results: Results = {
    schema: RESULTS_SCHEMA,
    tool: TOOL,
    generatedAt: now().toISOString(),
    source: options.source,
    outDir: options.layout.outDir,
    format: FINAL_FORMAT,
    loudness: { ...options.target, method: 'ffmpeg loudnorm, two passes, linear=true (dynamic only where linear would pass the true-peak limit)' },
    totals: {
      lines: rows.length,
      built: count('built'),
      reprocessed: count('reprocessed'),
      upToDate: count('up-to-date'),
      notSelected: count('not-selected'),
      failed: count('failed'),
      requestsSent: toSend.length,
      charactersSent: rows.reduce((sum, r) => sum + r.charactersSent, 0),
      creditsReported: reported.length === 0 ? null : reported.reduce((a, b) => a + b, 0),
      audioCredits: audioByRequest.size === 0 ? null : [...audioByRequest.values()].reduce((a, b) => a + b, 0),
      durationSeconds: Math.round(rows.reduce((sum, r) => sum + (r.durationSeconds ?? 0), 0) * 1000) / 1000,
    },
    clips: rows,
  };
  await writeJsonAtomic(join(options.layout.outDir, RESULTS_FILE), results);
  await writeFileAtomic(join(options.layout.outDir, NOTES_FILE), batchNotes(results));
  return { plan, results, failed: results.totals.failed };
}
