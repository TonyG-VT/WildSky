/**
 * Deciding what each line needs, without calling anything:
 * - up-to-date: its clip exists, built from the same request and the same processing;
 * - reprocess:  the audio from ElevenLabs is saved; only loudness and timings are redone (free);
 * - synthesize: ElevenLabs is called (the only action that spends credits);
 * - share:      another line in this batch makes the identical request; it is called once;
 * - not-selected: left out by --only.
 */
import { requestHash } from './hash.ts';
import type { Layout } from './files.ts';
import { clipFiles, fileSize, rawFiles, readJsonMaybe } from './files.ts';
import type { ResolvedLine } from './manifest.ts';
import { billableCharacters, isPlainObject } from './manifest.ts';

export type LineAction = 'up-to-date' | 'reprocess' | 'synthesize' | 'share' | 'not-selected';

export interface PlannedLine {
  readonly line: ResolvedLine;
  readonly hash: string;
  readonly action: LineAction;
  /** Characters this line sends to ElevenLabs in this run: its text's length when it synthesizes, else 0. */
  readonly characters: number;
  /** For share: the id of the line that makes the request. */
  readonly sharesWith: string | null;
  readonly reason: string;
}

export interface BuildPlan {
  readonly items: readonly PlannedLine[];
  /** Requests to ElevenLabs. */
  readonly requests: number;
  /** Characters those requests send. */
  readonly characters: number;
  readonly reprocess: number;
  readonly share: number;
  readonly upToDate: number;
  readonly notSelected: number;
}

export interface PlanOptions {
  readonly post: string;
  readonly force: boolean;
  readonly only: ReadonlySet<string> | null;
}

interface ExistingClip {
  readonly hash: unknown;
  readonly post: unknown;
  readonly wavOk: boolean;
}

async function existingClip(layout: Layout, line: ResolvedLine): Promise<ExistingClip | null> {
  const files = clipFiles(layout, line.clip);
  const meta = await readJsonMaybe(files.words);
  if (!isPlainObject(meta)) return null;
  const size = await fileSize(files.wav);
  return { hash: meta.hash, post: meta.post, wavOk: size !== null && size > 44 };
}

export async function hasRawAudio(layout: Layout, hash: string): Promise<boolean> {
  const files = rawFiles(layout, hash);
  const [wav, meta] = await Promise.all([fileSize(files.wav), fileSize(files.meta)]);
  return wav !== null && wav > 44 && meta !== null && meta > 0;
}

export async function planBuild(lines: readonly ResolvedLine[], layout: Layout, options: PlanOptions): Promise<BuildPlan> {
  const items: PlannedLine[] = [];
  const requester = new Map<string, string>();
  const rawSaved = new Map<string, boolean>();

  for (const line of lines) {
    const hash = requestHash(line);
    const base = { line, hash, characters: 0, sharesWith: null };
    if (options.only !== null && !options.only.has(line.id)) {
      items.push({ ...base, action: 'not-selected', reason: 'not in --only' });
      continue;
    }
    const existing = options.force ? null : await existingClip(layout, line);
    if (existing !== null && existing.hash === hash && existing.post === options.post && existing.wavOk) {
      items.push({ ...base, action: 'up-to-date', reason: 'already built from the same text and settings' });
      continue;
    }
    let saved = rawSaved.get(hash);
    if (saved === undefined) {
      saved = !options.force && (await hasRawAudio(layout, hash));
      rawSaved.set(hash, saved);
    }
    if (saved) {
      const reason =
        existing !== null && existing.hash === hash ? 'loudness target or processing changed; saved audio reused' : 'saved audio reused';
      items.push({ ...base, action: 'reprocess', reason });
      continue;
    }
    const owner = requester.get(hash);
    if (owner !== undefined) {
      items.push({ ...base, action: 'share', sharesWith: owner, reason: `same request as ${owner}` });
      continue;
    }
    requester.set(hash, line.id);
    const reason = options.force ? 'forced (--force)' : existing === null ? 'new' : 'text or settings changed';
    items.push({ ...base, action: 'synthesize', characters: billableCharacters(line.text), reason });
  }

  const count = (action: LineAction): number => items.filter((item) => item.action === action).length;
  return {
    items,
    requests: count('synthesize'),
    characters: items.reduce((sum, item) => sum + item.characters, 0),
    reprocess: count('reprocess'),
    share: count('share'),
    upToDate: count('up-to-date'),
    notSelected: count('not-selected'),
  };
}
