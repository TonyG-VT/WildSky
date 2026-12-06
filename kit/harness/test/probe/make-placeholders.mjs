#!/usr/bin/env node
// Writes the probe unit's placeholder files (kit/harness/DESIGN.md §1 and §3): fixtures/placeholder/bot.json
// and fixtures/placeholder/routes/<route>.json for the capture routes, R1-vista to R7-playthrough, R9-busiest
// and R10-bakery (kit 1.0.0, M1 and M2). They are TEST VALUES ONLY, on the
// placeholder ground (fixtures/placeholder/anchors.json, whose SHA-256 is their ground_sha256), so the
// formats, `m1 kit-data --check` and the probe's tests have something to run on. The lead makes the real
// kit/routes/ on the ground asset (§15). The fake page in test/probe/page/ uses the same placeholder world.
//
//   node kit/harness/test/probe/make-placeholders.mjs [--check]
//
// --check writes nothing and exits 1 when a file on disk differs from what this script makes.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const harness = join(here, '..', '..');
const placeholder = join(harness, 'fixtures', 'placeholder');
const ground = readFileSync(join(placeholder, 'anchors.json'));
const groundSha = createHash('sha256').update(ground).digest('hex');
const nodes = JSON.parse(ground.toString('utf8')).ground.nodes;
const A = (id) => nodes[`anchor.${id}`].p;
const ABOUT =
  'TEST VALUES ONLY, made by kit/harness/test/probe/make-placeholders.mjs on the placeholder ground (fixtures/placeholder/anchors.json, whose SHA-256 is ground_sha256). A stand-in for the lead\'s kit/routes/ (kit/harness/DESIGN.md sections 3 and 15), so the formats, m1 kit-data --check and the probe\'s tests have something to run on. Not the lead\'s routes, which are made on the ground asset.';

const p = (points, on = 'ground', speed = 'run') => ({ points, on, speed });

// ---- the bot file (BotFile) -----------------------------------------------------------------------------
// The placeholder world: the roost at the origin facing +Z, the player's start 12 m in front of it, the
// trellis on the east wall of the bakery (whose roof is 3.6 m up), the barrel to the south-east, the long
// grass to the north. Paths end within home_m of anchor.roost where they take followers home.
const trellisBottom = A('trellis_bottom');
const trellisTop = A('trellis_top');
const bot = {
  format: 'm1-bot/1',
  about: ABOUT,
  ground_sha256: groundSha,
  paths: {
    'start-roost': p([[0, 0, 8], [0, 0, 4]]),
    'roost-yard': p([[-6, 0, 4], [-12, 0, 3], [-18, 0, 2]]),
    'yard-trellis': p([[-20, 0, 1.2], [trellisBottom[0] + 0.4, 0, trellisBottom[2]]], 'ground', 'walk'),
    'roof-pair': p([[-22.6, 3.6, 0.6], [-23.6, 3.6, 0]], 'roof', 'walk'),
    'roof-trellis': p([[-22.4, 3.6, 1], [trellisTop[0] - 0.2, 3.6, trellisTop[2]]], 'roof', 'walk'),
    'trellis-roost': p([[-18, 0, 2], [-10, 0, 3], [-1.4, 0, 1.4]]),
    'roost-barrel': p([[6, 0, 6], [13, 0, 11], [16.5, 0, 13.5]]),
    'barrel-push': p([[17.5, 0, 14.5], [21, 0, 18]], 'ground', 'walk'),
    'barrel-roost': p([[14, 0, 12], [6, 0, 5], [1.2, 0, 1.4]]),
    'roost-grass': p([[3, 0, 3], [2, 0, -6], [0, 0, -12.5]]),
    'grass-roost': p([[1, 0, -10], [2, 0, -4], [0.6, 0, -1.6]]),
    'edge-grass': p([[18, 0, -6], [8, 0, -13], [1, 0, -15]]),
  },
  // g10-jump: the step down to the bank's terrace (1.5 m lower, south of z -16 and east of x 14 in the fake
  // world), run off at right angles
  jumps: {
    coyote: [
      { id: 'terrace.1', from: [17, 0, -12], dir: [0, 0, -1] },
      { id: 'terrace.2', from: [20, 0, -12], dir: [0, 0, -1] },
    ],
    buffer: [
      { id: 'terrace.1', from: [17, 0, -12], dir: [0, 0, -1] },
      { id: 'terrace.2', from: [20, 0, -12], dir: [0, 0, -1] },
    ],
  },
  // K14: from at-roost's spot (0, 0, 4); each goal is the nearest group's goal point by askWay's rule
  // (kit/roost-core/DESIGN.md, The way), with every margin wider than the long grass's 2 m wander
  k14_spots: [
    { id: 'k14.01', at: [-12, 0, 3], goal: 'roof', path: [[-6, 0, 4], [-12, 0, 3]] },
    { id: 'k14.02', at: [-8, 0, 6], goal: 'roof', path: [[-8, 0, 6]] },
    { id: 'k14.03', at: [10, 0, 10], goal: 'barrel', path: [[10, 0, 10]] },
    { id: 'k14.04', at: [14, 0, 6], goal: 'barrel', path: [[7, 0, 5], [14, 0, 6]] },
    { id: 'k14.05', at: [6, 0, 12], goal: 'barrel', path: [[6, 0, 12]] },
    { id: 'k14.06', at: [0, 0, -8], goal: 'long-grass', path: [[3, 0, 3], [3, 0, -4], [0, 0, -8]] },
    { id: 'k14.07', at: [4, 0, -10], goal: 'long-grass', path: [[3, 0, 3], [4, 0, -4], [4, 0, -10]] },
    { id: 'k14.08', at: [-6, 0, -6], goal: 'long-grass', path: [[-3, 0, 3], [-5, 0, -2], [-6, 0, -6]] },
    { id: 'k14.09', at: [-14, 0, -4], goal: 'roof', path: [[-4, 0, 4], [-10, 0, 0], [-14, 0, -4]] },
    { id: 'k14.10', at: [8, 0, -4], goal: 'long-grass', path: [[3, 0, 3], [8, 0, -4]] },
  ],
};

// ---- the route files (RouteFile) --------------------------------------------------------------------------
const cam = (t_ms, position, target, fov = 50) => ({ t_ms, position, target, fov });
const stills12 = (prefix, ms) => Array.from({ length: 12 }, (_, i) => ({ name: `${prefix}-${String(i + 1).padStart(2, '0')}`, at_ms: Math.round(((i + 0.5) * ms) / 12) }));
const part = (o) => ({ setup: o.setup, tier: o.tier ?? 'top', ms: o.ms ?? null, camera: o.camera ?? null, walk: o.walk ?? [], inputs: o.inputs ?? [], bot: o.bot ?? null, stills: o.stills ?? [], crops: o.crops ?? [], ...(o.moments ? { moments: o.moments } : {}) });
const route = (id, parts, critic_stills = [], expected = {}) => ({ format: 'm1-route/1', about: ABOUT, route: id, ground_sha256: groundSha, parts, critic_stills, expected });

const r1Camera = {
  samples: [
    cam(0, [0, 1.6, 3], [0, 1.1, 0]),
    cam(6000, [0, 4, 9], [0, 0.5, -8]),
    cam(12000, [0, 10, 18], [0, 0, -28]),
    cam(16000, [6, 13, 20], [20, -4, -34]),
    cam(20000, [8, 14, 20], [-700, 60, -900]),
  ],
  auto: [],
};
const r2Walk = [{ at_ms: 0, points: [[-2, 0, -16], [-5, 0, -20], [-3, 0, -25], [2, 0, -27]], speed: 0.8 }];
const r2Camera = {
  samples: [
    cam(0, [3, 0.6, -14], [0, 0.4, -14]),
    cam(8000, [0, 0.7, -17], [-4, 0.4, -19]),
    cam(16000, [-1, 1.1, -19.5], [-4, 0.4, -24]),
    cam(25000, [-2, 1.2, -22], [2, 0.4, -27]),
  ],
  auto: [],
};
// R10's walk: the yard gate (anchor.yard_gate), the door, round the room past the oven and back out.
const R10_WALK = [[-6, 0, 4], [-12, 0, 3], A('yard_gate'), [-20, 0, -1], [-22, 0, -0.8], [-23.4, 0, 0.4], [-22.4, 0, 0.6], [-22, 0, -0.8], [-20, 0, -1], [-19.2, 0, 0.4]];
const R10_SPEED = 1; // m/s: about 32 s in all (the route's "about 30 to 45" seconds)
// The piece time, in whole ms, at which a walk from `from` at `speed` is `frac` of the way along its leg into
// points[i] (the leg from points[i - 1], or from `from` for i 0).
function alongMs(from, points, speed, i, frac) {
  const path = [from, ...points];
  const leg = (k) => Math.hypot(path[k + 1][0] - path[k][0], path[k + 1][1] - path[k][1], path[k + 1][2] - path[k][2]);
  let d = 0;
  for (let k = 0; k < i; k++) d += leg(k);
  return Math.round(((d + frac * leg(i)) / speed) * 1000);
}
const routes = {
  'R1-vista': route(
    'R1-vista',
    [part({ setup: 'at-roost', ms: 20000, camera: r1Camera, stills: stills12('r1', 20000), crops: [
      { name: 'chalk-board', still: 'r1-02', anchor: 'anchor.chalk_board', size: [480, 270] },
      { name: 'rafi', still: 'r1-01', body: 'rafi', size: [360, 480] },
    ] })],
    ['r1-01', 'r1-06', 'r1-12'],
  ),
  'R2-grass-walk': route(
    'R2-grass-walk',
    [part({ setup: 'grass-four-following', ms: 25000, camera: r2Camera, walk: r2Walk, stills: stills12('r2', 25000), crops: [
      { name: 'gearling-07', still: '*', body: 'gearling.07', size: [360, 360] },
      { name: 'grass', still: 'r2-06', rect: [560, 450, 480, 270] },
    ] })],
    ['r2-03', 'r2-08'],
  ),
  'R3-homecoming': route(
    'R3-homecoming',
    [part({
      setup: 'seven-at-roost',
      ms: null,
      camera: { samples: [cam(0, [-5, 2.2, 7], [0, 1, 0]), cam(20000, [0, 2, 6.5], [0.8, 0.9, 0]), cam(40000, [5, 2.2, 6], [1.8, 1, 0])], auto: [] },
      walk: [{ at_ms: 0, points: [[0, 0, 2]], speed: 1 }],
      stills: 'r3-events',
      crops: [{ name: 'chalk-board', still: '*', anchor: 'anchor.chalk_board', size: [480, 270] }],
    })],
    ['perch-7', 'chime-10', 'after-cheer'],
  ),
  'R4-edge': route(
    'R4-edge',
    [part({
      setup: 'edge-walk',
      ms: 20000,
      camera: { samples: [cam(0, [24, -0.5, 6], [21.5, 0, 0]), cam(7000, [24.5, -1.5, -2], [21.5, -0.5, -8]), cam(14000, [26, -4, -10], [36, -12, -20]), cam(20000, [18, 2, -10], [17, -1.5, -20])], auto: [] },
      walk: [{ at_ms: 0, points: [[21.5, 0, -4], A('edge_walk_end')], speed: 0.95 }],
      stills: stills12('r4', 20000),
      crops: [{ name: 'edge', still: 'r4-04', rect: [0, 300, 640, 360] }],
    })],
    ['r4-04', 'r4-10'],
  ),
  'R5-tassel': route(
    'R5-tassel',
    [part({
      setup: 'at-roost',
      ms: 20000,
      camera: { samples: [cam(0, [-3, 2.5, 10], [-5, 1, 4]), cam(20000, [-6, 3, 11], [-11, 0.8, 3])], auto: [] },
      walk: [
        { at_ms: 0, points: [[-6, 0, 5]], speed: 1.5 },
        { at_ms: 8000, points: [[-12, 0, 3]], speed: 1.2 },
      ],
      inputs: [{ at_ms: 5000, action: 'call_tassel', hold_ms: 100 }],
      stills: stills12('r5', 20000),
      crops: [{ name: 'tassel', still: '*', body: 'tassel', size: [300, 300] }],
    })],
    ['r5-04', 'r5-09'],
    { ask_way_goal: 'roof' }, // from (-6, 0, 5): the trellis's foot is nearer than any long-grass Gearling by over 15 m
  ),
  'R6-lowest': route(
    'R6-lowest',
    [
      part({ setup: 'at-roost', tier: 'lowest', ms: 12000, camera: { samples: r1Camera.samples.filter((s) => s.t_ms <= 12000), auto: [] }, stills: stills12('r6a', 12000).slice(0, 6).map((s, i) => ({ name: `r6-${String(i + 1).padStart(2, '0')}`, at_ms: Math.round(((i + 0.5) * 12000) / 6) })) }),
      part({ setup: 'grass-four-following', tier: 'lowest', ms: 13000, camera: { samples: r2Camera.samples.filter((s) => s.t_ms <= 13000), auto: [] }, walk: r2Walk, stills: Array.from({ length: 6 }, (_, i) => ({ name: `r6-${String(i + 7).padStart(2, '0')}`, at_ms: Math.round(((i + 0.5) * 13000) / 6) })) }),
    ],
    ['r6-02', 'r6-09'],
  ),
  'R7-playthrough': route('R7-playthrough', [part({ setup: 'start', bot: 'full' })]),
  'R9-busiest': route(
    'R9-busiest',
    ['top', 'lowest'].map((tier) =>
      part({
        setup: 'all-following',
        tier,
        ms: 45000,
        camera: {
          samples: [cam(30000, [-4, 3, 12], [0, 1, 2]), cam(37000, [0, 3.2, 13], [0, 1, 2]), cam(45000, [4, 3, 12], [0, 1, 2])],
          auto: [[0, 30000]],
        },
        walk: [{ at_ms: 0, points: [[-6, 0, -15], [-18, 0, 2], [-8, 0, 5], [0, 0, 5]], speed: 1.8 }],
      }),
    ),
  ),
  // R10 (capture_routes.routes[R10-bakery]): from at-roost's spot (0, 0, 4) to the yard, in through the yard
  // gate and the door (the placeholder bakery's door node, on the yard-facing wall at x -21), round the room
  // past the oven and back out through the door into the yard, nobody following; the automatic camera
  // throughout (camera null), no stills, and ms null: until the walk settles. Its moments are K27's frames
  // (kit/m1-scoring.yaml, K27-bakery-light), in part time: on the way in, in the room by the oven, and on the
  // way back out.
  'R10-bakery': route('R10-bakery', [part({ setup: 'at-roost', walk: [{ at_ms: 0, points: R10_WALK, speed: R10_SPEED }], moments: [
    { name: 'way-in', at_ms: alongMs([0, 0, 4], R10_WALK, R10_SPEED, 4, 0.5) },
    { name: 'room', at_ms: alongMs([0, 0, 4], R10_WALK, R10_SPEED, 5, 1) },
    { name: 'way-out', at_ms: alongMs([0, 0, 4], R10_WALK, R10_SPEED, 8, 0.5) },
  ] })]),
};

// ---- write ------------------------------------------------------------------------------------------------
const files = { [join(placeholder, 'bot.json')]: bot };
for (const [id, f] of Object.entries(routes)) files[join(placeholder, 'routes', `${id}.json`)] = f;
const check = process.argv.includes('--check');
let differs = 0;
for (const [abs, value] of Object.entries(files)) {
  const text = `${JSON.stringify(value, null, 1)}\n`;
  if (check) {
    if (!existsSync(abs) || readFileSync(abs, 'utf8') !== text) {
      process.stderr.write(`${abs} differs\n`);
      differs++;
    }
  } else {
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, text);
    process.stdout.write(`${abs}\n`);
  }
}
process.exit(differs ? 1 : 0);
