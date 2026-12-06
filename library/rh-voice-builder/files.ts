/**
 * Where everything goes in an output folder, plus small file helpers.
 *
 *   <out>/clips/<clip>.wav          the finished clip: 48 kHz mono 16-bit, loudness evened
 *   <out>/clips/<clip>.words.json   its word timings (and the character alignment)
 *   <out>/results.json              every line: status, duration, credits, loudness
 *   <out>/batch-notes.txt           voices, models, seeds and text, for remaking a clip
 *   <cache>/<hash>.wav, .json       the audio and alignment exactly as ElevenLabs sent them
 *                                   (default <out>/.raw), so re-processing never calls the API
 */
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

export interface Layout {
  readonly outDir: string;
  readonly clipsDir: string;
  readonly cacheDir: string;
}

export const RESULTS_FILE = 'results.json';
export const NOTES_FILE = 'batch-notes.txt';

export function layoutFor(outDir: string, cacheDir?: string): Layout {
  const out = resolve(outDir);
  return { outDir: out, clipsDir: join(out, 'clips'), cacheDir: cacheDir === undefined ? join(out, '.raw') : resolve(cacheDir) };
}

export function clipFiles(layout: Layout, clip: string): { wav: string; words: string } {
  const base = join(layout.clipsDir, ...clip.split('/'));
  return { wav: `${base}.wav`, words: `${base}.words.json` };
}

export function rawFiles(layout: Layout, hash: string): { wav: string; meta: string } {
  return { wav: join(layout.cacheDir, `${hash}.wav`), meta: join(layout.cacheDir, `${hash}.json`) };
}

/** Writes through a temporary file and a rename, so a crash never leaves half a file. */
export async function writeFileAtomic(path: string, data: string | Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = `${path}.tmp-${process.pid}-${randomBytes(4).toString('hex')}`;
  await writeFile(temp, data);
  await rename(temp, path);
}

export async function writeJsonAtomic(path: string, value: unknown): Promise<void> {
  await writeFileAtomic(path, `${JSON.stringify(value, null, 2)}\n`);
}

export async function fileSize(path: string): Promise<number | null> {
  try {
    const info = await stat(path);
    return info.isFile() ? info.size : null;
  } catch {
    return null;
  }
}

/** The parsed JSON in a file, or undefined if it is missing or not JSON. */
export async function readJsonMaybe(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
}

/** Runs `fn` on every item, at most `limit` at a time, keeping the order of results. */
export async function mapPool<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await fn(items[index] as T, index);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}
