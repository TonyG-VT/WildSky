// What the probe installs at load, before any build script, when a route is set (DESIGN.md §5.3 steps 1–3):
// the rAF, getContext and WebGPU wrappers, the page listeners and the performance observer, and the load count.

import { cut, errText, nowMs, round3 } from './util.ts';

export interface WebGpuNote {
  adapter: boolean | string | null; // false: requestAdapter gave null; a string: its vendor and architecture
  device: boolean;
  configured: boolean;
  format: string | null;
}

export interface Page {
  /** The rAF timestamp of the frame being run, or null outside rAF callbacks (and their microtasks). */
  rafTs(): number | null;
  rafFrames: number; // distinct rAF timestamps seen by the build's callbacks
  contexts: string[];
  webgpu: WebGpuNote;
  firstDeviceAt: number | null;
  deviceLosses: { t: number; reason: string; message: string }[];
  marks: Map<string, number>;
  onMark(name: string, fn: (t: number) => void): void;
  hidden: boolean; // visibilityState was hidden at some point
  visibility(): string;
  cspViolations: number;
  errors: number;
  origRaf: (cb: FrameRequestCallback) => number;
}

export type Emit = (level: string, msg: unknown, t?: number) => void;

function describe(target: unknown): string {
  try {
    if (target && typeof target === 'object' && 'tagName' in target) {
      const el = target as Element;
      const src = (el as HTMLScriptElement).src || (el as HTMLLinkElement).href || '';
      return cut(`${el.tagName.toLowerCase()}${src ? ` ${src}` : ''}`, 500);
    }
  } catch {
    /* hostile */
  }
  return '';
}

export function installPage(emit: Emit): Page {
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

  const page: Page = {
    rafTs: () => current,
    rafFrames: 0,
    contexts: [],
    webgpu: { adapter: null, device: false, configured: false, format: null },
    firstDeviceAt: null,
    deviceLosses: [],
    marks: new Map(),
    onMark: () => {},
    hidden: false,
    visibility: () => document.visibilityState,
    cspViolations: 0,
    errors: 0,
    origRaf,
  };

  // 1. requestAnimationFrame: note each callback's timestamp. It stays the frame's timestamp until a task after
  // the rendering step, so a drawn() in a callback's microtasks still counts as inside it.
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
  window.requestAnimationFrame = wrappedRaf as typeof window.requestAnimationFrame;

  // getContext on both canvas kinds: which context types the page asks for.
  const noteContext = (type: unknown): void => {
    const t = cut(String(type), 40);
    if (!page.contexts.includes(t)) page.contexts.push(t);
  };
  for (const ctor of [w.HTMLCanvasElement, w.OffscreenCanvas] as { prototype: { getContext: (...a: unknown[]) => unknown } }[]) {
    if (!ctor || !ctor.prototype || typeof ctor.prototype.getContext !== 'function') continue;
    const orig = ctor.prototype.getContext;
    ctor.prototype.getContext = function getContext(this: unknown, type: unknown, ...rest: unknown[]) {
      noteContext(type);
      return orig.call(this, type, ...rest);
    };
  }

  // WebGPU: requestAdapter, requestDevice and configure (G4's proof that the page drew through WebGPU).
  const gpuCtor = w.GPU as { prototype?: { requestAdapter?: (...a: unknown[]) => Promise<unknown> } } | undefined;
  if (gpuCtor?.prototype?.requestAdapter) {
    const orig = gpuCtor.prototype.requestAdapter;
    gpuCtor.prototype.requestAdapter = async function requestAdapter(this: unknown, ...a: unknown[]) {
      const adapter = await orig.apply(this, a);
      try {
        if (!adapter) {
          if (page.webgpu.adapter === null) page.webgpu.adapter = false;
        } else {
          const info = (adapter as { info?: { vendor?: string; architecture?: string } }).info;
          page.webgpu.adapter = info ? cut(`${info.vendor ?? ''} ${info.architecture ?? ''}`.trim() || 'adapter', 200) : true;
        }
      } catch {
        page.webgpu.adapter = true;
      }
      return adapter;
    };
  }
  const adapterCtor = w.GPUAdapter as { prototype?: { requestDevice?: (...a: unknown[]) => Promise<unknown> } } | undefined;
  if (adapterCtor?.prototype?.requestDevice) {
    const orig = adapterCtor.prototype.requestDevice;
    adapterCtor.prototype.requestDevice = async function requestDevice(this: unknown, ...a: unknown[]) {
      const device = await orig.apply(this, a);
      if (device) {
        page.webgpu.device = true;
        if (page.webgpu.adapter === null || page.webgpu.adapter === false) page.webgpu.adapter = true;
        if (page.firstDeviceAt === null) page.firstDeviceAt = nowMs();
        emit('webgpu', { device: true });
        try {
          const lost = (device as { lost?: Promise<{ reason?: string; message?: string }> }).lost;
          if (lost && typeof lost.then === 'function') {
            void lost.then((info) => {
              const note = { t: round3(nowMs()), reason: cut(String(info?.reason ?? ''), 100), message: cut(String(info?.message ?? ''), 500) };
              page.deviceLosses.push(note);
              emit('webgpu-device-lost', note);
            });
          }
        } catch {
          /* hostile */
        }
      }
      return device;
    };
  }
  const ctxCtor = w.GPUCanvasContext as { prototype?: { configure?: (...a: unknown[]) => unknown } } | undefined;
  if (ctxCtor?.prototype?.configure) {
    const orig = ctxCtor.prototype.configure;
    ctxCtor.prototype.configure = function configure(this: unknown, ...a: unknown[]) {
      const out = orig.apply(this, a);
      page.webgpu.configured = true;
      try {
        const fmt = (a[0] as { format?: unknown } | undefined)?.format;
        if (typeof fmt === 'string') page.webgpu.format = cut(fmt, 60);
      } catch {
        /* hostile */
      }
      return out;
    };
  }

  // 2. Listeners.
  window.addEventListener(
    'securitypolicyviolation',
    (e: SecurityPolicyViolationEvent) => {
      page.cspViolations++;
      emit('csp', {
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
        emit('error', { message: cut(e.message ?? '', 1000), file: cut(e.filename ?? '', 300), line: e.lineno ?? null, col: e.colno ?? null });
      } else {
        emit('error', { resource: describe(e.target) || 'unknown' });
      }
    },
    true,
  );
  window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
    page.errors++;
    emit('unhandledrejection', { reason: errText(e.reason) });
  });
  document.addEventListener('visibilitychange', () => {
    const v = document.visibilityState;
    if (v === 'hidden') page.hidden = true;
    emit('visibility', v);
  });
  if (document.visibilityState === 'hidden') page.hidden = true;

  // The performance observer: marks (m1:first-interactive-frame and the rest) and resources.
  const markFns = new Map<string, ((t: number) => void)[]>();
  page.onMark = (name, fn): void => {
    const t = page.marks.get(name);
    if (t !== undefined) {
      fn(t);
      return;
    }
    const list = markFns.get(name) ?? [];
    list.push(fn);
    markFns.set(name, list);
  };
  const seeMark = (name: string, t: number): void => {
    if (page.marks.has(name)) return;
    page.marks.set(name, t);
    emit('mark', name, t);
    for (const fn of markFns.get(name) ?? []) {
      try {
        fn(t);
      } catch {
        /* a sequence's own error shows elsewhere */
      }
    }
    markFns.delete(name);
  };
  try {
    const po = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.entryType === 'mark') seeMark(cut(entry.name, 200), entry.startTime);
        else if (entry.entryType === 'resource') {
          const r = entry as PerformanceResourceTiming;
          emit('resource', {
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
    emit('probe', `no PerformanceObserver: ${errText(err)}`);
  }
  // Marks set before the observer existed, and a safety poll for engines whose marks the observer misses.
  const pollMarks = (): void => {
    try {
      for (const m of performance.getEntriesByType('mark')) seeMark(cut(m.name, 200), m.startTime);
    } catch {
      /* no timeline */
    }
  };
  pollMarks();
  page.onMark('m1:first-play', () => {});
  const markTimer = setInterval(() => {
    pollMarks();
    if (page.marks.has('m1:first-play') && page.marks.has('m1:first-interactive-frame')) clearInterval(markTimer);
  }, 250);

  return page;
}

/** The load counter (§5.3 step 3): this page's load number within the run, kept in sessionStorage. */
export function countLoad(run: string | null): number {
  if (!run) return 1;
  try {
    const key = `m1probe.loads.${run}`;
    const n = (Number(sessionStorage.getItem(key)) || 0) + 1;
    sessionStorage.setItem(key, String(n));
    return n;
  } catch {
    return 1;
  }
}
