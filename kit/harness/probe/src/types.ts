// Shapes the probe reads and writes. They follow kit/harness/DESIGN.md: §3 (kit data, route and bot files),
// §4 (the hook's state and events), §5 (the probe) and kit/roost-core/DESIGN.md (the golden job).

export type V3 = [number, number, number];
export type XZ = [number, number];

export type Action =
  | 'move_forward'
  | 'move_back'
  | 'move_left'
  | 'move_right'
  | 'walk'
  | 'jump'
  | 'call_tassel'
  | 'tap_tassel'
  | 'skip_camera_help'
  | 'start';

export type TouchDoes = 'start' | 'jump' | 'call_tassel' | 'tap_tassel' | 'skip_camera_help';
export type DeviceName = 'pad' | 'keys' | 'touch';
export type ModeName = 'measure' | 'check' | 'capture';
export type Group = 'home' | 'roof' | 'barrel' | 'long-grass';

export interface Capsule {
  r: number;
  h: number;
  base: 'feet' | 'centre';
}

/** kit-data.json (DESIGN.md §3). Only the parts the probe reads are typed strictly. */
export interface KitData {
  format: 'm1-kit-data/1';
  hook_version: string;
  placeholder: boolean;
  sources?: { path: string; sha256: string }[];
  missing?: string[];
  title?: string;
  start_background?: string;
  window: { w: number; h: number; dpr: number };
  ids: {
    gearlings: string[];
    perches: string[];
    tally?: string[];
    groups: Record<Group, string[]>;
    lines?: string[];
    sounds?: string[];
    anchors?: string[];
    setups: string[];
    routes: string[];
    event_types?: string[];
    state_fields?: string[];
    functions?: string[];
    switches?: string[];
    marks?: string[];
    gates?: string[];
    report_fields?: string[];
  };
  inputs: {
    keys: Partial<Record<Action, string[]>>;
    pad: Partial<Record<Action, number>>;
    touch: TouchDoes[];
  };
  n: Record<string, number>;
  routes: Record<string, { kind: string; tiers: ('top' | 'lowest')[]; seconds: number | null; setups: string[] }>;
  setups?: Record<string, { offers: boolean; reached: boolean; followers: string[] }>;
  anchors: Record<string, { p: V3; yaw: number }>;
  perch_spots?: V3[];
  edge_points: V3[];
  shapes?: { tassel: Capsule; rafi: Capsule; player: Capsule; gearlings: Record<string, { gltf: string; node: string }> };
  route_files?: Record<string, string>;
  bot_file?: string;
  golden?: string[];
}

export interface CamSample {
  t_ms: number;
  position: V3;
  target: V3;
  fov: number;
}

export interface RouteInput {
  at_ms: number;
  action: Action | 'tap';
  hold_ms?: number;
  at?: V3;
}

export interface RouteCrop {
  name: string;
  still: string; // a still's name, or '*'
  rect?: [number, number, number, number]; // CSS px: x, y, w, h
  body?: string;
  anchor?: string;
  size?: [number, number]; // CSS px
}

export interface RoutePart {
  setup: string;
  tier: 'top' | 'lowest';
  ms: number | null; // null: until the bot's plan ends
  camera: { samples: CamSample[]; auto: [number, number][] } | null;
  walk: { at_ms: number; points: V3[]; speed: number }[];
  inputs: RouteInput[];
  bot: string | null;
  stills: { name: string; at_ms: number }[] | 'r3-events';
  crops: RouteCrop[];
}

export interface RouteFile {
  format: 'm1-route/1';
  route: string;
  ground_sha256: string;
  parts: RoutePart[];
  expected?: { ask_way_goal?: 'roof' | 'barrel' | 'long-grass' | 'roost' };
}

export type BotPathName =
  | 'start-roost'
  | 'roost-yard'
  | 'yard-trellis'
  | 'roof-pair'
  | 'roof-trellis'
  | 'trellis-roost'
  | 'roost-barrel'
  | 'barrel-push'
  | 'barrel-roost'
  | 'roost-grass'
  | 'grass-roost'
  | 'edge-grass';

export interface BotPath {
  points: V3[];
  on: 'ground' | 'roof' | 'trellis';
  speed: 'run' | 'walk';
}

export interface JumpSpot {
  id: string;
  from: V3;
  dir: V3;
}

export interface BotFile {
  format: 'm1-bot/1';
  ground_sha256: string;
  paths: Record<string, BotPath>;
  jumps: { coyote: JumpSpot[]; buffer: JumpSpot[] };
  k14_spots?: { id: string; at: V3; goal: string }[];
}

export interface TouchTarget {
  does: TouchDoes;
  rect: [number, number, number, number]; // x, y, w, h, viewport CSS px
}

/** state() (DESIGN.md §4). Builds are hostile data: every read is checked before use. */
export interface HookState {
  frame: number;
  time_ms: number;
  tier: 'top' | 'lowest';
  started: boolean;
  done: boolean;
  ready: { collisions: boolean; sounds: boolean; assets: boolean };
  player: { position: V3; facing: number; velocity: V3; grounded: boolean; climbing: boolean; falling: boolean; safe: boolean };
  camera: { position: V3; target: V3; up: V3; fov: number; aspect: number; near: number; help: boolean };
  vis_points: V3[];
  bodies: { id: string; position: V3; facing: number }[];
  touch_targets: TouchTarget[];
  tassel: { position: V3; tail: V3; help_level: number; offer: boolean; speaking: boolean };
  wind: { direction: V3; strength: number };
  gearlings: { id: string; state: 'lost' | 'following' | 'going-home' | 'perched'; perch: string | null; position: V3; key_angle: number }[];
  perches: { id: string; full: boolean; glowing: boolean }[];
  tally: { marks: number; number: number };
  line: { id: string | null; caption: boolean };
  render_size?: [number, number];
  roost_core?: unknown;
}

export interface HookEvent {
  type: string;
  frame?: number;
  time_ms?: number;
  [k: string]: unknown;
}

/** An event as the probe keeps it: the build's event plus when the probe drained it. */
export interface SeenEvent {
  e: HookEvent;
  idx: number; // its place among every event the probe drained in this page
  n: number; // the probe's drawn() count at the drain
  t: number; // rt.now() at the drain (piece time while stepping)
}

export interface GoldenJob {
  format: 'm1-golden-job/1';
  id: string;
  cases: { name: string; create: object; steps: { call: string; args: unknown[] }[] }[];
}

export interface GoldenResult {
  format: 'm1-golden-result/1';
  job: string;
  impl: { name: string; version: string };
  cases: { name: string; threw: null | 'TypeError' | 'RangeError'; answers: object[] }[];
}

/** The parsed switches (DESIGN.md §5.2). */
export interface Switches {
  route: string | null;
  tier: string | null;
  run: string | null;
  mode: string | null;
  input: string | null;
  fall: number | null;
  hz: number | null;
  setup: string | null;
}
