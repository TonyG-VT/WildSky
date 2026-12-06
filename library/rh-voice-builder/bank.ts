/**
 * The number-clip bank: one clip per number (0 to 120 unless told otherwise), so a number
 * the voice says always matches the numeral on screen. The text sent is the number spelled
 * out ("one hundred one"), never a numeral, so ElevenLabs never guesses how to read it.
 *
 * A bank can hold several reads of every number (for example a counting read and an asking
 * read); each read has its own name and text template. What the reads are, and how each is
 * directed, is the game's call: the builder only fills the templates in.
 *
 * Template placeholders: {Words} "Twenty-one", {words} "twenty-one", {n} "21".
 */
import { capitalize, numberToWords } from './numberWords.ts';
import type { OutputFormat, TextNormalization, VoiceSettings } from './manifest.ts';
import { isPlainObject } from './manifest.ts';

export interface BankRead {
  readonly id: string;
  readonly template: string;
  readonly settings?: VoiceSettings;
  readonly seed?: number;
}

export interface BankConfig {
  readonly speaker: string;
  readonly voiceId: string;
  readonly model: string;
  readonly settings?: VoiceSettings;
  readonly outputFormat?: OutputFormat;
  readonly seed?: number;
  readonly language?: string;
  readonly textNormalization?: TextNormalization;
  readonly from: number;
  readonly to: number;
  /** Say "and" after hundreds ("one hundred and one"). Off: "one hundred one". */
  readonly and?: boolean;
  readonly reads: readonly BankRead[];
}

export const BANK_DEFAULTS = { from: 0, to: 120, read: 'plain', template: '{Words}.', speaker: 'numbers' } as const;

const PLACEHOLDER = /\{([^{}]*)\}/g;
const KNOWN = new Set(['n', 'words', 'Words']);

export function templateProblems(template: string): string[] {
  const problems: string[] = [];
  let found = 0;
  for (const match of template.matchAll(PLACEHOLDER)) {
    const name = match[1] ?? '';
    if (KNOWN.has(name)) found++;
    else problems.push(`template has an unknown placeholder {${name}} (use {Words}, {words} or {n})`);
  }
  if (found === 0) problems.push('template must contain {Words}, {words} or {n}, or every clip would say the same thing');
  return problems;
}

export function renderTemplate(template: string, n: number, and = false): string {
  const words = numberToWords(n, { and });
  return template.replace(PLACEHOLDER, (whole, name: string) => {
    if (name === 'n') return String(n);
    if (name === 'words') return words;
    if (name === 'Words') return capitalize(words);
    return whole;
  });
}

export function bankLineId(read: string, n: number): string {
  return `num.${read}.${n}`;
}

export function bankClipPath(read: string, n: number): string {
  return `numbers/${read}/${n}`;
}

/** Problems with a bank config's own fields; voices, models and settings are checked by parseManifest. */
export function bankProblems(config: BankConfig): string[] {
  const problems: string[] = [];
  const whole = (v: number): boolean => Number.isSafeInteger(v) && v >= 0 && v < 1_000_000_000;
  if (!whole(config.from)) problems.push('from must be a whole number from 0 to 999,999,999');
  if (!whole(config.to)) problems.push('to must be a whole number from 0 to 999,999,999');
  if (whole(config.from) && whole(config.to) && config.from > config.to) problems.push('from must not be more than to');
  if (config.reads.length === 0) problems.push('a bank needs at least one read');
  const seen = new Set<string>();
  for (const read of config.reads) {
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(read.id)) problems.push(`read name "${read.id}" must be letters, digits, - or _`);
    if (seen.has(read.id)) problems.push(`read "${read.id}" is listed twice`);
    seen.add(read.id);
    for (const p of templateProblems(read.template)) problems.push(`read "${read.id}": ${p}`);
  }
  return problems;
}

/** The bank as an ordinary manifest (the same format `voice build` reads). */
export function bankManifest(config: BankConfig): Record<string, unknown> {
  const problems = bankProblems(config);
  if (problems.length > 0) throw new Error(`The number bank has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  const defaults: Record<string, unknown> = { speaker: config.speaker, voiceId: config.voiceId, model: config.model };
  if (config.settings !== undefined) defaults.settings = config.settings;
  if (config.outputFormat !== undefined) defaults.outputFormat = config.outputFormat;
  if (config.seed !== undefined) defaults.seed = config.seed;
  if (config.language !== undefined) defaults.language = config.language;
  if (config.textNormalization !== undefined) defaults.textNormalization = config.textNormalization;
  const lines: Record<string, unknown>[] = [];
  for (const read of config.reads) {
    for (let n = config.from; n <= config.to; n++) {
      const line: Record<string, unknown> = {
        id: bankLineId(read.id, n),
        clip: bankClipPath(read.id, n),
        text: renderTemplate(read.template, n, config.and === true),
        number: n,
        read: read.id,
      };
      if (read.settings !== undefined) line.settings = read.settings;
      if (read.seed !== undefined) line.seed = read.seed;
      lines.push(line);
    }
  }
  return { version: 1, defaults, lines };
}

function optionalWhole(value: unknown, name: string, problems: string[]): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'number' && Number.isSafeInteger(value)) return value;
  problems.push(`${name} must be a whole number`);
  return undefined;
}

/**
 * Reads a bank config file:
 * {speaker?, voiceId, model, settings?, outputFormat?, seed?, language?, textNormalization?,
 *  from?, to?, and?, reads?: [{id, template, settings?, seed?}]}
 * Voice ids, models and settings are checked later, when the bank's manifest is parsed.
 */
export function parseBankConfig(input: unknown): BankConfig {
  const problems: string[] = [];
  if (!isPlainObject(input)) throw new Error('A bank config must be a JSON object');
  const known = new Set(['speaker', 'voiceId', 'model', 'settings', 'outputFormat', 'seed', 'language', 'textNormalization', 'from', 'to', 'and', 'reads', 'note']);
  for (const key of Object.keys(input)) if (!known.has(key)) problems.push(`unknown field "${key}"`);
  const str = (key: string): string | undefined => {
    const value = input[key];
    if (value === undefined) return undefined;
    if (typeof value === 'string' && value !== '') return value;
    problems.push(`${key} must be a non-empty string`);
    return undefined;
  };
  const speaker = str('speaker') ?? BANK_DEFAULTS.speaker;
  const voiceId = str('voiceId');
  const model = str('model');
  if (voiceId === undefined) problems.push('voiceId is missing');
  if (model === undefined) problems.push('model is missing');
  const from = optionalWhole(input.from, 'from', problems) ?? BANK_DEFAULTS.from;
  const to = optionalWhole(input.to, 'to', problems) ?? BANK_DEFAULTS.to;
  if (input.and !== undefined && typeof input.and !== 'boolean') problems.push('and must be true or false');
  let reads: BankRead[] = [{ id: BANK_DEFAULTS.read, template: BANK_DEFAULTS.template }];
  if (input.reads !== undefined) {
    if (!Array.isArray(input.reads)) problems.push('reads must be an array');
    else {
      reads = [];
      input.reads.forEach((raw: unknown, i: number) => {
        if (!isPlainObject(raw) || typeof raw.id !== 'string' || typeof raw.template !== 'string') {
          problems.push(`reads[${i}] must be an object with an id and a template`);
          return;
        }
        const read: { id: string; template: string; settings?: VoiceSettings; seed?: number } = { id: raw.id, template: raw.template };
        if (raw.settings !== undefined) read.settings = raw.settings as VoiceSettings;
        if (raw.seed !== undefined) read.seed = raw.seed as number;
        reads.push(read);
      });
    }
  }
  if (problems.length > 0 || voiceId === undefined || model === undefined) {
    throw new Error(`The bank config has problems:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
  const config: {
    -readonly [K in keyof BankConfig]: BankConfig[K];
  } = { speaker, voiceId, model, from, to, reads };
  if (input.settings !== undefined) config.settings = input.settings as VoiceSettings;
  if (input.outputFormat !== undefined) config.outputFormat = input.outputFormat as OutputFormat;
  if (input.seed !== undefined) config.seed = input.seed as number;
  if (input.language !== undefined) config.language = input.language as string;
  if (input.textNormalization !== undefined) config.textNormalization = input.textNormalization as TextNormalization;
  if (input.and === true) config.and = true;
  return config;
}
