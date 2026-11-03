// m1 kit-data (DESIGN.md §3, §14): the 0.12.0 YAML gives every number with no failure; a pattern that
// matches 0 or 2 times fails and names its path; a hook shape that differs from §4 fails and names the
// field or event; the capsules, the restated numbers and roost-core are checked against the YAML; the
// route files' formats, ground_sha256 and node names are checked, in placeholder mode and on a real-shaped
// kit/assets/ made here from glTF files.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { defaults } from '../../lib/paths.mjs';
import { generateKitData } from '../../kitdata/generate.mjs';
import { NUMBERS } from '../../kitdata/numbers.mjs';
import { scratch } from './helpers.mjs';

const d = defaults();
const YAML_TEXT = readFileSync(d.yaml, 'utf8');
const sha = (b) => createHash('sha256').update(b).digest('hex');

// The values DESIGN.md §3's number table gives for 0.12.0.
const DESIGN_VALUES = (() => {
  const md = readFileSync(join(d.yaml, '..', 'harness', 'DESIGN.md'), 'utf8');
  const block = md.split('**Numbers.**')[1].split('```')[1];
  const out = {};
  for (const line of block.split('\n')) for (const m of (line.split(/\s{3,}/)[0] ?? '').matchAll(/([a-z0-9_]+) ([0-9.e]+)/g)) out[m[1]] = Number(m[2]);
  return out;
})();

let tmp;
before(() => (tmp = scratch('kitdata')));
after(() => tmp.remove());

// A copy of the YAML with one edit; the edit must apply exactly once.
function yamlWith(from, to) {
  const n = YAML_TEXT.split(from).length - 1;
  assert.equal(n, 1, `the test's edit "${from}" must be in the YAML exactly once`);
  const p = join(tmp.dir, `edited-${sha(from + to).slice(0, 8)}.yaml`);
  writeFileSync(p, YAML_TEXT.replace(from, to));
  return p;
}

const messages = (r) => r.errors.map((e) => e.message);

describe('the 0.12.0 kit', () => {
  let r;
  before(async () => (r = await generateKitData()));

  test('no failures, in placeholder mode while kit/assets/ and kit/routes/ are missing', () => {
    assert.deepEqual(messages(r), []);
    assert.equal(r.placeholder, true);
    assert.equal(r.data.placeholder, true);
    assert.equal(r.data.format, 'm1-kit-data/1');
    assert.equal(r.data.hook_version, '0.12.0');
  });

  test('every number in the design table, with its 0.12.0 value', () => {
    assert.equal(NUMBERS.length, Object.keys(DESIGN_VALUES).length);
    assert.deepEqual(r.data.n, DESIGN_VALUES);
    for (const gone of ['g13_ratio']) assert.equal(gone in r.data.n, false);
  });

  test('names and ids from the YAML', () => {
    const k = r.data;
    assert.equal(k.title, 'Aetherwild M1');
    assert.equal(k.start_background, '#7d93a8');
    assert.deepEqual(k.window, { w: 1600, h: 900, dpr: 2 });
    assert.equal(k.ids.gearlings.length, 10);
    assert.deepEqual(k.ids.groups['long-grass'], ['gearling.07', 'gearling.08', 'gearling.09', 'gearling.10']);
    assert.equal(k.ids.sounds.length, 25);
    assert.ok(k.ids.sounds.includes('amb.wind.gusts') && k.ids.sounds.includes('chirp.gearling.10'));
    assert.deepEqual(k.ids.gates, ['G1-roost-end-to-end', 'G2-inputs', 'G3-camera', 'G4-frame-rate', 'G5-busiest-scene', 'G6-stability', 'G8-math', 'G9-network', 'G10-feel', 'G11-no-branding', 'G12-help-ladder', 'G14-movement', 'G15-contact']);
    assert.ok(k.ids.functions.includes('puppet.walk') && k.ids.functions.includes('resume'));
    assert.deepEqual(k.routes['R9-busiest'].tiers, ['top', 'lowest']);
    assert.deepEqual(k.routes['R6-lowest'].setups, ['at-roost', 'grass-four-following']);
    assert.equal(k.routes['R8-help'].seconds, null);
    assert.deepEqual(k.setups['at-roost-help'], { offers: true, reached: true, followers: [] });
    assert.equal(k.setups['all-following'].followers.length, 7);
    assert.deepEqual(k.inputs.keys.tap_tassel, ['KeyQ']);
    assert.equal(k.inputs.pad.call_tassel, 3);
    assert.deepEqual(k.inputs.any, { keys: ['start'], pad: ['start'] });
    assert.deepEqual(k.caption, { color: '#ffffff', background: 'rgba(0, 0, 0, 0.6)', weight: 400, family: 'system-ui', align: 'center' });
    assert.deepEqual(k.shapes.rafi, { r: 0.25, h: 1.1, base: 'feet' });
    assert.equal(k.perch_spots.length, 10);
    assert.ok(k.edge_points.length >= k.n.g10_falls);
    assert.ok(k.route_files.g14 && k.route_files['g15-standing']);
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

describe('hook shapes (§4)', () => {
  test('a state field whose shape differs fails and names the field', async () => {
    const r = await generateKitData({ yaml: yamlWith('help_level: 0 | 2 | 3 | 4 | 5 | 6;', 'help_level: number;') });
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
    mine.state.render_size = '[number, number, number]';
    delete mine.events.done;
    const p = join(tmp.dir, 'hook-shapes.json');
    writeFileSync(p, JSON.stringify(mine));
    const m = messages(await generateKitData({ hookShapes: p }));
    assert.ok(m.some((x) => x.startsWith('test_hook.state_fields[render_size]:')), m.join('\n'));
    assert.ok(m.some((x) => x.startsWith('test_hook.event_types[done]:')), m.join('\n'));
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

describe('route files in placeholder mode', () => {
  function placeholderWith(edit) {
    const dir = join(tmp.dir, `ph-${Math.random().toString(16).slice(2)}`);
    cpSync(d.placeholder, dir, { recursive: true });
    const g14 = join(dir, 'routes', 'g14.json');
    const f = JSON.parse(readFileSync(g14, 'utf8'));
    edit(f);
    writeFileSync(g14, JSON.stringify(f));
    return dir;
  }

  test('a solid naming a node no file has fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: placeholderWith((f) => (f.solids[0].node = 'no-such.collision')) }));
    assert.ok(m.some((x) => x.includes('g14.json: solids[0]') && x.includes('no-such.collision')), m.join('\n'));
  });

  test('a node in the wrong prop file fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: placeholderWith((f) => (f.solids[0].node = 'wall.collision')) }));
    assert.ok(m.some((x) => x.includes("isn't a node in collision-post's file")), m.join('\n'));
  });

  test('a ground_sha256 for another ground fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: placeholderWith((f) => (f.ground_sha256 = '0'.repeat(64))) }));
    assert.ok(m.some((x) => x.includes('g14.json: ground_sha256')), m.join('\n'));
  });

  test('a wrong format fails', async () => {
    const m = messages(await generateKitData({ placeholderDir: placeholderWith((f) => (f.format = 'm1-g14/2')) }));
    assert.ok(m.some((x) => x.includes('g14.json: format')), m.join('\n'));
  });
});

// --- A real-shaped kit/assets/ and kit/routes/, made from glTF files here -------------------------------

function yawQuat(deg) {
  const h = (deg * Math.PI) / 360;
  return [0, Math.sin(h), 0, Math.cos(h)];
}

function gltfFrom(nodes, extras) {
  const list = Object.entries(nodes).map(([name, v]) => ({ name, translation: v.p, rotation: yawQuat(v.yaw) }));
  return JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: list.map((_, i) => i), extras }], nodes: list });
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
  copyFileSync(join(d.placeholder, 'lines.json'), join(assets, 'lines.json'));
  for (const l of JSON.parse(readFileSync(join(assets, 'lines.json'), 'utf8')).lines) for (const v of l.variants) writeFileSync(join(assets, v.file), '');
  writeFileSync(join(assets, 'wind.json'), '{"gusts": []}');
  const groundSha = sha(groundBody);
  return { assets, routes, groundSha };
}

function writeRoutes(routesDir, groundSha, kit) {
  for (const [id, r] of Object.entries(kit.routes)) {
    writeFileSync(join(routesDir, `${id}.json`), JSON.stringify({
      format: 'm1-route/1', route: id, ground_sha256: groundSha,
      parts: [{ setup: r.setups[0], tier: r.tiers[0], ms: 1000, camera: { samples: [{ t_ms: 0, position: [0, 2, 8], target: [0, 1, 0], fov: 40 }], auto: [] },
        walk: [], inputs: [{ at_ms: 0, action: 'jump' }], bot: null, stills: [{ name: 'a', at_ms: 500 }], crops: [{ name: 'c', still: 'a', anchor: 'anchor.roost', size: [100, 100] }] }],
      critic_stills: ['a'], expected: {},
    }));
  }
  const ph = (name) => JSON.parse(readFileSync(join(d.placeholder, 'routes', name), 'utf8'));
  writeFileSync(join(routesDir, 'g14.json'), JSON.stringify({ ...ph('g14.json'), ground_sha256: groundSha }));
  writeFileSync(join(routesDir, 'g15-standing.json'), JSON.stringify({ ...ph('g15-standing.json'), ground_sha256: groundSha }));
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

  test('colliders, the chalk board areas and each Gearling collision node', () => {
    const c = r.data.colliders;
    assert.ok(c.some((x) => x.node === 'haven-ground.collision' && x.place === null));
    assert.ok(c.some((x) => x.node === 'collision-post.collision' && x.place === 'place.collision-post'));
    assert.equal(c.filter((x) => x.node === 'perch.collision').length, 10);
    assert.equal(r.data.areas.tally.node, 'tally-area');
    assert.deepEqual(r.data.shapes.gearlings['gearling.04'], { gltf: r.data.shapes.gearlings['gearling.04'].gltf, node: 'design4.collision' });
  });

  test('every route file, g14, g15 and the bot file are read and checked', () => {
    assert.equal(Object.keys(r.data.route_files).length, 9 + 2);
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
