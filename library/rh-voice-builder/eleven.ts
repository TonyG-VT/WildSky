/**
 * ElevenLabs text-to-speech with timestamps:
 * POST /v1/text-to-speech/{voice_id}/with-timestamps returns JSON with the audio (base64)
 * and, for every character, its start and end time in the audio.
 *
 * The key comes from the environment (ELEVENLABS_API_KEY), loaded by files/voice-with-key.sh
 * the way the elevenlabs skill's el() function does. It is read once, removed from the
 * environment, sent only in the xi-api-key header, and never logged: no request headers are
 * ever printed, and every error message is scrubbed of it.
 */
import type { CharAlignment } from './alignment.ts';
import { validateAlignment } from './alignment.ts';
import type { OutputFormat, TextNormalization, VoiceSettings } from './manifest.ts';
import { isPlainObject } from './manifest.ts';

export const API_BASE = 'https://api.elevenlabs.io';
export const KEY_ENV = 'ELEVENLABS_API_KEY';

export interface TtsRequest {
  readonly voiceId: string;
  readonly text: string;
  readonly model: string;
  readonly settings: VoiceSettings | null;
  readonly outputFormat: OutputFormat;
  readonly seed: number | null;
  readonly language: string | null;
  readonly previousText: string | null;
  readonly nextText: string | null;
  readonly textNormalization: TextNormalization | null;
}

export interface TtsResponse {
  readonly audio: Buffer;
  readonly alignment: CharAlignment | null;
  readonly normalizedAlignment: CharAlignment | null;
  readonly requestId: string | null;
  /** Credits the response reported (the character-cost header), if it sent one. */
  readonly characterCost: number | null;
  /** Response headers about cost and ids, kept for the record. */
  readonly costHeaders: Readonly<Record<string, string>>;
}

export interface TtsClient {
  synthesize(request: TtsRequest): Promise<TtsResponse>;
}

export class ElevenLabsError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) {
    super(message);
    this.name = 'ElevenLabsError';
    this.status = status;
  }
}

/** Reads the key from the environment and removes it there, so no child program inherits it. */
export function takeApiKey(env: NodeJS.ProcessEnv = process.env): string {
  const key = env[KEY_ENV];
  delete env[KEY_ENV];
  if (key === undefined || key.trim() === '') {
    throw new Error(`${KEY_ENV} is not set. Run the build through bin/voice-with-key.sh, which loads it the way the elevenlabs skill does.`);
  }
  return key.trim();
}

export function requestUrl(base: string, request: TtsRequest): string {
  const voice = encodeURIComponent(request.voiceId);
  return `${base}/v1/text-to-speech/${voice}/with-timestamps?output_format=${encodeURIComponent(request.outputFormat)}`;
}

/** The JSON body, in the API's snake_case; fields left unset are not sent. */
export function requestBody(request: TtsRequest): Record<string, unknown> {
  const body: Record<string, unknown> = { text: request.text, model_id: request.model };
  if (request.settings !== null) body.voice_settings = { ...request.settings };
  if (request.seed !== null) body.seed = request.seed;
  if (request.language !== null) body.language_code = request.language;
  if (request.previousText !== null) body.previous_text = request.previousText;
  if (request.nextText !== null) body.next_text = request.nextText;
  if (request.textNormalization !== null) body.apply_text_normalization = request.textNormalization;
  return body;
}

const COST_HEADER = /^(character-cost|x-character-count|request-id|history-item-id|x-trace-id)$|credit|cost/i;

function pickCostHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  headers.forEach((value, name) => {
    if (COST_HEADER.test(name)) out[name.toLowerCase()] = value;
  });
  return out;
}

function numberHeader(headers: Record<string, string>, ...names: string[]): number | null {
  for (const name of names) {
    const value = headers[name];
    if (value !== undefined && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  }
  return null;
}

/** Parses a 200 response body. */
export function parseTtsBody(data: unknown): Pick<TtsResponse, 'audio' | 'alignment' | 'normalizedAlignment'> {
  if (!isPlainObject(data) || typeof data.audio_base64 !== 'string' || data.audio_base64 === '') {
    throw new ElevenLabsError('ElevenLabs answered without audio_base64', 200);
  }
  const audio = Buffer.from(data.audio_base64, 'base64');
  if (audio.length === 0) throw new ElevenLabsError('ElevenLabs sent empty audio', 200);
  return {
    audio,
    alignment: data.alignment == null ? null : validateAlignment(data.alignment, 'alignment'),
    normalizedAlignment: data.normalized_alignment == null ? null : validateAlignment(data.normalized_alignment, 'normalized_alignment'),
  };
}

function errorSummary(body: string): { message: string; status: string | null } {
  try {
    const data = JSON.parse(body) as unknown;
    if (isPlainObject(data) && data.detail !== undefined) {
      const detail = data.detail;
      if (isPlainObject(detail)) {
        const status = typeof detail.status === 'string' ? detail.status : null;
        const message = typeof detail.message === 'string' ? detail.message : JSON.stringify(detail);
        return { message: status ? `${status}: ${message}` : message, status };
      }
      return { message: JSON.stringify(detail).slice(0, 500), status: null };
    }
  } catch {
    // not JSON; fall through
  }
  return { message: body.trim().slice(0, 500) || '(no body)', status: null };
}

const RETRY_STATUS = new Set([429, 500, 502, 503, 504]);

export interface ClientOptions {
  readonly apiKey: string;
  readonly fetchImpl?: typeof fetch;
  readonly baseUrl?: string;
  /** Tries per request, the first included (default 5). */
  readonly maxAttempts?: number;
  readonly timeoutMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly log?: (message: string) => void;
}

export function createElevenLabsClient(options: ClientOptions): TtsClient {
  const apiKey = options.apiKey;
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = options.baseUrl ?? API_BASE;
  const maxAttempts = options.maxAttempts ?? 5;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const log = options.log ?? (() => {});
  const scrub = (text: string): string => (apiKey.length >= 4 ? text.split(apiKey).join('[key]') : text);
  const backoff = (attempt: number, retryAfter: string | null): number => {
    const seconds = retryAfter === null ? Number.NaN : Number(retryAfter);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds, 60) * 1000;
    return Math.min(30_000, 1000 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);
  };

  return {
    async synthesize(request: TtsRequest): Promise<TtsResponse> {
      const url = requestUrl(base, request);
      const body = JSON.stringify(requestBody(request));
      for (let attempt = 1; ; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        let response: Response;
        try {
          response = await fetchImpl(url, {
            method: 'POST',
            headers: { 'xi-api-key': apiKey, 'content-type': 'application/json', accept: 'application/json' },
            body,
            signal: controller.signal,
          });
        } catch (error) {
          clearTimeout(timer);
          const reason = scrub(error instanceof Error ? error.message : String(error));
          if (attempt < maxAttempts) {
            const wait = backoff(attempt, null);
            log(`  network problem (${reason}); trying again in ${(wait / 1000).toFixed(1)} s`);
            await sleep(wait);
            continue;
          }
          throw new ElevenLabsError(`could not reach ElevenLabs after ${attempt} tries: ${reason}`, null);
        }

        if (response.ok) {
          let data: unknown;
          try {
            data = await response.json();
          } catch (error) {
            clearTimeout(timer);
            const why = controller.signal.aborted ? `timed out after ${timeoutMs / 1000} s` : `sent a body that is not JSON: ${String(error)}`;
            throw new ElevenLabsError(scrub(`ElevenLabs ${why}`), response.status);
          }
          clearTimeout(timer);
          const costHeaders = pickCostHeaders(response.headers);
          return {
            ...parseTtsBody(data),
            requestId: costHeaders['request-id'] ?? null,
            characterCost: numberHeader(costHeaders, 'character-cost', 'x-character-count'),
            costHeaders,
          };
        }

        const text = await response.text().catch(() => '');
        clearTimeout(timer);
        const summary = errorSummary(text);
        const retryable = RETRY_STATUS.has(response.status) && summary.status !== 'quota_exceeded';
        if (retryable && attempt < maxAttempts) {
          const wait = backoff(attempt, response.headers.get('retry-after'));
          log(`  ElevenLabs ${response.status} (${scrub(summary.message)}); trying again in ${(wait / 1000).toFixed(1)} s`);
          await sleep(wait);
          continue;
        }
        throw new ElevenLabsError(scrub(`ElevenLabs answered ${response.status}: ${summary.message}`), response.status);
      }
    },
  };
}
