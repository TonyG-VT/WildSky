// The probe's own fixed numbers. Every number the spec (kit/m1-roost.yaml) gives comes from kit data at run
// time (kit.n, kit.window, kit.inputs, kit.anchors); none is here. What is here is the harness's own:
// - "design": a number kit/harness/DESIGN.md sets, with its section;
// - "probe": a working choice the design leaves open, listed in the probe unit's reply to the lead.

/** The probe's version (window.__m1probe.version and the env line's probe): the harness version, node/package.json. */
export const PROBE_VERSION = '0.1.0';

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
export const FROM_REST_WAIT_MS = 2000; // a press from rest waits up to 2 s for a frame at rest
// probe: kit data puts start under inputs.any ("press any key", "any button"), which names no key or button
export const KEY_START = 'Enter'; // a key that does nothing else in the mapping
export const PAD_START = 9; // the standard mapping's Start button, which does nothing else in the mapping

// §5.6 (design): the bot
export const BOT_REACH_M = 0.6;
export const BOT_PROGRESS_M = 0.3;
export const BOT_PROGRESS_MS = 3000;
export const BOT_SIDESTEP_MS = 1000;
export const BOT_TRIES = 3;
export const BOT_WALK_STICK = 0.45;
export const BOT_SLOW_M = 1.5;
export const BOT_TOUCH_FALLBACK_PX = 300;
// probe (integration, 2026-11-03): after a walk that stops at a spot or at player_start, the frames are read for up to
// 1 s more while the player still gets closer, since the bot stops on its prediction and the read it stopped on can
// be a few centimetres short (Changes during build, Integration item 11)
export const BOT_ARRIVE_MS = 1000;

// §5.7 (design): sequences
export const R7_TAIL_MS = 3000; // R7 ends 3 s after done
export const G6_FOLLOW_DELAY_MS = 2000; // g6-loss-follow: 2 s after the setup's first drawn frame
export const G6_CHIME = 3; // g6-loss-chimes: at chime 3
export const LOSS_DRAIN_MS = 100; // while waiting for a recovery, events are drained every 100 ms
export const CONTROL_PROBE_EVERY_MS = 500; // a control probe every 500 ms
export const CONTROL_PROBE_HOLD_MS = 100; // W and S, each held 100 ms
export const G10_GAP_MS = 700; // g10-response: presses 700 ms apart
export const G10_HOLD_MS = 100; // W and S held 100 ms
export const G10_CALL_SETTLE_MS = 1000; // each call of Tassel 1 s after the setup's first drawn frame
export const G2_CALL_SETTLE_MS = 1000; // g2-targets: the same for the call-Tassel taps
export const G10_FALL_INLAND_M = 3; // g10-falls: walk to 3 m inland
export const G10_FALL_PAST_M = 2; // then to 2 m past the edge
export const K14_READ_MS = 3000; // k14-pointing: 3 s of reads after the call
export const BURST_MS = 1500; // §5.10

// §5.9 and §2 (design): posting
export const FRAMES_POST_MS = 10_000; // frames posted every 10 s
export const CUT_CHARS = 2048; // strings from the page cut to 2 KB
export const TEXT_CUT_CHARS = 2048; // the page's visible text, cut to 2 KB

// §10.1 (design): builder check
export const BUILDER_MARK_WAIT_MS = 120_000;
export const BUILDER_FRAMES_MS = 5000;
export const BUILDER_SETUP_SHOT_MS = 2000;

// probe: posting
export const MAX_BATCH_CHARS = 4_000_000; // one post's lines, well under the server's 64 MB
export const LOSS_BATCH_CHARS = 16_000; // while a recovery is awaited, small posts, so a pagehide post fits keepalive's 64 KiB
export const KEEPALIVE_BUDGET = 60_000; // bytes the pagehide post may send in all (keepalive allows 64 KiB in flight)
export const POST_RETRY_FIRST_MS = 500;
export const POST_RETRY_MAX_MS = 8000;
export const END_FLUSH_MS = 30_000; // how long the end waits for the last posts
export const DRIVER_WAIT_MS = 30_000; // how long a __m1driver message is awaited
export const LOSS_FLUSH_MS = 1000; // before a loss (not the loading one): how long queued lines get to go out

// probe: the rest of the working choices
export const FRAME_RING = 16384; // drawn frames kept between frames posts (10 s at 120 fps is 1200)
export const EVENT_HISTORY = 50_000; // drained events kept for waits
export const PRESS_HOLD_MS = 100; // a button or key press, when nothing gives its hold
export const READY_WAIT_MS = 120_000; // before a sequence's first setup: the ready flags
export const START_WAIT_MS = 10_000; // after pressing start, how long to wait for state().started
export const FIRST_FRAME_WAIT_MS = 1_800_000; // download: the first interactive frame (no download limit applies)
export const FIRST_PLAY_WAIT_MS = 1_800_000; // download: first play, up to 30 minutes at the slow speed
export const PLAN_TIMEOUT_MS = 1_200_000; // a whole bot plan
export const LEG_TIMEOUT_MS = 240_000; // one path or chase of a plan
export const CLIMB_TIMEOUT_MS = 30_000; // one climb up or down
export const PUSH_HOLD_MS = 3000; // walking on into the barrel after its path ends
export const HOME_EXTRA_MS = 30_000; // going home: hop_ms per follower, plus this
export const DONE_WAIT_MS = 180_000; // after the last group is home, how long done may take
export const FRAMING_WAIT_MS = 15_000; // how long the bot waits for the framing to end
export const HELP_OFFER_WAIT_MS = 120_000; // help plans: the first offer (first_cue_ms in the spec, 8 s)
export const HELP_TARGET_WAIT_MS = 15_000; // help plans: a helpTarget answer once together is on
export const HELP_MAX_TAPS = 8; // help plans: taps before together is given up on
export const STEP_DRAW_TIMEOUT_MS = 20_000; // a step() that never draws
export const HOOK_CALL_WAIT_MS = 20_000; // a hook promise the probe waits for (puppet.walk has its own)
export const SETUP_FRAME_WAIT_MS = 10_000; // the first drawn frame after a setup
export const POST_WALK_SPEED = 2; // m/s: the first-play post walk (the spec gives no speed)
export const FALL_WALK_SPEED = 3; // m/s: g10-falls (the spec gives no speed)
export const JUMP_WALK_SPEED = 2; // m/s: g10-jump, to the jump spot
export const K14_WALK_SPEED = 1.5; // m/s: k14-pointing's "walking speed" (the spec gives none)
export const FALL_WAIT_EXTRA_MS = 8000; // g10-falls: after the walk, how long to wait for the fall return
export const JUMP_STEP_LIMIT = 900; // g10-jump: stepped frames for one jump at most (15 s at 60 Hz)
export const JUMP_PRESS_FRAMES = 3; // g10-jump: frames a jump press is held
export const PAIR_AVOID_EXTRA_M = 2.5; // pair plans keep this far beyond home_m from anchor.roost
export const TOUCH_RETAP_MS = 1500; // touch bot: tap again when the player has made no progress for this long
export const TOUCH_MIN_TAP_GAP_MS = 400;
export const TOUCH_TAP_LIFT_M = 0.5; // touch bot: the barrel and the trellis are tapped this high above their anchors
export const STICK_LOG_DELTA = 0.05; // inputs stream: a stick change bigger than this is logged
export const G2_ANSWER_WAIT_MS = 1500; // g2-targets: how long a tap has to answer
export const G2_WALK_WAIT_MS = 60_000; // g2-targets: walking to the framing for the skip taps
export const G3_MOVE_HOLD_MS = 500; // g3-skip: the move during the framing
export const G12_MERGE_WAIT_MS = 6000; // g12-merge: reads after the second tap
export const G12_DECLINE_EXTRA_MS = 1000; // g12-decline: after the offer plus open time plus quiet time
export const CROP_SIZE: [number, number] = [480, 270]; // a crop by body or anchor with no size (CSS px)
export const ROOF_MARGIN_M = 0.6; // on the roof: within this of anchor.trellis_top's height
export const GROUND_MARGIN_M = 0.6; // back on the ground: within this of anchor.trellis_bottom's height
export const NEAR_PLACE_M = 8; // where a plan starts: this near a known place
export const LOG_EVERY_KIND = 20; // probe notes of one kind logged at most this often per run
