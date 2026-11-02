// Posting to the harness server (DESIGN.md §5.9): POST /m1-kit/api/post?run=&stream=&seq=, NDJSON gzipped with
// CompressionStream, one post at a time, seq counting from 0 across the whole run, a failed post retried with
// the same seq and the same bytes. Lines keep the order they were queued in, across streams.

import { END_FLUSH_MS, MAX_BATCH_CHARS, POST_RETRY_FIRST_MS, POST_RETRY_MAX_MS } from './consts.ts';
import { cut, errText, safeJson } from './util.ts';

export const STREAMS = ['env', 'frames', 'phases', 'events', 'state', 'inputs', 'golden', 'log', 'end'] as const;
export type Stream = (typeof STREAMS)[number];

interface Item {
  stream: Stream;
  text: string;
}

export interface PosterOptions {
  run: string | null;
  base?: string; // the page origin; default location.origin
  fetchFn?: typeof fetch;
  storage?: Storage | null;
  sleep?: (ms: number) => Promise<void>;
  onFatal?: (why: string) => void;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

export async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export class Poster {
  readonly run: string | null;
  private base: string;
  private fetchFn: typeof fetch;
  private storage: Storage | null;
  private sleep: (ms: number) => Promise<void>;
  private onFatal: (why: string) => void;
  private queue: Item[] = [];
  private seq = 0;
  private resumed = false; // a later load of the same run: its first post may meet the old page's last one
  private envSent = false;
  private holds = 0;
  private running = false;
  private idle: (() => void)[] = [];
  private ended = false;
  dead: string | null = null;
  posted = 0; // posts the server took
  linesPosted = 0;

  constructor(opts: PosterOptions) {
    this.run = opts.run;
    this.base = opts.base ?? (typeof location !== 'undefined' ? location.origin : 'http://localhost');
    this.fetchFn = opts.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    this.storage = opts.storage === undefined ? sessionStore() : opts.storage;
    this.sleep = opts.sleep ?? defaultSleep;
    this.onFatal = opts.onFatal ?? (() => {});
    if (this.run && this.storage) {
      try {
        const stored = Number(this.storage.getItem(this.seqKey()));
        if (Number.isInteger(stored) && stored > 0) {
          this.seq = stored;
          this.resumed = true;
        }
      } catch {
        /* storage blocked: start at 0 */
      }
    }
  }

  private seqKey(): string {
    return `m1probe.seq.${this.run}`;
  }

  get enabled(): boolean {
    return !!this.run && !this.dead;
  }

  get nextSeq(): number {
    return this.seq;
  }

  /** Holds every post until release() (download runs fetch nothing before m1:first-play). */
  hold(): void {
    this.holds++;
  }

  release(): void {
    if (this.holds > 0) this.holds--;
    this.kick();
  }

  /** Queues one line. The env line opens the gate: nothing is posted before it (§5.9: env first). */
  line(stream: Stream, value: unknown): void {
    if (!this.run || this.ended) return;
    let text = safeJson(value);
    if (text === null) text = safeJson({ unserializable: true, stream }) ?? '{}';
    this.push(stream, text);
  }

  /** Queues a line that is already JSON text (the caller cut its strings). */
  raw(stream: Stream, text: string): void {
    if (!this.run || this.ended) return;
    this.push(stream, text);
  }

  private push(stream: Stream, text: string): void {
    if (stream === 'env') {
      // env goes ahead of everything queued before it.
      const firstNonEnv = this.queue.findIndex((q) => q.stream !== 'env');
      if (firstNonEnv < 0 || this.envSent) this.queue.push({ stream, text });
      else this.queue.splice(firstNonEnv, 0, { stream, text });
      this.envSent = true;
    } else this.queue.push({ stream, text });
    this.kick();
  }

  get queued(): number {
    return this.queue.length;
  }

  private kick(): void {
    if (this.running || !this.enabled || this.holds > 0 || !this.envSent || !this.queue.length) {
      if (!this.queue.length || !this.enabled) this.wakeIdle();
      return;
    }
    this.running = true;
    void this.loop();
  }

  private wakeIdle(): void {
    if (this.running && this.queue.length && this.enabled) return;
    for (const f of this.idle.splice(0)) f();
  }

  private takeBatch(): Item[] {
    const first = this.queue[0];
    let n = 0;
    let chars = 0;
    while (n < this.queue.length && this.queue[n].stream === first.stream) {
      chars += this.queue[n].text.length + 1;
      if (n > 0 && chars > MAX_BATCH_CHARS) break;
      n++;
      if (first.stream === 'end') break;
    }
    return this.queue.splice(0, n);
  }

  private async loop(): Promise<void> {
    try {
      while (this.enabled && this.holds === 0 && this.queue.length) {
        const batch = this.takeBatch();
        const ok = await this.send(batch);
        if (!ok) break;
      }
    } finally {
      this.running = false;
      if (this.queue.length && this.enabled && this.holds === 0) this.kick();
      else this.wakeIdle();
    }
  }

  /** Posts one batch, retrying the same seq and bytes until the server takes it or refuses for good. */
  private async send(batch: Item[]): Promise<boolean> {
    const stream = batch[0].stream;
    const body = await gzip(batch.map((b) => b.text).join('\n') + '\n');
    let delay = POST_RETRY_FIRST_MS;
    for (;;) {
      if (this.dead) return false;
      const url = `${this.base}/m1-kit/api/post?run=${encodeURIComponent(this.run ?? '')}&stream=${stream}&seq=${this.seq}`;
      let status = 0;
      let answer: unknown = null;
      try {
        const res = await this.fetchFn(url, {
          method: 'POST',
          headers: { 'content-type': 'application/x-ndjson', 'content-encoding': 'gzip' },
          body: body as BodyInit,
          cache: 'no-store',
          credentials: 'same-origin',
        });
        status = res.status;
        try {
          answer = await res.json();
        } catch {
          answer = null;
        }
      } catch (err) {
        status = 0;
        answer = errText(err);
      }
      if (status >= 200 && status < 300) {
        this.seq++;
        this.resumed = false;
        this.posted++;
        this.linesPosted += batch.length;
        this.store();
        return true;
      }
      if (status === 409 && this.resumed) {
        // A later load of the same run: the old page's last post reached the server. Take the server's count.
        const expected = (answer as { expected?: unknown } | null)?.expected;
        if (typeof expected === 'number' && Number.isInteger(expected) && expected >= 0 && expected !== this.seq) {
          this.seq = expected;
          this.resumed = false;
          continue;
        }
      }
      if (status === 400 || status === 404 || status === 409 || status === 413 || status === 415 || status === 403) {
        this.fatal(`post ${stream} seq ${this.seq}: HTTP ${status} ${cut(JSON.stringify(answer), 300)}`);
        return false;
      }
      await this.sleep(delay);
      delay = Math.min(delay * 2, POST_RETRY_MAX_MS);
    }
  }

  private store(): void {
    if (!this.storage || !this.run) return;
    try {
      this.storage.setItem(this.seqKey(), String(this.seq));
    } catch {
      /* storage blocked */
    }
  }

  private fatal(why: string): void {
    this.dead = why;
    try {
      console.error(`[m1 probe] posting stopped: ${why}`);
    } catch {
      /* no console */
    }
    this.onFatal(why);
    this.wakeIdle();
  }

  /** Resolves once every queued line is posted (or posting is dead, held or ungated), or after timeoutMs. */
  flush(timeoutMs = END_FLUSH_MS): Promise<boolean> {
    if (!this.run || this.dead) return Promise.resolve(!this.queue.length);
    if (!this.queue.length && !this.running) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (v: boolean): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      const check = (): void => {
        if (!this.queue.length && !this.running) finish(true);
        else if (this.dead || this.holds > 0 || !this.envSent) finish(false);
        else this.idle.push(check);
      };
      this.idle.push(check);
      this.kick();
    });
  }

  /** Queues the end line, posts everything, and stops. */
  async end(value: unknown): Promise<boolean> {
    if (!this.run) return true;
    if (this.ended) return true;
    this.holds = 0;
    this.line('end', value);
    this.ended = true;
    return this.flush();
  }
}
