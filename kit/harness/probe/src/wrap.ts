// What the probe installs at load, before any build script, when a route is set (DESIGN.md §5.3 steps 1 to
// 4): the requestAnimationFrame, getContext, WebGPU and transferControlToOffscreen wrappers, the graphics
// path and the device moment, the page listeners, the performance observer, and the dialog wrappers of §5.7
// (answered at once, every call logged).

import { KIT_BASE } from './kit.ts';
import { cut, errText, nowMs, round3 } from './util.ts';

export type GraphicsKind = 'context' | 'adapter' | 'device' | 'configure' | 'transfer';
export type PathName = 'webgpu' | 'webgl2' | 'worker';

export interface Page {
  /** The rAF timestamp of the frame being run, or null outside rAF callbacks (and their microtasks). */
  rafTs(): number | null;
  rafFrames: number; // distinct rAF timestamps the build's callbacks ran at
  origRaf: (cb: FrameRequestCallback) => number;
  path(): PathName | null;
  /** The device moment (§5.3 step 3) for a path: when the probe saw the page get its graphics device. */
  deviceMoment(path: PathName): number | null;
  onDevice(path: PathName, fn: () => void): void;
  marks: Map<string, number>;
  /** Each m1: mark as performance.mark made it: when the call ran (page ms) and the startTime option it named, if any. */
  marksMade: Map<string, { made_ms: number; start_option: number | null; start_time: number | null }>;
  /** Each mark as the probe first saw it: when (page ms) and by which path (the observer or the 250 ms poll). */
  marksSeen: Map<string, { seen_ms: number; by: 'observer' | 'poll' }>;
  onMark(name: string, fn: (t: number) => void): void;
  visibility(): string;
  dialogs: number;
  errors: number;
  cspViolations: number;
}

export interface Emitters {
  graphics(kind: GraphicsKind, detail: unknown): void;
  log(level: string, msg: unknown): void;
  visibility(state: string): void;
  pagehide(persisted: boolean): void;
  pageshow(persisted: boolean): void;
}

const POST_PATH = `${KIT_BASE}api/post`;

/** The probe's own posts: a resource line for one would be posted in turn, and that post logged, without end. */
function ownPost(url: string): boolean {
  try {
    return new URL(url, location.href).pathname === POST_PATH;
  } catch {
    return false;
  }
}

function describe(target: unknown): string {
  try {
    if (target && typeof target === 'object' && 'tagName' in target) {
      const el = target as Element;
      const src = (el as HTMLScriptElement).src || (el as HTMLLinkElement).href || '';
      return cut(`${String(el.tagName).toLowerCase()}${src ? ` ${src}` : ''}`, 500);
    }
  } catch {
    /* hostile */
  }
  return '';
}

/** The renderer a WebGL2 context names: WEBGL_debug_renderer_info's unmasked name, else RENDERER; null if neither answers. */
function rendererOf(ctx: unknown): string | null {
  try {
    const gl = ctx as WebGL2RenderingContext;
    const ext = gl.getExtension('WEBGL_debug_renderer_info') as { UNMASKED_RENDERER_WEBGL: number } | null;
    const v = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return typeof v === 'string' ? cut(v, 200) : null;
  } catch {
    return null;
  }
}

export function installPage(emit: Emitters): Page {
  const w = window as unknown as Record<string, unknown>;
  const origRaf: (cb: FrameRequestCallback) => number = window.requestAnimationFrame.bind(window);
  let current: number | null = null;
  let lastSeen = -1;
  let clearQueued = false;
  const channel = new MessageChannel();
  channel.port1.onmessage = (): void => {
    clearQueued = false;
    current = null;
  };

  let gpuConfigured = false;
  let webgl2Given = false;
  let transferred = false;
  const moments: Record<PathName, number | null> = { webgpu: null, webgl2: null, worker: null };
  const deviceFns: Record<PathName, (() => void)[]> = { webgpu: [], webgl2: [], worker: [] };
  const seeDevice = (path: PathName): void => {
    if (moments[path] !== null) return;
    moments[path] = nowMs();
    for (const fn of deviceFns[path].splice(0)) {
      try {
        fn();
      } catch {
        /* the waiter's own error shows elsewhere */
      }
    }
  };

  const page: Page = {
    rafTs: () => current,
    rafFrames: 0,
    origRaf,
    path: () => (gpuConfigured ? 'webgpu' : transferred ? 'worker' : webgl2Given ? 'webgl2' : null),
    deviceMoment: (p) => moments[p],
    onDevice: (p, fn) => {
      if (moments[p] !== null) fn();
      else deviceFns[p].push(fn);
    },
    marks: new Map(),
    marksMade: new Map(),
    marksSeen: new Map(),
    onMark: () => {},
    visibility: () => document.visibilityState,
    dialogs: 0,
    errors: 0,
    cspViolations: 0,
  };
  // 1a. requestAnimationFrame: notes each callback's timestamp. It stays the frame's timestamp until a task
  // after the rendering step, so a drawn() in a callback's microtasks still counts as inside it.
  const wrappedRaf = function requestAnimationFrame(this: unknown, cb: FrameRequestCallback): number {
    if (typeof cb !== 'function') return origRaf(cb);
    return origRaf((ts: number) => {
      current = ts;
      if (ts !== lastSeen) {
        lastSeen = ts;
        page.rafFrames++;
      }
      if (!clearQueued) {
        clearQueued = true;
        channel.port2.postMessage(0);
      }
      cb(ts);
    });
  };
  try {
    window.requestAnimationFrame = wrappedRaf as typeof window.requestAnimationFrame;
  } catch (err) {
    emit.log('probe', `requestAnimationFrame not wrapped: ${errText(err)}`);
  }

  // 1b. getContext on both canvas kinds: the context types asked for and given.
  const seenContexts = new WeakMap<object, Set<string>>();
  for (const [kind, ctor] of [
    ['html', w.HTMLCanvasElement],
    ['offscreen', w.OffscreenCanvas],
  ] as [string, { prototype: { getContext: (...a: unknown[]) => unknown } } | undefined][]) {
    if (!ctor || !ctor.prototype || typeof ctor.prototype.getContext !== 'function') continue;
    const orig = ctor.prototype.getContext;
    ctor.prototype.getContext = function getContext(this: object, type: unknown, ...rest: unknown[]) {
      const ctx = orig.call(this, type, ...rest);
      try {
        const ty = cut(String(type), 40);
        const key = `${ty}:${ctx ? 1 : 0}`;
        let seen = seenContexts.get(this);
        if (!seen) {
          seen = new Set();
          seenContexts.set(this, seen);
        }
        if (!seen.has(key)) {
          seen.add(key);
          // the renderer of the first WebGL2 context given (WEBGL_debug_renderer_info only answers queries), so a
          // run drawn by a software renderer leaves evidence in every engine (review finding, 2026-11-05)
          const renderer = ctx && ty === 'webgl2' && !webgl2Given ? rendererOf(ctx) : undefined;
          emit.graphics('context', { canvas: kind, type: ty, given: !!ctx, ...(renderer !== undefined ? { renderer } : {}) });
        }
        if (ctx && ty === 'webgl2' && !webgl2Given) {
          webgl2Given = true;
          seeDevice('webgl2');
        }
      } catch {
        /* hostile */
      }
      return ctx;
    };
  }

  // 1c. WebGPU: requestAdapter, requestDevice and configure.
  const gpuCtor = w.GPU as { prototype?: { requestAdapter?: (...a: unknown[]) => Promise<unknown> } } | undefined;
  if (gpuCtor?.prototype?.requestAdapter) {
    const orig = gpuCtor.prototype.requestAdapter;
    gpuCtor.prototype.requestAdapter = async function requestAdapter(this: unknown, ...a: unknown[]) {
      const adapter = await orig.apply(this, a);
      try {
        const a = adapter as { info?: { vendor?: string; architecture?: string; device?: string; description?: string; isFallbackAdapter?: boolean }; isFallbackAdapter?: boolean } | null;
        const info = a ? a.info : null;
        const fallback = info && typeof info.isFallbackAdapter === 'boolean' ? info.isFallbackAdapter : a && typeof a.isFallbackAdapter === 'boolean' ? a.isFallbackAdapter : null;
        emit.graphics('adapter', {
          given: !!adapter,
          vendor: info ? cut(String(info.vendor ?? ''), 100) : null,
          architecture: info ? cut(String(info.architecture ?? ''), 100) : null,
          description: info ? cut(String(info.description ?? ''), 200) : null,
          fallback,
        });
      } catch {
        /* hostile */
      }
      return adapter;
    };
  }
  const adapterCtor = w.GPUAdapter as { prototype?: { requestDevice?: (...a: unknown[]) => Promise<unknown> } } | undefined;
  if (adapterCtor?.prototype?.requestDevice) {
    const orig = adapterCtor.prototype.requestDevice;
    adapterCtor.prototype.requestDevice = async function requestDevice(this: unknown, ...a: unknown[]) {
      const device = await orig.apply(this, a);
      try {
        emit.graphics('device', { given: !!device });
        if (device) {
          seeDevice('webgpu');
          const lost = (device as { lost?: Promise<{ reason?: string; message?: string }> }).lost;
          if (lost && typeof lost.then === 'function') {
            void lost.then((info) => emit.log('device-lost', { reason: cut(String(info?.reason ?? ''), 100), message: cut(String(info?.message ?? ''), 500) }));
          }
        }
      } catch {
        /* hostile */
      }
      return device;
    };
  }
  const ctxCtor = w.GPUCanvasContext as { prototype?: { configure?: (...a: unknown[]) => unknown } } | undefined;
  if (ctxCtor?.prototype?.configure) {
    const orig = ctxCtor.prototype.configure;
    ctxCtor.prototype.configure = function configure(this: unknown, ...a: unknown[]) {
      const out = orig.apply(this, a);
      try {
        const cfg = a[0] as { format?: unknown; device?: unknown; alphaMode?: unknown } | undefined;
        const withDevice = !!(cfg && cfg.device);
        emit.graphics('configure', { format: typeof cfg?.format === 'string' ? cut(cfg.format, 60) : null, device: withDevice });
        if (withDevice) gpuConfigured = true;
      } catch {
        /* hostile */
      }
      return out;
    };
  }

  // 1d. transferControlToOffscreen: a canvas handed to a worker, which the probe can't see into (gap 53).
  const canvasCtor = w.HTMLCanvasElement as { prototype?: { transferControlToOffscreen?: (...a: unknown[]) => unknown } } | undefined;
  if (canvasCtor?.prototype?.transferControlToOffscreen) {
    const orig = canvasCtor.prototype.transferControlToOffscreen;
    canvasCtor.prototype.transferControlToOffscreen = function transferControlToOffscreen(this: unknown, ...a: unknown[]) {
      const out = orig.apply(this, a);
      transferred = true;
      emit.graphics('transfer', {});
      return out;
    };
  }

  // §5.7 step 5: alert, confirm and prompt are answered at once, as dismissed, and every call is logged.
  const dialog = (name: 'alert' | 'confirm' | 'prompt', answer: unknown) =>
    function (this: unknown, message?: unknown): unknown {
      page.dialogs++;
      emit.log('dialog', { call: name, message: cut(String(message ?? ''), 500) });
      return answer;
    };
  try {
    window.alert = dialog('alert', undefined) as typeof window.alert;
    window.confirm = dialog('confirm', false) as typeof window.confirm;
    window.prompt = dialog('prompt', null) as typeof window.prompt;
  } catch (err) {
    emit.log('probe', `dialogs not wrapped: ${errText(err)}`);
  }

  // 4. Listeners.
  window.addEventListener(
    'securitypolicyviolation',
    (e: SecurityPolicyViolationEvent) => {
      page.cspViolations++;
      emit.log('csp', {
        blocked: cut(e.blockedURI ?? '', 500),
        directive: cut(e.effectiveDirective || e.violatedDirective || '', 100),
        disposition: e.disposition,
        source: cut(e.sourceFile ?? '', 300),
        line: e.lineNumber ?? null,
        sample: cut(e.sample ?? '', 200),
      });
    },
    true,
  );
  window.addEventListener(
    'error',
    (e: Event) => {
      page.errors++;
      if (e instanceof ErrorEvent) {
        emit.log('error', { message: cut(e.message ?? '', 1000), file: cut(e.filename ?? '', 300), line: e.lineno ?? null, col: e.colno ?? null });
      } else {
        emit.log('error', { resource: describe(e.target) || 'unknown' });
      }
    },
    true,
  );
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    page.errors++;
    emit.log('unhandledrejection', { reason: errText(e.reason) });
  });
  document.addEventListener('visibilitychange', () => emit.visibility(document.visibilityState));
  window.addEventListener('pagehide', (e: PageTransitionEvent) => emit.pagehide(!!e.persisted));
  window.addEventListener('pageshow', (e: PageTransitionEvent) => {
    if (e.persisted) emit.pageshow(true);
  });

  // The performance observer: marks (m1:first-interactive-frame, m1:first-play) and resources.
  const markFns = new Map<string, ((t: number) => void)[]>();
  page.onMark = (name, fn): void => {
    const at = page.marks.get(name);
    if (at !== undefined) {
      fn(at);
      return;
    }
    const list = markFns.get(name) ?? [];
    list.push(fn);
    markFns.set(name, list);
  };
  const seeMark = (name: string, at: number, by: 'observer' | 'poll'): void => {
    if (page.marks.has(name)) return;
    page.marks.set(name, at);
    const seenMs = nowMs();
    page.marksSeen.set(name, { seen_ms: seenMs, by });
    emit.log('mark', { name, t: round3(at), seen: round3(seenMs), by });
    for (const fn of markFns.get(name) ?? []) {
      try {
        fn(at);
      } catch {
        /* a sequence's own error shows elsewhere */
      }
    }
    markFns.delete(name);
  };
  // performance.mark itself, wrapped before any build script (the probe is the page's first script): every m1: mark's
  // call time and any startTime it names, so a mark backdated with { startTime } shows (review finding, 2026-11-05;
  // the report's first-play and G11 checks read marks_made and marks_seen)
  const perfCtor = w.Performance as { prototype?: { mark?: (...a: unknown[]) => unknown } } | undefined;
  if (perfCtor?.prototype?.mark) {
    const origMark = perfCtor.prototype.mark;
    perfCtor.prototype.mark = function mark(this: unknown, ...a: unknown[]): unknown {
      const madeMs = nowMs();
      const entry = origMark.apply(this, a);
      try {
        const name = cut(typeof a[0] === 'string' ? a[0] : String(a[0]), 200);
        if (name.startsWith('m1:') && !page.marksMade.has(name)) {
          const opt = a[1] as { startTime?: unknown } | undefined;
          const startOpt = opt && typeof opt === 'object' && typeof opt.startTime === 'number' ? opt.startTime : null;
          const startTime = entry && typeof (entry as PerformanceEntry).startTime === 'number' ? (entry as PerformanceEntry).startTime : null;
          // the mark is still seen by the observer or the poll, as before: the sequences waiting on it never run
          // inside the build's own call
          page.marksMade.set(name, { made_ms: madeMs, start_option: startOpt, start_time: startTime });
        }
      } catch {
        /* hostile */
      }
      return entry;
    };
  }
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'mark') seeMark(cut(entry.name, 200), entry.startTime, 'observer');
        else if (entry.entryType === 'resource') {
          const r = entry as PerformanceResourceTiming;
          if (ownPost(r.name)) continue;
          emit.log('resource', {
            name: cut(r.name, 500),
            type: r.initiatorType,
            start: round3(r.startTime),
            end: round3(r.responseEnd),
            transfer: r.transferSize ?? null,
            encoded: r.encodedBodySize ?? null,
            decoded: r.decodedBodySize ?? null,
            protocol: r.nextHopProtocol ?? null,
            status: (r as unknown as { responseStatus?: number }).responseStatus ?? null,
          });
        }
      }
    });
    try {
      po.observe({ type: 'mark', buffered: true });
      po.observe({ type: 'resource', buffered: true });
    } catch {
      po.observe({ entryTypes: ['mark', 'resource'] });
    }
  } catch (err) {
    emit.log('probe', `no PerformanceObserver: ${errText(err)}`);
  }
  // Marks set before the observer existed, and a safety poll for engines whose observer misses some.
  const pollMarks = (): void => {
    try {
      for (const m of performance.getEntriesByType('mark')) seeMark(cut(m.name, 200), m.startTime, 'poll');
    } catch {
      /* no timeline */
    }
  };
  pollMarks();
  const markTimer = setInterval(() => {
    pollMarks();
    if (page.marks.has('m1:first-play') && page.marks.has('m1:first-interactive-frame')) clearInterval(markTimer);
  }, 250);

  return page;
}

/** The load counter (§5.3 step 5): this page's load number within the run, kept in sessionStorage. */
export function countLoad(run: string | null): { load: number; stored: boolean } {
  if (!run) return { load: 1, stored: false };
  try {
    const key = `m1probe.loads.${run}`;
    const n = (Number(sessionStorage.getItem(key)) || 0) + 1;
    sessionStorage.setItem(key, String(n));
    return { load: n, stored: true };
  } catch {
    return { load: 1, stored: false };
  }
}

/** The run's position (§5.3 step 5), written before every device loss and read by a later load. */
export function readPosition(run: string | null): Record<string, unknown> | null {
  if (!run) return null;
  try {
    const raw = sessionStorage.getItem(`m1probe.pos.${run}`);
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : null;
  } catch {
    return null;
  }
}

export function writePosition(run: string | null, pos: Record<string, unknown>): boolean {
  if (!run) return false;
  try {
    sessionStorage.setItem(`m1probe.pos.${run}`, JSON.stringify(pos));
    return true;
  } catch {
    return false;
  }
}

export function navType(): string | null {
  try {
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    return nav ? String(nav.type) : null;
  } catch {
    return null;
  }
}
