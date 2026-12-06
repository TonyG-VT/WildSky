/**
 * The voice manifest: the lines to record. Reads JSON, checks every field, merges
 * `defaults` and the `speakers` entries into each line (line beats speaker beats defaults),
 * and reports every problem at once.
 */

export type OutputFormat = 'pcm_48000' | 'wav_48000';
export const OUTPUT_FORMATS: readonly OutputFormat[] = ['pcm_48000', 'wav_48000'];
export const DEFAULT_OUTPUT_FORMAT: OutputFormat = 'pcm_48000';

export type TextNormalization = 'auto' | 'on' | 'off';
const TEXT_NORMALIZATIONS: readonly TextNormalization[] = ['auto', 'on', 'off'];

/** ElevenLabs voice_settings, passed through as given (snake_case names, such as similarity_boost). */
export type VoiceSettings = Readonly<Record<string, number | boolean>>;

/** One line with every field settled. */
export interface ResolvedLine {
  readonly id: string;
  readonly speaker: string;
  readonly text: string;
  readonly voiceId: string;
  readonly model: string;
  readonly settings: VoiceSettings | null;
  readonly outputFormat: OutputFormat;
  readonly seed: number | null;
  /** Bump to record a new take of the same text and settings. */
  readonly take: number;
  readonly language: string | null;
  readonly previousText: string | null;
  readonly nextText: string | null;
  readonly textNormalization: TextNormalization | null;
  /** Where the clip goes under clips/, without the extension. The id unless the line sets `clip`. */
  readonly clip: string;
  /** Set on number-bank lines. */
  readonly number: number | null;
  readonly read: string | null;
}

export interface ParsedManifest {
  readonly lines: readonly ResolvedLine[];
  readonly warnings: readonly string[];
}

export class ManifestError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    const s = problems.length === 1 ? '' : 's';
    super(`The manifest has ${problems.length} problem${s}:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ManifestError';
    this.problems = problems;
  }
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;
const VOICE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MODEL_RE = /^[A-Za-z0-9_.-]{1,64}$/;
const LANGUAGE_RE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const MAX_SEED = 4294967295;
const MAX_CLIP_LENGTH = 200;

interface Shared {
  voiceId?: string;
  model?: string;
  settings?: VoiceSettings;
  outputFormat?: OutputFormat;
  seed?: number;
  language?: string;
  previousText?: string;
  nextText?: string;
  textNormalization?: TextNormalization;
}
type SharedKey = keyof Shared;
const SHARED_KEYS: readonly SharedKey[] = [
  'voiceId',
  'model',
  'settings',
  'outputFormat',
  'seed',
  'language',
  'previousText',
  'nextText',
  'textNormalization',
];

const TOP_KEYS = new Set(['version', 'defaults', 'speakers', 'lines', 'note']);
const DEFAULT_KEYS = new Set<string>([...SHARED_KEYS, 'speaker', 'note']);
const SPEAKER_KEYS = new Set<string>([...SHARED_KEYS, 'note']);
const LINE_KEYS = new Set<string>([...SHARED_KEYS, 'id', 'speaker', 'text', 'clip', 'take', 'number', 'read', 'note']);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

/** A clip path is one or more name segments joined by "/", with no "..", no leading "/" and no backslashes. */
export function isSafeClipPath(value: string): boolean {
  if (value.length === 0 || value.length > MAX_CLIP_LENGTH) return false;
  return value.split('/').every((segment) => ID_RE.test(segment));
}

function warnUnknownKeys(obj: Record<string, unknown>, known: Set<string>, where: string, warnings: string[]): void {
  for (const key of Object.keys(obj)) {
    if (!known.has(key)) warnings.push(`${where}: unknown field "${key}" is ignored`);
  }
}

function readSettings(value: unknown): VoiceSettings | string {
  if (!isPlainObject(value)) return 'settings must be an object such as {"stability": 0.5}';
  const out: Record<string, number | boolean> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === 'boolean' || (typeof item === 'number' && Number.isFinite(item))) out[key] = item;
    else return `settings.${key} must be a number or true/false`;
  }
  return out;
}

/** Reads the shared fields; keys present but invalid go in `invalid`, so they aren't also reported as missing. */
function readShared(obj: Record<string, unknown>, where: string, problems: string[], invalid: Set<SharedKey> = new Set()): Shared {
  const out: Shared = {};
  if (obj.voiceId !== undefined) {
    if (typeof obj.voiceId === 'string' && VOICE_ID_RE.test(obj.voiceId)) out.voiceId = obj.voiceId;
    else {
      problems.push(`${where}: voiceId must be an ElevenLabs voice id (letters, digits, - or _)`);
      invalid.add('voiceId');
    }
  }
  if (obj.model !== undefined) {
    if (typeof obj.model === 'string' && MODEL_RE.test(obj.model)) out.model = obj.model;
    else {
      problems.push(`${where}: model must be an ElevenLabs model id, such as eleven_v4`);
      invalid.add('model');
    }
  }
  if (obj.settings !== undefined) {
    const settings = readSettings(obj.settings);
    if (typeof settings === 'string') problems.push(`${where}: ${settings}`);
    else out.settings = settings;
  }
  if (obj.outputFormat !== undefined) {
    const format = OUTPUT_FORMATS.find((f) => f === obj.outputFormat);
    if (format) out.outputFormat = format;
    else problems.push(`${where}: outputFormat must be one of ${OUTPUT_FORMATS.join(', ')} (clips are saved as 48 kHz WAV)`);
  }
  if (obj.seed !== undefined) {
    if (isWholeNumber(obj.seed) && obj.seed >= 0 && obj.seed <= MAX_SEED) out.seed = obj.seed;
    else problems.push(`${where}: seed must be a whole number from 0 to ${MAX_SEED}`);
  }
  if (obj.language !== undefined) {
    if (typeof obj.language === 'string' && LANGUAGE_RE.test(obj.language)) out.language = obj.language;
    else problems.push(`${where}: language must be a language code such as "en"`);
  }
  for (const key of ['previousText', 'nextText'] as const) {
    const value = obj[key];
    if (value === undefined) continue;
    if (typeof value === 'string') out[key] = value;
    else problems.push(`${where}: ${key} must be a string`);
  }
  if (obj.textNormalization !== undefined) {
    const mode = TEXT_NORMALIZATIONS.find((m) => m === obj.textNormalization);
    if (mode) out.textNormalization = mode;
    else problems.push(`${where}: textNormalization must be one of ${TEXT_NORMALIZATIONS.join(', ')}`);
  }
  return out;
}

function readSpeakerName(value: unknown, where: string, problems: string[]): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string' && value.trim() !== '') return value.trim();
  problems.push(`${where}: speaker must be a non-empty string`);
  return undefined;
}

/**
 * Parses a manifest: either an array of lines, or {version?, defaults?, speakers?, lines}.
 * Throws ManifestError listing every problem; unknown fields only warn.
 */
export function parseManifest(input: unknown): ParsedManifest {
  const problems: string[] = [];
  const warnings: string[] = [];
  let rawLines: unknown;
  let defaults: Shared = {};
  let defaultSpeaker: string | undefined;
  const speakers = new Map<string, Shared>();
  /** Fields given somewhere above the lines but invalid there (already reported once). */
  const invalidAbove = new Set<SharedKey>();

  if (Array.isArray(input)) {
    rawLines = input;
  } else if (isPlainObject(input)) {
    warnUnknownKeys(input, TOP_KEYS, 'manifest', warnings);
    if (input.version !== undefined && input.version !== 1) problems.push('version must be 1 (or left out)');
    if (input.defaults !== undefined) {
      if (!isPlainObject(input.defaults)) problems.push('defaults must be an object');
      else {
        warnUnknownKeys(input.defaults, DEFAULT_KEYS, 'defaults', warnings);
        defaults = readShared(input.defaults, 'defaults', problems, invalidAbove);
        defaultSpeaker = readSpeakerName(input.defaults.speaker, 'defaults', problems);
      }
    }
    if (input.speakers !== undefined) {
      if (!isPlainObject(input.speakers)) problems.push('speakers must be an object keyed by speaker name');
      else {
        for (const [name, entry] of Object.entries(input.speakers)) {
          const where = `speakers.${name}`;
          if (name.trim() === '') problems.push('speakers: a speaker name is empty');
          else if (!isPlainObject(entry)) problems.push(`${where} must be an object`);
          else {
            warnUnknownKeys(entry, SPEAKER_KEYS, where, warnings);
            speakers.set(name, readShared(entry, where, problems, invalidAbove));
          }
        }
      }
    }
    rawLines = input.lines;
  } else {
    throw new ManifestError(['the manifest must be a JSON array of lines, or an object with a "lines" array']);
  }

  if (!Array.isArray(rawLines)) throw new ManifestError([...problems, '"lines" must be an array']);
  if (rawLines.length === 0) problems.push('"lines" is empty');

  const lines: ResolvedLine[] = [];
  const idIndex = new Map<string, number>();
  const clipOwner = new Map<string, string>();

  rawLines.forEach((raw, index) => {
    const at = `lines[${index}]`;
    if (!isPlainObject(raw)) {
      problems.push(`${at} must be an object`);
      return;
    }
    const where = typeof raw.id === 'string' && raw.id !== '' ? `${at} ("${raw.id}")` : at;
    const before = problems.length;
    warnUnknownKeys(raw, LINE_KEYS, where, warnings);

    let id = '';
    if (typeof raw.id !== 'string' || !ID_RE.test(raw.id)) {
      problems.push(`${where}: id must be 1-128 letters, digits, dots, dashes or underscores, starting with a letter or digit`);
    } else {
      id = raw.id;
      const earlier = idIndex.get(id);
      if (earlier !== undefined) problems.push(`${where}: id "${id}" is already used by lines[${earlier}]`);
      else idIndex.set(id, index);
    }

    let text = '';
    if (typeof raw.text !== 'string' || raw.text.trim() === '') problems.push(`${where}: text must be a non-empty string`);
    else text = raw.text.trim();

    const invalid = new Set<SharedKey>(invalidAbove);
    const own = readShared(raw, where, problems, invalid);
    const speaker = readSpeakerName(raw.speaker, where, problems) ?? defaultSpeaker;
    if (speaker === undefined) problems.push(`${where}: speaker is missing (set it on the line or in defaults)`);
    const entry = speaker === undefined ? undefined : speakers.get(speaker);
    if (speaker !== undefined && speakers.size > 0 && entry === undefined) {
      warnings.push(`${where}: speaker "${speaker}" has no entry in speakers`);
    }
    const pick = <K extends SharedKey>(key: K): Shared[K] => own[key] ?? entry?.[key] ?? defaults[key];

    const voiceId = pick('voiceId');
    if (voiceId === undefined && !invalid.has('voiceId')) {
      problems.push(`${where}: voiceId is missing (set it on the line, its speaker or defaults)`);
    }
    const model = pick('model');
    if (model === undefined && !invalid.has('model')) {
      problems.push(`${where}: model is missing (set it on the line, its speaker or defaults)`);
    }

    let take = 1;
    if (raw.take !== undefined) {
      if (isWholeNumber(raw.take) && raw.take >= 1) take = raw.take;
      else problems.push(`${where}: take must be a whole number, 1 or more`);
    }

    let clip = id;
    if (raw.clip !== undefined) {
      if (typeof raw.clip === 'string' && isSafeClipPath(raw.clip)) clip = raw.clip;
      else problems.push(`${where}: clip must be a relative path of names joined by "/" (letters, digits, . - _), with no ".."`);
    }

    let number: number | null = null;
    if (raw.number !== undefined) {
      if (isWholeNumber(raw.number) && raw.number >= 0) number = raw.number;
      else problems.push(`${where}: number must be a whole number, 0 or more`);
    }
    let read: string | null = null;
    if (raw.read !== undefined) {
      if (typeof raw.read === 'string' && ID_RE.test(raw.read)) read = raw.read;
      else problems.push(`${where}: read must be a short name (letters, digits, . - _)`);
    }

    if (problems.length > before || voiceId === undefined || model === undefined || speaker === undefined) return;

    const clipKey = clip.toLowerCase();
    const owner = clipOwner.get(clipKey);
    if (owner !== undefined) {
      problems.push(`${where}: clip "${clip}" is also used by "${owner}" (compared ignoring case, as macOS does)`);
      return;
    }
    clipOwner.set(clipKey, id);

    lines.push({
      id,
      speaker,
      text,
      voiceId,
      model,
      settings: pick('settings') ?? null,
      outputFormat: pick('outputFormat') ?? DEFAULT_OUTPUT_FORMAT,
      seed: pick('seed') ?? null,
      take,
      language: pick('language') ?? null,
      previousText: pick('previousText') ?? null,
      nextText: pick('nextText') ?? null,
      textNormalization: pick('textNormalization') ?? null,
      clip,
      number,
      read,
    });
  });

  if (problems.length > 0) throw new ManifestError(problems);
  return { lines, warnings };
}

/** Characters ElevenLabs bills for a line: the text's length in Unicode code points. */
export function billableCharacters(text: string): number {
  return Array.from(text).length;
}
