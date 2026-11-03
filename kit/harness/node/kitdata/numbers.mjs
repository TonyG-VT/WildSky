// The kit's numbers, read from kit/m1-roost.yaml's own words (kit/harness/DESIGN.md §3). Each name has a
// YAML path and a pattern; the pattern must match exactly once in the text at that path, or kit-data fails
// and names the path. So a spec edit that changes a number needs no code change, and one that rewords a
// sentence fails loudly instead of being read wrong.
//
// Written against kit/m1-roost.yaml 0.12.0. AGREES lists the places where the kit states one of these
// numbers a second time; kit-data fails if the two ever differ.

export class KitDataError extends Error {
  constructor(path, message) {
    super(`${path}: ${message}`);
    this.name = 'KitDataError';
    this.path = path;
  }
}

// --- Paths -------------------------------------------------------------------------------------------
// a.b.c, with [key] picking a list item by its id, name, field, call, switch or level, or by its name
// without arguments ("puppet.walk(points, speed)" is [puppet.walk]).
export function parsePath(path) {
  const parts = [];
  let i = 0;
  let cur = '';
  while (i < path.length) {
    const ch = path[i];
    if (ch === '.') {
      if (cur) parts.push({ key: cur });
      cur = '';
      i++;
    } else if (ch === '[') {
      if (cur) parts.push({ key: cur });
      cur = '';
      const end = path.indexOf(']', i);
      if (end < 0) throw new KitDataError(path, 'unclosed [');
      parts.push({ item: path.slice(i + 1, end) });
      i = end + 1;
    } else {
      cur += ch;
      i++;
    }
  }
  if (cur) parts.push({ key: cur });
  return parts;
}

const ITEM_KEYS = ['id', 'name', 'field', 'type', 'call', 'switch', 'level', 'verb', 'path'];

export function itemMatches(item, key) {
  if (!item || typeof item !== 'object') return false;
  for (const k of ITEM_KEYS) {
    const v = item[k];
    if (v === undefined || v === null) continue;
    const s = String(v);
    if (s === key) return true;
    if (s.replace(/\(.*?\)/g, '').trim() === key) return true;
  }
  return false;
}

export function select(doc, path) {
  let v = doc;
  for (const p of parsePath(path)) {
    if (p.key !== undefined) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || !(p.key in v)) throw new KitDataError(path, `no "${p.key}" here`);
      v = v[p.key];
    } else {
      if (!Array.isArray(v)) throw new KitDataError(path, `[${p.item}] needs a list`);
      const hits = v.filter((it) => itemMatches(it, p.item));
      if (hits.length !== 1) throw new KitDataError(path, `[${p.item}] matches ${hits.length} items, not 1`);
      v = hits[0];
    }
  }
  return v;
}

// The text at a path: a string, a number, or a list of strings joined with newlines.
export function textAt(doc, path) {
  const v = select(doc, path);
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (Array.isArray(v) && v.every((x) => typeof x === 'string')) return v.join('\n');
  throw new KitDataError(path, 'is not text');
}

// Runs re (a source string) on the text at path; it must match exactly once. Returns the match.
export function matchOnce(doc, path, re) {
  const text = textAt(doc, path);
  const all = [...text.matchAll(new RegExp(re, 'g'))];
  if (all.length !== 1) throw new KitDataError(path, `/${re}/ matches ${all.length} times, not once`);
  return all[0];
}

// --- Words for numbers --------------------------------------------------------------------------------
const WORD_NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const WORD_TIMES = { once: 1, twice: 2, thrice: 3 };
const ORDINALS = { first: 1, second: 2, third: 3 };

function num(path, s) {
  const n = Number(s);
  if (s === undefined || s === '' || !Number.isFinite(n)) throw new KitDataError(path, `"${s}" is not a number`);
  return n;
}

// Each unit turns the matched words into the number the name holds.
const round = (x) => Math.round(x * 1e9) / 1e9;
export const UNITS = {
  num: (p, s) => num(p, s), // as written: degrees, m/s, a plain value, mm kept as mm
  m: (p, s) => num(p, s),
  ms: (p, s) => num(p, s),
  px: (p, s) => num(p, s),
  count: (p, s) => num(p, s),
  s: (p, s) => Math.round(num(p, s) * 1000), // seconds to ms
  min: (p, s) => Math.round(num(p, s) * 60000), // minutes to ms
  cm: (p, s) => round(num(p, s) / 100), // centimetres to metres
  mm: (p, s) => round(num(p, s) / 1000), // millimetres to metres
  pct: (p, s) => round(num(p, s) / 100), // percent to a share
  Mbps: (p, s) => Math.round(num(p, s) * 1e6), // Mbps to bits per second (Mbps = 10^6 bits/s, DESIGN.md §2)
  word: (p, s) => {
    const k = String(s).toLowerCase();
    if (k in WORD_NUMBERS) return WORD_NUMBERS[k];
    return num(p, s);
  },
  times: (p, s) => {
    const k = String(s).toLowerCase();
    if (k in WORD_TIMES) return WORD_TIMES[k];
    const m = /^(\d+) times$/.exec(k);
    if (m) return Number(m[1]);
    throw new KitDataError(p, `"${s}" is not a count of times`);
  },
  ordinal: (p, s) => {
    const k = String(s).toLowerCase();
    if (k in ORDINALS) return ORDINALS[k];
    throw new KitDataError(p, `"${s}" is not an ordinal`);
  },
};

const N = String.raw`(\d+(?:\.\d+)?)`;
const S = String.raw`seconds?`;

// [name, path, pattern, group, unit]. Names and paths are DESIGN.md §3's number table.
export const NUMBERS = [
  ['reach_m', 'camera.roost_framing.reaching.what', String.raw`within ${N} m of anchor\.roost`, 1, 'm'],
  ['station_m', 'camera.station.what', String.raw`within ${N} m of anchor\.roost`, 1, 'm'],
  ['framing_max_ms', 'camera.roost_framing.says', String.raw`for at most ${N} ${S}`, 1, 's'],
  ['camera_help_max_ms', 'camera.roost_framing.rule', String.raw`runs past ${N} ${S}`, 1, 's'],
  ['follow_m', 'gearlings.follow.near', String.raw`within ${N} m of it\b`, 1, 'm'],
  ['home_m', 'gearlings.going_home.what', String.raw`within ${N} m of the roost's front`, 1, 'm'],
  ['hop_ms', 'gearlings.going_home.what', String.raw`takes ${N} ${S} from setting off`, 1, 's'],
  ['found_line_ms', 'rafi.reactions.when.what', String.raw`${N} ${S} after the landing that finishes the group`, 1, 's'],
  ['chime1_ms', 'audio.counting_chimes.timing.what', String.raw`Chime 1 starts ${N} ${S} after`, 1, 's'],
  ['chime_gap_ms', 'audio.counting_chimes.timing.what', String.raw`chimes start ${N} ${S} apart`, 1, 's'],
  ['bell_ms', 'audio.counting_chimes.timing.what', String.raw`bell\.ten starts ${N} ${S} after chime 10`, 1, 's'],
  ['cheer_ms', 'audio.counting_chimes.timing.what', String.raw`cheer starts ${N} ${S} after bell\.ten`, 1, 's'],
  ['wind_edge_far_m', 'audio.wind.mix.what', String.raw`silent more than ${N} m from the edge`, 1, 'm'],
  ['wind_edge_near_m', 'audio.wind.mix.what', String.raw`delivered level within ${N} m of it`, 1, 'm'],
  ['wind_gust_from', 'audio.wind.mix.what', String.raw`silent at ${N} or less`, 1, 'num'],
  ['caption_font_px', 'audio.captions.style.what', String.raw`\bsize ${N} CSS pixels`, 1, 'px'],
  ['caption_line_px', 'audio.captions.style.what', String.raw`line height ${N} CSS pixels`, 1, 'px'],
  ['caption_pad_y_px', 'audio.captions.style.what', String.raw`padding of ${N} CSS pixels above and below`, 1, 'px'],
  ['caption_pad_x_px', 'audio.captions.style.what', String.raw`above and below and ${N} at the sides`, 1, 'px'],
  ['caption_max_w_px', 'audio.captions.style.what', String.raw`at most ${N} CSS pixels wide`, 1, 'px'],
  ['caption_bottom_px', 'audio.captions.style.what', String.raw`bottom edge ${N} CSS pixels above the bottom of the page`, 1, 'px'],
  ['tap_gap_ms', 'tassel.asking.what', String.raw`less than ${N} ${S} after the last tap`, 1, 's'],
  ['point_deg', 'tassel.pointing_the_way.goal', String.raw`the tail points within ${N} degrees`, 1, 'num'],
  ['first_cue_ms', 'tassel.help.offers.first_cue.what', String.raw`in the first ${N} ${S}`, 1, 's'],
  ['stuck_ms', 'tassel.help.offers.stuck.what', String.raw`stuck after ${N} ${S}`, 1, 's'],
  ['offer_open_ms', 'tassel.help.offers.declined.what', String.raw`not taken within ${N} ${S}`, 1, 's'],
  ['declined_quiet_ms', 'tassel.help.offers.declined.what', String.raw`no new offer comes for ${N} ${S}`, 1, 's'],
  ['fall_ms', 'tassel.fall_return.says', String.raw`within ${N} ${S}`, 1, 's'],
  ['fall_depth_m', 'tassel.fall_return.fall', String.raw`ends up more than ${N} m below`, 1, 'm'],
  ['safe_edge_m', 'tassel.fall_return.safe_ground', String.raw`at least ${N} m from any edge`, 1, 'm'],
  ['setup_back_m', 'test_hook.setups.every_setup_but_start', String.raw`the first ${N} m back`, 1, 'm'],
  ['setup_gap_m', 'test_hook.setups.every_setup_but_start', String.raw`each next one ${N} m further`, 1, 'm'],
  ['setup_tassel_m', 'test_hook.setups.every_setup_but_start', String.raw`Tassel is ${N} m to the player's right`, 1, 'm'],
  ['frame_cap_ms', 'quality_tiers.frame_cap.what', String.raw`at least ${N} ms after`, 1, 'ms'],
  ['render_top_w', 'quality_tiers.render_size', String.raw`top tier renders at least ${N} by ${N} pixels`, 1, 'px'],
  ['render_top_h', 'quality_tiers.render_size', String.raw`top tier renders at least ${N} by ${N} pixels`, 2, 'px'],
  ['render_low_w', 'quality_tiers.render_size', String.raw`lowest exactly ${N} by ${N}`, 1, 'px'],
  ['render_low_h', 'quality_tiers.render_size', String.raw`lowest exactly ${N} by ${N}`, 2, 'px'],
  ['touch_min_px', 'player.inputs.touch_target_size.what', String.raw`at least ${N} CSS pixels across`, 1, 'px'],
  ['touch_offset_px', 'player.inputs.touch_target_size.what', String.raw`taps ${N} CSS pixels from`, 1, 'px'],
  ['start_px', 'start_screen.what', String.raw`circle ${N} CSS pixels across`, 1, 'px'],
  ['puppet_tol_m', 'test_hook.functions[puppet.walk].does', String.raw`keeps within ${N} m`, 1, 'm'],
  ['puppet_block_ms', 'test_hook.functions[puppet.walk].does', String.raw`blocked for ${N} ${S}`, 1, 's'],
  ['puppet_timeout_factor', 'test_hook.functions[puppet.walk].does', String.raw`lasted (once|twice|thrice|\d+ times) as long as its points take`, 1, 'times'],
  ['puppet_timeout_extra_ms', 'test_hook.functions[puppet.walk].does', String.raw`, plus ${N} ${S};`, 1, 's'],
  ['camera_hz', 'test_hook.functions[camera.play].does', String.raw`\(${N} a second\)`, 1, 'count'],
  ['post_from_m', 'test_hook.marks[m1:first-play].check.what', String.raw`from ${N} m away`, 1, 'm'],
  ['post_min_m', 'test_hook.marks[m1:first-play].check.what', String.raw`never come within ${N} m`, 1, 'm'],
  ['far_m', 'test_hook.marks[m1:first-play].check.what', String.raw`closer than ${N} m to the camera`, 1, 'm'],
  ['capture_fps', 'capture_routes.recording', String.raw`at ${N} frames per second`, 1, 'count'],
  ['crf', 'capture_routes.recording', String.raw`\(CRF ${N}\)`, 1, 'count'],
  ['stills', 'capture_routes.recording', String.raw`keeps ${N} stills per route`, 1, 'count'],
  ['r3_after_perch_ms', 'capture_routes.routes[R3-homecoming].stills', String.raw`${N} ${S} after each of the`, 1, 's'],
  ['r3_after_cheer_ms', 'capture_routes.routes[R3-homecoming].stills', String.raw`and ${N} ${S} after the cheer starts`, 1, 's'],
  ['r3_max_ms', 'capture_routes.routes[R3-homecoming].seconds', String.raw`at most ${N}`, 1, 's'],
  ['r6_r1_ms', 'capture_routes.routes[R6-lowest].action', String.raw`R1's first ${N} ${S}`, 1, 's'],
  ['r6_r2_ms', 'capture_routes.routes[R6-lowest].action', String.raw`R2's first ${N} ${S}`, 1, 's'],
  ['r8_tap_ms', 'capture_routes.routes[R8-help].action', String.raw`taps ${N} ${S} apart`, 1, 's'],
  ['r9_last_ms', 'capture_routes.routes[R9-busiest].action', String.raw`For the last ${N} ${S}`, 1, 's'],
  ['repeats', 'measurement.repeats', String.raw`runs ${N} times`, 1, 'count'],
  ['spread', 'measurement.repeats', String.raw`differ by more than ${N}%`, 1, 'pct'],
  ['reruns', 'measurement.repeats', String.raw`at most (once|twice|thrice|\d+ times) more`, 1, 'times'],
  ['mem_every_ms', 'measurement.memory', String.raw`every ${N} ${S}`, 1, 's'],
  ['soak_ms', 'measurement.warm_runs', String.raw`${N} minutes of play first`, 1, 'min'],
  ['soak_every_ms', 'measurement.warm_runs', String.raw`every ${N} minutes`, 1, 'min'],
  ['tabs', 'measurement.warm_runs', String.raw`with ([a-z]+|\d+) other tabs open`, 1, 'word'],
  ['fast_down_bps', 'measurement.download', String.raw`: ${N} Mbps down, ${N} Mbps up and ${N} ms latency;`, 1, 'Mbps'],
  ['fast_up_bps', 'measurement.download', String.raw`: ${N} Mbps down, ${N} Mbps up and ${N} ms latency;`, 2, 'Mbps'],
  ['fast_rtt_ms', 'measurement.download', String.raw`: ${N} Mbps down, ${N} Mbps up and ${N} ms latency;`, 3, 'ms'],
  ['slow_down_bps', 'measurement.download', String.raw`; and ${N} Mbps down, ${N} Mbps up and ${N} ms latency`, 1, 'Mbps'],
  ['slow_up_bps', 'measurement.download', String.raw`; and ${N} Mbps down, ${N} Mbps up and ${N} ms latency`, 2, 'Mbps'],
  ['slow_rtt_ms', 'measurement.download', String.raw`; and ${N} Mbps down, ${N} Mbps up and ${N} ms latency`, 3, 'ms'],
  ['tally_ms', 'gates.list[G1-roost-end-to-end].check', String.raw`comes within ${N} ${S} and before`, 1, 's'],
  ['g1_seen', 'gates.list[G1-roost-end-to-end].check', String.raw`at least ${N}% of the points`, 1, 'pct'],
  ['g4_17_share', 'gates.list[G4-frame-rate].check', String.raw`${N}% of frames under ${N} ms and ${N}% under ${N} ms`, 1, 'pct'],
  ['g4_17_ms', 'gates.list[G4-frame-rate].check', String.raw`${N}% of frames under ${N} ms and ${N}% under ${N} ms`, 2, 'ms'],
  ['g4_20_share', 'gates.list[G4-frame-rate].check', String.raw`${N}% of frames under ${N} ms and ${N}% under ${N} ms`, 3, 'pct'],
  ['g4_20_ms', 'gates.list[G4-frame-rate].check', String.raw`${N}% of frames under ${N} ms and ${N}% under ${N} ms`, 4, 'ms'],
  ['loss_wait_ms', 'gates.list[G6-stability].how.what', String.raw`${N} minutes after the loss`, 1, 'min'],
  ['g10_inputs', 'gates.list[G10-feel].check', String.raw`sends input ${N} times each`, 1, 'count'],
  ['g10_move_m', 'gates.list[G10-feel].check', String.raw`position changes by more than ${N} mm`, 1, 'mm'],
  ['g10_turn_deg', 'gates.list[G10-feel].check', String.raw`its facing by more than ${N} degrees`, 1, 'num'],
  ['g10_frames', 'gates.list[G10-feel].check', String.raw`must show in the (first|second|third) frame drawn after the input`, 1, 'ordinal'],
  ['view_share', 'gates.list[G10-feel].check', String.raw`at least ${N}% of it in at least ${N}% of frames`, 1, 'pct'],
  ['view_frames', 'gates.list[G10-feel].check', String.raw`at least ${N}% of it in at least ${N}% of frames`, 2, 'pct'],
  ['g10_falls', 'gates.list[G10-feel].check', String.raw`over ${N} falls`, 1, 'count'],
  ['g10_jumps', 'gates.list[G10-feel].check', String.raw`tested ${N} times each way`, 1, 'count'],
  ['jump_grace_ms', 'gates.list[G10-feel].jump_forgiveness.what', String.raw`up to ${N} ${S} after walking off`, 1, 's'],
  ['g12_tap_ms', 'gates.list[G12-help-ladder].check', String.raw`then taps ${N} ${S} apart`, 1, 's'],
  ['g12_merge_ms', 'gates.list[G12-help-ladder].check', String.raw`taps twice ${N} ${S} apart`, 1, 's'],
  ['g12_frames', 'gates.list[G12-help-ladder].check', String.raw`within (one|two|three|\d+) frames? of the roost-core-call event`, 1, 'word'],
  ['sweep_m_per_s', 'gates.list[G14-movement].check', String.raw`, at ${N} m/s, each aimed through`, 1, 'num'],
  ['sweep_hz', 'gates.list[G14-movement].check', String.raw`at ${N} frames a second of piece time`, 1, 'count'],
  ['route_fault_m', 'gates.list[G14-movement].check', String.raw`of the same sequence, within ${N} m,`, 1, 'm'],
  ['contact_mm', 'gates.list[G15-contact].check', String.raw`is ever more than ${N} mm inside one of those shapes`, 1, 'num'],
];

// Where the kit states a number a second time: [name, path, pattern, group, unit, times]. The pattern must
// match exactly `times` times (default 1) at that path, and every match must give the name's value.
export const AGREES = [
  ['home_m', 'gearlings.going_home.what', String.raw`the next time the player comes within ${N} m`, 1, 'm'],
  ['framing_max_ms', 'gates.list[G3-camera].check', String.raw`the roost framing lasts at most ${N} ${S}`, 1, 's'],
  ['touch_min_px', 'gates.list[G2-inputs].check', String.raw`every touch target at least ${N} CSS pixels across`, 1, 'px'],
  ['view_share', 'camera.keep_in_view.rule', String.raw`shows at least ${N}% of it in ${N}% of frames`, 1, 'pct'],
  ['view_frames', 'camera.keep_in_view.rule', String.raw`shows at least ${N}% of it in ${N}% of frames`, 2, 'pct'],
  ['r3_after_cheer_ms', 'capture_routes.routes[R3-homecoming].seconds', String.raw`until ${N} ${S} after the cheer starts`, 1, 's'],
  ['offer_open_ms', 'gates.list[G12-help-ladder].check', String.raw`closes as declined after ${N} ${S}`, 1, 's'],
  ['declined_quiet_ms', 'gates.list[G12-help-ladder].check', String.raw`no new offer for the next ${N} ${S}`, 1, 's'],
  ['r8_tap_ms', 'gates.list[G12-help-ladder].check', String.raw`then taps ${N} ${S} apart`, 1, 's'],
  ['jump_grace_ms', 'gates.list[G10-feel].jump_forgiveness.what', String.raw`up to ${N} ${S} before landing`, 1, 's'],
  ['contact_mm', 'gates.list[G15-contact].check', String.raw`never more than ${N} mm into the surface beneath them`, 1, 'num'],
  ['contact_mm', 'gates.list[G14-movement].check', String.raw`more than ${N} mm (?:inside|under)\b`, 1, 'num', 3],
];

export function extractNumbers(doc) {
  const n = {};
  const errors = [];
  for (const [name, path, re, group, unit] of NUMBERS) {
    try {
      const m = matchOnce(doc, path, re);
      n[name] = UNITS[unit](path, m[group]);
    } catch (err) {
      errors.push(err instanceof KitDataError ? err : new KitDataError(path, err.message));
    }
  }
  for (const [name, path, re, group, unit, times = 1] of AGREES) {
    if (!(name in n)) continue; // its own failure is already reported
    try {
      const text = textAt(doc, path);
      const all = [...text.matchAll(new RegExp(re, 'g'))];
      if (all.length !== times) throw new KitDataError(path, `/${re}/ matches ${all.length} times, not ${times} (it restates ${name})`);
      for (const m of all) {
        const v = UNITS[unit](path, m[group]);
        if (v !== n[name]) throw new KitDataError(path, `restates ${name} as ${v}, but it is ${n[name]} at its own path`);
      }
    } catch (err) {
      errors.push(err instanceof KitDataError ? err : new KitDataError(path, err.message));
    }
  }
  return { n, errors };
}
