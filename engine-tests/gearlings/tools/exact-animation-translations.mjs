#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const slugs = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const brotli = (b) => zlib.brotliCompressSync(b, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11 } }).length;

function parse(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) !== 0x46546c67 || b.readUInt32LE(4) !== 2) throw new Error(`${file}: not GLB 2`);
  const jsonLength = b.readUInt32LE(12);
  const json = JSON.parse(b.subarray(20, 20 + jsonLength).toString('utf8'));
  const binHeader = 20 + jsonLength;
  const binLength = b.readUInt32LE(binHeader);
  const bin = b.subarray(binHeader + 8, binHeader + 8 + binLength);
  return { json, bin };
}

function accessorBytes(glb, index) {
  const a = glb.json.accessors[index];
  const v = glb.json.bufferViews[a.bufferView];
  const width = ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 })[a.type];
  const component = ({ 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 })[a.componentType];
  const stride = v.byteStride || width * component;
  const start = (v.byteOffset || 0) + (a.byteOffset || 0);
  return glb.bin.subarray(start, start + a.count * stride);
}

function writeGlb(file, json, bin) {
  const text = JSON.stringify(json);
  const jsonBytes = Buffer.concat([Buffer.from(text, 'utf8'), Buffer.alloc((4 - Buffer.byteLength(text) % 4) % 4, 0x20)]);
  const binBytes = Buffer.concat([bin, Buffer.alloc((4 - bin.length % 4) % 4)]);
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'latin1');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonBytes.length + 8 + binBytes.length, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBytes.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([header, jsonBytes, binHeader, binBytes]);
  fs.writeFileSync(file, out);
  return out;
}

function exactTranslations(sourceFile, targetFile) {
  const source = parse(sourceFile);
  const target = parse(targetFile);
  const sourceNodes = source.json.nodes.map((n) => n.name);
  const additions = [];
  let restored = 0;
  for (const animation of target.json.animations || []) {
    const original = (source.json.animations || []).find((a) => a.name === animation.name);
    if (!original) throw new Error(`${targetFile}: source has no ${animation.name}`);
    for (const channel of animation.channels) {
      if (channel.target.path !== 'translation') continue;
      const nodeName = target.json.nodes[channel.target.node].name;
      const sourceChannel = original.channels.find((c) => sourceNodes[c.target.node] === nodeName && c.target.path === 'translation');
      if (!sourceChannel) throw new Error(`${targetFile}: source has no ${animation.name} translation for ${nodeName}`);
      const sourceAccessor = source.json.accessors[original.samplers[sourceChannel.sampler].output];
      if (sourceAccessor.componentType !== 5126 || sourceAccessor.type !== 'VEC3') throw new Error(`${targetFile}: ${animation.name}/${nodeName} is not float32 VEC3`);
      const sampler = animation.samplers[channel.sampler];
      const currentAccessor = target.json.accessors[sampler.output];
      const currentView = target.json.bufferViews[currentAccessor.bufferView];
      if (!currentView.extensions?.EXT_meshopt_compression && currentAccessor.componentType === 5126) continue;
      const bytes = accessorBytes(source, original.samplers[sourceChannel.sampler].output);
      const viewIndex = target.json.bufferViews.length;
      const viewOffset = target.bin.length;
      target.bin = Buffer.concat([target.bin, Buffer.alloc((4 - viewOffset % 4) % 4), bytes]);
      target.json.bufferViews.push({ buffer: 0, byteOffset: viewOffset + (4 - viewOffset % 4) % 4, byteLength: bytes.length });
      const nextAccessor = { ...currentAccessor, bufferView: viewIndex, componentType: 5126, type: 'VEC3', count: sourceAccessor.count };
      delete nextAccessor.byteOffset;
      delete nextAccessor.normalized;
      target.json.accessors.push(nextAccessor);
      sampler.output = target.json.accessors.length - 1;
      restored++;
    }
  }
  target.json.buffers[0].byteLength = target.bin.length;
  if (restored) writeGlb(targetFile, target.json, target.bin);
  additions.push(restored);
  return restored;
}

function updateManifest(file, records) {
  if (!fs.existsSync(file)) return;
  const manifest = JSON.parse(fs.readFileSync(file, 'utf8'));
  manifest.postprocess = {
    tool: 'engine-tests/gearlings/tools/exact-animation-translations.mjs',
    what: 'Animation translation sampler outputs restored to their exact float32 source values; mesh geometry, textures, rotations, scales and morph weights left compressed as exported.',
    records,
  };
  const sums = { bytes: 0, brotli: 0, served: 0 };
  for (const record of records) {
    const entry = manifest.files.find((f) => f.path === record.file);
    if (!entry) throw new Error(`${file}: no manifest entry for ${record.file}`);
    Object.assign(sums, { bytes: sums.bytes + record.bytes, brotli: sums.brotli + record.brotli_bytes, served: sums.served + record.served_bytes });
    Object.assign(entry, record);
  }
  for (let i = 0; i < 20; i++) {
    const own = manifest.totals.manifest;
    own.bytes = JSON.stringify(manifest, null, 2).length + 1;
    own.brotli_bytes = brotli(Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
    for (const key of ['before_first_play', 'web']) {
      manifest.totals[key].bytes = sums.bytes + own.bytes;
      manifest.totals[key].brotli_bytes = sums.brotli + own.brotli_bytes;
      manifest.totals[key].served_bytes = sums.served + own.brotli_bytes;
    }
    const next = JSON.stringify(manifest, null, 2) + '\n';
    if (own.bytes === next.length && own.brotli_bytes === brotli(Buffer.from(next))) break;
  }
  fs.writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
}

for (const slug of slugs.length ? slugs : ['hopper', 'boat', 'flyer']) {
  const dir = path.join(REPO, 'engine-tests', 'gearlings', 'models', slug);
  const records = [];
  for (const [suffix, targetName] of [['plain', `${slug}.glb`], ['lite.plain', `${slug}.lite.glb`]]) {
    const source = path.join(dir, `${slug}.${suffix}.glb`);
    const target = path.join(dir, targetName);
    const restored = exactTranslations(source, target);
    const bytes = fs.readFileSync(target);
    records.push({ file: targetName, restored_translation_channels: restored, bytes: bytes.length, brotli_bytes: brotli(bytes), served_bytes: brotli(bytes), sha256: sha(bytes) });
  }
  updateManifest(path.join(dir, 'web-manifest.json'), records);
  console.log(`${slug}: exact animation translations restored and manifest updated (${records.map((r) => r.restored_translation_channels).join(', ')})`);
}
