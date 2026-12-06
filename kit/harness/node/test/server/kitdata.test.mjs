// m1 kit-data (DESIGN.md §3, §14): the 1.0.0 YAML and scoring sheet give every number with no failure; a
// pattern that matches 0 or 2 times fails and names its path, in either file; a hook shape that differs from
// §4 fails and names the field or event; the capsules, the restated numbers and roost-core are checked
// against the YAML; the bakery's marked nodes and the parts that move in play are read; the route files'
// formats, ground_sha256, node names and moments are checked, in placeholder mode and on a real-shaped
// kit/assets/ made here from glTF files.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { defaults, repoRel } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { NUMBERS } from '../../kitdata/numbers.mjs';
import { scratch } from './helpers.mjs';

const d = defaults();
const YAML_TEXT = readFileSync(d.yaml, 'utf8');
const SHEET_PATH = join(dirname(d.yaml), 'm1-scoring.yaml');
const SHEET_TEXT = readFileSync(SHEET_PATH, 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');

// The values DESIGN.md §3's number table gives for 1.0.0.
const DESIGN_VALUES = (() => {
  const md = readFileSync(join(d.yaml, '..', 'harness', 'DESIGN.md'), 'utf8');
  const block = md.split('**Numbers.**')[1].split('```')[1];
  const out = {};
  for (const line of block.split('\n')) for (const m of (line.split(/\s{3,}/)[0] ?? '').matchAll(/([a-z0-9_]+) ([0-9.e]+)/g)) out[m[1]] = Number(m[2]);
  return out;
})();

// The names whose YAML paths 1.0.0 cut (M2, M3, M4, M7), and 0.12.0's g13_ratio.
const GONE = ['g13_ratio', 'found_line_ms', 'caption_font_px', 'caption_line_px', 'caption_pad_y_px', 'caption_pad_x_px', 'caption_max_w_px',
  'caption_bottom_px', 'tap_gap_ms', 'first_cue_ms', 'stuck_ms', 'offer_open_ms', 'declined_quiet_ms', 'r8_tap_ms', 'g1_seen', 'g12_tap_ms',
  'g12_merge_ms', 'g12_frames'];

let tmp;
before(() => {
  tmp = scratch('kitdata');
  // an edited YAML in tmp.dir reads the scoring sheet beside it, as the real one does
  copyFileSync(SHEET_PATH, join(tmp.dir, 'm1-scoring.yaml'));
});
after(() => tmp.remove());

function edited(text, from, to, what) {
  const n = text.split(from).length - 1;
  assert.equal(n, 1, `the test's edit "${from}" must be in ${what} exactly once`);
  return text.replace(from, to);
}

// A copy of the YAML with one edit; the edit must apply exactly once.
function yamlWith(from, to) {
  const p = join(tmp.dir, `edited-${sha(from + to).slice(0, 8)}.yaml`);
  writeFileSync(p, edited(YAML_TEXT, from, to, 'the YAML'));
  return p;
}

// A copy of the scoring sheet with one edit, for generateKitData's scoring option.
function sheetWith(from, to) {
  const p = join(tmp.dir, `sheet-${sha(from + to).slice(0, 8)}.yaml`);
  writeFileSync(p, edited(SHEET_TEXT, from, to, 'the scoring sheet'));
  return p;
}

const messages = (r) => r.errors.map((e) => e.message);

describe('the 1.0.0 kit', () => {
  let r;
  before(async () => (r = await generateKitData()));

  test('no failures, in placeholder mode while kit/assets/ or kit/routes/ is missing', () => {
    assert.deepEqual(messages(r), []);
    assert.equal(r.placeholder, true);
    assert.equal(r.data.placeholder, true);
    assert.equal(r.data.format, 'm1-kit-data/1');
    assert.equal(r.data.hook_version, '1.0.0');
    assert.ok(r.data.sources.some((s) => s.path === repoRel(SHEET_PATH)), 'the scoring sheet is a source');
    assert.equal(r.data.sources.some((s) => s.path.endsWith('lines.json')), false);
  });

  test('every number in the design table, with its 1.0.0 value', () => {
    assert.equal(NUMBERS.length, Object.keys(DESIGN_VALUES).length);
    assert.deepEqual(r.data.n, DESIGN_VALUES);
    for (const gone of GONE) assert.equal(gone in r.data.n, false, gone);
  });

  test('names and ids from the YAML', () => {
    const k = r.data;
    assert.equal(k.title, 'Aetherwild M1');
    assert.equal(k.start_background, '#7d93a8');
    assert.deepEqual(k.window, { w: 1600, h: 900, dpr: 2 });
    assert.equal(k.ids.gearlings.length, 10);
    assert.deepEqual(k.ids.groups['long-grass'], ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10']);
    assert.equal(k.ids.sounds.length, 24);
    assert.ok(k.ids.sounds.includes('amb.wind.gusts') && k.ids.sounds.includes('chirp.gearling.10'));
    assert.equal(k.ids.sounds.includes('chime.tassel.offer'), false);
    assert.deepEqual(k.ids.gates, ['G1-roost-end-to-end', 'G2-inputs', 'G3-camera', 'G4-frame-rate', 'G5-busiest-scene', 'G6-stability', 'G8-math', 'G9-network', 'G10-feel', 'G11-no-branding']);
    assert.ok(k.ids.functions.includes('puppet.walk') && k.ids.functions.includes('resume'));
    assert.deepEqual(k.ids.routes, ['R1-vista', 'R2-grass-walk', 'R3-homecoming', 'R4-edge', 'R5-tassel', 'R6-lowest', 'R7-playthrough', 'R9-busiest', 'R10-bakery']);
    assert.deepEqual(k.routes['R9-busiest'].tiers, ['top', 'lowest']);
    assert.deepEqual(k.routes['R6-lowest'].setups, ['at-roost', 'grass-four-following']);
    // its seconds are words ("as long as its fixed walk takes"), so they give null
    assert.deepEqual(k.routes['R10-bakery'], { kind: 'puppet walk with the automatic camera', tiers: ['top'], seconds: null, setups: ['at-roost'] });
    assert.deepEqual(k.ids.setups, ['start', 'at-roost', 'grass-four-following', 'all-following', 'seven-at-roost', 'edge-walk']);
    assert.deepEqual(k.setups['at-roost'], { reached: true, followers: [] });
    assert.equal(k.setups['all-following'].followers.length, 7);
    for (const [name, s] of Object.entries(k.setups)) assert.equal('offers' in s, false, name);
    for (const dev of ['keys', 'pad']) assert.equal('tap_tassel' in k.inputs[dev], false, dev);
    assert.deepEqual(k.inputs.keys.call_tassel, ['KeyE']);
    assert.equal(k.inputs.pad.call_tassel, 3);
    assert.deepEqual(k.inputs.touch, ['start', 'jump', 'call_tassel', 'skip_camera_help']);
    assert.deepEqual(k.inputs.any, { keys: ['start'], pad: ['start'] });
    for (const gone of ['lines', 'caption', 'areas']) assert.equal(gone in k, false, gone);
    assert.equal('lines' in k.ids, false);
    assert.deepEqual(k.shapes.rafi, { r: 0.25, h: 1.1, base: 'feet' });
    assert.equal(k.perch_spots.length, 10);
    assert.ok(k.edge_points.length >= k.n.g10_falls);
    // the capture routes and the movement measure's file; G15's close moments went with its visual review
    assert.deepEqual(Object.keys(k.route_files), [...k.ids.routes, 'g14']);
  });

  test("the hook's 1.0.0 shapes: no line, Tassel's position and tail, the tally without drawn marks, no line or help events", () => {
    const h = r.data.hook;
    assert.equal(h.state.tassel, '{ position: V3; tail: V3 }');
    assert.equal(h.state.tally, '{ marks: number; number: number }');
    assert.equal(h.state.touch_targets, "{ does: 'start' | 'jump' | 'call_tassel' | 'skip_camera_help'; rect: [number, number, number, number] }[]");
    assert.equal('line' in h.state, false);
    for (const gone of ['offer-declined', 'line-start', 'line-end', 'line-pause', 'line-resume', 'help-offer', 'help-level']) assert.equal(gone in h.events, false, gone);
    assert.deepEqual(Object.keys(h.state), r.data.ids.state_fields);
    assert.deepEqual(Object.keys(h.events), r.data.ids.event_types);
  });

  test("the bakery's roof corners and door leaf, placed by place.bakery, and the parts that move in play", () => {
    const k = r.data;
    const file = repoRel(join(d.placeholder, 'anchors.json'));
    // place.bakery is at [-23, 0, 0], turned 90 degrees: a node at local [x, y, z] is at [-23 + z, y, -x]
    assert.deepEqual(k.bakery, {
      gltf: file,
      roof_corners: [[-25, 3.6, 2], [-25, 3.6, -2], [-21, 3.6, -2], [-21, 3.6, 2]],
      door: { node: 'door', p: [-21, 0, -1.5], yaw: 90 },
    });
    assert.ok(k.colliders.every((c) => 'moves' in c));
    assert.deepEqual(k.colliders.filter((c) => c.moves).map((c) => [c.node, c.place, c.moves]), [
      ['door.collision', 'place.bakery', 'door'],
      ['barrel.collision', 'place.barrel', 'barrel'],
    ]);
    for (const node of ['bakery-walls.collision', 'bakery-roof.collision', 'bakery-roof-rest.collision', 'bakery-floor.collision', 'bakery-yard.collision',
      'bakery-yard-wall.collision', 'bakery-oven.collision', 'bakery-counter.collision', 'bakery-shelves.collision', 'bakery-table.collision']) {
      assert.ok(k.colliders.some((c) => c.node === node && c.place === 'place.bakery' && c.moves === null && c.gltf === file), node);
    }
  });

  test('the same input gives the same bytes', async () => {
    const again = await generateKitData();
    assert.equal(JSON.stringify(again.data), JSON.stringify(r.data));
  });
});

describe('patterns', () => {
  test('a number changed in the YAML flows through with no code change', async () => {
    const r = await generateKitData({ yaml: yamlWith('Chime 1 starts 0.5 seconds after', 'Chime 1 starts 0.7 seconds after') });
    assert.deepEqual(messages(r), []);
    assert.equal(r.data.n.chime1_ms, 700);
  });

  test('a pattern that matches 0 times fails and names the path', async () => {
    const r = await generateKitData({ yaml: yamlWith('Chime 1 starts 0.5 seconds after', 'Chime 1 begins 0.5 seconds after') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('audio.counting_chimes.timing.what:') && x.includes('matches 0 times')), m.join('\n'));
    assert.equal('chime1_ms' in r.data.n, false);
  });

  test('a pattern that matches 2 times fails and names the path', async () => {
    const r = await generateKitData({
      yaml: yamlWith('for as long as the player stays within 6 m of anchor.roost.', 'for as long as the player stays within 6 m of anchor.roost, within 6 m of anchor.roost.'),
    });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('camera.station.what:') && x.includes('matches 2 times')), m.join('\n'));
  });

  test('a number the kit restates elsewhere must agree', async () => {
    const r = await generateKitData({ yaml: yamlWith('the roost framing lasts at most 3 seconds', 'the roost framing lasts at most 4 seconds') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('gates.list[G3-camera].check:') && x.includes('restates framing_max_ms')), m.join('\n'));
  });
});

describe('the scoring sheet (kit/m1-scoring.yaml, sheet: paths)', () => {
  test('a number in the sheet flows through with no code change', async () => {
    const r = await generateKitData({ scoring: sheetWith('at 30 frames a second of piece time', 'at 25 frames a second of piece time') });
    assert.deepEqual(messages(r), []);
    assert.equal(r.data.n.sweep_hz, 25);
  });

  test('a sheet pattern that matches 0 times fails and names its sheet: path', async () => {
    const r = await generateKitData({ scoring: sheetWith('at 1 m/s, each aimed through', 'at one metre a second, each aimed through') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('sheet:feel.measures.list[G14-movement].measured:') && x.includes('matches 0 times')), m.join('\n'));
    assert.equal('sweep_m_per_s' in r.data.n, false);
  });

  test('a number the sheet restates must agree with the spec', async () => {
    const r = await generateKitData({ scoring: sheetWith('tested 20 times each way', 'tested 25 times each way') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('sheet:feel.checklist.items[K26-jump-forgiveness].check:') && x.includes('restates g10_jumps as 25')), m.join('\n'));
  });

  test('a missing sheet, or one at another version, fails', async () => {
    const missing = messages(await generateKitData({ scoring: join(tmp.dir, 'no-such-sheet.yaml') }));
    assert.ok(missing.some((x) => x.includes('no-such-sheet.yaml:') && x.includes('is missing (the scoring sheet)')), missing.join('\n'));
    assert.ok(missing.some((x) => x.startsWith('sheet:feel.measures.list[G15-contact].measured:') && x.includes('which was not read')), missing.join('\n'));
    const other = messages(await generateKitData({ scoring: sheetWith('\nversion: "1.0.0"', '\nversion: "1.0.1"') }));
    assert.ok(other.some((x) => x.includes('is 1.0.1, but kit/m1-roost.yaml is 1.0.0')), other.join('\n'));
  });
});

describe('hook shapes (§4)', () => {
  test('a state field whose shape differs fails and names the field', async () => {
    const r = await generateKitData({ yaml: yamlWith('shape: "{ position: V3; tail: V3 }"', 'shape: "{ position: V3; tail: V3; offer: boolean }"') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('test_hook.state_fields[tassel]:')), m.join('\n'));
  });

  test("an event type whose fields differ fails and names the event", async () => {
    const r = await generateKitData({ yaml: yamlWith('fields: "{ n: number }"', 'fields: "{ n: number; total: number }"') });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('test_hook.event_types[chime]:')), m.join('\n'));
  });

  test('white space alone is no difference', async () => {
    const r = await generateKitData({ yaml: yamlWith('fields: "{ n: number }"', 'fields: "{  n:   number }"') });
    assert.deepEqual(messages(r), []);
  });

  test("the harness's own copy differing fails too", async () => {
    const mine = JSON.parse(readFileSync(new URL('../../kitdata/hook-shapes.json', import.meta.url), 'utf8'));
    assert.equal(mine.written_for, '1.0.0');
    mine.state.render_size = '[number, number, number]';
    delete mine.events.done;
    mine.events['line-start'] = '{ line: string; variant: number }'; // a removed event the copy still lists
    const p = join(tmp.dir, 'hook-shapes.json');
    writeFileSync(p, JSON.stringify(mine));
    const m = messages(await generateKitData({ hookShapes: p }));
    assert.ok(m.some((x) => x.startsWith('test_hook.state_fields[render_size]:')), m.join('\n'));
    assert.ok(m.some((x) => x.startsWith('test_hook.event_types[done]:')), m.join('\n'));
    assert.ok(m.some((x) => x.startsWith('test_hook.event_types[line-start]:') && x.includes('no longer in the kit')), m.join('\n'));
  });
});

test('the capsules must match assets.details.sizes', async () => {
  const p = join(tmp.dir, 'shapes.json');
  const s = JSON.parse(readFileSync(new URL('../../kitdata/shapes.json', import.meta.url), 'utf8'));
  s.rafi.h = 1.25;
  writeFileSync(p, JSON.stringify(s));
  const m = messages(await generateKitData({ shapes: p }));
  assert.ok(m.some((x) => x.startsWith('assets.details.sizes:') && x.includes('rafi')), m.join('\n'));
});

test('--no-placeholder fails while kit/assets/ or kit/routes/ is missing', async () => {
  // Folders that surely don't exist, so the test doesn't depend on what other jobs have put in kit/ (another
  // job made kit/assets/env/ on 2026-11-02, while kit/routes/ is still missing).
  const assets = join(tmp.dir, 'no-assets');
  const routes = join(tmp.dir, 'no-routes');
  const m = messages(await generateKitData({ allowPlaceholder: false, assets, routes }));
  assert.ok(m.some((x) => x.includes('no-assets/:') && x.includes('placeholders are off')), m.join('\n'));
  assert.ok(m.some((x) => x.includes('no-routes/:') && x.includes('placeholders are off')), m.join('\n'));
  // and with the repo's own folders, kit/routes/ (missing so far) fails the same way
  if (!existsSync(d.routes)) {
    const r = messages(await generateKitData({ allowPlaceholder: false }));
    assert.ok(r.some((x) => x.startsWith('kit/routes/:')), r.join('\n'));
  }
});

// A copy of fixtures/placeholder/ with one of its JSON files edited.
function placeholderWith(file, edit) {
  const dir = join(tmp.dir, `ph-${Math.random().toString(16).slice(2)}`);
  cpSync(d.placeholder, dir, { recursive: true });
  const abs = join(dir, ...file.split('/'));
  const f = JSON.parse(readFileSync(abs, 'utf8'));
  edit(f);
  writeFileSync(abs, JSON.stringify(f));
  return dir;
}

describe('route files in placeholder mode', () => {
  const g14With = (edit) => placeholderWith('routes/g14.json', edit);

  test('a solid naming a node no file has fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: g14With((f) => (f.solids[0].node = 'no-such.collision')) }));
    assert.ok(m.some((x) => x.includes('g14.json: solids[0]') && x.includes('no-such.collision')), m.join('\n'));
  });

  test('a node in the wrong prop file fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: g14With((f) => (f.solids[0].node = 'wall.collision')) }));
    assert.ok(m.some((x) => x.includes("isn't a node in collision-post's file")), m.join('\n'));
  });

  test('a ground_sha256 for another ground fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: g14With((f) => (f.ground_sha256 = '0'.repeat(64))) }));
    assert.ok(m.some((x) => x.includes('g14.json: ground_sha256')), m.join('\n'));
  });

  test('a wrong format fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: g14With((f) => (f.format = 'm1-g14/2')) }));
    assert.ok(m.some((x) => x.includes('g14.json: format')), m.join('\n'));
  });

  test("R10-bakery's placeholder: one walk with the automatic camera, until the walk settles, and K27's moments", () => {
    const f = JSON.parse(readFileSync(join(d.placeholder, 'routes', 'R10-bakery.json'), 'utf8'));
    assert.equal(f.parts.length, 1);
    const [p] = f.parts;
    assert.deepEqual([p.setup, p.tier, p.ms, p.camera, p.walk.length, p.inputs, p.bot, p.stills], ['at-roost', 'top', null, null, 1, [], null, []]);
    assert.deepEqual(p.moments.map((m) => m.name), ['way-in', 'room', 'way-out']);
    assert.ok(p.moments.every((m, i) => i === 0 || m.at_ms > p.moments[i - 1].at_ms));
  });

  test('a route whose frames K27 judges (R10-bakery) needs moments', async () => {
    const m = messages(await generateKitData({ placeholderDir: placeholderWith('routes/R10-bakery.json', (f) => delete f.parts[0].moments) }));
    assert.ok(m.some((x) => x.includes('R10-bakery.json: needs moments') && x.includes('K27-bakery-light')), m.join('\n'));
  });

  test('a moment named twice, or one after its part ends, fails', async () => {
    const twice = messages(await generateKitData({ placeholderDir: placeholderWith('routes/R10-bakery.json', (f) => f.parts[0].moments.push({ name: 'room', at_ms: 26000 })) }));
    assert.ok(twice.some((x) => x.includes('R10-bakery.json: parts[0].moments[3]') && x.includes('moment room is named twice')), twice.join('\n'));
    const late = messages(await generateKitData({ placeholderDir: placeholderWith('routes/R10-bakery.json', (f) => (f.parts[0].ms = 20000)) }));
    assert.ok(late.some((x) => x.includes('parts[0].moments[0]') && x.includes("is after the part's 20000 ms")), late.join('\n'));
  });

  test("a G15 close-moment file left in the routes folder is only warned about: the harness no longer reads it", async () => {
    const dir = placeholderWith('routes/g14.json', () => {});
    writeFileSync(join(dir, 'routes', 'g15-standing.json'), '{"format": "m1-route/1"}');
    const r = await generateKitData({ placeholderDir: dir });
    assert.deepEqual(messages(r), []);
    assert.ok(r.warnings.some((w) => w.includes("g15-standing.json isn't a file the harness reads")), r.warnings.join('\n'));
  });
});

describe('the bakery in placeholder mode (piece.walk_in, assets.details.marked_nodes)', () => {
  const bakeryWith = (edit) => placeholderWith('anchors.json', (f) => edit(f.props.bakery));

  test('a missing door leaf fails, naming it', async () => {
    const m = messages(await generateKitData({ placeholderDir: bakeryWith((b) => { delete b.door; delete b['door.collision'].parent; }) }));
    assert.ok(m.some((x) => x.startsWith('assets.details.marked_nodes:') && x.includes('the door leaf, door, isn\'t a node')), m.join('\n'));
  });

  test("a door whose own collision shape doesn't hang under it fails", async () => {
    const r = await generateKitData({ placeholderDir: bakeryWith((b) => delete b['door.collision'].parent) });
    const m = messages(r);
    assert.ok(m.some((x) => x.startsWith('assets.details.collisions:') && x.includes('no .collision node at or under the door leaf (door)')), m.join('\n'));
    assert.equal(r.data.colliders.find((c) => c.node === 'door.collision').moves, null);
  });

  test('a missing roof corner fails, naming it', async () => {
    const m = messages(await generateKitData({ placeholderDir: bakeryWith((b) => delete b['roof.corner.3']) }));
    assert.ok(m.some((x) => x.startsWith('assets.details.marked_nodes:') && x.includes("roof.corner.3 isn't a node")), m.join('\n'));
  });

  test("a parent that isn't another node of the same table fails", async () => {
    const m = messages(await generateKitData({ placeholderDir: bakeryWith((b) => (b['door.collision'].parent = 'hinge')) }));
    assert.ok(m.some((x) => x.includes('props.bakery.door.collision') && x.includes('parent "hinge" isn\'t another node of props.bakery')), m.join('\n'));
  });
});

// --- A real-shaped kit/assets/ and kit/routes/, made from glTF files here -------------------------------

function yawQuat(deg) {
  const h = (deg * Math.PI) / 360;
  return [0, Math.sin(h), 0, Math.cos(h)];
}

// The placeholder's node tables as glTF: a node with a parent becomes that node's child, its translation and
// rotation made local to the parent (the table gives both in the file's own frame), and only the roots are
// in the scene.
function gltfFrom(nodes, extras) {
  const names = Object.keys(nodes);
  const index = new Map(names.map((n, i) => [n, i]));
  const list = names.map((name) => {
    const v = nodes[name];
    const up = v.parent ? nodes[v.parent] : null;
    if (!up) return { name, translation: v.p, rotation: yawQuat(v.yaw) };
    const a = (up.yaw * Math.PI) / 180;
    const [dx, dy, dz] = [v.p[0] - up.p[0], v.p[1] - up.p[1], v.p[2] - up.p[2]];
    return { name, translation: [dx * Math.cos(a) - dz * Math.sin(a), dy, dx * Math.sin(a) + dz * Math.cos(a)], rotation: yawQuat(v.yaw - up.yaw) };
  });
  names.forEach((name) => {
    const p = nodes[name].parent;
    if (p) (list[index.get(p)].children ??= []).push(index.get(name));
  });
  const roots = names.filter((n) => !nodes[n].parent).map((n) => index.get(n));
  return JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: roots, extras }], nodes: list });
}

// A binary glTF holding only its JSON chunk, as tools/art/export_web.mjs's plain copies are .glb files.
function glbFrom(jsonText) {
  const json = Buffer.from(jsonText, 'utf8');
  const padded = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + padded.length, 8);
  head.writeUInt32LE(padded.length, 12);
  head.writeUInt32LE(0x4e4f534a, 16);
  return Buffer.concat([head, padded]);
}

function makeRealKit(root) {
  const ph = JSON.parse(readFileSync(join(d.placeholder, 'anchors.json'), 'utf8'));
  const edge = JSON.parse(readFileSync(join(d.placeholder, 'edge-points.json'), 'utf8')).points;
  const assets = join(root, 'assets');
  const routes = join(root, 'routes');
  mkdirSync(join(assets, 'plain'), { recursive: true });
  mkdirSync(routes, { recursive: true });
  const files = [];
  // The manifest's model entries as tools/art/export_web.mjs writes them (aetherwild-asset-manifest/1): the
  // web copy <id>.glb and the plain copy plain/<id>.glb. The ground is a binary file here, the rest .gltf,
  // so both readers are tried.
  const model = (id, text) => {
    const binary = id === 'haven-ground';
    const body = binary ? glbFrom(text) : text;
    const rel = `plain/${id}.${binary ? 'glb' : 'gltf'}`;
    writeFileSync(join(assets, ...rel.split('/')), body);
    files.push({ id, kind: 'model', path: `${id}.glb`, plain: { path: rel } });
    return body;
  };
  // The roost frame placed off the origin, so the perch spots must be composed with place.roost-frame.
  const groundNodes = { ...ph.ground.nodes, 'place.roost-frame': { p: [0, 0.1, -0.2], yaw: 0 } };
  const groundBody = model('haven-ground', gltfFrom(groundNodes, { m1_edge_points: edge }));
  for (const [id, nodes] of Object.entries(ph.props)) model(id, gltfFrom(nodes));
  for (let i = 1; i <= 10; i++) {
    const id = `gearling.${String(i).padStart(2, '0')}`;
    model(id, JSON.stringify({ asset: { version: '2.0' }, nodes: [{ name: id, children: [1] }, { name: `design${i}.collision` }] }));
  }
  const kitData = JSON.parse(readFileSync(join(d.placeholder, 'manifest.json'), 'utf8'));
  files.push(...kitData.files);
  writeFileSync(join(assets, 'manifest.json'), JSON.stringify({ schema: 'aetherwild-asset-manifest/1', files }));
  writeFileSync(join(assets, 'wind.json'), '{"gusts": []}');
  const groundSha = sha(groundBody);
  return { assets, routes, groundSha };
}

function writeRoutes(routesDir, groundSha, kit) {
  for (const [id, r] of Object.entries(kit.routes)) {
    writeFileSync(join(routesDir, `${id}.json`), JSON.stringify({
      format: 'm1-route/1', route: id, ground_sha256: groundSha,
      parts: [{ setup: r.setups[0], tier: r.tiers[0], ms: 1000, camera: { samples: [{ t_ms: 0, position: [0, 2, 8], target: [0, 1, 0], fov: 40 }], auto: [] },
        walk: [], inputs: [{ at_ms: 0, action: 'jump' }], bot: null, stills: [{ name: 'a', at_ms: 500 }], moments: [{ name: 'm', at_ms: 600 }],
        crops: [{ name: 'c', still: 'a', anchor: 'anchor.roost', size: [100, 100] }] }],
      critic_stills: ['a'], expected: {},
    }));
  }
  const ph = (name) => JSON.parse(readFileSync(join(d.placeholder, 'routes', name), 'utf8'));
  writeFileSync(join(routesDir, 'g14.json'), JSON.stringify({ ...ph('g14.json'), ground_sha256: groundSha }));
  const path = { points: [[0, 0, 1]], on: 'ground', speed: 'run' };
  const names = ['start-roost', 'roost-yard', 'yard-trellis', 'roof-pair', 'roof-trellis', 'trellis-roost', 'roost-barrel', 'barrel-push', 'barrel-roost', 'roost-grass', 'grass-roost', 'edge-grass'];
  writeFileSync(join(routesDir, 'bot.json'), JSON.stringify({ format: 'm1-bot/1', ground_sha256: groundSha, paths: Object.fromEntries(names.map((n) => [n, path])), jumps: { coyote: [], buffer: [] }, k14_spots: [] }));
}

describe('a real-shaped kit/assets/ and kit/routes/', () => {
  let kit;
  let r;
  before(async () => {
    kit = makeRealKit(join(tmp.dir, 'real'));
    writeRoutes(kit.routes, kit.groundSha, (await generateKitData()).data);
    r = await generateKitData({ assets: kit.assets, routes: kit.routes, allowPlaceholder: false });
  });

  test('no failures, and not a placeholder', () => {
    assert.deepEqual(messages(r), []);
    assert.equal(r.placeholder, false);
    assert.equal(r.ground.sha256, kit.groundSha);
  });

  test('anchors, perch spots and edge points from the glTF nodes and extras', () => {
    assert.deepEqual(r.data.anchors['anchor.player_start'], { p: [0, 0, 12], yaw: 180 });
    assert.deepEqual(r.data.perch_spots[0], [-1.28, 1.3, -0.5]); // perch-spot.01 placed by place.roost-frame
    assert.equal(r.data.edge_points.length, 102);
  });

  test('colliders, the parts that move, the bakery and each Gearling collision node', () => {
    const c = r.data.colliders;
    assert.ok(c.some((x) => x.node === 'haven-ground.collision' && x.place === null && x.moves === null));
    assert.ok(c.some((x) => x.node === 'collision-post.collision' && x.place === 'place.collision-post'));
    assert.equal(c.filter((x) => x.node === 'perch.collision').length, 10);
    // door.collision is the door's child in the glTF, so it turns with the door
    assert.deepEqual(c.filter((x) => x.moves).map((x) => [x.node, x.place, x.moves]), [['door.collision', 'place.bakery', 'door'], ['barrel.collision', 'place.barrel', 'barrel']]);
    assert.ok(c.some((x) => x.node === 'bakery-oven.collision' && x.place === 'place.bakery' && x.moves === null));
    assert.ok(r.data.bakery.gltf.endsWith('assets/plain/bakery.gltf'));
    assert.deepEqual(r.data.bakery.roof_corners, [[-25, 3.6, 2], [-25, 3.6, -2], [-21, 3.6, -2], [-21, 3.6, 2]]);
    assert.deepEqual(r.data.bakery.door, { node: 'door', p: [-21, 0, -1.5], yaw: 90 });
    assert.equal('areas' in r.data, false);
    assert.deepEqual(r.data.shapes.gearlings['gearling.04'], { gltf: r.data.shapes.gearlings['gearling.04'].gltf, node: 'design4.collision' });
  });

  test('every route file, the movement measure\'s file and the bot file are read and checked', () => {
    assert.equal(Object.keys(r.data.route_files).length, 9 + 1);
    assert.ok(r.data.route_files['R10-bakery'] && r.data.route_files.g14);
    assert.ok(r.data.bot_file.endsWith('routes/bot.json'));
    assert.equal(r.data.sound_ms['bell.ten'], 2600);
  });

  test('a route file made on another ground fails', async () => {
    const f = join(kit.routes, 'R1-vista.json');
    const keep = readFileSync(f);
    writeFileSync(f, JSON.stringify({ ...JSON.parse(keep), ground_sha256: 'f'.repeat(64) }));
    try {
      const m = messages(await generateKitData({ assets: kit.assets, routes: kit.routes }));
      assert.ok(m.some((x) => x.includes('R1-vista.json: ground_sha256')), m.join('\n'));
    } finally {
      writeFileSync(f, keep);
    }
  });

  test('a missing route file fails once the real kit is there', async () => {
    const f = join(kit.routes, 'R2-grass-walk.json');
    const keep = readFileSync(f);
    const { rmSync } = await import('node:fs');
    rmSync(f);
    try {
      const m = messages(await generateKitData({ assets: kit.assets, routes: kit.routes }));
      assert.ok(m.some((x) => x.includes('R2-grass-walk.json:') && x.includes('is missing')), m.join('\n'));
    } finally {
      writeFileSync(f, keep);
    }
  });
});
