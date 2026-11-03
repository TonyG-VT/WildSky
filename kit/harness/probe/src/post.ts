// Posting to the harness server (DESIGN.md §5.9): POST /m1-kit/api/post?run=&load=&stream=&seq=, NDJSON
// gzipped with CompressionStream, one post at a time, seq counting from 0 within each load of the page, and a
// failed post retried with the same seq and the same lines. Each stream keeps its own order; env goes first
// and end last. At pagehide the poster sends what it holds at once, uncompressed, with fetch's keepalive
// (§5.7): first the post in flight again, under its own seq (the server answers a repeat with the same lines
// with 200), then the queued lines, most needed first, within keepalive's 64 KiB.

import {
  END_FLUSH_MS,
  KEEPALIVE_BUDGET,
  LOSS_BATCH_CHARS,
  MAX_BATCH_CHARS,
  POST_RETRY_FIRST_MS,
  POST_RETRY_MAX_MS,
} from './consts.ts';
import { cut, errText, safeJson } from './util.ts';

export const STREAMS = ['env', 'graphics', 'frames', 'phases', 'events', 'state', 'inputs', 'loss', 'captions', 'golden', 'log', 'end'] as const;
export type Stream = (typeof STREAMS)[number];

/** The order the pagehide post sends streams in: what a recovery check needs first. */
const UNLOAD_ORDER: Stream[] = ['env', 'events', 'loss', 'log', 'phases', 'inputs', 'graphics', 'golden', 'end', 'state', 'captions', 'frames'];

interface Item {
  i: number; // queue age; env is -1
  text: string;
}

interface Inflight {
  seq: number;
  stream: Stream;
  text: string;
}

export interface PosterOptions {
  run: string | null;
  load: number;
  base?: string; // the page origin; default location.origin
  fetchFn?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  onFatal?: (why: string) => void;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function gzip(text: string): Promise<Uint8Array> {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export class Poster {
  readonly run: string | null;
  readonly load: number;
  private base: string;
  private fetchFn: typeof fetch;
  private sleep: (ms: number) => Promise<void>;
  private onFatal: (why: string) => void;
  private queues = new Map<Stream, Item[]>();
  private age = 0;
  private seq = 0;
  private envQueued = false;
  private holds = 0;
  private running = false;
  private idle: (() => void)[] = [];
  private ended = false;
  private gen = 0; // bumped at pagehide: a post started before it no longer moves seq on
  private inflight: Inflight | null = null;
  private unloading = false;
  /** Small batches (a recovery is awaited), so the post in flight fits a pagehide keepalive post. */
  small = false;
  dead: string | null = null;
  posted = 0; // posts the server took
  linesPosted = 0;
  unloadPosts = 0;

  constructor(opts: PosterOptions) {
    this.run = opts.run;
    this.load = Number.isInteger(opts.load) && opts.load >= 1 ? opts.load : 1;
    this.base = opts.base ?? (typeof location !== 'undefined' ? location.origin : 'http://localhost');
    this.fetchFn = opts.fetchFn ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
    this.sleep = opts.sleep ?? defaultSleep;
    this.onFatal = opts.onFatal ?? (() => {});
  }

  get enabled(): boolean {
    return !!this.run && !this.dead;
  }

  get nextSeq(): number {
    return this.seq;
  }

  get queued(): number {
    let n = 0;
    for (const q of this.queues.values()) n += q.length;
    return n;
  }

  /** Holds every post until release() (download runs fetch nothing before m1:first-play). */
  hold(): void {
    this.holds++;
  }

  release(): void {
    if (this.holds > 0) this.holds--;
    this.kick();
  }

  /** Queues one line. Nothing is posted before the env line is queued (§5.9: env first). */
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
    let q = this.queues.get(stream);
    if (!q) {
      q = [];
      this.queues.set(stream, q);
    }
    if (stream === 'env') {
      q.push({ i: -1, text });
      this.envQueued = true;
    } else q.push({ i: this.age++, text });
    this.kick();
  }

  private kick(): void {
    if (this.running || !this.enabled || this.unloading || this.holds > 0 || !this.envQueued || !this.queued) {
      if (!this.queued || !this.enabled) this.wakeIdle();
      return;
    }
    this.running = true;
    void this.loop();
  }

  private wakeIdle(): void {
    if (this.running && this.queued && this.enabled) return;
    for (const f of this.idle.splice(0)) f();
  }

  /** The stream whose oldest queued line is oldest, and as many of its lines as one post takes. */
  private takeBatch(): { stream: Stream; items: Item[] } | null {
    let best: Stream | null = null;
    let bestI = Infinity;
    for (const [s, q] of this.queues) {
      if (!q.length) continue;
      if (s === 'end' && this.queued > q.length) continue; // end goes last
      if (q[0].i < bestI) {
        bestI = q[0].i;
        best = s;
      }
    }
    if (!best) return null;
    const q = this.queues.get(best) as Item[];
    const limit = this.small ? LOSS_BATCH_CHARS : MAX_BATCH_CHARS;
    let n = 0;
    let chars = 0;
    while (n < q.length) {
      chars += q[n].text.length + 1;
      if (n > 0 && chars > limit) break;
      n++;
    }
    return { stream: best, items: q.splice(0, n) };
  }

  private async loop(): Promise<void> {
    try {
      while (this.enabled && !this.unloading && this.holds === 0 && this.queued) {
        const batch = this.takeBatch();
        if (!batch) break;
        const ok = await this.send(batch.stream, batch.items);
        if (!ok) break;
      }
    } finally {
      this.running = false;
      if (this.queued && this.enabled && !this.unloading && this.holds === 0) this.kick();
      else this.wakeIdle();
    }
  }

  private url(stream: Stream, seq: number): string {
    return `${this.base}/m1-kit/api/post?run=${encodeURIComponent(this.run ?? '')}&load=${this.load}&stream=${stream}&seq=${seq}`;
  }

  /** Posts one batch, retrying the same seq and lines until the server takes it or refuses for good. */
  private async send(stream: Stream, items: Item[]): Promise<boolean> {
    const text = items.map((b) => b.text).join('\n') + '\n';
    const gen = this.gen;
    const seq = this.seq;
    this.inflight = { seq, stream, text };
    let body: Uint8Array;
    try {
      body = await gzip(text);
    } catch (err) {
      this.inflight = null;
      this.fatal(`gzip: ${errText(err)}`);
      return false;
    }
    let delay = POST_RETRY_FIRST_MS;
    for (;;) {
      if (this.dead) return false;
      if (gen !== this.gen) return false; // pagehide sent these lines itself
      let status = 0;
      let answer: unknown = null;
      try {
        const res = await this.fetchFn(this.url(stream, seq), {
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
      if (gen !== this.gen) return false;
      if (status >= 200 && status < 300) {
        this.seq = seq + 1;
        this.inflight = null;
        this.posted++;
        this.linesPosted += items.length;
        return true;
      }
      if (status === 400 || status === 403 || status === 404 || status === 405 || status === 409 || status === 413 || status === 415) {
        this.inflight = null;
        this.fatal(`post ${stream} load ${this.load} seq ${seq}: HTTP ${status} ${cut(JSON.stringify(answer), 300)}`);
        return false;
      }
      await this.sleep(delay);
      delay = Math.min(delay * 2, POST_RETRY_MAX_MS);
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

  /**
   * pagehide (§5.7): sends what the poster holds at once, uncompressed, with keepalive. The post in flight goes
   * again under its own seq first, so the lines after it can't overtake it; then the queue, most needed
   * streams first, as far as keepalive's budget allows. Returns the number of posts sent.
   */
  pagehide(): number {
    if (!this.run || this.dead || this.holds > 0 || !this.envQueued) return 0;
    const posts: { seq: number; stream: Stream; text: string }[] = [];
    let budget = KEEPALIVE_BUDGET;
    let seq = this.seq;
    if (this.inflight) {
      const bytes = byteLength(this.inflight.text);
      if (bytes > budget) return 0; // it can't be sent again, and nothing may overtake it
      posts.push({ ...this.inflight });
      budget -= bytes;
      seq = this.inflight.seq + 1;
    }
    for (const stream of UNLOAD_ORDER) {
      const q = this.queues.get(stream);
      if (!q || !q.length) continue;
      if (stream === 'end' && posts.length && this.queued > q.length) continue;
      const take: Item[] = [];
      let bytes = 0;
      for (const item of q) {
        const b = byteLength(item.text) + 1;
        if (bytes + b > budget) break;
        bytes += b;
        take.push(item);
      }
      if (!take.length) continue;
      q.splice(0, take.length);
      posts.push({ seq: seq++, stream, text: take.map((x) => x.text).join('\n') + '\n' });
      budget -= bytes;
      this.linesPosted += take.length;
    }
    if (!posts.length) return 0;
    this.gen++;
    this.inflight = null;
    this.seq = seq;
    this.unloading = true;
    for (const p of posts) {
      try {
        void this.fetchFn(this.url(p.stream, p.seq), {
          method: 'POST',
          headers: { 'content-type': 'application/x-ndjson' },
          body: p.text,
          keepalive: true,
          cache: 'no-store',
          credentials: 'same-origin',
        }).catch(() => {});
      } catch {
        /* keepalive refused: the lines are lost */
      }
    }
    this.unloadPosts += posts.length;
    this.posted += posts.length;
    return posts.length;
  }

  /** pageshow after a pagehide that kept the page (the back-forward cache): posting goes on from the next seq. */
  pageshow(): void {
    if (!this.unloading) return;
    this.unloading = false;
    this.kick();
  }

  /** Resolves once every queued line is posted (or posting is dead, held or ungated), or after timeoutMs. */
  flush(timeoutMs = END_FLUSH_MS): Promise<boolean> {
    if (!this.run || this.dead) return Promise.resolve(!this.queued);
    if (!this.queued && !this.running) return Promise.resolve(true);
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
        if (!this.queued && !this.running) finish(true);
        else if (this.dead || this.holds > 0 || !this.envQueued || this.unloading) finish(false);
        else this.idle.push(check);
      };
      this.idle.push(check);
      this.kick();
    });
  }

  /** Queues the end line, posts everything, and stops taking lines. */
  async end(value: unknown): Promise<boolean> {
    if (!this.run) return true;
    if (this.ended) return true;
    this.holds = 0;
    this.line('end', value);
    this.ended = true;
    return this.flush();
  }
}
