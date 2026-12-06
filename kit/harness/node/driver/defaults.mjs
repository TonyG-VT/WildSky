// The driver's own settings: values the spec doesn't give, where kit/harness/DESIGN.md chose one (each
// labelled with its gap number in DESIGN.md §16), plus Chrome's switches and the tools' paths. Every
// number the spec gives comes from kit data instead (driver/kit.mjs), never from here.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
export const NODE_DIR = join(here, '..');
export const MACOS_DIR = join(NODE_DIR, 'macos');

export const TOOLS = Object.freeze({
  python: '/opt/homebrew/bin/python3',
  ffmpeg: '/opt/homebrew/bin/ffmpeg',
  ffprobe: '/opt/homebrew/bin/ffprobe',
  xcrun: '/usr/bin/xcrun',
  devToolsSecurity: '/usr/sbin/DevToolsSecurity',
  security: '/usr/bin/security',
  pmset: '/usr/bin/pmset',
  systemProfiler: '/usr/sbin/system_profiler',
  ps: '/bin/ps',
  cc: '/usr/bin/cc',
  footprint: join(MACOS_DIR, 'footprint.py'),
  gpustat: join(MACOS_DIR, 'gpustat.py'),
  gpuproc: join(MACOS_DIR, 'gpuproc.py'),
  sandbox: join(MACOS_DIR, 'sandbox.py'),
  disclaimSource: join(MACOS_DIR, 'disclaim.c'),
});

export const GAPS = Object.freeze({
  // gap 32: capture_routes.recording gives no video size.
  video: { w: 1920, h: 1080 },
  // gap 23: measurement.machine gives no idle thresholds. CPU is the whole machine's busy share.
  idle: { cpu_pct: 5, gpu_pct: 10, wait_s: 600, window_s: 10 },
  // gap 29: measurement.frame_times gives no cross-check tolerance.
  crossCheck: { count_share: 0.01, p95_ms: 1 },
  // §7.5: the share of a traced phase's probe frames that its trace must see, or the gpu run is void (a trace
  // that started late under load measured part of the phase; Changes during build, Integration item 14).
  traceCover: 0.99,
  // gap 26: the iokit method's sampling rate.
  iokit_hz: 20,
  // gap 26: the gpu-process-time method's sampling rate (gpuproc.py watch): the GPU process's own GPU time read this
  // many times a second through each R9 phase (review finding, 2026-11-05).
  gpuproc_hz: 20,
  // §7.9: a void run is retried up to twice.
  voidRetries: 2,
});

// §5.10: the probe's burst, which tells the driver which process is the tab.
export const BURST = Object.freeze({ settle_ms: 250 });

// §7.1: Chrome's switches. Chrome's own OS sandbox stays on (launch.mjs: Playwright's chromiumSandbox), except
// inside tools/sandbox/run.sh, where it can't start and the outer sandbox confines Chrome instead.
export const CHROME = Object.freeze({
  always: ['--autoplay-policy=no-user-gesture-required'],
  // Playwright's own defaults dropped from every Chrome and Chromium launch: --enable-unsafe-swiftshader lets a
  // failed hardware start fall back to SwiftShader's software WebGL, which would measure a build drawn on the CPU
  // (review finding, 2026-11-05: without it a failed start gives no WebGL at all, and the run is void, session.mjs)
  alwaysDrop: ['--enable-unsafe-swiftshader'],
  // gates, G6-stability, BOC-68: no GPU-process crash stops the page from getting a new device.
  crashable: ['--disable-gpu-process-crash-limit', '--disable-domain-blocking-for-3d-apis'],
  headless: ['--enable-gpu', '--use-angle=metal'],
  // Playwright's own Chromium needs this for WebGPU when headless (proofs_before_1_0_0); Google Chrome doesn't
  // (checked 2026-11-05 on Chrome 158 with the sandbox on), so Chrome runs without it, nearer to "as shipped"
  chromiumHeadless: ['--enable-unsafe-webgpu'],
  // Measured jobs run Chrome as shipped: Playwright's three anti-throttling switches come off.
  measuredDrop: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding'],
  proxy: (url) => [`--proxy-server=${url}`, '--proxy-bypass-list=<-loopback>',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-background-networking',
    '--disable-component-update', '--no-first-run', '--no-default-browser-check'],
});

// G9 (§9.3): the hosts Chrome itself connects to under the proxy switches above, from a blank page with no build,
// so a refused connection to one of them isn't counted as the build's unless the page asked for it. Any other
// refused target counts against the build. A host Chrome is later seen to reach by itself goes on this list,
// with the version and the date, and m1 report runs again on the saved runs.
export const CHROME_OWN_HOSTS = Object.freeze({
  recorded: [
    { chrome: '156.0.8078.74', date: '2026-11-02', how: 'headed and headless, blank page, §6.5 switches', hosts: ['www.google.com:443', 'www.gstatic.com:443', 'accounts.google.com:443', 'update.googleapis.com:443'] },
    { chrome: '158.0.8127.18', date: '2026-11-05', how: "headless, every m1 job on the stand-in build (the proxy logs of integration3's Chrome runs)", hosts: ['www.google.com:443', 'www.gstatic.com:443', 'accounts.google.com:443', 'update.googleapis.com:443'] },
    { chromium: '156.0.8078.4', date: '2026-11-05', how: "headless, Playwright's Chromium, every check job on the stand-in build (integration3); its component updater also asks for http://update.googleapis.com/service/update2/json through the proxy", hosts: ['www.google.com:443', 'www.gstatic.com:443', 'accounts.google.com:443', 'update.googleapis.com:443', 'update.googleapis.com:80'] },
  ],
  hosts: ['www.google.com:443', 'www.gstatic.com:443', 'accounts.google.com:443', 'update.googleapis.com:443', 'update.googleapis.com:80'],
});

// §6.5: Firefox's proxy prefs (Firefox is the replay check's stand-in, gap 30).
export const FIREFOX_PROXY_PREFS = (host, port) => ({
  'network.proxy.type': 1,
  'network.proxy.ssl': host,
  'network.proxy.ssl_port': port,
  'network.proxy.http': host,
  'network.proxy.http_port': port,
  'network.proxy.allow_hijacking_localhost': true,
  'network.proxy.no_proxies_on': '',
  'media.peerconnection.enabled': false,
  'security.enterprise_roots.enabled': true,
});

// §7.5: Chrome trace categories. The design's four, plus the two the driver needs to read the result:
// toplevel (each thread's tasks, for the GPU process's task time) and blink.user_timing (the driver's sync
// marks, which tie trace time to page time). Frames come from PipelineReporter, in
// disabled-by-default-devtools.timeline.frame.
export const TRACE = Object.freeze({
  frames: ['disabled-by-default-devtools.timeline.frame', 'blink.user_timing'],
  gpu: ['gpu', 'disabled-by-default-gpu.service', 'viz', 'disabled-by-default-devtools.timeline.frame',
    'toplevel', 'blink.user_timing'],
  // GPU-process threads that only carry messages or the tracer itself, left out of its task time.
  quietThreads: [/^Chrome_ChildIOThread$/, /^PerfettoTrace$/, /^HangWatcher$/, /^StackSamplingProfiler$/],
});

// §7.6: the video encoder.
export const VIDEO = Object.freeze({ preset: 'slow', pix_fmt: 'yuv420p' });

// How long the driver waits for things that have no spec number (each is also a flag where it matters).
export const WAITS = Object.freeze({
  launch_ms: 60_000,
  goto_ms: 120_000,
  window_fit_tries: 6,
  end_grace_ms: 30_000,
  trace_end_ms: 120_000,
});
