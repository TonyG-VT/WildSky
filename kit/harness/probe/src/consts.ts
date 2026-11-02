// The probe's own fixed numbers. Every number that the spec (kit/m1-roost.yaml) gives comes from kit data at
// run time (kit.n, kit.window, kit.inputs, kit.anchors); none is here. What is here is the harness's own:
// - "design": a number kit/harness/DESIGN.md sets, with the section;
// - "probe": a working choice the design leaves open, listed in the probe's reply to the lead.

// §5.3 and §5.7 (design)
export const HOOK_WAIT_MS = 120_000; // waits up to 120 s for window.__m1
export const GOLDEN_WAIT_MS = 120_000; // golden: waits up to 120 s for goldenDone
export const HOOK_POLL_MS = 50; // probe: how often it looks for window.__m1

// §5.4 (design)
export const MEASURE_READ_MS = 200; // state() at most 5 times a second, for the bot only
export const MEASURE_DRAIN_MS = 1000; // events drained once a second
export const WINDOW_RAF_MS = 2000; // the rAF rate is taken over 2 s
export const WINDOW_RAF_TOLERANCE = 0.03; // within ±3% of m1-hz
export const DEFAULT_HZ = 120; // §5.2: m1-hz default

// §5.5 (design): the DOM sequences
export const KEY_REPEAT_DELAY_MS = 500;
export const KEY_REPEAT_EVERY_MS = 33;
export const TAP_HOLD_MS = 80;
export const TAP_SIZE_PX = 20;
export const TAP_RADIUS_PX = 10;
export const TAP_FORCE = 0.5;
export const PRESSURE = 0.5;
export const MOUSE_POINTER_ID = 1;
export const FIRST_TOUCH_POINTER_ID = 2;
export const PAD_ID = 'M1 probe gamepad (STANDARD GAMEPAD)';
export const PAD_BUTTONS = 17;
export const PAD_START_FALLBACK = 9; // probe: the standard mapping's Start button, when kit data names none
export const KEY_START_FALLBACK = 'Enter'; // probe: when kit data names no start key

// §5.6 (design): the bot
export const BOT_REACH_M = 0.6;
export const BOT_PROGRESS_M = 0.3;
export const BOT_PROGRESS_MS = 3000;
export const BOT_SIDESTEP_MS = 1000;
export const BOT_TRIES = 3;
export const BOT_WALK_STICK = 0.45;
export const BOT_SLOW_M = 1.5;
export const BOT_TOUCH_FALLBACK_PX = 300;

// §5.7 (design): sequences
export const R7_TAIL_MS = 3000; // R7 ends 3 s after done
export const G6_LOAD_DELAY_MS = 200; // 200 ms after the first WebGPU device
export const G6_FOLLOW_DELAY_MS = 10_000; // 10 s after following starts
export const G10_GAP_MS = 700; // presses 700 ms apart
export const G10_HOLD_MS = 100; // W held 100 ms
export const G10_FALL_INLAND_M = 3; // walk to 3 m inland
export const G10_FALL_PAST_M = 2; // then to 2 m past the edge
export const G12_DECLINE_WAIT_EXTRA_MS = 1000; // probe: a margin after the offer plus open time plus quiet time

// §5.9 and §2 (design): posting
export const FRAMES_POST_MS = 10_000; // frames posted every 10 s
export const CUT_CHARS = 2048; // strings from the page cut to 2 KB
export const MAX_BATCH_CHARS = 4_000_000; // probe: well under the server's 64 MB
export const POST_RETRY_FIRST_MS = 500; // probe: retry backoff
export const POST_RETRY_MAX_MS = 8000;
export const END_FLUSH_MS = 30_000; // probe: how long the end waits for the last posts

// §5.10 (design)
export const BURST_MS = 1500;

// §10.1 (design): builder check
export const BUILDER_MARK_WAIT_MS = 120_000;
export const BUILDER_FRAMES_MS = 5000;
export const BUILDER_SETUP_SHOT_MS = 2000;

// probe: the rest of the working choices
export const FRAME_RING = 16384; // drawn frames kept between frames posts (10 s at 120 fps is 1200)
export const EVENT_HISTORY = 50_000; // drained events kept for waits
export const PRESS_HOLD_MS = 100; // a button or key press, when a route gives no hold
export const START_WAIT_MS = 5000; // after pressing start, how long to wait for state().started
export const READY_WAIT_MS = 120_000; // before a setup-first route: ready flags
export const FIRST_FRAME_WAIT_MS = 120_000; // the first interactive frame
export const FIRST_PLAY_WAIT_MS = 1_800_000; // download: up to 30 minutes at the slow speed
export const PLAN_TIMEOUT_MS = 900_000; // a bot plan
export const LEG_TIMEOUT_MS = 180_000; // one leg of a plan
export const CLIMB_TIMEOUT_MS = 30_000;
export const PUSH_HOLD_MS = 3000; // walking into the barrel after its path ends
export const CHASE_TIMEOUT_MS = 60_000;
export const DONE_WAIT_MS = 180_000; // after the last group goes home
export const HELP_OFFER_WAIT_MS = 60_000; // help plans: the first offer (20 s in the spec)
export const STEP_DRAW_TIMEOUT_MS = 20_000; // a step() that never draws
export const HOLD_TIMEOUT_MS = 10_000; // a hook promise (setup) that the stepped loop waits for
export const POST_WALK_SPEED = 2; // m/s: the first-play post walk (gap: the spec gives no speed)
export const FALL_WALK_SPEED = 3; // m/s: g10-falls, from inland to past the edge
export const JUMP_WALK_SPEED = 2; // m/s: g10-jump, to the jump spot
export const PAIR_AVOID_EXTRA_M = 2.5; // pair plans keep this far beyond home_m from anchor.roost
export const HOME_POINT_Z = 2; // going home: steer to 2 m in front of anchor.roost when a path ends short
export const TOUCH_RETAP_MS = 1500; // touch bot: tap again when the player hasn't moved for this long
export const TOUCH_MIN_TAP_GAP_MS = 400;
export const STICK_LOG_DELTA = 0.05; // inputs stream: log a stick change bigger than this
export const RESPONSE_SETTLE_MS = 350; // g10-response: after each at-roost setup, before the press
export const G2_ANSWER_WAIT_MS = 1500; // g2-targets: how long a tap has to answer
export const G6_RESTORE_SETTLE_MS = 500; // g6: after device-restored, before the move
export const LOSS_MOVE_HOLD_MS = 300; // g6: the move after a loss
export const G3_MOVE_HOLD_MS = 500; // g3-skip: the move during the framing
export const GRASS_NEAR_M = 15; // already in the long grass: a lost long-grass Gearling this near
export const ROOF_MARGIN_M = 0.6; // on the roof: within this of anchor.trellis_top's height
export const GROUND_MARGIN_M = 0.6; // back on the ground: within this of anchor.trellis_bottom's height
