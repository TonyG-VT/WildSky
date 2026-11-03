// The visibility and contact code (kit/harness/DESIGN.md §9.2, gaps 44, 58 and 59) on made-up scenes: what the
// camera sees (the frustum, near, the slack, what hides a point and what is left out), how deep a point or a
// line lies inside a shape, the surface below, the ground's top, and the sample grids. The working answers
// (the slack, the grids, the tally-area tolerance) come from report/gap-numbers.json.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sceneFor } from '../../report/kit.mjs';
import { nodeTriangles, readGltf } from '../../vis/gltf.mjs';
import { deepestIn, depthIn, g15Objects, gapNumbers, gridPoints, groundTop, inView, isInside, loadScene, markInArea, objectForSolid, quadPoints, SceneUnavailable, segmentDepth, standInScene, surfaceBelow, visible } from '../../vis/visible.mjs';
import { boxTris, madeUpWorld, scratch } from './fixtures.mjs';

const g = gapNumbers();
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// a screen 20 cm thick between the camera and the far side, a trellis and a barrel G15 leaves out
const world = madeUpWorld([
  { id: 'screen', node: 'screen.collision', role: 'solid', tris: boxTris([-1, 0, 4.9], [1, 3, 5.1]) },
  { id: 'trellis', node: 'trellis.collision', role: 'trellis', tris: boxTris([10, 0, 10], [10.2, 3, 11]) },
  { id: 'barrel', node: 'barrel.collision', role: 'barrel', tris: boxTris([12, 0, 10], [12.6, 0.9, 10.6]) },
]);
world.tally_area = { centre: [5, 2, -3], w: 1, h: 0.6 };
const scene = standInScene(world, { numbers: g });
const camera = { position: [0, 1.5, 10], target: [0, 1, 0], up: [0, 1, 0], fov: 60, aspect: 16 / 9, near: 0.1 };
const state = (extra = {}) => ({ camera, ...extra });

const BEHIND = [0, 1, 0]; // the ray to it crosses the screen
const CLEAR = [3, 1, 0]; // the ray to it passes the screen's end
const ON_THE_RAY = (t) => CLEAR.map((c, i) => camera.position[i] + (c - camera.position[i]) * t);

describe('visible(): the frustum, near, the slack and what hides a point', () => {
  test('a point in view with nothing before it is visible; the screen hides the one behind it', () => {
    assert.deepEqual(visible(scene, state(), [CLEAR, BEHIND]), [true, false]);
  });

  test('outside the frustum, behind the camera, or nearer than near: not visible', () => {
    assert.deepEqual(visible(scene, state(), [[40, 1, 0], [0, 1.5, 20], [0, 1.5, 9.95]]), [false, false, false]);
    assert.equal(inView(camera, CLEAR), true);
    assert.equal(inView(camera, [40, 1, 0]), false);
  });

  test(`a hit within the slack (${g.vis_slack_m} m) of the point doesn't hide it; one farther does`, () => {
    // on the screen's front face, and 5 cm inside it
    assert.deepEqual(visible(scene, state(), [[0.5, 1.2, 5.1], [0.5, 1.2, 5.05]]), [true, false]);
  });

  test('the ground hides what lies under its top', () => {
    assert.deepEqual(visible(scene, state(), [[3, -0.5, 0]]), [false]);
  });

  test('the moving shapes hide too: the player, a Gearling and the Tassel, each left out by its id', () => {
    const mid = ON_THE_RAY(0.3);
    const withPlayer = state({ player: { position: [mid[0], mid[1] - 0.85, mid[2]] } });
    assert.deepEqual(visible(scene, withPlayer, [CLEAR]), [false]);
    assert.deepEqual(visible(scene, withPlayer, [CLEAR], { exclude: ['player'] }), [true]);
    const half = ON_THE_RAY(0.5);
    const withGearling = state({ bodies: [{ id: 'gearling.01', position: [half[0], half[1] - 0.15, half[2]], facing: 30 }] });
    assert.deepEqual(visible(scene, withGearling, [CLEAR]), [false]);
    assert.deepEqual(visible(scene, withGearling, [CLEAR], { exclude: ['gearling.01'] }), [true]);
    const withTassel = state({ bodies: [{ id: 'tassel', position: half }] });
    assert.deepEqual(visible(scene, withTassel, [CLEAR]), [false]);
  });

  test("a scene object left out by its id doesn't hide (a perch's own solid)", () => {
    assert.deepEqual(visible(scene, state(), [BEHIND], { exclude: ['screen'] }), [true]);
  });

  test('a camera state without what the frustum needs sees nothing', () => {
    const { fov: _fov, ...noFov } = camera;
    assert.deepEqual(visible(scene, { camera: noFov }, [CLEAR, BEHIND]), [false, false]);
    assert.deepEqual(visible(scene, {}, [CLEAR]), [false]);
  });
});

describe('inside, depth and the surfaces (gaps 58 and 59)', () => {
  const screen = scene.byId.get('screen');

  test('depthIn: the distance to the nearest face inside, 0 outside and on a face', () => {
    assert.ok(near(depthIn(screen, [0, 1.5, 5]), 0.1));
    assert.ok(near(depthIn(screen, [0.95, 1.5, 5]), 0.05));
    assert.equal(depthIn(screen, [0, 1.5, 6]), 0);
    assert.equal(depthIn(screen, [0, 1.5, 5.1]), 0);
    assert.equal(isInside(screen, [0, 1.5, 5]), true);
    assert.equal(isInside(screen, [0, 3.5, 5]), false);
  });

  test("segmentDepth: the deepest a straight line passes inside, sampled every millimetre", () => {
    assert.ok(near(segmentDepth(screen, [0, 1.5, 7], [0, 1.5, 3]), 0.1));
    assert.equal(segmentDepth(screen, [2, 1.5, 7], [2, 1.5, 3]), 0);
    // a line that only grazes a corner region stays shallow
    assert.ok(segmentDepth(screen, [0.99, 1.5, 7], [0.99, 1.5, 3]) <= 0.0101);
  });

  test('surfaceBelow: the first surface straight down, among the objects given', () => {
    const top = surfaceBelow(scene, 0, 5, 4);
    assert.equal(top.object.id, 'screen');
    assert.ok(near(top.y, 3));
    const open = surfaceBelow(scene, 20, 20, 1);
    assert.equal(open.object.id, 'haven-ground');
    assert.ok(near(open.y, 0));
    const groundOnly = surfaceBelow(scene, 0, 5, 4, [scene.ground]);
    assert.equal(groundOnly.object.id, 'haven-ground');
    assert.equal(surfaceBelow(scene, 200, 200, 1), null);
  });

  test("groundTop: haven-ground.collision's top, whatever stands on it; null off the ground", () => {
    assert.ok(near(groundTop(scene, 0, 5), 0));
    assert.equal(groundTop(scene, 200, 200), null);
  });

  test('deepestIn: the deepest of the points, with its object', () => {
    const d = deepestIn(g15Objects(scene), [[0, 1.5, 5.08], [0, 1.5, 5], [5, 1, 5]]);
    assert.ok(near(d.depth, 0.1));
    assert.equal(d.object.id, 'screen');
    assert.deepEqual(d.point, [0, 1.5, 5]);
    assert.equal(deepestIn(g15Objects(scene), [[5, 1, 5]]).depth, 0);
  });

  test("G15's shapes leave out the barrel and the trellis; G14's solids are found by node in the stand-in", () => {
    const ids = g15Objects(scene).map((o) => o.id);
    assert.ok(!ids.includes('trellis') && !ids.includes('barrel'));
    assert.ok(ids.includes('screen') && ids.includes('haven-ground'));
    assert.equal(objectForSolid(scene, { id: 'collision-post', node: 'collision-post.collision', place: 'place.collision-post' }).id, 'collision-post');
    assert.equal(objectForSolid(scene, { id: 'wall', node: 'wall.collision', place: 'ground' }).id, 'wall');
    assert.equal(objectForSolid(scene, { id: 'nothing', node: 'nothing.collision', place: 'ground' }), null);
  });
});

describe('the sample points (§9.2)', () => {
  test(`gridPoints: the surface points of an n × n × n grid, shrunk to ${g.vis_shrink} (26 for n = ${g.vis_grid})`, () => {
    const pts = gridPoints([0, 0, 0], [1, 1, 1], g.vis_grid, g.vis_shrink);
    assert.equal(pts.length, 26);
    const lo = 0.5 - 0.5 * g.vis_shrink;
    const hi = 0.5 + 0.5 * g.vis_shrink;
    for (const p of pts) {
      assert.ok(p.every((c) => c >= lo - 1e-12 && c <= hi + 1e-12));
      assert.ok(p.some((c) => near(c, lo) || near(c, hi)), `${p} is on the shrunk box's surface`);
    }
    assert.ok(!pts.some((p) => p.every((c) => near(c, 0.5))), 'the middle point is not sampled');
    assert.equal(gridPoints([0, 0, 0], [1, 1, 1], 4).length, 4 ** 3 - 2 ** 3);
  });

  test('quadPoints: an n × n grid over a quad; markInArea: each corner within tally_area_m of the rectangle', () => {
    const corners = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]];
    const pts = quadPoints(corners, g.tally_grid, g.vis_shrink);
    assert.equal(pts.length, g.tally_grid ** 2);
    assert.ok(pts.some((p) => near(p[0], 0.5) && near(p[1], 0.5)));
    const inside = [[4.8, 1.9, -3], [4.9, 1.9, -3], [4.9, 2.1, -3], [4.8, 2.1, -3]];
    assert.equal(markInArea(scene, inside), true);
    const edge = [[5.4, 1.9, -3], [5.5 + g.tally_area_m / 2, 1.9, -3], [5.5, 2.1, -3], [5.4, 2.1, -3]];
    assert.equal(markInArea(scene, edge), true);
    const off = [[5.4, 1.9, -3], [5.56, 1.9, -3], [5.56, 2.1, -3], [5.4, 2.1, -3]];
    assert.equal(markInArea(scene, off), false);
    const floating = inside.map((c) => [c[0], c[1], c[2] + 0.05]);
    assert.equal(markInArea(scene, floating), false);
    const noArea = standInScene(madeUpWorld(), { numbers: g });
    assert.equal(markInArea(noArea, inside), null);
  });
});

describe('the scene itself', () => {
  test("a world.json that isn't m1-mock-world/1 is refused, and sceneFor says why", () => {
    assert.throws(() => standInScene({ format: 'something-else' }, { numbers: g }), SceneUnavailable);
    const r = sceneFor({}, { standIn: '/nonexistent/world.json', numbers: g });
    assert.equal(r.scene, null);
    assert.match(r.why[0], /isn't readable/);
    const k = sceneFor({ placeholder: true, colliders: [] }, { numbers: g });
    assert.equal(k.scene, null);
    assert.match(k.why[0], /placeholder/);
  });
});

// ---- the kit's own assets: made-up .glb files read through loadScene, as kit data lists them -------------------------

/** A .glb of the given nodes ({ name, translation, rotation, children, box: [lo, hi] }), each box an outward-wound mesh with uint16 indices. */
function writeGlb(path, nodes) {
  const views = [];
  const accessors = [];
  const meshes = [];
  const chunks = [];
  let offset = 0;
  const add = (buf) => {
    const padded = Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4)]);
    chunks.push(padded);
    offset += padded.length;
    return offset - padded.length;
  };
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [], accessors, bufferViews: views, meshes, buffers: [] };
  for (const n of nodes) {
    const node = { name: n.name };
    for (const k of ['translation', 'rotation', 'scale', 'children']) if (n[k]) node[k] = n[k];
    if (n.box) {
      const t = boxTris(...n.box);
      const corners = [];
      const index = [];
      for (let i = 0; i < t.length; i += 3) {
        const key = `${t[i]},${t[i + 1]},${t[i + 2]}`;
        let at = corners.indexOf(key);
        if (at < 0) at = corners.push(key) - 1;
        index.push(at);
      }
      const pos = Buffer.alloc(corners.length * 12);
      corners.forEach((c, i) => c.split(',').forEach((x, a) => pos.writeFloatLE(Number(x), i * 12 + a * 4)));
      const idx = Buffer.alloc(index.length * 2);
      index.forEach((x, i) => idx.writeUInt16LE(x, i * 2));
      const pv = views.push({ buffer: 0, byteOffset: add(pos), byteLength: pos.length }) - 1;
      const iv = views.push({ buffer: 0, byteOffset: add(idx), byteLength: idx.length }) - 1;
      const pa = accessors.push({ bufferView: pv, componentType: 5126, count: corners.length, type: 'VEC3' }) - 1;
      const ia = accessors.push({ bufferView: iv, componentType: 5123, count: index.length, type: 'SCALAR' }) - 1;
      node.mesh = meshes.push({ primitives: [{ attributes: { POSITION: pa }, indices: ia }] }) - 1;
    }
    json.nodes.push(node);
  }
  const children = new Set(nodes.flatMap((n) => n.children ?? []));
  json.scenes[0].nodes = nodes.map((_, i) => i).filter((i) => !children.has(i));
  const bin = Buffer.concat(chunks);
  json.buffers.push({ byteLength: bin.length });
  let js = Buffer.from(JSON.stringify(json), 'utf8');
  js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
  const head = Buffer.alloc(12);
  head.writeUInt32LE(0x46546c67, 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
  const chunk = (len, type) => {
    const b = Buffer.alloc(8);
    b.writeUInt32LE(len, 0);
    b.writeUInt32LE(type, 4);
    return b;
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat([head, chunk(js.length, 0x4e4f534a), js, chunk(bin.length, 0x004e4942), bin]));
}

describe("the kit's own assets through loadScene", () => {
  const tmp = scratch('vis-glb');
  after(() => tmp.remove());
  const assets = join(tmp.dir, 'assets');
  const Q90 = [0, Math.SQRT1_2, 0, Math.SQRT1_2]; // a quarter turn about +y: local +x points to world -z
  writeGlb(join(assets, 'world', 'ground.glb'), [
    { name: 'haven-ground.collision', box: [[-50, -2, -50], [50, 0, 50]] },
    { name: 'place.collision-post', translation: [-2, 0, 12] },
    { name: 'place.roost-frame', translation: [0, 0, -5], rotation: Q90 },
    { name: 'place.barrel', translation: [6, 0, 0] },
    { name: 'place.chalk-board', translation: [3, 0, -5] },
  ]);
  // the post's collision node under a parent that lifts it 0.5 m
  writeGlb(join(assets, 'props', 'post.glb'), [
    { name: 'collision-post', translation: [0, 0.5, 0], children: [1] },
    { name: 'collision-post.collision', box: [[-0.3, -1, -0.3], [0.3, 1, 0.3]] },
  ]);
  writeGlb(join(assets, 'props', 'roost-frame.glb'), [
    { name: 'roost-frame.collision', box: [[-3, 0, -0.2], [3, 0.1, 0.2]] },
    { name: 'perch-spot.01', translation: [1, 2, 0] },
    { name: 'perch-spot.02', translation: [2, 2, 0] },
  ]);
  writeGlb(join(assets, 'props', 'perch.glb'), [{ name: 'perch.collision', box: [[-0.1, 0, -0.1], [0.1, 0.05, 0.1]] }]);
  writeGlb(join(assets, 'props', 'barrel.glb'), [{ name: 'barrel.collision', box: [[-0.3, 0, -0.3], [0.3, 0.9, 0.3]] }]);
  writeGlb(join(assets, 'props', 'chalk-board.glb'), [
    { name: 'chalk-board.collision', box: [[-0.6, 0, -0.05], [0.6, 1.5, 0.05]] },
    { name: 'tally-area', translation: [0, 1.2, 0.06], box: [[-0.3, -0.15, -0.001], [0.3, 0.15, 0.001]] },
  ]);
  writeGlb(join(assets, 'gearlings', 'tock.glb'), [
    { name: 'gearling.tock', translation: [10, 0, 10], children: [1] },
    { name: 'tock.collision', box: [[-0.1, 0, -0.1], [0.1, 0.25, 0.1]] },
  ]);
  const kit = {
    colliders: [
      { gltf: 'kit/assets/world/ground.glb', node: 'haven-ground.collision', place: null },
      { gltf: 'kit/assets/props/post.glb', node: 'collision-post.collision', place: 'place.collision-post' },
      { gltf: 'kit/assets/props/roost-frame.glb', node: 'roost-frame.collision', place: 'place.roost-frame' },
      { gltf: 'kit/assets/props/perch.glb', node: 'perch.collision', place: 'perch-spot.01' },
      { gltf: 'kit/assets/props/perch.glb', node: 'perch.collision', place: 'perch-spot.02' },
      { gltf: 'kit/assets/props/barrel.glb', node: 'barrel.collision', place: 'place.barrel' },
      { gltf: 'kit/assets/props/chalk-board.glb', node: 'chalk-board.collision', place: 'place.chalk-board' },
    ],
    ids: { perches: ['perch.01', 'perch.02'], gearlings: ['gearling.tock'] },
    shapes: { gearlings: { 'gearling.tock': { gltf: 'kit/assets/gearlings/tock.glb', node: 'tock.collision' } }, player: { r: 0.25, h: 1.25, base: 'feet' }, tassel: { r: 0.07, h: 0.14, base: 'centre' }, rafi: { r: 0.25, h: 1.1, base: 'feet' } },
    areas: { tally: { gltf: 'kit/assets/props/chalk-board.glb', node: 'tally-area' } },
  };
  const close = (a, b, why) => a.forEach((x, i) => assert.ok(near(x, b[i], 1e-5), `${why}: ${JSON.stringify(a)} is not ${JSON.stringify(b)}`));

  test('each collider is placed by its place node, a perch by its spot on the placed roost frame; kinds, the Gearling shape and the tally-area', () => {
    const scene = loadScene(kit, assets, { numbers: g });
    assert.equal(scene.source, 'kit');
    assert.deepEqual(scene.missing, []);
    assert.deepEqual(scene.objects.map((o) => [o.id, o.kind]), [['haven-ground', 'ground'], ['collision-post', 'solid'], ['roost-frame', 'solid'], ['perch.01', 'perch'], ['perch.02', 'perch'], ['barrel', 'barrel'], ['chalk-board', 'board']]);
    const post = scene.byId.get('collision-post');
    close(post.lo, [-2.3, -0.5, 11.7], 'the post');
    close(post.hi, [-1.7, 1.5, 12.3], 'the post');
    // perch-spot.01 at (1, 2, 0) on a frame turned a quarter about y and moved to (0, 0, -5): (0, 2, -6)
    close(scene.byId.get('perch.01').lo, [-0.1, 2, -6.1], 'perch.01');
    close(scene.byId.get('perch.02').hi, [0.1, 2.05, -6.9], 'perch.02');
    assert.deepEqual(g15Objects(scene).map((o) => o.id), ['haven-ground', 'collision-post', 'roost-frame', 'perch.01', 'perch.02', 'chalk-board']);
    const tock = scene.gearlings.get('gearling.tock');
    close(tock.lo, [-0.1, 0, -0.1], "Tock's shape, about its root node");
    close(tock.hi, [0.1, 0.25, 0.1], "Tock's shape, about its root node");
    close(scene.tallyArea.centre, [3, 1.2, -4.94], 'the tally-area');
    assert.ok(near(scene.tallyArea.hu, 0.3, 1e-5) && near(scene.tallyArea.hv, 0.15, 1e-5));
    assert.ok(near(Math.abs(scene.tallyArea.n[2]), 1, 1e-9));
    assert.equal(markInArea(scene, [[2.9, 1.15, -4.94], [3.0, 1.15, -4.94], [3.0, 1.25, -4.94], [2.9, 1.25, -4.94]]), true);
    assert.equal(markInArea(scene, [[3.5, 1.15, -4.94], [3.6, 1.15, -4.94], [3.6, 1.25, -4.94], [3.5, 1.25, -4.94]]), false);
    // contact and sight against the loaded shapes
    assert.equal(isInside(post, [-2, 0.5, 12]), true);
    assert.ok(near(depthIn(post, [-2, 0.5, 11.75]), 0.05, 1e-5));
    assert.equal(objectForSolid(scene, { id: 'collision-post', node: 'collision-post.collision', place: 'place.collision-post' }), post);
    const camera = { position: [-2, 0.5, 20], target: [-2, 0.5, 0], up: [0, 1, 0], fov: 60, aspect: 16 / 9, near: 0.1 };
    assert.deepEqual(visible(scene, { camera }, [[-2, 0.5, 5], [0, 0.5, 5]]), [false, true]);
  });

  test('a missing file, a missing node or a Gearling without its shape says what is missing', () => {
    assert.throws(() => loadScene({ ...kit, colliders: [...kit.colliders, { gltf: 'kit/assets/props/crane.glb', node: 'crane.collision', place: 'place.crane' }] }, assets, { numbers: g }), (e) => e instanceof SceneUnavailable && /kit\/assets\/props\/crane\.glb is missing/.test(e.message));
    assert.throws(() => loadScene({ ...kit, colliders: [...kit.colliders, { gltf: 'kit/assets/props/post.glb', node: 'other.collision', place: 'place.collision-post' }] }, assets, { numbers: g }), /post\.glb has no node other\.collision/);
    const s = loadScene({ ...kit, ids: { ...kit.ids, gearlings: ['gearling.tock', 'gearling.yawn'] } }, assets, { numbers: g });
    assert.deepEqual(s.missing, ['no collision shape for gearling.yawn (kit data shapes.gearlings)']);
  });

  test("readGltf: a .gltf's buffer may not leave its folder or be fetched; a data: buffer and a .glb read the same", () => {
    const glb = readGltf(join(assets, 'props', 'post.glb'));
    const tris = nodeTriangles(glb, 0);
    assert.equal(tris.length, 12 * 9);
    const dir = join(tmp.dir, 'gltf');
    mkdirSync(dir, { recursive: true });
    const bin = glb.buffers[0];
    const asJson = (uri) => JSON.stringify({ ...glb.json, buffers: [{ byteLength: bin.length, uri }] });
    writeFileSync(join(dir, 'inline.gltf'), asJson(`data:application/octet-stream;base64,${bin.toString('base64')}`));
    assert.deepEqual(nodeTriangles(readGltf(join(dir, 'inline.gltf')), 0), tris);
    writeFileSync(join(dir, 'out.gltf'), asJson('../outside.bin'));
    assert.throws(() => readGltf(join(dir, 'out.gltf')), /leaves the asset's folder/);
    writeFileSync(join(dir, 'remote.gltf'), asJson('https://example.invalid/x.bin'));
    assert.throws(() => readGltf(join(dir, 'remote.gltf')), /isn't a local file/);
  });
});
