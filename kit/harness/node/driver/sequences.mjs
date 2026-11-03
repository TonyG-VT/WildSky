// The driver's table of the probe's sequences (kit/harness/DESIGN.md §5.7): which job runs each, in which
// browsers and tiers, and what the driver does for it besides launching (touch, GPU crashes, stills,
// screenshots). The probe's own registry (probe/src/sequences.ts) is what runs; this table only says how
// the driver sets each run up, and test/driver-and-measure/units.test.mjs checks it against the
// registry (every id, its mode, its device and whether it is stepped), so the two can't drift apart.
//
// Route ids, tiers and route kinds come from kit data (capture_routes.routes), never from here.

// The check runs the gates read (§9.3), one entry per sequence id. browsers: where each runs by default
// (G6's losses and G10's response and baseline in Chrome and WebKit, everything else in Chrome); tiers: the
// top tier, plus the lowest for g1-roof-barrel-grass (G1: "once more at the lowest tier", gap 37).
const CHECK = [
  ...['g1-roof-barrel-grass', 'g1-roof-grass-barrel', 'g1-barrel-roof-grass', 'g1-barrel-grass-roof', 'g1-grass-roof-barrel',
    'g1-grass-barrel-roof', 'g1-pair-roof-barrel', 'g1-pair-barrel-grass'].map((id) => ({ id, tiers: id === 'g1-roof-barrel-grass' ? ['top', 'lowest'] : ['top'] })),
  { id: 'g2-keys', device: 'keys' },
  { id: 'g2-pad', device: 'pad' },
  { id: 'g2-touch', device: 'touch' },
  { id: 'g2-targets', device: 'touch' },
  { id: 'g3-skip', device: 'keys' },
  { id: 'g6-loss-load', crash: true, shots: 'g6', browsers: ['chrome', 'webkit'] },
  { id: 'g6-loss-follow', crash: true, shots: 'g6', browsers: ['chrome', 'webkit'] },
  { id: 'g6-loss-chimes', crash: true, shots: 'g6', browsers: ['chrome', 'webkit'] },
  { id: 'g10-response', device: 'keys', browsers: ['chrome', 'webkit'] },
  { id: 'g10-baseline', device: 'keys', browsers: ['chrome', 'webkit'] },
  { id: 'g10-falls' },
  { id: 'g10-jump', stepped: true },
  { id: 'g12-ladder', shots: 'g12' },
  { id: 'g12-merge' },
  { id: 'g12-decline' },
  { id: 'g14-sweep', stepped: true },
  { id: 'g14-spots-keys', device: 'keys' },
  { id: 'g14-spots-pad', device: 'pad' },
  { id: 'g14-spots-touch', device: 'touch' },
  { id: 'g15-close', stepped: true },
  { id: 'k14-pointing', device: 'keys' },
  // the routes' check runs: R7, R8 and R9 (G5's R9 check run; G10 and G14 read every check run)
  { id: 'R7-playthrough', route: true },
  { id: 'R8-help', route: true },
  { id: 'R9-busiest', route: true },
].map((s) => ({ job: 'check', mode: 'check', device: null, stepped: false, crash: false, shots: null, browsers: ['chrome'], tiers: ['top'], route: false, ...s }));

const OTHER = [
  { id: 'warm-measure', job: 'warm', mode: 'measure' },
  { id: 'gpu-r9', job: 'gpu', mode: 'measure' },
  { id: 'gpu-r9-lowest', job: 'gpu', mode: 'measure', tiers: ['lowest'] },
  { id: 'download', job: 'download', mode: 'measure' },
  { id: 'load-check', job: 'load-check', mode: 'check' },
  { id: 'golden', job: 'golden', mode: 'measure', browsers: ['chrome', 'webkit', 'firefox'] },
  { id: 'builder-check', job: 'builder-check', mode: 'check' },
].map((s) => ({ device: null, stepped: false, crash: false, shots: null, browsers: ['chrome'], tiers: ['top'], route: false, ...s }));

export const SEQUENCES = Object.freeze([...CHECK, ...OTHER].map((s) => Object.freeze(s)));

const BY_ID = new Map(SEQUENCES.map((s) => [s.id, s]));

export const JOBS = Object.freeze(['warm', 'gpu', 'download', 'load-check', 'capture', 'check', 'golden']);

// The job's lock kind (§7.10): measured runs, captures and check runs.
export const LOCK_KIND = Object.freeze({ warm: 'measured', gpu: 'measured', download: 'measured', 'load-check': 'check', capture: 'capture', check: 'check', golden: 'check' });

// §7.1: the headed jobs; the rest are headless.
export const HEADED = Object.freeze(new Set(['warm', 'gpu', 'download', 'load-check']));
// §7.1: the measured jobs, which run Chrome as shipped (Playwright's anti-throttling switches off).
export const MEASURED = Object.freeze(new Set(['warm', 'gpu', 'download']));
// §7.1: warm and gpu open the three other tabs first.
export const OTHER_TABS = Object.freeze(new Set(['warm', 'gpu']));

// A capture route's id, as kit data names it (R1-vista … R9-busiest).
export function isRoute(kit, id) {
  return Boolean(kit?.routes && Object.prototype.hasOwnProperty.call(kit.routes, id));
}

// The sequence entry for an id, or null. Capture routes are entries of their own (job capture), with the
// tiers kit data gives (capture_routes.routes[].tier; R9 at both tiers, gap 35).
export function sequence(kit, id, job = null) {
  if (job === 'capture' || (!BY_ID.has(id) && isRoute(kit, id))) {
    if (!isRoute(kit, id)) return null;
    const r = kit.routes[id];
    const tiers = Array.isArray(r.tiers) && r.tiers.length ? r.tiers.slice() : ['top'];
    return { id, job: 'capture', mode: 'capture', device: null, stepped: true, crash: false, shots: null, browsers: ['chrome'], tiers, route: true };
  }
  return BY_ID.get(id) ?? null;
}

// The sequences a job runs for `--sequence all`.
export function sequencesFor(kit, job) {
  if (job === 'capture') return Object.keys(kit?.routes ?? {}).map((id) => sequence(kit, id, 'capture'));
  return SEQUENCES.filter((s) => s.job === job);
}

// Captions are hidden in every capture except R7 and R8 (capture_routes.recording: "Captions are hidden
// except in R7 and R8"); R7 and R8 carry the mixed sound (capture_routes.recording). Both are read from the
// route's number, which kit data's route ids carry (R<n>-…).
export function routeNumber(id) {
  const m = /^R([1-9])-/.exec(String(id));
  return m ? Number(m[1]) : null;
}
export const CAPTION_ROUTES = Object.freeze(new Set([7, 8]));
export const SOUND_ROUTES = Object.freeze(new Set([7, 8]));
export function captionsShown(id) {
  return CAPTION_ROUTES.has(routeNumber(id));
}
export function soundMixed(id) {
  return SOUND_ROUTES.has(routeNumber(id));
}
