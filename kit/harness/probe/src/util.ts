// Small helpers with no side effects at import time, so Node can load them in tests.

import { CUT_CHARS } from './consts.ts';

export const nowMs = (): number => performance.now();

export const round3 = (x: number): number => Math.round(x * 1000) / 1000;

export function cut(s: unknown, max: number = CUT_CHARS): string {
  const str = typeof s === 'string' ? s : String(s);
  return str.length > max ? `${str.slice(0, max)}…` : str;
}

/** JSON with every string cut to 2 KB (DESIGN.md §2: data from a page is hostile). Null if it can't be written. */
export function safeJson(v: unknown): string | null {
  try {
    const out = JSON.stringify(v, (_k, val) => {
      if (typeof val === 'string' && val.length > CUT_CHARS) return `${val.slice(0, CUT_CHARS)}…`;
      if (typeof val === 'bigint') return String(val);
      if (typeof val === 'number' && !Number.isFinite(val)) return null;
      return val;
    });
    return typeof out === 'string' ? out : null;
  } catch {
    return null;
  }
}

/** A deep copy through JSON, or null. */
export function plainCopy<T>(v: T): T | null {
  const s = safeJson(v);
  if (s === null) return null;
  try {
    return JSON.parse(s) as T;
  } catch {
    return null;
  }
}

export function errText(err: unknown): string {
  if (err instanceof Error) return cut(`${err.name}: ${err.message}`);
  return cut(String(err));
}

/** How a sequence stops early. kind 'void' means run it again; 'error' means it failed and the reason is the code. */
export class SeqError extends Error {
  kind: 'void' | 'error';
  code: string;
  detail: unknown;
  constructor(kind: 'void' | 'error', code: string, detail?: unknown) {
    super(`${kind}: ${code}`);
    this.name = 'SeqError';
    this.kind = kind;
    this.code = code;
    this.detail = detail ?? null;
  }
}

export function voidRun(code: string, detail?: unknown): never {
  throw new SeqError('void', code, detail);
}

export function failRun(code: string, detail?: unknown): never {
  throw new SeqError('error', code, detail);
}

/** Thrown into a bot plan when it is stopped (the soak moving on, a sequence ending). */
export class Aborted extends Error {
  constructor() {
    super('aborted');
    this.name = 'Aborted';
  }
}

/** A stop switch for a plan. Every wait a plan makes rejects with Aborted once abort() is called. */
export class Ctl {
  aborted = false;
  private fns: (() => void)[] = [];
  abort(): void {
    if (this.aborted) return;
    this.aborted = true;
    for (const f of this.fns.splice(0)) {
      try {
        f();
      } catch {
        /* a waiter that already settled */
      }
    }
  }
  onAbort(f: () => void): () => void {
    if (this.aborted) {
      f();
      return () => {};
    }
    this.fns.push(f);
    return () => {
      const i = this.fns.indexOf(f);
      if (i >= 0) this.fns.splice(i, 1);
    };
  }
  check(): void {
    if (this.aborted) throw new Aborted();
  }
}

export function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function isV3(v: unknown): v is [number, number, number] {
  return Array.isArray(v) && v.length >= 3 && v.every((x, i) => i > 2 || (typeof x === 'number' && Number.isFinite(x)));
}

export function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function hex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Index of k evenly spread items among n (g10-falls: "spread by index"). k-th of count, 0-based. */
export function spreadIndex(k: number, count: number, n: number): number {
  if (n <= 0) return -1;
  return Math.min(n - 1, Math.floor(((k + 0.5) * n) / count));
}

/** The whole-ms step for capture frame k (1-based) at fps: 17, 16, 17, … for 60 (DESIGN.md §5.8, gap 33). */
export function stepMs(k: number, fps: number): number {
  return Math.round((k * 1000) / fps) - Math.round(((k - 1) * 1000) / fps);
}

/** The difference between two facings in degrees, wrapped to [0, 180]. */
export function turnDeg(a: number, b: number): number {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

/** A page timer that never throws (setTimeout may be wrapped or broken by the page). */
export function realSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/** Resolves with the promise's value, or with `fallback` after ms. */
export function within<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** A one-shot latch: wait() resolves once open() has been called. */
export class Latch<T = void> {
  private fns: ((v: T) => void)[] = [];
  value: T | undefined;
  isOpen = false;
  open(v: T): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.value = v;
    for (const f of this.fns.splice(0)) f(v);
  }
  wait(): Promise<T> {
    if (this.isOpen) return Promise.resolve(this.value as T);
    return new Promise((r) => this.fns.push(r));
  }
}
