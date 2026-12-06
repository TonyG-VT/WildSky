/**
 * Content hashes. A clip is rebuilt only when its hash changes:
 * - the request hash covers everything that changes what ElevenLabs is asked for
 *   (text, voice, model, settings, seed, take, format and the other request fields);
 * - the post hash covers what this builder does afterwards (loudness target, file format,
 *   how word timings are built), so a new loudness target re-processes saved audio
 *   without calling the API again.
 * Neither covers the line's id, speaker or clip path: two lines with the same request share one call.
 */
import { createHash } from 'node:crypto';
import type { ResolvedLine } from './manifest.ts';
import type { LoudnessTarget } from './loudness.ts';
import { WORDS_SCHEMA } from './alignment.ts';
import { FINAL_FORMAT } from './wav.ts';

export const REQUEST_SCHEMA = 'voice-builder/tts-with-timestamps/1';
export const POST_SCHEMA = 'voice-builder/post/1';

/** JSON with object keys sorted at every depth, so equal data always gives the same text. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortDeep(value, '$'));
}

function sortDeep(value: unknown, where: string): unknown {
  if (value === null) return null;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      if (!Number.isFinite(value)) throw new Error(`canonicalJson: ${where} is not a finite number`);
      return value;
    case 'object': {
      if (Array.isArray(value)) return value.map((item, i) => sortDeep(item, `${where}[${i}]`));
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value).sort()) {
        const item = (value as Record<string, unknown>)[key];
        if (item === undefined) continue;
        out[key] = sortDeep(item, `${where}.${key}`);
      }
      return out;
    }
    default:
      throw new Error(`canonicalJson: ${where} has a value of type ${typeof value}, which JSON can't hold`);
  }
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

/** The fields of a line that decide the audio ElevenLabs sends back. */
export function requestFields(line: ResolvedLine): Record<string, unknown> {
  return {
    schema: REQUEST_SCHEMA,
    text: line.text,
    voiceId: line.voiceId,
    model: line.model,
    settings: line.settings,
    outputFormat: line.outputFormat,
    seed: line.seed,
    take: line.take,
    language: line.language,
    previousText: line.previousText,
    nextText: line.nextText,
    textNormalization: line.textNormalization,
  };
}

export function requestHash(line: ResolvedLine): string {
  return sha256Hex(canonicalJson(requestFields(line)));
}

export function postHash(target: LoudnessTarget): string {
  return sha256Hex(
    canonicalJson({
      schema: POST_SCHEMA,
      loudness: { integrated: target.integrated, truePeak: target.truePeak, range: target.range },
      format: FINAL_FORMAT,
      words: WORDS_SCHEMA,
    }),
  );
}
