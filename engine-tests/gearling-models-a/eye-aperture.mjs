// Compare actual front-facing eye exposure from the skinned meshes, without lighting or a browser.
// node engine-tests/gearling-models-a/eye-aperture.mjs REPORT.json [FIRST_BUILD]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const [output, before = '9b00d01'] = process.argv.slice(2);
if (!output) throw Error('Supply the output JSON path and, optionally, the first-build Git commit.');
const game = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const merged = path.join(game, 'engine-tests/gearlings');
const kit = process.env.GEARLING_ENGINE || (fs.existsSync(path.join(merged, 'page/lib/glb.js')) ? merged
  : path.resolve(game, '../aetherwild-gearling-digger/engine-tests/gearlings'));
const [reader, skin, M] = await Promise.all(['glb', 'skin', 'm'].map(id =>
  import(pathToFileURL(path.join(kit, 'page/lib', id + '.js')))));
const git = args => execFileSync('git', args, { cwd: game, maxBuffer: 128 * 1024 * 1024 });
const beforeHash = git(['rev-parse', '--verify', before + '^{commit}']).toString().trim();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const pixels = 384;
const labels = ['body', 'eyeball', 'upperLid', 'lowerLid', 'bezelAndCup'];

function loadFile(version, relative) {
  return version === 'first' ? git(['cat-file', 'blob', beforeHash + ':' + relative])
    : fs.readFileSync(path.join(game, relative));
}

// Select the authored key that closes the upper lid furthest from its initial orientation.
// LINEAR glTF rotations interpolate along the shortest arc between adjacent authored samples.
function peakBlink(gltf, eye) {
  const channel = gltf.animations.get('blink')?.channels.find(ch => ch.name === eye.upper_lid && ch.path === 'rotation');
  if (!channel || channel.interp !== 'LINEAR') throw Error('Expected a keyed LINEAR blink upper lid.');
  const base = Array.from(reader.sample(channel, channel.input[0]));
  let smallest = 1;
  let time = null;
  for (const t of channel.input) {
    const q = reader.sample(channel, t);
    const dot = Math.abs(q.reduce((sum, x, j) => sum + x * base[j], 0));
    if (dot < smallest) { smallest = dot; time = t; }
  }
  if (time === null || smallest > .999) throw Error('No measurable upper lid rotation.');
  return time;
}

// Rasterize every visible skin triangle with the glTF material's face-culling mode.
// An independent mask accumulates the tested globe's triangles even behind the lids.
function measure(gltf, eye, parts, clip, t) {
  const pose = gltf.pose(clip, t);
  const bind = gltf.pose(null, 0);
  const mount = gltf.byName.get(eye.mount).index;
  const turn = M.mat4Mul(pose.world[mount], M.mat4Invert(bind.world[mount]));
  const forward = M.norm(M.mat4Dir(turn, eye.forward));
  const right = M.norm(M.cross(M.mat4Dir(turn, eye.up), forward));
  const up = M.cross(forward, right);
  const origin = pose.world[gltf.byName.get(eye.joint).index].slice(12, 15);
  const sideMetres = eye.radius_m * 2.12;
  const zoom = pixels / sideMetres;
  const mask = new Uint8Array(pixels * pixels);
  const owners = new Uint8Array(mask.length);
  const depth = new Float64Array(mask.length).fill(-Infinity);
  const jointCategories = [null, eye.joint, eye.upper_lid, eye.lower_lid, eye.mount];
  const skinned = skin.skinParts(parts, (p, j) => pose.world[p.jointNodes[j]],
    p => pose.weights.get(p.node) || [], () => M.mat4Identity());
  for (const part of skinned) {
    const geom = parts.find(p => p.name === part.part).prims[part.prim];
    const doubleSided = gltf.json.materials?.[geom.material]?.doubleSided === true;
    const ndx = geom.index || Uint32Array.from({ length: part.count }, (_,i) => i);
    const project = new Float64Array(part.pos.length);
    const owner = new Uint8Array(part.count);
    for (let v = 0; v < part.count; v++) {
      const pos = M.sub(part.pos.subarray(3*v, 3*v+3), origin);
      project[3*v] = pixels/2 + zoom * M.dot(pos, right);
      project[3*v+1] = pixels/2 + zoom * M.dot(pos, up);
      project[3*v+2] = M.dot(pos, forward);
      let strongest = 0;
      for (let s = 1; s < 4; s++) if (part.weights[4*v+s] > part.weights[4*v+strongest]) strongest = s;
      owner[v] = Math.max(0, jointCategories.indexOf(part.jointNames[part.joints[4*v+strongest]]));
    }
    for (let k = 0; k < ndx.length; k += 3) {
      const i = ndx[k], j = ndx[k+1], l = ndx[k+2];
      const a = 3*i, b = 3*j, c = 3*l;
      const x = project[a], y = project[a+1];
      const ax = project[b]-x, ay = project[b+1]-y;
      const bx = project[c]-x, by = project[c+1]-y;
      const det = ax*by - ay*bx;
      if (Math.abs(det) < 1e-10 || (!doubleSided && det < 0)) continue;
      const xmin = Math.max(0, Math.ceil(Math.min(x, project[b], project[c])-.5));
      const xmax = Math.min(pixels-1, Math.floor(Math.max(x, project[b], project[c])-.5));
      const ymin = Math.max(0, Math.ceil(Math.min(y, project[b+1], project[c+1])-.5));
      const ymax = Math.min(pixels-1, Math.floor(Math.max(y, project[b+1], project[c+1])-.5));
      if (xmin > xmax || ymin > ymax) continue;
      const category = owner[i];
      if (owner[j] !== category || owner[l] !== category) throw Error('An eye triangle spans multiple part classes.');
      for (let py = ymin; py <= ymax; py++) {
        for (let px = xmin; px <= xmax; px++) {
          const dx = px+.5-x, dy = py+.5-y;
          const u = (dx*by-dy*bx)/det, v = (ax*dy-ay*dx)/det;
          if (u < 0 || v < 0 || u+v > 1) continue;
          const address = py*pixels+px;
          if (category === 1) mask[address] = 1;
          const z = project[a+2] + u*(project[b+2]-project[a+2]) + v*(project[c+2]-project[a+2]);
          if (z > depth[address]) { depth[address] = z; owners[address] = category; }
        }
      }
    }
  }
  const counts = Array(labels.length).fill(0);
  let denominator = 0;
  for (let i=0; i<mask.length; i++) {
    if (!mask[i]) continue;
    if (i < pixels || i >= mask.length-pixels || !(i%pixels) || i%pixels === pixels-1)
      throw Error('The eye silhouette is truncated by the measurement window.');
    counts[owners[i]]++;
    denominator++;
  }
  if (denominator < pixels*pixels*.45) throw Error('Projected eyeball not well resolved.');
  const percents = Object.fromEntries(labels.map((label,i) => [label, +(counts[i]*100/denominator).toFixed(3)]));
  return { clip, seconds: +t.toFixed(4), globePixels: denominator,
    counts: Object.fromEntries(labels.map((label,i) => [label,counts[i]])), percent: percents,
    visibleGlobeAreaMm2: +(counts[1]*(1000*sideMetres/pixels)**2).toFixed(2) };
}

const result = {
  firstCommit: beforeHash, input: 'Animated plain and game-ready compressed GLBs; first-build Git blobs are read directly without checkout.',
  method: '384 x 384 orthographic pixel centres, looking along the individual eye mount axis. The denominator is the projected silhouette of the actual eyeball alone at the same pose. The nearest visible skin triangle at each of those pixels is classified by its rigid joint. Bezel includes the dark cup. Body includes any other occluder. Measures geometric exposure, independent of texture, light and camera distance.',
  samples: [],
};
for (const slug of ['crawler','tractor','rover']) for (const version of ['first','current']) {
  const folder = 'engine-tests/gearlings/models/' + slug + '/';
  const rigBytes = loadFile(version, folder + 'rig-map.json');
  const rig = JSON.parse(rigBytes);
  const manifestBytes = loadFile(version, folder + 'manifest.json');
  const manifest = JSON.parse(manifestBytes);
  for (const quality of ['full','lite']) for (const encoding of ['plain', 'web']) {
    const file = folder + slug + (quality === 'lite' ? '.lite' : '') + (encoding === 'plain' ? '.plain' : '') + '.glb';
    const bytes = loadFile(version, file);
    const digest = hash(bytes);
    const entry = manifest.files.find(f => f.path === slug + (quality === 'lite' ? '.lite' : '') + '.glb');
    const declared = encoding === 'plain' ? entry?.source?.sha256 : entry?.sha256;
    if (declared !== digest) throw Error(file + ' does not match the ' + version + ' export manifest. Rebuild that export before recording the aperture.');
    const gltf = await reader.parseGlb(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength), file);
    const parts = skin.skinnedParts(gltf);
    const record = { slug, version, quality, encoding, file, sha256: digest, rigSha256: hash(rigBytes), manifestSha256: hash(manifestBytes), eyes: {} };
    for (const [side,eye] of Object.entries(rig.eyes)) {
      const closed = peakBlink(gltf, eye);
      record.eyes[side] = { radiusMm: eye.radius_m*1000,
        open: measure(gltf, eye, parts, 'hold', 0), closed: measure(gltf, eye, parts, 'blink', closed) };
    }
    console.log(slug, version, quality, encoding, ...Object.values(record.eyes).map(e =>
      'open ' + e.open.percent.eyeball + '% / blink ' + e.closed.percent.eyeball + '%'));
    result.samples.push(record);
  }
}
fs.mkdirSync(path.dirname(output), { recursive:true });
fs.writeFileSync(output, JSON.stringify(result,null,2)+'\n');
