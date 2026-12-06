// The mock build's files and its build (kit/harness/DESIGN.md §1 and §11), without a browser: the files §1
// names, with no captions.js (1.0.0 has no captions: the lead's ruling M4); `npm run build:mock`'s dist/ and
// dist/csp-wide/, with roost-core copied unchanged, world.json made from kit data with no lines or captions,
// its stand-in solids marked from the kit (what moves, what the movement measure's sweep walks into) and the
// walkable bakery's colliders all stood in, and a test report naming the graphics path; and the faults, the
// same list in DESIGN.md §11's table, faults.js, build.mjs and the README.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import YAML from 'yaml';
import { CSP, CSP_WIDE, FAULTS } from '../../../fixtures/mock-build/build.mjs';
import { FAULT_NAMES } from '../../../fixtures/mock-build/src/faults.js';
import { generateKitData } from '../../kitdata/generate.mjs';
import { fromRepo, HARNESS_DIR } from '../../lib/paths.mjs';
import { buildMockOnce, MOCK_DIR, MOCK_DIST } from './helpers.mjs';

const PARTS = ['main', 'gpu', 'world', 'player', 'piece', 'hook', 'input', 'audio', 'faults'];

test('the mock build has the files DESIGN.md §1 names, and no captions.js', () => {
  for (const f of ['README.md', 'index.html', 'build.mjs', ...PARTS.map((p) => `src/${p}.js`)]) assert.ok(existsSync(join(MOCK_DIR, f)), `fixtures/mock-build/${f}`);
  assert.equal(existsSync(join(MOCK_DIR, 'src', 'captions.js')), false, 'src/captions.js is gone (M4)');
});

test('build:mock writes dist/ and dist/csp-wide/: the page, roost-core unchanged, world.json from kit data and the test report', async () => {
  const { world } = await buildMockOnce();
  const rc = readFileSync(fromRepo('kit/roost-core/roost-core.mjs'), 'utf8');
  for (const [dir, csp] of [
    [MOCK_DIST, CSP],
    [join(MOCK_DIST, 'csp-wide'), CSP_WIDE],
  ]) {
    for (const f of ['index.html', 'mock.css', 'roost-core.mjs', 'world.json', 'm1-report.yaml', ...PARTS.map((p) => `src/${p}.js`)]) assert.ok(existsSync(join(dir, f)), `${dir}/${f}`);
    assert.equal(existsSync(join(dir, 'src', 'captions.js')), false, `${dir}/src/captions.js is gone`);
    assert.equal(readFileSync(join(dir, 'roost-core.mjs'), 'utf8'), rc, 'roost-core.mjs is copied unchanged');
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    assert.ok(html.includes(`<meta http-equiv="Content-Security-Policy" content="${csp}" />`), `${dir}: the CSP is ${csp}`);
    assert.doesNotMatch(html, /id="caption"|id="tassel-area"/, `${dir}: no caption box and no Tassel touch area`);
    const report = YAML.parse(readFileSync(join(dir, 'm1-report.yaml'), 'utf8'));
    assert.equal(report.test_fixture, true);
    assert.deepEqual(report.build.graphics_api, { chrome: 'WebGPU', safari: 'WebGPU' }, 'the test report names the graphics path');
    assert.equal(report.build.csp, csp);
  }
  // world.json: what the page reads, from the kit data the repo's YAML makes
  const r = await generateKitData();
  assert.deepEqual(r.errors, []);
  const kit = r.data;
  const onDisk = JSON.parse(readFileSync(join(MOCK_DIST, 'world.json'), 'utf8'));
  assert.deepEqual(onDisk, JSON.parse(JSON.stringify(world)));
  for (const k of ['hook_version', 'title', 'start_background', 'placeholder']) assert.deepEqual(world[k], kit[k], k);
  for (const k of ['n', 'ids', 'inputs', 'setups', 'anchors', 'perch_spots', 'edge_points', 'sound_ms']) assert.deepEqual(world[k], kit[k], k);
  // no lines and no captions (M4)
  for (const k of ['lines', 'caption']) assert.equal(k in world, false, `world.json has no ${k}`);
  assert.deepEqual(world.shapes, { player: kit.shapes.player, tassel: kit.shapes.tassel, rafi: kit.shapes.rafi });
  // while kit data is a placeholder, the solids are stand-ins: closed meshes named after the kit's collision
  // nodes, among them every solid G14's file lists
  assert.equal(world.stand_ins, kit.placeholder);
  const g14 = JSON.parse(readFileSync(fromRepo(kit.route_files.g14), 'utf8'));
  for (const s of g14.solids) assert.ok(world.solids.some((x) => x.id === s.id && x.g14), `G14's solid ${s.id} is a stand-in solid`);
  const moves = new Map(kit.colliders.map((c) => [c.node, c.moves]));
  for (const s of world.solids) {
    assert.ok(s.tris.length > 0 && s.tris.length % 9 === 0, `${s.id} has whole triangles`);
    assert.match(s.node, /\.collision$/, `${s.id} is named after a collision node`);
    // marked from the kit, both ways: the sweep's solids are g14.json's, and what moves is colliders[].moves
    assert.equal(s.g14, g14.solids.some((x) => x.id === s.id), `${s.id}: g14 ${s.g14}`);
    assert.equal(s.moves, moves.get(s.node) ?? null, `${s.id}: moves ${s.moves}`);
  }
  assert.equal(world.solids.find((s) => s.node === 'door.collision')?.moves, 'door', "the bakery's door moves (it is left out of the contact measure and G10's view)");
  // the walkable bakery (piece.walk_in): every collider placed by place.bakery or place.trellis has a stand-in
  for (const c of kit.colliders.filter((x) => x.place === 'place.bakery' || x.place === 'place.trellis')) assert.ok(world.solids.some((s) => s.node === c.node), `a stand-in for ${c.node}`);
  for (const id of kit.ids.perches) assert.ok(world.solids.some((s) => s.id === id && s.role === 'perch'), `a perch at ${id}`);
});

test('the faults: DESIGN.md §11 names each one, and faults.js, build.mjs and the README have the same list', () => {
  const design = readFileSync(join(HARNESS_DIR, 'DESIGN.md'), 'utf8');
  const section = design.slice(design.indexOf('## 11. Mock build'), design.indexOf('## 12. CLI'));
  const named = [...section.matchAll(/^\| ([a-z][a-z-]*)(?: \(`dist\/csp-wide\/`\))? \|/gm)].map((m) => m[1]);
  assert.equal(named.length, 25, `DESIGN.md §11 names 25 faults (${named})`);
  assert.deepEqual([...FAULTS].sort(), [...named].sort(), 'build.mjs');
  assert.deepEqual([...FAULT_NAMES, 'csp-wide'].sort(), [...named].sort(), 'faults.js (csp-wide is a copy of the page, not a switch)');
  const readme = readFileSync(join(MOCK_DIR, 'README.md'), 'utf8');
  for (const n of named) assert.match(readme, new RegExp(`^\\| ${n}( |\\|)`, 'm'), `the README's table has ${n}`);
});
