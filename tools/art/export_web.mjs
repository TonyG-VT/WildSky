#!/usr/bin/env node
// Aetherwild web export tool.
//
// Reads a YAML config (format and every key: tools/art/export-example.yaml) listing models, standalone
// textures, sounds and data files, and writes into out_dir:
//   - the web copy: <id>.glb (KTX2 textures via KHR_texture_basisu, meshopt geometry via
//     EXT_meshopt_compression + KHR_mesh_quantization), <id>.ktx2, or <id>.m4a (AAC-LC from Apple's encoder,
//     gapless: an edit list trims the encoder delay, so it decodes to exactly the WAV's samples). The same
//     source and settings give byte-identical .glb and .ktx2 files on every run with the same --jobs and
//     --render-size and with renders on, on a Mac with as many CPUs (each KTX2 records the encoder's --threads,
//     the CPUs shared out among the jobs; the renders decide each model's texture sizes, through the step-up and
//     the halving trial below, so --no-renders, or a Blender failure on a trial copy, which the report lists,
//     keeps the sizes auto or the config gives, and another --render-size can judge them differently; Blender's
//     renders also differ in a few pixels from run to run, so a step-up or a half whose deciding view rounds onto
//     the margin itself could go either way from one run to the next (in the example config the roost frame's
//     back-near view, 0.975047, rounds onto it, so the frame keeps its start sizes with no step-up, and the
//     Skywright's metal-rough map was halved back with its back-near view at 0.975062, 0.0001 above it once
//     rounded; the report gives each decision's distance from its threshold), and so could the side a copy's
//     near view comes from, with any decision that view settles, where the copy's two lowest sides' luma SSIM
//     are 0.0002 apart or less (each score can move by one in its last digit, and a tie goes to the lower PSNR),
//     as in the example config's gearling.04 start copy (0.9980 and 0.9981)). Apple's encoder has given two
//     different encodes of the same input, so an .m4a is byte-identical from run to run only with --cache, which
//     keeps each encode (keyed by the encoder's input, its arguments and the macOS build) for later runs;
//   - the plain copy, in <plain_dir>/: <id>.glb with PNG textures at the same sizes and untouched float
//     geometry (binary glTF: one self-contained file per model that every importer reads), <id>.png, or the
//     source WAV byte for byte with <id>.mp3 (LAME, constant bitrate, gapless through its LAME tag) and <id>.ogg
//     (libvorbis, through Blender's bundled FFmpeg, its pages laid out again so every run writes the same bytes);
//     data files are copied as they are;
//   - with ktx2_float_dir set, a third copy of every model in that folder: the web copy's KTX2 textures byte for
//     byte with the plain copy's float geometry, for engines that read KTX2 but not meshopt;
//   - manifest.json: every file's id, kind, path, bytes, Brotli bytes, sha256, GPU memory of its textures, plain
//     copy (path, bytes, sha256), clips, duration, extras (of the asset and every top-level glTF object that has
//     them, for engines whose importers drop them: nodes under their names, the others under keys in parentheses
//     that no node name takes, such as "(clip chalk_cross)"; manifestExtrasOf), each model's render scores
//     (render_check), before-first-play flag, note (the config entry's, as it is) and provenance (source path and
//     sha256, settings, tool versions, the run's time), plus totals: bytes before first play and in all, raw and Brotli. Besides the run's time, a
//     second run's manifest.json can differ in a render score, which Blender's few pixels can move by one in its
//     last digit (two runs of the example config on 2026-11-02 differed in one of their 446: 43.58 against 43.59
//     dB), in the side of a near view, and in its own size and the totals that count it, which depend on every
//     byte of it, the run's time included (its Brotli size, and the padding with which it states that exactly).
//     There is no size limit (the user dropped every download limit on 2026-10-27): sizes are reported, never
//     judged.
// It proves every model's structure survived, from the files' own JSON and through gltf-transform (node names,
// parents, children, exact transforms, empty marker nodes, extras, meshes, materials and the image each of their
// texture slots shows, texture and sampler names and extras, skins, animations, morph targets, cameras, lights,
// extension values; an entry's expect_markers must be empty nodes with unique names, in the source and in every
// copy), checks the geometry vertex by vertex (each source vertex matched one to one with a copy vertex at the same
// place, and triangle strips and fans and line strips and loops compared as the triangles and segments they draw),
// every channel of every animation, every vertex attribute and every skin's inverse bind matrices, runs
// gltf-transform validate on every copy, measures every texture against its resized source (PSNR and SSIM with
// ffmpeg, normal angles, color blotches in smooth regions, roughness and metalness per texel, alpha, and every mip
// level the KTX2 holds, down to 1 x 1, with its alpha, each against an uncompressed copy of the same mip chain and
// that chain against an independent lanczos3 chain made with the texture's own wrap mode, the chain judged with the
// lanczos3, lanczos4 and kaiser mipmap filters and reported with the softer box, tent, bell, b-spline and mitchell,
// the codec judged with every one (lanczos6 and catmullrom are refused, a usage error: every filter the tool accepts
// is judged at every level, and no asset uses those two; if one is ever needed, it comes back with guards measured
// on real assets then); a metric that comes back missing or not a number fails the asset, and so do mips short of
// the full chain). An image or mip level under
// 8 px on a side is too small for ffmpeg's SSIM (its 8x8 windows), so it gets SSIM in one window over the whole
// image: ffmpeg's own formula (x264's, from the sums over the window's N texels, with c1 = (0.01 x 255)^2 x N and
// c2 = (0.03 x 255)^2 x N x (N - 1), each rounded), on R, G and B as ffmpeg's gbrp conversion gives them (their mean
// is the "all" score) and on luma as its yuv444p conversion gives it, which at 8 x 8 is ffmpeg's score; one texel
// gets the luminance term alone. Such a score carries ssimWindow: "whole image" in the report. The tool also
// renders every model in Blender with the source, plain and decoded KTX2 textures from four sides (front, back,
// left and right: the whole model, plus a close view and views of named nodes such as a character's head and
// hands, at the game's magnification at its closest view, seen_from_m; two such nodes whose names give one file
// name are refused), plus one near view at half seen_from_m from the side that scored lowest (unless near_view is
// false), and judges the web copy's renders against the source's in every view (a judged view in which neither
// render shows a pixel flags the model, whatever the texture sizes), and
// checks that every sound's .m4a, MP3 and Ogg copies decode to its exact length, are not silent where it has sound
// (every sample 0, or 20 dB under it), keep its level (within 0.1 dB: LAME's own gain is measured and undone), its
// spectrum (a clip shorter than the 2048-sample window zero-padded to one window; frames where the WAV is digital
// silence left out of the spectral distance and judged by the energy decoded there) and its high frequencies, that
// libvorbis kept the Ogg copy's bitrate (read back from the file: outside what it keeps at a sample rate it falls
// back to another, which fails), and that loops have no gap or click at the seam (with --browser-check, in Chrome,
// or Playwright's Chromium where Chrome isn't installed, Firefox and WebKit too, each of which must give a
// completed result for every sound, or the sounds fail: judged for the .m4a, reported for the MP3 and Ogg copies). A model texture's size starts at its max_size: a number of
// pixels, or auto, the smallest halving of its source whose average texels per metre of surface reach
// texel_ratio texels per screen pixel at seen_from_m. Then the renders decide it: where a judged view is below
// the margin (luma SSIM 0.975 and 36 dB against the source, above the pass mark of 0.97 and 35), the step-up
// doubles the textures, never past the source's own size or a numeric max_size the config sets, until every
// judged view is at or above the margin, and each doubled texture is then halved back as far as every judged
// view keeps the margin and the copy passes every other check; where auto keeps a source that is itself below
// its texel target, one halving is tried the same way. A texture whose source reaches its texel target is never
// tried below auto's size: quality comes first and there is no download limit, and the judged views are still
// frames under one fixed lighting setup (the HDRI and the sun), so they can't show every light and motion in the
// game; a map at its texel target keeps the density auto's arithmetic gives. The report lists every step-up round
// and trial with its scores and how far the views nearest the margin are from it. Each Blender render job renders
// into a fresh folder of its own in the run's temporary folder, and only a job that finished (Blender's exit status
// 0, RENDER-DONE on its output, and its report and every render the report lists in that folder) is measured and
// copied into the evidence folder, so no render or report an earlier run left can stand in for this run's. Where a
// texture's alpha is transparency, fully transparent texels take the nearest visible color before encoding (alpha
// bleeding), so mip chains and bilinear filtering can't darken visible edges.
// Publishing: nothing is written to out_dir unless every asset passed, no quality check flagged it (an entry --only
// keeps from the manifest counts with its flags) and every folder a file goes into is inside out_dir once links are
// followed. Then every file, the manifest included, is first written under a temporary name beside its place, and
// only when all of them are there are they renamed over their places, the manifest last. A run that stops before
// the renames (an error, Ctrl-C, SIGTERM or SIGHUP) removes its temporary files and leaves out_dir as it was; the
// renames take a moment, and a stop during them can leave some files new under the old manifest. Nothing else in
// out_dir is ever deleted. One export at a time per out folder: a run takes <out_dir>/.export-lock (made
// exclusively, holding its PID and start time) before it reads anything there, and holds it to its end; a second
// run into the same folder stops with a usage error naming the lock and its PID, and so does a lock whose PID no
// longer runs, which is never taken over: the person running the export deletes it once no export into the folder
// runs. A run that made out_dir for its lock and wrote nothing removes it again.
//
// Usage:
//   node tools/art/export_web.mjs CONFIG.yaml [options]
//   node tools/art/export_web.mjs --compare A.glb B.glb      compare two glTF files: structure (as gltf-transform
//                      reads it and from the files' own JSON) and every value, element by element in each file's
//                      own order (a web copy is reordered for meshopt, so against its plain copy use
//                      --structure-only: the export itself checks the web copy vertex by vertex)
//   node tools/art/export_web.mjs --selftest                 the tool's own tests (no files needed)
// Options:
//   --only id,id       export only these ids and merge them into out_dir's manifest.json (the other entries are
//                      kept after checking that their files on disk still match it and that each is still what
//                      the config makes: its settings, its source's bytes and, for a .gltf, the bytes of every
//                      separate file it loads; a kept entry's quality flags count as a fresh asset's do)
//   --out DIR          override out_dir                 --evidence DIR   override evidence_dir
//                      (the evidence folder and --cache may not be out_dir, be inside it or contain it)
//   --jobs N           assets processed at once (default 2; KTX threads are shared out)
//   --cache DIR        keep resized source textures between runs (keyed by the sha256 of the image's own bytes,
//                      its texture index, slot kind, size, alpha bleeding and the resize method's version) and
//                      Apple's AAC encodes (keyed by the sha256 of the WAV afconvert reads, its arguments and the
//                      macOS build; the first encode of a key is kept and never replaced), so .m4a files repeat
//                      byte for byte
//   --no-renders       skip the Blender renders (and so the render check, the step-up and the halving trial:
//                      every texture keeps the size auto or the config gives)
//   --no-crops         skip the texture crops
//   --render-size N    the largest render's width and height in pixels (default 1024; the close view shows
//                      N pixels of the model at the game's magnification); the step-up and the halving trial
//                      are judged at this size, so it can change texture sizes
//   --keep-textures    also copy every resized PNG, KTX2 and decoded KTX2 into the evidence folder
//   --keep-temp        keep the temporary work folder
//   --browser-check    decode every .m4a, MP3 and Ogg copy in Chrome (or Playwright's Chromium where Chrome isn't
//                      installed), Firefox and WebKit (Playwright) and check length, lag, silence, waveform and
//                      seam (judged for the .m4a; the MP3 and Ogg results are reported); each of the three engines
//                      must give a completed result for every sound, or the sounds fail (exit 1)
//   --allow-quality-flags  write out_dir even when a quality check flags an asset (for trying settings)
//   --brotli-quality N Brotli quality for the reported Brotli sizes (default 11)
//   --structure-only   with --compare: structure only, no values      --tolerance X   with --compare: allowed
//                      absolute difference of values (default 0)
// Exit codes: 0 ok; 1 an asset failed (structure, validation, encode or decode check, a metric that came back
//             missing, a model's render job at the start sizes that failed where render_check isn't none, or a
//             --browser-check engine that gave no completed result), or the --only merge or the
//             publishing failed (a folder in out_dir that came to lead out of it during the run, say); 4 a quality
//             check flagged an asset (nothing written unless --allow-quality-flags); 64 bad usage or config, a
//             folder in out_dir that already leads out of it, or another export holds out_dir's lock. Sizes never
//             fail a run.
// Tools it calls: ktx (KTX-Software 4.4+), ffmpeg/ffprobe, afconvert (macOS), lame (the MP3 copies), Blender (the
// renders, and the Ogg Vorbis copies with its bundled libvorbis), node_modules/.bin/gltf-transform (validate). Node packages: @gltf-transform/*, meshoptimizer, sharp, yaml,
// property-graph (comes with @gltf-transform/core), playwright (only for --browser-check).

import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { NodeIO, Document, Primitive, Accessor, Texture } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions';
import { reorder, quantize, dequantize, listTextureSlots, getTextureColorSpace, cloneDocument } from '@gltf-transform/functions';
import { $attributes, GraphEdge, RefList, RefSet, RefMap } from 'property-graph';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import YAML from 'yaml';

const TOOL_FILE = fileURLToPath(import.meta.url);
const TOOL_DIR = path.dirname(TOOL_FILE);
const REPO_ROOT = path.resolve(TOOL_DIR, '..', '..');
const requireRepo = createRequire(path.join(REPO_ROOT, 'package.json'));
const HOME = os.homedir();
const BLENDER_APP = '/Applications/Blender.app/Contents';
const TOOLS = {
  ktx: firstExisting([path.join(HOME, '.local/bin/ktx'), '/opt/homebrew/bin/ktx', '/usr/local/bin/ktx']),
  ffmpeg: firstExisting(['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']),
  ffprobe: firstExisting(['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe']),
  afconvert: firstExisting(['/usr/bin/afconvert']),
  lame: firstExisting(['/opt/homebrew/bin/lame', '/usr/local/bin/lame']),
  blender: firstExisting([process.env.AETHERWILD_BLENDER || path.join(BLENDER_APP, 'MacOS', 'Blender')]),
  gltfTransform: firstExisting([path.join(REPO_ROOT, 'node_modules/.bin/gltf-transform')]),
};
const NCPU = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
const AAC_FRAME = 1024; // AAC-LC samples per frame
const APPLE_AAC_PRIMING = 2112; // Apple's AAC-LC encoder delay; read back from iTunSMPB after every encode

// Slots with their own settings key; every other texture slot (material extensions) uses "other".
const SLOT_KEYS = {
  baseColorTexture: 'baseColor',
  normalTexture: 'normal',
  metallicRoughnessTexture: 'metallicRoughness',
  occlusionTexture: 'occlusion',
  emissiveTexture: 'emissive',
};
const SETTING_KEYS = ['baseColor', 'normal', 'metallicRoughness', 'occlusion', 'emissive', 'other'];
const SLOT_PRIORITY = ['normal', 'baseColor', 'metallicRoughness', 'emissive', 'occlusion', 'other'];

// Quality thresholds. An asset below them is flagged in the report and the manifest, and a flagged run exits 4
// and writes nothing (unless --allow-quality-flags). A config can change them for the whole run
// (quality_thresholds) or for one preset or entry (its own quality_thresholds). Why these numbers: QUALITY_WHY,
// written into every report.
const QUALITY = {
  color: { psnr: 28, ssimY: 0.93, smoothChroma: 1.5, smoothBlockRms: 12 },
  normal: { meanDeg: 5, p99Deg: 18 },
  data: { psnr: 18, roughnessOffPct: 5, metalFlipPct: 1 },
  alpha: { psnr: 32 },
  mip: { codecColorPsnr: 28, codecColorSsimY: 0.93, codecColorSsimYSmall: 0.8, codecNormalMeanDeg: 8, codecDataPsnr: 18, chainColorPsnr: 31, chainNormalP99Deg: 10, chainDataPsnr: 30, codecAlphaPsnr: 32, chainAlphaPsnr: 32, chainAlphaPsnrBelow3: 25 },
  render: { ssimY: 0.97, psnr: 35, halveSsimY: 0.975, halvePsnr: 36 },
  sound: { lsdMeanDb: 1.0, lsdP95Db: 3.0, hfLossDb: 6, levelDb: 0.1, silentBandDb: -60 },
  seam: { clickRatioMax: 2.0, sourceFactor: 1.25, gapDbMin: -3, edgeErrorDb: 6, edgeFloorDb: -45, edgeWaveformDb: -30 },
};
// How close the game's camera comes, in the units the render check and max_size: auto work in: screen pixels per
// real metre at the asset's closest distance (seen_from_m). The kit captures every route at 3200 by 1800 pixels
// (kit/m1-roost.yaml, capture_routes and measurement.window); the vertical field of view is each team's choice,
// so the narrowest engine default is assumed (45 degrees: PlayCanvas and Babylon.js; three.js uses 50, Unity and
// Flax 60, Godot 75): the most magnified, so the strictest.
const DEFAULT_RENDER = { capture_height_px: 1800, fov_deg: 45 };
const DEFAULT_SEEN_FROM_M = 3;
export function screenPxPerM(render, seenFromM) { return render.capture_height_px / (2 * seenFromM * Math.tan((render.fov_deg * Math.PI) / 360)); }
// max_size: auto picks the smallest halving of the source whose average texel density reaches texel_ratio texels
// per screen pixel at seen_from_m. Calibrated on 2026-10-31 renders (QUALITY_WHY.render): with 0.85 for base color
// and emissive, 0.4 for normal maps and 0.2 for metal-rough and occlusion, every test model's picks passed and
// looked the same as the source (the bakery's landed at 0.88, 0.44 and 0.22 texels per pixel). Below that, results
// split: Tassel's base color passed at 0.76, but the far islands failed with theirs at 0.59-0.68, and the bakery
// looked softer with its normal map at 0.22 and metal-rough at 0.11. Shiny metal needs more: Tassel's brass needs
// about 3 normal-map texels per pixel (1.75 failed), so its entry in the example config names its normal map's
// size, the source's own 2048 px.
const DEFAULT_TEXEL_RATIO = { baseColor: 0.85, emissive: 0.85, normal: 0.4, metallicRoughness: 0.2, occlusion: 0.2, other: 0.85 };
// Measured 2026-10-30 (evidence in ~/ai-runs/export-test/fix-1/): Rafi, the Skywright, Tassel, the trellis, the
// roost frame, the bakery, the three far islands, two Gearling test files, two Tripo atlases and two tiling
// textures at every codec setting, and every chime, bell, wind bed, two voices and the critics' test loops.
const QUALITY_WHY = {
  render: 'The renders judge each model where it is seen. Blender renders the source, the plain copy and the web copy (its KTX2 textures decoded) with the same cameras and light at the game\'s own magnification: screen pixels per metre at the asset\'s closest distance (seen_from_m) for the kit\'s 1800-pixel-high capture at a 45-degree vertical field of view (the render block), so a texel is as big as it will be on screen. Views, from each of four sides (front, left, back and right: the three-quarter view from above turned a quarter at a time): the whole model (enlarged to that magnification when it is small), a close view at that magnification when the whole one is smaller, and every detail_views node at that magnification; then one near view at twice that magnification (the camera at half seen_from_m), from the side whose views scored lowest (near_view: false leaves it out). In every judged view, on the model\'s own pixels, the web copy must keep luma SSIM >= 0.97 and PSNR >= 35 dB against the source. The renders also decide every model\'s texture sizes, against a margin above that floor, 0.975 and 36 dB (halveSsimY and halvePsnr: the margin with which sizes between the halvings were picked on 2026-11-01): where a judged view is below the margin at the sizes max_size gives, the step-up doubles every texture below its cap (its source\'s size, or a numeric max_size in the config), round after round, until every judged view is at or above the margin, and each doubled texture is then halved back as far as every judged view keeps the margin and the halved copy passes every other check; a texture that max_size auto keeps at its source\'s size although the source is below the texel target gets one halving tried on the same terms. A texture whose source reaches its texel target is never tried below auto\'s size: quality comes first and there is no download limit, and the judged views are still frames under one fixed lighting setup (the HDRI and the sun), so they can\'t show every light and motion in the game; a map at its texel target keeps the density auto\'s arithmetic gives. Measured 2026-10-31 from one camera (the view now called front) at those magnifications (Rafi and the Skywright at 2 m, five roost props at 3 m, the bakery at 20 m, three far islands at 400 m, Tassel and two Gearling test files at 1.5 m) and looked at side by side: the settings that looked the same as the source at actual size passed (Rafi 0.9937 and 41.0 dB in its worst view, the Skywright\'s left hand 0.9786 and 37.2, the props 0.989-0.994 and 38.5-44.9, the bakery 0.985 and 40.1, Tassel\'s eye 0.9928 and 38.6, a Gearling\'s eye 0.9838 and 35.5), and these that looked different failed: an ETC1S base color on the Skywright (0.940, 32.2 dB: its knit sleeve\'s colors shift), half the texture size on the far islands (0.883-0.945, 31.3-34.1 dB: visibly blurred) and the earlier Tassel\'s normal map at 1024 px (34.6 dB: its brass highlights move). Passing is necessary, not enough: ETC1S base colors on the dock and the chalk board passed (0.974 and 37.9 dB, 0.983 and 35.4) but show color blotches and softer wood grain when enlarged, and the bakery with a 1024 px normal map passed (0.976, 37.3 dB) but looked softer at actual size, so the example config\'s presets were picked by looking as well. Measured 2026-11-01 from the four sides and the near view on the example config\'s 22 models (~/ai-runs/export-test/fix-3/): where the textures are the ones exported before, the front views score exactly as the one camera did; the other sides\' worst views pass (the Skywright\'s right hand from behind 0.9747, the dock\'s close view from the right 0.9722 with 2048 px normal and metal-rough maps); the near views pass where the textures have detail to spare (the characters 0.9713-0.9897, the Gearlings 0.9894 or better, the roost frame 0.975, the trellis 0.976, the bakery 0.989) and fail where a size was picked for seen_from_m and the resize shows at twice the magnification: the chalk board 0.948 and the barrel 0.906 at auto\'s 2048 / 1024 / 512 px (with a 4096 px base color and a 2048 px normal map the chalk board measured 0.9914 near and 0.9955 or better from the four sides, and with a 4096 px base color alone the barrel 0.9842 near and 0.9913 or better), the dock with 2048 px normal and metal-rough maps 0.9697 (with its normal map at 4096 px and metal-rough at 2048: 0.9843 near, 0.9818 or better from the four sides), and the far islands 0.897-0.922 at 200 m (with their base colors at 8192, 4096 and 8192 px: 0.9827-0.9907 near and 0.9924 or better from the four sides); the example config set those sizes by hand until 2026-11-02. Measured 2026-11-02 with the step-up and the halving trials deciding (~/ai-runs/export-test/fix-4/): the characters, at auto\'s 4096 / 2048 / 1024 px (base color / normal / metal-rough), are under the margin near (Rafi 0.9726, the Skywright 0.9713) and step up once to 8192 / 4096 / 2048 (0.9934 and 0.9949), and halving back keeps their normal maps at 4096 (at 2048 near 0.9728 and 0.9716) and takes the others back (near 0.9772 and 0.9751); the chalk board and the barrel step up once from auto\'s sizes and halve back to the sizes picked by hand on 2026-11-01; the bakery\'s normal and metal-rough maps, below their texel target, halve to 2048 px (0.9874 and 0.9873); the dock keeps auto\'s sizes (its normal map at 2048: near 0.9698; its 4096 px metal-rough map reaches its texel target, so no half is tried); the roost frame (near 0.975047), the trellis, Tassel and the Gearlings keep their start sizes, but for the one Gearling base color halved before; and the far islands, with no near view (near_view: false: the kit puts them 400 m to 3 km away), keep auto\'s sizes at 0.9879 or better from the four sides.',
  color: 'Base color and emissive, against the resized source: PSNR >= 28 dB (RGB) and luma SSIM >= 0.93, a guard against broken encodes (ETC1S at quality 64-255 measured 27.6-33.7 dB and 0.907-0.976 on two Tripo atlases and two tiling textures at 2048 px; UASTC 39.3-42.0 dB and 0.994-0.996). The blotch checks over smooth areas (chroma shift <= 1.5, worst 4x4 block error <= 12) tell the codecs apart rather than their settings: ETC1S measured a chroma shift of 2.35-3.34 at every quality from 64 to 255, UASTC 0.46-1.16. They flag standalone textures and models with render_check none; for a model whose renders are judged they are reported, and the renders judge that error where it is seen.',
  normal: 'Normal maps, against the resized source: mean angle error <= 5 degrees and 99th percentile <= 18 degrees. UASTC measured 0.7-3.4 degrees mean (p99 6-13.5) at 512-4096 px on the Tripo maps and Tassel; ETC1S measured 6-12 degrees mean (p99 31-43) on 2026-10-27, blocky in the crops, so normal maps are never ETC1S.',
  data: 'Metal-rough, against the resized source: at most 5% of texels with roughness off by more than 0.1 and at most 1% flipped between metal and non-metal; occlusion and any other data map PSNR >= 18 dB per used channel (a broken-encode guard). UASTC measured 0-0.22% and 0.04-0.84% at 512-4096 px; ETC1S at quality 192 measured 13-28% and 0.75-5.1%.',
  mip: 'Every mip level of every KTX2, from level 1 down to 1 x 1 (the level count its header gives, every one of which ktx extract must give): what an engine samples once a texture is minified (the renders build their own mips from level 0, so they cannot show them). Two checks at each level. The codec: the decoded level against the same level of an uncompressed KTX2 that ktx create makes with the same chain settings (format, transfer function, filter, wrap), so the codec alone. The chain: that uncompressed level against the same level of an independent lanczos3 chain of the encoded PNG (mipReference: each level from the one above in floating point, in linear light for sRGB color, as stored for data, renormalized for normal maps, alpha on its own, with the encode\'s own wrap mode at the edges, as ktx create\'s --mipmap-wrap reads them). A level under 8 px on a side, too small for ffmpeg\'s SSIM, gets SSIM in one window over the whole level (windowSsim: ffmpeg\'s own formula). Until 2026-11-02 only levels 1 to 3 were checked, and the chain against a sharp lanczos3 downscale; at every level that reference drifts from every correct chain, because sharp clamps the edges where these textures wrap (and shrinks with a box filter first at factors of 4 and more): correct chains measured down to 22.6 dB for color and 23.2 dB for data at 2-4 px against it. Measured 2026-11-03 at every level of the example config\'s 71 textures (740 levels, 213 of them under 8 px on a side, 75 of those in color textures, where luma SSIM is taken in one window; ~/ai-runs/export-test/fix-6/writer-2/scratch/mips-all/). The codec: UASTC\'s loss grows as the levels shrink toward 32-128 px (each 4x4 block holds more of the image) and eases below that: color 27.71 dB or better (Wag\'s base color at 64 px, UASTC level 2 without RDO; 28.97 at level 3 and 29.25 at level 4), luma SSIM 0.9676 or better where ffmpeg measures it and 0.834 or better in one window over a level under 8 px (Tassel\'s base color at 4 x 4, one block holding alpha: 0.828 at UASTC level 4 and 0.826 at level 0, so no setting does better), data 23.74 dB or better, normal maps a mean of 5.35 degrees or less (99th percentile up to 18.5, reported) and alpha 38.69 dB or better; ETC1S at every quality from 64 to 255 measured 17.99-24.51 dB at its worst level on Wag\'s, the Skywright\'s, Cubby\'s and Tassel\'s base colors, and UASTC level 0 24.57-28.12. Guards: color PSNR >= 28 dB at every level (the level-0 guard, and fix 5\'s at levels 1 to 3), luma SSIM >= 0.93 where ffmpeg measures it (the level-0 guard) and >= 0.8 in one window over a level under 8 px, data PSNR >= 18 dB in the lowest used channel (the level-0 guard), normal maps a mean <= 8 degrees (ETC1S measured 9.6-15.1 on the bakery on 2026-10-31; its normal maps are caught at level 0 in any case) and alpha >= 32 dB (the level-0 alpha guard; the chalk stroke test texture at RDO 2 measured 29.8 dB at 16 x 4, which flags, and 34.1 at RDO 1). The color guard is one guard at the level-0 guard\'s strength, judged by the same rule at every level rather than by a level\'s index, and a texture\'s size is left to the renders, the tool\'s measure of what a player sees, not to the codec guard. With the example\'s settings until 2026-11-05, every level of its color textures met it but one: Wag\'s base color at 64 px (UASTC level 2 without RDO, the gearling preset\'s then), 27.70 dB as its 512 px half\'s level 3 and 27.71 as its 1024 px copy\'s level 4. While only levels 1 to 3 were judged, that kept Wag at 1024 px (the half\'s 64 px level was judged, the full copy\'s was not); with every level judged at 28, neither copy passed (the example exited 4). So the example\'s gearling preset encodes base color at UASTC level 3 (2026-11-05, ~/ai-runs/export-test/fix-6/runs/full-5/): every Gearling\'s color levels clear 28 dB, Wag\'s lowest by 0.97 dB (28.97 at 64 px) and the other nine\'s by 3.53 or more (Zoom\'s base color, 31.53 at 4 x 4), each Gearling\'s lowest color level 0.45 to 1.86 dB higher than at level 2, for 44,056 bytes more over the ten (760 to 9,216 each). The example\'s lowest color level is then the Skywright\'s base color at 128 px, 28.90 dB, 0.90 above the guard (UASTC level 2 with RDO 2), then Wag\'s, Tassel\'s at 8 x 8 (29.25) and Rafi\'s at 128 px (29.31). With its codec levels passing, the renders decide Wag\'s base color as they decide every other texture\'s: its half keeps the margin in every judged view (worst 0.9857 / 38.03 dB, its eye from the right) and is kept, 2,252,764 bytes for the model against 2,976,924 with that base color at 1024 px. The chain, against the reference above: correct chains measured 34.2 dB or better for color (Wag\'s base color at 64 px), a normal 99th percentile of 2.48 degrees or less, data 32.05 dB or better (Yawn\'s metal-rough map at 8 px) and alpha 45.7 dB or better (Tassel), and on the four alpha test textures (chalk digits, chalk stroke, grass blade and key outline, ~/ai-runs/export-test/fix-1/mipfilter/) alpha 35.58 dB or better at levels 1 to 3 (kaiser on the chalk digits at 128 x 16) and below them 28.8 dB or better with wrap repeat and 27.3 dB or better with wrap clamp, as the example\'s commented-out entries give them (lanczos4, the chalk stroke at 2 x 1; ~/ai-runs/export-test/fix-6/check-r2/opts/B-tex/), the lowest where a side has reached 1 or 2 px. Deliberately broken chains fail at some level: color filtered in its stored sRGB values 17.5-25.3 dB at its worst level (Tassel\'s base color 36.4 dB at level 3 and 29.9 at level 6, so levels 1 to 3 alone passed it), a normal map filtered as sRGB a 99th percentile of 13.7-28.4 degrees, data filtered as sRGB 11.4-23.2 dB, a point-sampled alpha chain 23.2-28.5 dB at level 1, 23.6 dB or worse at level 2 and 21.3 dB or worse at every level below level 3 on the test textures, and on Tassel\'s base color, which it keeps at 37.5 dB or better down to level 3, 24.1 dB at 8 x 8 and 22.9 at 4 x 4, and a chain that clamps where the texture wraps 20.0-23.9 dB for color and data at 2-4 px (a clamped normal map measured a 99th percentile of 5.0 degrees, within its guard). Guards: color PSNR >= 31 dB, normal maps 99th percentile <= 10 degrees, data PSNR >= 30 dB, and alpha >= 32 dB at levels 1 to 3 (fix 5\'s guard where fix 5 judged, which fails every point-sampled chain of the test textures at level 1) and >= 25 dB below level 3 (chainAlphaPsnrBelow3: 2.3 dB under the lowest correct chain measured there, 27.30 dB, while every point-sampled chain measured falls under it there: 21.3 dB or less at every such level of the test textures, 3.7 under the guard, and 22.9 dB on Tassel\'s base color at 4 x 4, 2.1 under it); luma SSIM is reported. ktx filters RGB without weighting it by alpha, so the reference does the same, and where the alpha is transparency (a base color used only by BLEND or MASK materials, and standalone color textures unless alpha_bleed is false) transparent texels first take the nearest visible color (bleedAlpha), so that filtering cannot pull their usually black color into visible edges. The mipmap filters, against the reference at every level (2026-11-05: all 71 of the example\'s textures with wrap repeat and with wrap clamp, ~/ai-runs/export-test/fix-6/check-r3/sweep/, and the alpha test textures): lanczos3, lanczos4 (the default) and kaiser pass every chain guard (color 33.91 dB or better, data 32.05, normal 99th percentile 2.49 degrees or less, alpha 35.58 at levels 1 to 3 and 27.30 below), so their chains are judged; box, tent, bell, b-spline and mitchell are softer by design (color down to 20.0 dB and a normal 99th percentile up to 33.9 degrees on 2026-11-03), so with them the chain is measured and reported but not judged (mipChainJudged in the report); the codec check is judged whatever the filter. lanczos6 (color down to 30.79 dB and data 30.30, on the Skywright\'s base color and Yawn\'s metal-rough map) and catmullrom (29.53 and 27.45 dB) part from lanczos3 at the smaller levels, and the tool no longer accepts them (a usage error naming lanczos3, lanczos4 and kaiser): every filter the tool accepts is judged at every level, by the chain guards with those three and by the codec check with every one, and no asset uses lanczos6 or catmullrom. If one is ever needed, it comes back with guards measured on real assets then. A metric that comes back missing or not a number fails the asset (metricProblems), and so does a KTX2 whose levels are not the full chain down to 1 x 1.',
  alpha: 'Alpha, where a texture has it: PSNR >= 32 dB over the alpha channel. Tassel\'s base color (its glass lenses are alpha-blended) measured 60.7-61.0 dB with ETC1S and UASTC at 2048 px.',
  sound: 'Sounds, against the WAV: log-spectral distance over audible frame-bands up to 20 kHz, mean <= 1 dB and 95th percentile <= 3 dB, no 1 kHz band above 12 kHz losing more than 6 dB where the source has energy (within 40 dB of its loudest third-octave band), and the level within 0.1 dB: the least-squares gain of the decoded copy against the WAV at lag 0, or, where the copy keeps less than 20 dB of the waveform (noise, such as the wind beds: the codecs keep how noise sounds, not its waveform), the ratio of their rms (above 20 dB the two agree within 0.05 dB). Apple AAC CBR measured: the chimes and the bell at 96 kbps mono 0.01-0.28 dB mean (p95 0.04-1.16), with nothing above 12 kHz to lose, and more error at 64, 80 and 128 kbps (up to 0.56, 0.43 and 0.43 dB mean); the stereo wind beds lose 62-86 dB above 16 kHz at 96 kbps (3.0-3.6 dB mean), up to 43-74 dB above 17-18 kHz at 128, up to 12 dB at 18-19 kHz and 54-67 dB at 19-20 kHz at 160, and at most 2.8-5.5 dB at 192 kbps (0.11-0.26 dB mean); two ElevenLabs voices (mono) 0.46-0.55 dB at 64 kbps, 0.32-0.37 at 80, 0.22-0.26 at 96 and 0.12-0.14 at 128; the twelve Gearling chirp drafts (mono, with energy up to 20 kHz) at 96 kbps lose 7.5-40.5 dB at 18-20 kHz in three of them, and at 128 kbps at most 0.7 dB (0.09-0.24 dB mean, p95 0.31-0.82); its level (2026-11-01, the example config\'s copies): the chimes and the bell -0.006 to 0.000 dB, the wind beds at 192 kbps -0.046 to -0.090 (rms). Waveform SNR is reported but not judged: AAC keeps how noise sounds, not its waveform. The MP3 (LAME -q 0, constant bitrate) and Ogg Vorbis (libvorbis) copies get the same checks against the WAV. LAME scales what it encodes by a gain of its own, the same in every band: on first encodes of the chimes 01, 05, 06 and 10, the bell, the twelve Gearling drafts (ten chirps, a boom and a snore), two voices and the three wind beds (2026-11-01), -0.34 to -0.74 dB from 64 to 160 kbps (-0.44 to -0.45 on the chimes and the bell), -0.24 to -0.30 at 192, -0.16 to -0.22 at 224 and at most 0.04 from 256; until then that gain was most of what the MP3s\' log-spectral distance measured (the example config\'s ten chimes and the bell at 96 kbps: 0.44-0.52 dB mean with it, 0.02-0.21 without). So the MP3 is encoded twice, the second time with --scale undoing the gain measured on the first; on those sounds every copy then decoded within 0.02 dB of its WAV at the presets\' bitrates, and within 0.1 dB at every bitrate from 64 to 320 kbps except Cubby\'s noisy chirp at 64 and 80 (-0.15 and -0.19 dB by rms). With the gain undone: MP3 at 96 kbps for the chimes and the bell (0.02-0.21 dB mean, p95 0.07-1.33; with the gain p95 was 0.50-1.17) and the voices (0.40-0.52 dB mean, p95 1.47-1.84), at 192 kbps for the chirps (0.01-0.15 dB mean, p95 0.04-0.48, at most 2.4 dB lost, Zoom\'s at 19-20 kHz; at 128 kbps all twelve pass as well, 0.10-0.85 dB mean, p95 0.36-2.42, at most 4.0 dB lost) and at 192 kbps with LAME\'s low-pass moved to 22 kHz for the wind beds (0.18-0.25 dB mean, p95 0.50-0.74, nothing lost; LAME\'s own low-pass at that bitrate loses 35-45 dB at 19-20 kHz); Ogg Vorbis at 96 kbps for the chimes, the bell and the voices (0.07-0.55 dB mean, p95 0.11-2.24 with all ten chimes; at 64 the bell and one chime fail p95 with 3.1-4.9 dB), at 128 kbps for the chirps (0.10-0.38 dB mean, p95 0.35-1.42, close to the AAC\'s; at 96 they pass with up to 2.7 dB lost at 18-20 kHz, and at 64-80 three of them lose 44-60 dB above 16 kHz) and at 192 kbps or more for the wind beds (at 192: 0.39-0.43 dB mean, at most 0.6 dB lost; at 128 they lose 8-12 dB at 19-20 kHz). Ogg Vorbis keeps the level of the chimes and the bell (+0.015 to +0.084 dB), but at 192 kbps the wind beds lose energy from 1 kHz up, a change of spectrum that no gain undoes: by rms -0.09 dB (meadow), -0.12 (gusts) and -0.27 (edge), so at 192 kbps the gusts and edge copies are flagged. More bitrate keeps more of it: gusts -0.114 dB at 224 kbps, -0.096 at 240 and -0.085 at 256 (by rms), and edge -0.27 at 320 (by rms), -0.108 at 400 (by the least-squares gain, which the check uses there, so still flagged), -0.076 at 416 and -0.004 at 500; the example config gives gusts 256 kbps and edge 416. libvorbis keeps at most 240 kbps for one channel and 500 kbps for two at 44.1 and 48 kHz (240001 and 500002 held, 240002 and 500004 fell back, 2026-11-02; above those it falls back to a lower setting: smaller files with more error; at 502 kbps and up the edge bed came out at 371,036 bytes against 1,353,606 at 500, and its level at -0.35 dB), so ogg_bitrate goes up to 500000 and a mono one above 240000 is refused. Those tops hold at 44.1 and 48 kHz, and 32 kHz and below keep less (2026-11-02, 4 s of noise through this tool; what held, and in parentheses the next bitrate tried, which fell back): two channels 500 kbps at 44.1 kHz, 380 at 32 kHz (384), 176 at 22.05 kHz (192) and 192 at 16 kHz (256); one channel 240 at 44.1 kHz (241), 190 at 32 kHz (192), 86 at 22.05 kHz (96) and 96 at 16 kHz. Below a floor it falls back as well, to a higher setting: two channels under 45 kbps at 44.1 and 48 kHz (nominal 128000) and under 36 kbps at 32 kHz (120000), while one channel at 48 kHz and two channels at 22.05 and 16 kHz kept 32 kbps (2026-11-02). libvorbis raises no error when it falls back, and the two-channel copies that fell back at 32 kHz passed every other check, so each Ogg copy\'s nominal bitrate is read back from its identification header, and any other than ogg_bitrate fails the copy. Silence (2026-11-03, ~/ai-runs/export-test/fix-6/writer-2/scratch/codec-floor/ and silent-band/). A copy that is silent where its WAV is not fails, channel by channel (silentCopyErrors, and with --browser-check on each browser\'s own decode as well): silent is every decoded sample 0, or an rms more than 20 dB under the WAV channel\'s. The codecs\' noise floor where nothing was encoded is exactly 0: digital silence, mono and stereo, decoded to exact zeros from Apple\'s AAC, LAME and libvorbis, so any decoded sample other than 0 carries something. The largest level drop a working copy showed is far inside 20 dB: noise at -60 to -120 dBFS (mono and stereo) lost at most 2.07 dB as AAC, under 0.04 dB as MP3 and 2.65 dB as Ogg Vorbis down to -110 dBFS, with -6.24 and -8.146 dB for the Ogg copies at -120 dBFS (a level no game sound plays at); tones at the same levels lost at most 0.51 dB, and the example config\'s copies keep their level within 0.09 dB; a copy 20 dB down has lost nine tenths of its amplitude, which only a broken encode or trim gives. A clip shorter than the spectral window (2048 samples) is zero-padded to one window, so every clip gets the spectral comparison: a 480-sample click (10 ms at 48 kHz) is one frame. Where the WAV has no power in a frame-band (a frame of digital silence: a silent channel, the silence after a cut or before a start), there is no level to compare, so the band is left out of the log-spectral distance (it would divide by zero: a stereo tone with a silent right channel measured an infinite distance against itself until 2026-11-03), and the decoded power in such bands is judged on its own: at most -60 dB against the loudest frame-band of the WAV (silentBandDb). What the codecs leave there was measured on sounds cut to digital silence: noise cut hard to silence leaves at most -71.8 dB as AAC (its post-echo, the worst case found; the other channel -73.0), and MP3 and Ogg Vorbis exact zeros; a chime\'s tail cut to silence leaves -93.5 dB as AAC, -100.4 as MP3 and -95.5 as Ogg; a silent channel beside a tone or noise decodes to exact zeros from all three. -60 dB is 11.8 dB above the worst of those, and far below a copy that puts sound where the source has none (a channel swapped or a wrong trim: decoded power at the level of the sound itself, 0 to -30 dB). The example config\'s sounds have no frame of digital silence (0 such frame-bands in every copy, 2026-11-03), so this check doesn\'t change their scores.',
  seam: 'Loops, decoded by ffmpeg and (with --browser-check) by Chrome, Firefox and WebKit at the WAV\'s rate and at 44.1 and 48 kHz: the step across the seam (second difference over 1 ms) at most max(2x the file\'s median 1 ms window, 1.25x the source\'s own seam), no level dip deeper than 3 dB (or the source\'s own) in the 10 ms either side, and the decoded length exactly the WAV\'s. The encoder is fed 2048 samples of the loop\'s end before its start and of its start after its end; with that, the critics\' test loops measured 1.015 (source 1.014) for a tone, 1.069 (1.065) for an odd-length tone, and for a pad 3.716 at 96 kbps (2.541: refused) and 2.587 at 192 kbps; the wind beds at 192 kbps 3.44 (3.06), 0.73 (0.64) and 1.50 (1.50). The coding error over a loop\'s first and last 256 samples is flagged more than 6 dB above the file\'s median where it can be heard: the codec keeps the waveform (median error at most -30 dB) and the error is above -45 dB. On the wind beds (noise, median error -11 to -23 dB) the ends sit at their file\'s 97-99.8th percentile at every bitrate from 96 to 256 kbps, because AAC does not keep the waveform of noise; their seams are judged by the click and gap checks. The seam\'s percentile among the file\'s windows is reported but not judged: on a steady tone every window measures nearly the same. A loop\'s MP3 and Ogg copies get the same seam, gap and edge checks from ffmpeg\'s decode.',
};

/* ----------------------------------------------------------------------------------------------------- */
/* Small utilities                                                                                         */
/* ----------------------------------------------------------------------------------------------------- */

function firstExisting(list) { return list.find((p) => { try { fs.accessSync(p, fs.constants.X_OK); return true; } catch { return false; } }) || null; }
function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }
async function sha256File(file) { return sha256(await fsp.readFile(file)); }
function expandHome(p) { return p.startsWith('~/') ? path.join(HOME, p.slice(2)) : p; }
function resolveFrom(base, p) { return path.resolve(base, expandHome(String(p))); }
// The real path of p, following links, even when its last parts don't exist yet (out_dir before the first run).
function realPathish(p) {
  const rest = [];
  for (let q = path.resolve(p); ;) {
    try { return path.join(fs.realpathSync(q), ...rest); } catch { const d = path.dirname(q); if (d === q) return path.resolve(p); rest.unshift(path.basename(q)); q = d; }
  }
}
// child is parent or inside it (two resolved paths; ".." alone or as the first part leads out, a name like "..x"
// doesn't)
function isInside(child, parent) {
  const r = path.relative(parent, child);
  return r === '' || (r !== '..' && !r.startsWith(`..${path.sep}`) && !path.isAbsolute(r));
}
// Removes the folders a recursive mkdir made (first: what it returned, the outermost it made), from dir up, each only
// while it is empty.
function removeMadeDirsSync(dir, first) {
  for (let d = path.resolve(dir); ; d = path.dirname(d)) {
    try { fs.rmdirSync(d); } catch { return; }
    if (d === path.resolve(first) || d === path.dirname(d)) return;
  }
}
function relRepo(p) { const r = path.relative(REPO_ROOT, p); return r.startsWith('..') || path.isAbsolute(r) ? p : r; }
function fmtBytes(n) { return n >= 1e6 ? `${(n / 1e6).toFixed(2)} MB` : n >= 1e3 ? `${(n / 1e3).toFixed(1)} KB` : `${n} B`; }
function round(v, d = 3) { return Number.isFinite(v) ? +v.toFixed(d) : v; }
function log(...a) { process.stderr.write(a.join(' ') + '\n'); }
class UsageError extends Error {}
class AssetError extends Error {}

function run(cmd, args, { maxBuffer = 1 << 30, env, encoding = 'utf8', input, timeout = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { maxBuffer, env: env || process.env, encoding, timeout }, (err, stdout, stderr) => {
      if (err) {
        const tail = String(stderr || '').trim().split('\n').slice(-12).join('\n');
        reject(new Error(`${path.basename(cmd)} ${args.join(' ')}\n  failed (${err.code ?? err.signal}): ${tail}`));
      } else resolve({ stdout, stderr });
    });
    if (input !== undefined) { child.stdin.end(input); }
  });
}

async function pool(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() { while (next < items.length) { const i = next++; results[i] = await fn(items[i], i); } }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return results;
}

function deepEqual(a, b) { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }
function canon(v) {
  if (Array.isArray(v)) return v.map(canon);
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) return Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])]));
  if (ArrayBuffer.isView(v)) return Array.from(v);
  return v;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Config                                                                                                  */
/* ----------------------------------------------------------------------------------------------------- */

const TEXTURE_SETTING_FIELDS = ['max_size', 'texel_ratio', 'codec', 'quality', 'effort', 'level', 'rdo', 'zstd', 'drop', 'mipmaps', 'mipmap_filter'];
const GEOMETRY_FIELDS = ['meshopt', 'position_bits', 'position_grid', 'texcoord_bits', 'color_bits', 'weight_bits'];
const SOUND_FIELDS = ['bitrate', 'mode', 'vbr_quality', 'loop', 'loop_context', 'mp3_bitrate', 'mp3_lowpass_hz', 'ogg_bitrate'];
const PRESET_FIELDS = ['textures', 'geometry', 'texture', 'sound', 'note', 'quality_thresholds', 'render_check', 'detail_views', 'seen_from_m', 'near_view'];
const RENDER_CHECKS = ['close', 'full', 'none'];

function checkKeys(obj, allowed, where) {
  if (obj == null) return;
  if (typeof obj !== 'object' || Array.isArray(obj)) throw new UsageError(`${where}: expected a mapping`);
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) throw new UsageError(`${where}: unknown key "${k}" (allowed: ${allowed.join(', ')})`);
}

// Built-in starting points, used only where the config says nothing (the example config sets every slot itself):
// the settings the example's hero-prop preset measured best (export-example.yaml says how they were chosen).
// UASTC everywhere, since ETC1S showed color blotches, roughness errors and normal-map errors there; base color
// at RDO lambda 2 (lambda 4 failed the render check on two of seven models; 2 looked the same as 1 on all twelve
// example models and made their base color 3.7-8.2% smaller); zstd 20, which is lossless and 0.3-0.6% smaller
// than 18 (ktx's own help asks for caution only above 20). A standalone texture (slot other) can't use auto, so
// it starts at the source's size up to 4096 px.
// When a config picks ETC1S itself, effort 6 (ktx --clevel 6) costs under 1% more bytes than effort 4 and halves
// its worst block errors.
const DEFAULT_TEXTURE = {
  baseColor: { max_size: 'auto', codec: 'uastc', level: 2, rdo: 2, zstd: 20 },
  normal: { max_size: 'auto', codec: 'uastc', level: 2, rdo: 1, zstd: 20 },
  metallicRoughness: { max_size: 'auto', codec: 'uastc', level: 2, rdo: 1, zstd: 20 },
  occlusion: { max_size: 'auto', codec: 'uastc', level: 2, rdo: 1, zstd: 20 },
  emissive: { max_size: 'auto', codec: 'uastc', level: 2, rdo: 1, zstd: 20 },
  other: { max_size: 4096, codec: 'uastc', level: 2, rdo: 1, zstd: 20 },
};
const DEFAULT_GEOMETRY = { meshopt: true, position_bits: 14, position_grid: 'file', texcoord_bits: 16, color_bits: 12, weight_bits: 8 };
// mp3_bitrate and ogg_bitrate: the plain MP3 and Ogg Vorbis copies (kit BOC-53). Left out, each takes the AAC's
// bitrate (128 kbps when the AAC is vbr), the floor for a quality matched to the AAC; false leaves that copy out.
const DEFAULT_SOUND = { bitrate: 96000, mode: 'cbr', loop: false, loop_context: 2048, mp3_bitrate: null, mp3_lowpass_hz: null, ogg_bitrate: null };
// MPEG-1 Layer III bitrates (32, 44.1 and 48 kHz) and MPEG-2 ones (16, 22.05 and 24 kHz), and the sample rates MP3 stores.
const MP3_RATES = { mpeg1: [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], mpeg2: [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160] };
const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];
// libvorbis (Blender's bundled FFmpeg) keeps up to 240 kbps for one channel at 44.1 and 48 kHz and falls back to a
// lower setting above it (2026-11-02, the tool's encode call on noise: 240001 held; from 240002 up the file came out
// at nominal 86000, a third of the bytes; 2026-11-01: at 256 and 320 kbps the mono files came out smaller than at
// 192, with more error); 32 kHz and below keep less.
const OGG_MONO_MAX = 240000;
// Two channels at 48 kHz take up to 500 kbps: from 502 kbps up the edge wind bed came out at 371,036 bytes against
// 1,353,606 at 500, its level 0.35 dB down (measured 2026-11-01), so ogg_bitrate goes up to this. These tops hold at
// 44.1 and 48 kHz (two channels at 44.1 kHz kept 500 kbps too); 32 kHz and below keep less (2026-11-02: two
// channels at 32 kHz kept 380 kbps and fell back at 384, one channel 190 and fell back at 192; QUALITY_WHY.sound has
// the rest), so the bitrate libvorbis used is read back from every Ogg copy, and a fallback fails the copy
// (oggBitrateError).
const OGG_MAX = 500000;
// The mono top before any encode: a one-channel sound whose ogg_bitrate is above OGG_MONO_MAX gets no Ogg copy (the
// config can't know a WAV's channels, so prepareSounds asks this once it has read the WAV).
export function oggMonoError(channels, bitrate) {
  if (channels !== 1 || !(bitrate > OGG_MONO_MAX)) return null;
  return `ogg_bitrate ${bitrate}: libvorbis can't keep more than ${OGG_MONO_MAX} for one channel at 44.1 and 48 kHz, and 32 kHz and below keep less (it falls back to a lower setting)`;
}
const CODEC_FIELDS = { etc1s: ['quality', 'effort'], uastc: ['level', 'rdo', 'zstd'] };
// The ktx create mipmap filters a config may name: lanczos3, lanczos4 and kaiser, whose chains are judged
// (CHAIN_JUDGED_FILTERS), and the softer box, tent, bell, b-spline and mitchell. lanczos6 and catmullrom are refused
// (a usage error naming the filters whose chains are judged): their chains part from the lanczos3 reference at the
// smaller levels, so no guard judges them at every level, and no asset uses them (QUALITY_WHY.mip).
const MIP_FILTERS = ['box', 'tent', 'bell', 'b-spline', 'mitchell', 'lanczos3', 'lanczos4', 'kaiser'];
const REFUSED_MIP_FILTERS = ['lanczos6', 'catmullrom'];
function refuseMipFilter(f, where) {
  if (REFUSED_MIP_FILTERS.includes(f)) throw new UsageError(`${where}.mipmap_filter: ${f} is not accepted: its mip chain parts from the lanczos3 reference at the smaller levels, so no guard judges it at every level, and no asset uses it (the filters whose chains are judged at every level: ${CHAIN_JUDGED_FILTERS.slice(0, -1).join(', ')} and ${CHAIN_JUDGED_FILTERS.at(-1)}; QUALITY_WHY.mip)`);
}
const isDropValue = (d) => d === true || (d != null && typeof d === 'object');

// One layer of a slot's settings (a preset's, an entry's, ...): every key checked for its type and range.
function normTextureSetting(s, where) {
  checkKeys(s, TEXTURE_SETTING_FIELDS, where);
  const out = { ...s };
  const intIn = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  // drop: true (or the factors to use) removes the slot; drop: if_flat removes it only when its texture is one flat
  // value (then factors carry that value exactly), and otherwise encodes it; drop: false keeps it, clearing a drop
  // an earlier layer (the preset, say) set.
  if (out.drop != null && out.drop !== true && out.drop !== false && out.drop !== 'if_flat' && (typeof out.drop !== 'object' || Array.isArray(out.drop))) throw new UsageError(`${where}.drop: true, false, if_flat, or a mapping of factors (metallic, roughness, color)`);
  if (out.drop && typeof out.drop === 'object') {
    checkKeys(out.drop, ['metallic', 'roughness', 'color'], `${where}.drop`);
    for (const k of ['metallic', 'roughness']) if (out.drop[k] != null && !(typeof out.drop[k] === 'number' && out.drop[k] >= 0 && out.drop[k] <= 1)) throw new UsageError(`${where}.drop.${k}: a number from 0 to 1`);
    if (out.drop.color != null && !(Array.isArray(out.drop.color) && [3, 4].includes(out.drop.color.length) && out.drop.color.every((v) => typeof v === 'number' && v >= 0))) throw new UsageError(`${where}.drop.color: 3 or 4 numbers (linear)`);
  }
  if (out.codec != null && !['etc1s', 'uastc'].includes(out.codec)) throw new UsageError(`${where}.codec: "${out.codec}" (use etc1s or uastc)`);
  if (out.max_size != null && out.max_size !== 'auto' && !intIn(out.max_size, 4, 16384)) throw new UsageError(`${where}.max_size: a whole number of pixels from 4 to 16384, or auto (from the texel density the closest view needs)`);
  if (out.texel_ratio != null && !(typeof out.texel_ratio === 'number' && out.texel_ratio >= 0.05 && out.texel_ratio <= 8)) throw new UsageError(`${where}.texel_ratio: texels per screen pixel at seen_from_m, a number from 0.05 to 8`);
  if (out.quality != null && !intIn(out.quality, 1, 255)) throw new UsageError(`${where}.quality: a whole number from 1 to 255`);
  if (out.effort != null && !intIn(out.effort, 0, 6)) throw new UsageError(`${where}.effort: a whole number from 0 to 6`);
  if (out.level != null && !intIn(out.level, 0, 4)) throw new UsageError(`${where}.level: a whole number from 0 to 4`);
  if (out.zstd != null && !intIn(out.zstd, 0, 22)) throw new UsageError(`${where}.zstd: 0 (off) or a whole number from 1 to 22`);
  if (out.rdo != null && out.rdo !== false && !(typeof out.rdo === 'number' && out.rdo >= 0.001 && out.rdo <= 10)) throw new UsageError(`${where}.rdo: false, or a lambda number from 0.001 to 10`);
  if (out.mipmaps != null && typeof out.mipmaps !== 'boolean') throw new UsageError(`${where}.mipmaps: true or false`);
  refuseMipFilter(out.mipmap_filter, where);
  if (out.mipmap_filter != null && !MIP_FILTERS.includes(out.mipmap_filter)) throw new UsageError(`${where}.mipmap_filter: a ktx create mipmap filter the tool accepts (${MIP_FILTERS.join(', ')})`);
  for (const [codec, fields] of Object.entries(CODEC_FIELDS)) {
    if (out.codec && out.codec !== codec && fields.some((k) => out[k] != null)) throw new UsageError(`${where}: ${fields.filter((k) => out[k] != null).join(', ')} ${fields.length > 1 ? 'are' : 'is'} for codec ${codec}, not ${out.codec}`);
  }
  return out;
}

// The slot settings in force after layering (built-in defaults, model_defaults, preset, entry). A layer that drops
// a slot replaces it; a later layer that keeps it again (drop: false or if_flat) carries on from the settings
// before the drop (or the slot's built-in defaults), as if the drop had never been there. A layer that picks
// another codec keeps max_size and the mip settings and starts the codec's own settings over.
function mergeTextureSettings(...layers) {
  const out = {};
  for (const key of SETTING_KEYS) {
    let s = null, beforeDrop = null;
    for (const layer of layers) {
      const l = layer?.[key];
      if (!l) continue;
      if (isDropValue(l.drop)) { if (!isDropValue(s?.drop)) beforeDrop = s; s = { drop: l.drop }; continue; }
      let base = s || {};
      if (isDropValue(base.drop)) base = beforeDrop || { ...DEFAULT_TEXTURE[key] };
      if (l.codec && base.codec && l.codec !== base.codec) base = Object.fromEntries(Object.entries(base).filter(([k]) => ['max_size', 'texel_ratio', 'mipmaps', 'mipmap_filter', 'drop'].includes(k)));
      s = { ...base, ...l };
      if (s.drop === false) delete s.drop;
    }
    s = s || { ...DEFAULT_TEXTURE[key] };
    if (!isDropValue(s.drop)) {
      s = { mipmaps: true, mipmap_filter: 'lanczos4', ...s };
      if (s.max_size === 'auto' && s.texel_ratio == null) s.texel_ratio = DEFAULT_TEXEL_RATIO[key];
      // codec defaults; a field of the other codec left in (quality on a UASTC slot, say) is refused by checkMergedSetting
      if (s.codec === 'etc1s') s = { quality: 128, effort: 6, ...s };
      if (s.codec === 'uastc') s = { level: 2, rdo: false, zstd: 20, ...s };
    }
    out[key] = s;
  }
  return out;
}

// The merged settings of one slot must be complete; a config that leaves a hole is refused (exit 64), never
// passed on to ktx.
function checkMergedSetting(s, where) {
  if (isDropValue(s.drop)) return;
  if (!['etc1s', 'uastc'].includes(s.codec)) throw new UsageError(`${where}: no codec after layering (set codec: etc1s or uastc)`);
  normTextureSetting(Object.fromEntries(Object.entries(s).filter(([, v]) => v != null)), where);
  for (const k of ['max_size', ...CODEC_FIELDS[s.codec].filter((f) => f !== 'rdo')]) if (s[k] == null) throw new UsageError(`${where}: ${k} is missing after layering`);
}

// The part of a detail view's file name that its node name gives, as the render script (BLENDER_SCRIPT) writes it:
// letters and digits of any script (Python's str.isalnum) and . _ - kept, anything else _.
export function viewFileName(name) { return [...String(name)].map((c) => (/[\p{L}\p{N}]/u.test(c) || c === '.' || c === '_' || c === '-' ? c : '_')).join(''); }

// Two detail views whose names give the same file name, compared as the Mac's file system compares names (case and
// Unicode normalization ignored), would write over each other's renders: the config is refused.
export function checkViewNames(names, where) {
  const seen = new Map();
  for (const n of names) {
    const k = viewFileName(n).normalize('NFC').toUpperCase().toLowerCase();
    const was = seen.get(k);
    if (was != null) throw new UsageError(`${where}: "${was}" and "${n}" give their renders the same file name (${[...new Set([viewFileName(was), viewFileName(n)])].join(' and ')}, one name to the Mac's file system), so one view's renders would replace the other's: rename one of the nodes or list one of them`);
    seen.set(k, n);
  }
  return names;
}

// "vis.{00..31}" -> vis.00 ... vis.31 (zero-padded like the first number); "corner.{1..4}"; "{a,b}.x" -> a.x, b.x
export function expandNames(list, where = 'expect_nodes') {
  if (list == null) return [];
  if (!Array.isArray(list)) throw new UsageError(`${where}: a list of node names`);
  const out = [];
  const one = (s) => {
    const m = /\{(\d+)\.\.(\d+)\}|\{([^{}]*,[^{}]*)\}/.exec(s);
    if (!m) { out.push(s); return; }
    const pre = s.slice(0, m.index), post = s.slice(m.index + m[0].length);
    if (m[1] != null) {
      const a = +m[1], b = +m[2], w = m[1].length, pad = m[1].startsWith('0') || m[1].length === m[2].length ? w : 0;
      if (b < a || b - a > 10000) throw new UsageError(`${where}: bad range in "${s}"`);
      for (let i = a; i <= b; i++) one(`${pre}${String(i).padStart(pad, '0')}${post}`);
    } else for (const alt of m[3].split(',')) one(`${pre}${alt.trim()}${post}`);
  };
  for (const s of list) { if (typeof s !== 'string' || !s) throw new UsageError(`${where}: node names must be strings`); one(s); }
  return [...new Set(out)];
}

// Thresholds: a copy of `base` with `over` (a quality_thresholds block) applied; unknown keys are refused.
function mergeQuality(base, over, where) {
  const out = JSON.parse(JSON.stringify(base));
  if (!over) return out;
  checkKeys(over, Object.keys(QUALITY), where);
  for (const [k, v] of Object.entries(over)) {
    checkKeys(v, Object.keys(QUALITY[k]), `${where}.${k}`);
    for (const [kk, vv] of Object.entries(v)) { if (typeof vv !== 'number' || !Number.isFinite(vv)) throw new UsageError(`${where}.${k}.${kk}: a number`); out[k][kk] = vv; }
  }
  return out;
}

// A folder inside out_dir, written relative to it ("plain", "forms/ktx2"); never out_dir itself.
function subFolder(v, where) {
  if (typeof v !== 'string' || !v.trim()) throw new UsageError(`${where}: a folder inside out_dir`);
  const n = path.posix.normalize(v.split(path.sep).join('/')).replace(/\/+$/, '');
  if (n === '.' || n === '' || n.startsWith('../') || n === '..' || path.posix.isAbsolute(n)) throw new UsageError(`${where}: "${v}" must be a folder inside out_dir, not out_dir itself or a folder outside it`);
  return n;
}

async function loadConfig(file, cli) {
  const configPath = path.resolve(file);
  const base = path.dirname(configPath);
  let doc, text;
  try { text = await fsp.readFile(configPath, 'utf8'); doc = YAML.parse(text); } catch (e) { throw new UsageError(`config ${configPath}: ${e.message}`); }
  if (doc && typeof doc === 'object' && 'budget' in doc) throw new UsageError('config: budget: there is no size limit any more (the user dropped every download limit on 2026-10-27), so the tool no longer takes a budget; delete the block. The manifest and the printout still give every file\'s bytes and the totals.');
  checkKeys(doc, ['schema', 'note', 'out_dir', 'plain_dir', 'ktx2_float_dir', 'manifest', 'evidence_dir', 'render', 'quality_thresholds', 'model_defaults', 'texture_defaults', 'sound_defaults', 'presets', 'models', 'textures', 'sounds', 'files'], 'config');
  if (doc.schema !== 'aetherwild-web-export/1') throw new UsageError('config: schema must be "aetherwild-web-export/1"');
  checkKeys(doc.render, Object.keys(DEFAULT_RENDER), 'render');
  const render = { ...DEFAULT_RENDER, ...(doc.render || {}) };
  if (!(Number.isInteger(render.capture_height_px) && render.capture_height_px >= 100 && render.capture_height_px <= 16384)) throw new UsageError('render.capture_height_px: the capture\'s height in pixels (the kit captures 3200 by 1800)');
  if (!(typeof render.fov_deg === 'number' && render.fov_deg >= 5 && render.fov_deg <= 120)) throw new UsageError('render.fov_deg: the vertical field of view assumed for the closest shot, 5 to 120 degrees');
  const checkSeenFrom = (v, where) => { if (v != null && !(typeof v === 'number' && v > 0 && v <= 100000)) throw new UsageError(`${where}.seen_from_m: the closest distance in metres the game's camera comes to the asset (a number above 0)`); };
  const quality0 = mergeQuality(QUALITY, doc.quality_thresholds, 'quality_thresholds');
  checkKeys(doc.model_defaults, ['textures', 'geometry'], 'model_defaults');
  const checkSlots = (t, where) => { for (const k of Object.keys(t || {})) if (!SETTING_KEYS.includes(k)) throw new UsageError(`${where}: unknown slot "${k}" (slots: ${SETTING_KEYS.join(', ')})`); };
  const checkGeometry = (g, where) => {
    checkKeys(g, GEOMETRY_FIELDS, where);
    if (g?.meshopt != null && typeof g.meshopt !== 'boolean') throw new UsageError(`${where}.meshopt: true or false`);
    if (g?.position_grid != null && !['file', 'mesh'].includes(g.position_grid)) throw new UsageError(`${where}.position_grid: file or mesh`);
    for (const k of ['position_bits', 'texcoord_bits', 'color_bits', 'weight_bits']) if (g?.[k] != null && g[k] !== 0 && !(Number.isInteger(g[k]) && g[k] >= 8 && g[k] <= 16)) throw new UsageError(`${where}.${k}: 0 (off) or 8 to 16`);
  };
  const checkRenderCheck = (v, where) => { if (v != null && !RENDER_CHECKS.includes(v)) throw new UsageError(`${where}.render_check: ${RENDER_CHECKS.join(', ')} (which render views are judged against the source: close also judges the whole view and the detail views)`); };
  const checkDetailViews = (v, where) => { if (v != null && !(Array.isArray(v) && v.every((s) => typeof s === 'string' && s))) throw new UsageError(`${where}.detail_views: a list of node names to render close up`); };
  const checkNearView = (v, where) => { if (v != null && typeof v !== 'boolean') throw new UsageError(`${where}.near_view: true or false (whether the render check adds the near view, with the camera at half seen_from_m; true when left out)`); };
  checkSlots(doc.model_defaults?.textures, 'model_defaults.textures');
  checkGeometry(doc.model_defaults?.geometry, 'model_defaults.geometry');
  checkKeys(doc.sound_defaults, SOUND_FIELDS, 'sound_defaults');
  checkKeys(doc.texture_defaults, TEXTURE_SETTING_FIELDS.concat(['color_space', 'wrap']), 'texture_defaults');
  refuseMipFilter(doc.texture_defaults?.mipmap_filter, 'texture_defaults'); // even where no texture uses it
  // presets: named settings that entries pick with "preset: name"
  const presets = {};
  for (const [name, p] of Object.entries(doc.presets || {})) {
    const where = `presets.${name}`;
    checkKeys(p, PRESET_FIELDS, where);
    checkSlots(p.textures, `${where}.textures`);
    const tex = {}; for (const [k, v] of Object.entries(p.textures || {})) tex[k] = normTextureSetting(v, `${where}.textures.${k}`);
    checkGeometry(p.geometry, `${where}.geometry`);
    checkKeys(p.sound, SOUND_FIELDS, `${where}.sound`);
    checkKeys(p.texture, TEXTURE_SETTING_FIELDS.concat(['color_space', 'wrap']), `${where}.texture`);
    refuseMipFilter(p.texture?.mipmap_filter, `${where}.texture`);
    checkRenderCheck(p.render_check, where); checkDetailViews(p.detail_views, where); checkSeenFrom(p.seen_from_m, where); checkNearView(p.near_view, where);
    mergeQuality(QUALITY, p.quality_thresholds, `${where}.quality_thresholds`);
    presets[name] = { textures: tex, geometry: p.geometry || {}, texture: p.texture || {}, sound: p.sound || {}, quality: p.quality_thresholds || null, renderCheck: p.render_check ?? null, detailViews: p.detail_views ?? null, seenFromM: p.seen_from_m ?? null, nearView: p.near_view ?? null };
  }
  const presetOf = (e, where, need) => {
    if (e.preset == null) return null;
    const p = presets[e.preset];
    if (!p) throw new UsageError(`${where}: no preset "${e.preset}" (presets: ${Object.keys(presets).join(', ') || 'none'})`);
    if (need === 'model' && !Object.keys(p.textures).length && !Object.keys(p.geometry).length) throw new UsageError(`${where}: preset "${e.preset}" has no textures or geometry settings`);
    if (need === 'sound' && !Object.keys(p.sound).length) throw new UsageError(`${where}: preset "${e.preset}" has no sound settings`);
    if (need === 'texture' && !Object.keys(p.texture).length) throw new UsageError(`${where}: preset "${e.preset}" has no texture settings`);
    return p;
  };
  const qualityOf = (p, e, where) => mergeQuality(mergeQuality(quality0, p?.quality, `${where} (preset)`), e.quality_thresholds, `${where}.quality_thresholds`);
  const cfg = {
    path: configPath,
    sha256: sha256(Buffer.from(text)),
    base,
    // --out and --evidence are relative to the current folder; out_dir and evidence_dir to the config file
    outDir: cli.out ? path.resolve(expandHome(cli.out)) : resolveFrom(base, doc.out_dir || 'web-export'),
    plainDir: subFolder(doc.plain_dir ?? 'plain', 'plain_dir'),
    ktx2FloatDir: doc.ktx2_float_dir == null ? null : subFolder(doc.ktx2_float_dir, 'ktx2_float_dir'),
    manifestName: doc.manifest ?? 'manifest.json',
    evidenceDir: cli.evidence ? path.resolve(expandHome(cli.evidence)) : doc.evidence_dir ? resolveFrom(base, doc.evidence_dir) : null,
    render,
    quality: quality0,
    models: [], textures: [], sounds: [], files: [],
  };
  if (typeof cfg.manifestName !== 'string' || !/\.json$/.test(cfg.manifestName) || path.posix.isAbsolute(cfg.manifestName) || cfg.manifestName.split(/[\\/]/).includes('..')) throw new UsageError('manifest: a .json file name inside out_dir');
  cfg.manifestName = path.posix.normalize(cfg.manifestName.split(path.sep).join('/'));
  if (cfg.ktx2FloatDir && cfg.ktx2FloatDir.toLowerCase() === cfg.plainDir.toLowerCase()) throw new UsageError('ktx2_float_dir: must differ from plain_dir');
  const defTex = {};
  for (const [k, v] of Object.entries(doc.model_defaults?.textures || {})) defTex[k] = normTextureSetting(v, `model_defaults.textures.${k}`);
  const geometry0 = { ...DEFAULT_GEOMETRY, ...(doc.model_defaults?.geometry || {}) };
  const ids = new Set();
  const claim = (id, where) => {
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/.test(id)) throw new UsageError(`${where}: id "${id}" must be lowercase letters, digits, dots, dashes or underscores`);
    if (ids.has(id)) throw new UsageError(`${where}: id "${id}" is used twice`);
    ids.add(id);
  };
  const needBfp = (e, where) => { if (typeof e.before_first_play !== 'boolean') throw new UsageError(`${where}: before_first_play must be true or false`); };
  // An entry's note goes into its manifest record as it is: a string, or a list of strings (one point each).
  const checkNote = (e, where) => { const n = e.note; if (n === undefined || (typeof n === 'string' && n.trim()) || (Array.isArray(n) && n.length && n.every((x) => typeof x === 'string' && x.trim()))) return; throw new UsageError(`${where}.note: a string, or a list of strings`); };
  for (const [i, m] of (doc.models || []).entries()) {
    const where = `models[${i}]`;
    checkKeys(m, ['id', 'source', 'preset', 'before_first_play', 'textures', 'geometry', 'expect_nodes', 'expect_markers', 'manifest_extras', 'quality_thresholds', 'render_check', 'detail_views', 'seen_from_m', 'near_view', 'size_m', 'note'], where);
    claim(m.id, where);
    if (!m.source) throw new UsageError(`${where}: source is required`);
    needBfp(m, where); checkNote(m, where);
    const p = presetOf(m, where, 'model');
    const tex = {};
    checkSlots(m.textures, `${where}.textures`);
    for (const [k, v] of Object.entries(m.textures || {})) tex[k] = normTextureSetting(v, `${where}.textures.${k}`);
    checkGeometry(m.geometry, `${where}.geometry`);
    checkRenderCheck(m.render_check, where); checkDetailViews(m.detail_views, where); checkSeenFrom(m.seen_from_m, where); checkNearView(m.near_view, where);
    if (m.size_m != null && !(typeof m.size_m === 'number' && m.size_m > 0 && m.size_m <= 100000)) throw new UsageError(`${where}.size_m: the asset's real largest dimension in metres, for a file that is not at real size (a stand-in)`);
    if (m.manifest_extras != null && !['all', 'root', 'none'].includes(m.manifest_extras)) throw new UsageError(`${where}.manifest_extras: all, root or none`);
    const textures = mergeTextureSettings(DEFAULT_TEXTURE, defTex, p?.textures, tex);
    for (const [k, s] of Object.entries(textures)) checkMergedSetting(s, `${where}.textures.${k}`);
    // the step-up's cap for each slot besides its source's own size: a numeric max_size the config sets (in
    // model_defaults, the preset or the entry; the built-in 4096 of an "other" slot is a starting point, not a cap)
    const configMax = (k) => [defTex, p?.textures, tex].reduce((v, l) => (l?.[k] && !isDropValue(l[k].drop) && l[k].max_size != null ? l[k].max_size : v), null);
    cfg.models.push({
      id: m.id, source: resolveFrom(base, m.source), beforeFirstPlay: m.before_first_play, note: m.note, preset: m.preset ?? null,
      textures,
      maxSizeCaps: Object.fromEntries(SETTING_KEYS.map((k) => [k, typeof configMax(k) === 'number' ? configMax(k) : null])),
      geometry: { ...geometry0, ...(p?.geometry || {}), ...(m.geometry || {}) },
      expectNodes: expandNames(m.expect_nodes, `${where}.expect_nodes`),
      expectMarkers: expandNames(m.expect_markers, `${where}.expect_markers`),
      manifestExtras: m.manifest_extras || 'all',
      quality: qualityOf(p, m, where),
      renderCheck: m.render_check ?? p?.renderCheck ?? 'close',
      detailViews: checkViewNames(expandNames(m.detail_views ?? p?.detailViews ?? [], `${where}.detail_views`), m.detail_views != null ? `${where}.detail_views` : `${where}: its preset's detail_views`),
      seenFromM: m.seen_from_m ?? p?.seenFromM ?? DEFAULT_SEEN_FROM_M,
      nearView: m.near_view ?? p?.nearView ?? true,
      sizeM: m.size_m ?? null,
    });
  }
  const texDefaults = doc.texture_defaults || {};
  for (const [i, t] of (doc.textures || []).entries()) {
    const where = `textures[${i}]`;
    checkKeys(t, TEXTURE_SETTING_FIELDS.concat(['id', 'source', 'preset', 'before_first_play', 'color_space', 'wrap', 'alpha_bleed', 'quality_thresholds', 'note']), where);
    claim(t.id, where);
    if (!t.source) throw new UsageError(`${where}: source is required`);
    needBfp(t, where); checkNote(t, where);
    const p = presetOf(t, where, 'texture');
    const { id, source, preset, before_first_play: bfp, color_space: cs0, wrap: wrap0, alpha_bleed: bleed0, note, quality_thresholds: qt, ...rest } = { ...texDefaults, ...(p?.texture || {}), ...t };
    if (bleed0 != null && typeof bleed0 !== 'boolean') throw new UsageError(`${where}.alpha_bleed: true or false`);
    const colorSpace = cs0 || 'srgb';
    if (!['srgb', 'linear'].includes(colorSpace)) throw new UsageError(`${where}.color_space: srgb or linear`);
    const wrap = wrap0 || 'repeat';
    if (!['repeat', 'clamp', 'mirror'].includes(wrap)) throw new UsageError(`${where}.wrap: repeat, clamp or mirror`);
    const s = mergeTextureSettings({ other: { ...DEFAULT_TEXTURE.other } }, { other: normTextureSetting(rest, where) }).other;
    if (s.drop) throw new UsageError(`${where}: a standalone texture can't be dropped`);
    if (s.max_size === 'auto') throw new UsageError(`${where}.max_size: auto works only for a model's textures (it needs the surfaces they cover); give a size in pixels`);
    checkMergedSetting(s, where);
    cfg.textures.push({ id, source: resolveFrom(base, source), beforeFirstPlay: bfp, colorSpace, wrap, alphaBleed: bleed0 ?? colorSpace === 'srgb', settings: s, note, preset: preset ?? null, quality: qualityOf(p, { quality_thresholds: qt }, where) });
  }
  const sound0 = { ...DEFAULT_SOUND, ...(doc.sound_defaults || {}) };
  for (const [i, s] of (doc.sounds || []).entries()) {
    const where = `sounds[${i}]`;
    checkKeys(s, SOUND_FIELDS.concat(['id', 'source', 'preset', 'before_first_play', 'quality_thresholds', 'note']), where);
    claim(s.id, where);
    if (!s.source) throw new UsageError(`${where}: source is required`);
    needBfp(s, where); checkNote(s, where);
    const p = presetOf(s, where, 'sound');
    const st = { ...sound0, ...(p?.sound || {}), ...Object.fromEntries(SOUND_FIELDS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]])) };
    if (!['cbr', 'abr', 'cvbr', 'vbr'].includes(st.mode)) throw new UsageError(`${where}.mode: cbr, abr, cvbr or vbr`);
    if (st.mode !== 'vbr' && !(Number.isInteger(st.bitrate) && st.bitrate >= 16000 && st.bitrate <= 320000)) throw new UsageError(`${where}.bitrate: bits per second, 16000 to 320000`);
    if (st.mode === 'vbr' && !(Number.isInteger(st.vbr_quality) && st.vbr_quality >= 0 && st.vbr_quality <= 127)) throw new UsageError(`${where}.vbr_quality: a whole number from 0 to 127 (mode vbr)`);
    if (typeof st.loop !== 'boolean') throw new UsageError(`${where}.loop: true or false`);
    if (!(Number.isInteger(st.loop_context) && st.loop_context >= 0 && st.loop_context % AAC_FRAME === 0)) throw new UsageError(`${where}.loop_context: a multiple of ${AAC_FRAME} samples`);
    if (st.mp3_bitrate == null) st.mp3_bitrate = st.mode === 'vbr' ? 128000 : (MP3_RATES.mpeg1.find((k) => k * 1000 >= st.bitrate) ?? 320) * 1000;
    if (st.ogg_bitrate == null) st.ogg_bitrate = st.mode === 'vbr' ? 128000 : st.bitrate;
    if (st.mp3_bitrate !== false && !(Number.isInteger(st.mp3_bitrate) && st.mp3_bitrate % 1000 === 0 && [...MP3_RATES.mpeg1, ...MP3_RATES.mpeg2].includes(st.mp3_bitrate / 1000))) throw new UsageError(`${where}.mp3_bitrate: false, or an MP3 bitrate in bits per second (${MP3_RATES.mpeg1.map((k) => k * 1000).join(', ')}; for 16-24 kHz sounds ${MP3_RATES.mpeg2.map((k) => k * 1000).join(', ')})`);
    if (st.mp3_lowpass_hz != null && !(typeof st.mp3_lowpass_hz === 'number' && st.mp3_lowpass_hz >= 4000 && st.mp3_lowpass_hz <= 24000)) throw new UsageError(`${where}.mp3_lowpass_hz: the MP3 encoder's low-pass in Hz, 4000 to 24000 (left out: LAME's own for the bitrate)`);
    if (st.ogg_bitrate !== false && !(Number.isInteger(st.ogg_bitrate) && st.ogg_bitrate >= 32000 && st.ogg_bitrate <= OGG_MAX)) throw new UsageError(`${where}.ogg_bitrate: false, or bits per second, 32000 to ${OGG_MAX} (one channel: up to ${OGG_MONO_MAX})`);
    cfg.sounds.push({ id: s.id, source: resolveFrom(base, s.source), beforeFirstPlay: s.before_first_play, settings: st, note: s.note, preset: s.preset ?? null, quality: qualityOf(p, s, where) });
  }
  for (const [i, f] of (doc.files || []).entries()) {
    const where = `files[${i}]`;
    checkKeys(f, ['id', 'source', 'path', 'before_first_play', 'note'], where);
    claim(f.id, where);
    if (!f.source) throw new UsageError(`${where}: source is required`);
    needBfp(f, where); checkNote(f, where);
    const rel = String(f.path || path.basename(String(f.source)));
    if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes('..')) throw new UsageError(`${where}.path: a path inside out_dir`);
    cfg.files.push({ id: f.id, source: resolveFrom(base, f.source), path: path.posix.normalize(rel.split(path.sep).join('/')), beforeFirstPlay: f.before_first_play, note: f.note });
  }
  // Every file the run can write into out_dir, for the whole config (not just --only's ids): two that land on the
  // same path (macOS folders ignore case) would overwrite each other while the manifest lists both.
  const outputs = new Map(), outputRels = [];
  const claimPath = (p, what, output = true) => {
    const k = p.toLowerCase();
    if (outputs.has(k)) throw new UsageError(`two outputs would be written to ${p} in out_dir: ${outputs.get(k)} and ${what}`);
    outputs.set(k, what);
    if (output) outputRels.push(p);
  };
  claimPath(LOCK_NAME, 'the export lock (takeLock)', false);
  claimPath(cfg.manifestName, 'the manifest');
  for (const m of cfg.models) {
    claimPath(`${m.id}.glb`, `model ${m.id} (web copy)`);
    claimPath(`${cfg.plainDir}/${m.id}.glb`, `model ${m.id} (plain copy)`);
    if (cfg.ktx2FloatDir) claimPath(`${cfg.ktx2FloatDir}/${m.id}.glb`, `model ${m.id} (KTX2 + float copy)`);
  }
  for (const t of cfg.textures) { claimPath(`${t.id}.ktx2`, `texture ${t.id} (web copy)`); claimPath(`${cfg.plainDir}/${t.id}.png`, `texture ${t.id} (plain copy)`); }
  for (const s of cfg.sounds) {
    claimPath(`${s.id}.m4a`, `sound ${s.id} (web copy)`); claimPath(`${cfg.plainDir}/${s.id}.wav`, `sound ${s.id} (plain copy)`);
    if (s.settings.mp3_bitrate) claimPath(`${cfg.plainDir}/${s.id}.mp3`, `sound ${s.id} (MP3 copy)`);
    if (s.settings.ogg_bitrate) claimPath(`${cfg.plainDir}/${s.id}.ogg`, `sound ${s.id} (Ogg Vorbis copy)`);
  }
  for (const f of cfg.files) claimPath(f.path, `file ${f.id}`);
  // a file can't sit where a folder has to be (plain/, the KTX2 + float folder, or any other file's parent folder)
  const folders = new Set([...outputs.keys()].flatMap((p) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'))));
  for (const [k, what] of outputs) if (folders.has(k)) throw new UsageError(`${what} would be written to ${k}, which has to be a folder`);
  cfg.outputRels = outputRels;
  // A source the run would overwrite is refused: the copy would replace it while the manifest names it as the
  // source with its old hash. Model, texture and sound sources may not be anywhere inside out_dir, and neither may a
  // .gltf model's separate files (its buffers and images); a data file's source may (a hand-made file kept there),
  // but not at a path another output takes.
  const outReal = realPathish(cfg.outDir).toLowerCase();
  const realLower = (p) => realPathish(p).toLowerCase();
  const inOut = (p) => isInside(realLower(p), outReal);
  for (const [kind, list] of [['model', cfg.models], ['texture', cfg.textures], ['sound', cfg.sounds]]) for (const a of list) if (inOut(a.source)) throw new UsageError(`${kind} ${a.id}: its source ${a.source} is inside out_dir (${cfg.outDir}), which the run writes into; keep sources outside it`);
  for (const m of cfg.models) {
    let files;
    try { files = await gltfResourceFiles(m.source); } catch { continue; } // a source that can't be read fails its asset later
    for (const f of files) if (inOut(f)) throw new UsageError(`model ${m.id}: its source's separate file ${f} is inside out_dir (${cfg.outDir}), which the run writes into; keep sources outside it`);
  }
  for (const f of cfg.files) {
    const real = realLower(f.source), r = path.relative(outReal, real).split(path.sep).join('/');
    if (isInside(real, outReal) && outputs.has(r) && r !== f.path.toLowerCase()) throw new UsageError(`file ${f.id}: its source ${f.source} is where the run writes ${outputs.get(r)}`);
  }
  // The evidence folder and the --cache folder are written while the run works: neither may be out_dir, be inside it
  // or contain it (by real path), or a report or a cached file could land among the outputs or on one of them.
  for (const [what, dir] of [['evidence_dir (or --evidence)', cfg.evidenceDir], ['--cache', cli.cache]]) {
    if (!dir) continue;
    const d = realLower(dir);
    const how = d === outReal ? 'is' : isInside(d, outReal) ? 'is inside' : isInside(outReal, d) ? 'contains' : null;
    if (how) throw new UsageError(`${what} ${dir} ${how} out_dir (${cfg.outDir}): keep the evidence and the cache apart from the out folder`);
  }
  cfg.allIds = [...ids];
  // What each entry's files depend on in the config (everything but before_first_play, notes and preset names):
  // recorded with the entry, so that --only can tell whether an entry it keeps still matches the config.
  const hashOf = (kind, a) => { const { beforeFirstPlay, note, preset, ...rest } = a; return sha256(Buffer.from(JSON.stringify(canon({ kind, ...rest, render: kind === 'model' ? cfg.render : undefined, plainDir: cfg.plainDir, ktx2FloatDir: kind === 'model' ? cfg.ktx2FloatDir : undefined })))); };
  cfg.allAssets = new Map();
  for (const [kind, list] of [['model', cfg.models], ['texture', cfg.textures], ['sound', cfg.sounds], ['file', cfg.files]]) for (const a of list) cfg.allAssets.set(a.id, { kind, source: a.source, beforeFirstPlay: a.beforeFirstPlay, note: a.note, settingsSha256: hashOf(kind, a) });
  if (cli.only) {
    const only = new Set(cli.only);
    for (const id of only) if (!ids.has(id)) throw new UsageError(`--only: no asset "${id}" in the config`);
    for (const k of ['models', 'textures', 'sounds', 'files']) cfg[k] = cfg[k].filter((m) => only.has(m.id));
    cfg.partial = true;
  }
  return cfg;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Images and KTX2                                                                                         */
/* ----------------------------------------------------------------------------------------------------- */

function targetSize(w, h, maxSize) {
  const long = Math.max(w, h);
  let tw = w, th = h;
  if (long > maxSize) { const s = maxSize / long; tw = Math.round(w * s); th = Math.round(h * s); }
  // KTX2 block formats work in 4x4 blocks: round down to a multiple of 4 (never up, so never an upscale)
  tw = Math.max(4, tw - (tw % 4)); th = Math.max(4, th - (th % 4));
  return [tw, th];
}

// The resize method's version: part of every cache key, so a change to resizeTexture never reuses old PNGs.
const RESIZE_VERSION = 'r3';

// Alpha bleeding: every fully transparent texel takes the color of the nearest visible one (breadth first, four
// neighbours), so filters that mix colors without weighting them by alpha (ktx create's mip chain, a GPU's
// bilinear filter) don't pull the invisible color, usually black, into visible edges as a dark fringe. Only texels
// with alpha 0 change. Measured 2026-10-31 on the chalk digits and grass blade fixtures: the visible
// (premultiplied) error of mip levels 1-3 against an alpha-weighted downscale went from 30.7, 26.0 and 22.0 dB to
// 34.4, 31.1 and 27.4 dB, and from 39.1, 34.9 and 31.9 to 45.1, 41.5 and 38.5. Returns how many texels changed.
export function bleedAlpha(data, width, height) {
  const n = width * height, seen = new Uint8Array(n);
  let q = new Int32Array(n), next = new Int32Array(n), qn = 0, changed = 0;
  for (let p = 0; p < n; p++) if (data[p * 4 + 3] > 0) { seen[p] = 1; q[qn++] = p; }
  if (qn === 0 || qn === n) return 0;
  while (qn) {
    let nn = 0;
    for (let i = 0; i < qn; i++) {
      const p = q[i], x = p % width, y = (p - x) / width;
      for (let k = 0; k < 4; k++) {
        const X = k === 0 ? x + 1 : k === 1 ? x - 1 : x, Y = k === 2 ? y + 1 : k === 3 ? y - 1 : y;
        if (X < 0 || Y < 0 || X >= width || Y >= height) continue;
        const t = Y * width + X;
        if (seen[t]) continue;
        seen[t] = 1; data[t * 4] = data[p * 4]; data[t * 4 + 1] = data[p * 4 + 1]; data[t * 4 + 2] = data[p * 4 + 2];
        next[nn++] = t; changed++;
      }
    }
    [q, next] = [next, q]; qn = nn;
  }
  return changed;
}

// Decode a source image (JPEG, PNG or WebP) and resize it the way its slot needs:
//   color (srgb): averaged in linear light (sharp's scRGB pipeline), back to 8-bit sRGB;
//   normal: averaged as linear values, then every texel renormalized to a unit vector;
//   other data (linear): averaged as linear values.
// Returns { png, width, height, channels, srcWidth, srcHeight, hasAlpha, resolutionLoss }; resolutionLoss says
// what the resize alone costs (the codec metrics compare against the resized PNG, so they can't).
async function resizeTexture(imageBytes, { maxSize, kind, cacheDir, cacheKey: key0, bleed = false }) {
  const cacheKey = `${key0}-${RESIZE_VERSION}${bleed ? '-bleed' : ''}`;
  if (cacheDir) {
    const f = path.join(cacheDir, `${cacheKey}.png`), j = path.join(cacheDir, `${cacheKey}.json`);
    if (fs.existsSync(f) && fs.existsSync(j)) return { ...JSON.parse(await fsp.readFile(j, 'utf8')), png: await fsp.readFile(f) };
  }
  const img = sharp(Buffer.from(imageBytes), { limitInputPixels: false, unlimited: true });
  const meta = await img.metadata();
  if (!meta.width || !meta.height) throw new AssetError('unreadable texture image');
  let hasAlpha = false;
  if (meta.hasAlpha) {
    const st = await sharp(Buffer.from(imageBytes), { limitInputPixels: false }).stats();
    hasAlpha = st.channels[st.channels.length - 1].min < 255;
  }
  const [tw, th] = targetSize(meta.width, meta.height, maxSize);
  const resize = { width: tw, height: th, fit: 'fill', kernel: 'lanczos3' };
  let pipe = sharp(Buffer.from(imageBytes), { limitInputPixels: false, unlimited: true });
  if (!hasAlpha) pipe = pipe.removeAlpha();
  if (meta.channels < 3) pipe = pipe.toColourspace('srgb');
  let png;
  if (kind === 'color') {
    const needs = tw !== meta.width || th !== meta.height;
    png = needs
      ? await pipe.pipelineColourspace('scrgb').resize(resize).toColourspace('srgb').png({ compressionLevel: 9 }).toBuffer()
      : await pipe.png({ compressionLevel: 9 }).toBuffer();
  } else {
    const needs = tw !== meta.width || th !== meta.height;
    const resized = needs ? pipe.resize(resize) : pipe;
    if (kind === 'normal') {
      const { data, info } = await resized.raw().toBuffer({ resolveWithObject: true });
      const ch = info.channels;
      for (let i = 0; i < data.length; i += ch) {
        const x = data[i] / 127.5 - 1, y = data[i + 1] / 127.5 - 1, z = data[i + 2] / 127.5 - 1;
        const l = Math.hypot(x, y, z) || 1;
        data[i] = Math.round((x / l + 1) * 127.5); data[i + 1] = Math.round((y / l + 1) * 127.5); data[i + 2] = Math.round((z / l + 1) * 127.5);
      }
      png = await sharp(data, { raw: { width: info.width, height: info.height, channels: ch } }).png({ compressionLevel: 9 }).toBuffer();
    } else {
      png = await resized.png({ compressionLevel: 9 }).toBuffer();
    }
  }
  const out = { width: tw, height: th, channels: hasAlpha ? 4 : 3, srcWidth: meta.width, srcHeight: meta.height, hasAlpha, bled: 0 };
  out.resolutionLoss = await resolutionLoss(imageBytes, png, meta, kind);
  if (bleed && hasAlpha && kind === 'color') {
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    out.bled = bleedAlpha(data, info.width, info.height);
    if (out.bled) png = await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ compressionLevel: 9 }).toBuffer();
  }
  if (cacheDir) {
    // written under a temporary name and renamed, so another run (or a variant of the same source in this run)
    // never reads a half-written file
    await fsp.mkdir(cacheDir, { recursive: true });
    const put = async (name, data) => {
      const tmp = path.join(cacheDir, `.${name}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
      await fsp.writeFile(tmp, data);
      await fsp.rename(tmp, path.join(cacheDir, name));
    };
    await put(`${cacheKey}.png`, png);
    await put(`${cacheKey}.json`, JSON.stringify(out));
  }
  return { ...out, png };
}

// What the resize alone loses: the resized texture scaled back up to the source's own size and compared with the
// source there, as RGB PSNR and luma SSIM (a source over 8192 x 8192 texels is compared at that many texels, still
// above any size it is cut to). Identical images say so (identical: true, psnr "inf"). Reported, not judged: the
// renders judge what the loss looks like on the model.
const RESLOSS_MAX_TEXELS = 8192 * 8192;
async function resolutionLoss(imageBytes, resizedPng, meta, kind) {
  const W = meta.width, H = meta.height, rm = await sharp(resizedPng).metadata();
  if (rm.width === W && rm.height === H) return { atSize: [W, H], resized: false, identical: true };
  const s = Math.min(1, Math.sqrt(RESLOSS_MAX_TEXELS / (W * H))), w = Math.round(W * s), h = Math.round(H * s);
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'resloss-'));
  try {
    const a = path.join(tmp, 'a.rgb'), b = path.join(tmp, 'b.rgb');
    let src = sharp(Buffer.from(imageBytes), { limitInputPixels: false, unlimited: true }).removeAlpha().toColourspace('srgb');
    if (s < 1) src = kind === 'color' ? src.pipelineColourspace('scrgb').resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).toColourspace('srgb') : src.resize(w, h, { fit: 'fill', kernel: 'lanczos3' });
    const ra = await src.raw().toBuffer({ resolveWithObject: true });
    const rb = await sharp(resizedPng, { limitInputPixels: false, unlimited: true }).removeAlpha().toColourspace('srgb').resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer({ resolveWithObject: true });
    if (ra.info.channels !== 3 || rb.info.channels !== 3 || ra.info.width !== w || rb.info.width !== w || ra.info.height !== h || rb.info.height !== h) throw new AssetError('resolution loss: the two images did not come out the same size');
    await fsp.writeFile(a, ra.data); await fsp.writeFile(b, rb.data);
    const raw = ['-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', `${w}x${h}`];
    const fc = '[0:v]split=2[a1][a2];[1:v]split=2[b1][b2];[a1]format=gbrp[ag];[b1]format=gbrp[bg];[ag][bg]psnr;[a2]format=yuv444p[ay];[b2]format=yuv444p[by];[ay][by]ssim';
    const { stderr } = await run(TOOLS.ffmpeg, ['-hide_banner', '-nostats', ...raw, '-i', a, ...raw, '-i', b, '-filter_complex', fc, '-f', 'null', '-']);
    const psnr = parseMetricLine(stderr, 'PSNR')[0]?.average, ssimY = parseMetricLine(stderr, 'SSIM').find((x) => 'Y' in x)?.Y;
    if (psnr == null || ssimY == null) throw new AssetError('resolution loss: ffmpeg printed no PSNR or SSIM');
    const identical = psnr === Infinity;
    return { atSize: [w, h], sourceSize: [W, H], resized: true, psnr: identical ? 'inf' : round(psnr, 2), ssimY: round(ssimY, 4), identical };
  } finally { await fsp.rm(tmp, { recursive: true, force: true }); }
}

// Each channel's mean, as 0..1 (color channels also averaged in linear light, for the factors that replace a
// dropped color texture; data channels as stored), and its standard deviation (0..255), over a 512 x 512 copy: the
// factors a dropped texture leaves (dropTextureSlots) and the report (whether it is flat: channelRanges). Channels
// are R, G, B and A where it has alpha: a grey source's one channel stands for R, G and B, as a GPU samples it.
async function channelStats(imageBytes, kind) {
  const { data, info } = await sharp(Buffer.from(imageBytes), { limitInputPixels: false, unlimited: true })
    .resize(512, 512, { fit: 'fill', kernel: 'cubic' }).raw().toBuffer({ resolveWithObject: true });
  const ch = info.channels, n = data.length / ch;
  const grey = ch <= 2, out = grey ? ch + 2 : ch; // grey: R, G, B from its one channel, then its alpha
  const toLin = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const mean = new Array(ch).fill(0), sq = new Array(ch).fill(0), lin = new Array(ch).fill(0);
  const logical = (c) => (grey ? (c === 0 ? 0 : 3) : c); // the first logical channel each raw one stands for
  for (let i = 0; i < data.length; i += ch) for (let c = 0; c < ch; c++) { const v = data[i + c]; mean[c] += v; sq[c] += v * v; lin[c] += logical(c) < 3 ? toLin(v) : v / 255; }
  const pick = (a) => (grey ? [a[0], a[0], a[0], ...(ch > 1 ? [a[1]] : [])] : a);
  return {
    mean: pick(mean.map((m) => m / n / 255)),
    meanLinear: pick(lin.map((m) => m / n)),
    std: pick(mean.map((m, c) => Math.sqrt(Math.max(0, sq[c] / n - (m / n) ** 2)))),
    channels: out,
    kind,
  };
}

// Each channel's lowest and highest value over every texel of the source at its full resolution, in 8-bit levels
// (a 16-bit source's values over 257), as [R, G, B, A] (A null without alpha; a grey source's one channel stands for
// R, G and B): what drop if_flat decides from (FLAT_LEVELS). Kept by the image's sha256 for the run, since every
// trial copy of a model reads the same source images.
const rangeMemo = new Map();
function channelRanges(imageBytes) {
  const key = sha256(imageBytes);
  if (!rangeMemo.has(key)) rangeMemo.set(key, (async () => {
    const open = () => sharp(Buffer.from(imageBytes), { limitInputPixels: false, unlimited: true });
    const [meta, st] = await Promise.all([open().metadata(), open().stats()]);
    const scale = meta.depth === 'ushort' ? 257 : 1;
    const ch = st.channels.map((c) => ({ min: round(c.min / scale, 2), max: round(c.max / scale, 2) }));
    const grey = ch.length <= 2;
    return (grey ? [ch[0], ch[0], ch[0], ch[1] ?? null] : [ch[0], ch[1], ch[2], ch[3] ?? null]).map((c) => (c ? { ...c, range: round(c.max - c.min, 2) } : null));
  })().catch((e) => { rangeMemo.delete(key); throw e; }));
  return rangeMemo.get(key);
}

// drop: if_flat drops a texture only when every channel its slots use holds one value: its highest and lowest texel
// at most this many 8-bit levels apart (a little encoding noise). A texture with any mark on it keeps its texels,
// however small the mark (a 4 x 4 decal on 512 x 512 moves a 512 px copy's standard deviation by under 2 levels).
const FLAT_LEVELS = 4;

function ktxEnv() { return { ...process.env, PATH: `${path.join(HOME, '.local/bin')}:${process.env.PATH}` }; }

// Encode a PNG to KTX2 (Basis Universal), with a full mip chain. colorSpace: 'srgb' | 'linear'.
async function encodeKtx2(pngFile, ktxFile, s, { colorSpace, channels, wrap, threads, isNormal }) {
  if (!TOOLS.ktx) throw new Error('ktx (KTX-Software) not found');
  const fmt = `R8G8B8${channels === 4 ? 'A8' : ''}_${colorSpace === 'srgb' ? 'SRGB' : 'UNORM'}`;
  const args = ['create', '--format', fmt, '--assign-tf', colorSpace === 'srgb' ? 'srgb' : 'linear', '--assign-primaries', colorSpace === 'srgb' ? 'bt709' : 'none'];
  if (s.mipmaps !== false) args.push('--generate-mipmap', '--mipmap-filter', s.mipmap_filter || 'lanczos4', '--mipmap-wrap', wrap || 'clamp');
  if (s.codec === 'etc1s') {
    args.push('--encode', 'basis-lz', '--qlevel', String(s.quality), '--clevel', String(s.effort));
    // KTX-Software issue 600 / glTF-Transform: RDO smears normal maps, so it stays off for them
    if (isNormal) args.push('--no-endpoint-rdo', '--no-selector-rdo');
  } else {
    args.push('--encode', 'uastc', '--uastc-quality', String(s.level));
    if (s.rdo) args.push('--uastc-rdo', '--uastc-rdo-l', String(s.rdo), '--uastc-rdo-m');
    if (s.zstd) args.push('--zstd', String(s.zstd));
  }
  const recorded = ['ktx', ...args];
  args.push('--threads', String(Math.max(1, threads)), pngFile, ktxFile);
  await run(TOOLS.ktx, args, { env: ktxEnv() });
  const v = await run(TOOLS.ktx, ['validate', '--gltf-basisu', '--format', 'json', ktxFile], { env: ktxEnv() }).catch((e) => ({ stdout: JSON.stringify({ error: e.message }) }));
  let report; try { report = JSON.parse(v.stdout); } catch { report = { raw: v.stdout }; }
  const errors = (report.messages || []).filter((m) => m.type === 'error');
  if (report.error || errors.length) throw new AssetError(`ktx validate --gltf-basisu ${path.basename(ktxFile)}: ${report.error || errors.map((m) => m.message).join('; ')}`);
  return { args: recorded, validate: report };
}

async function decodeKtx2(ktxFile, pngFile) {
  await run(TOOLS.ktx, ['extract', '--transcode', 'rgba8', ktxFile, pngFile], { env: ktxEnv() });
  return pngFile;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Texture quality: PSNR and SSIM (ffmpeg), normal angle error, side-by-side crops                       */
/* ----------------------------------------------------------------------------------------------------- */

function parseMetricLine(text, tag) {
  const out = [];
  for (const line of text.split('\n')) {
    const i = line.indexOf(`] ${tag} `);
    if (i < 0) continue;
    const vals = {};
    for (const m of line.slice(i + tag.length + 3).matchAll(/([A-Za-z]+):(inf|-?nan|[-\d.]+)/g)) vals[m[1]] = m[2] === 'inf' ? Infinity : /nan/.test(m[2]) ? NaN : +m[2];
    out.push(vals);
  }
  return out;
}

// ffmpeg's SSIM works on 8x8 windows (4 px apart), so it needs an image at least 8 px on each side: below that it
// prints nan or 0 (measured 2026-11-03, ffmpeg 9.0.2: 1-7 px on a side gives nan or 0.000000, 8x8 and up a score).
const SSIM_MIN_SIDE = 8;

// SSIM in one window over the whole image, for an image under SSIM_MIN_SIDE on a side: ffmpeg's own formula (its
// ssim filter, from x264: sums over the window's N pixels, c1 = (0.01 x 255)^2 x N and c2 = (0.03 x 255)^2 x N x
// (N - 1), each rounded to a whole number as ffmpeg rounds them for its N = 64), so at 8 x 8, one window, it gives
// ffmpeg's score. One pixel has no contrast or structure, so there it is the luminance term alone.
export function windowSsim(a, b) {
  const N = a.length;
  let s1 = 0, s2 = 0, ss = 0, s12 = 0;
  for (let i = 0; i < N; i++) { s1 += a[i]; s2 += b[i]; ss += a[i] * a[i] + b[i] * b[i]; s12 += a[i] * b[i]; }
  const c1 = Math.round(0.01 * 0.01 * 255 * 255 * N), c2 = Math.round(0.03 * 0.03 * 255 * 255 * N * (N - 1));
  const lum = (2 * s1 * s2 + c1) / (s1 * s1 + s2 * s2 + c1);
  if (N === 1) return lum;
  const vars = ss * N - s1 * s1 - s2 * s2, covar = s12 * N - s1 * s2;
  return (lum * (2 * covar + c2)) / (vars + c2);
}

// The planes ffmpeg's metrics see: R, G and B as its gbrp conversion gives them, and luma as its yuv444p conversion
// gives it (8 bits each).
async function ffmpegPlanes(file) {
  const raw = async (fmt) => (await run(TOOLS.ffmpeg, ['-v', 'error', '-i', file, '-vf', `format=${fmt}`, '-frames:v', '1', '-f', 'rawvideo', '-'], { encoding: 'buffer' })).stdout;
  const [gbr, yuv] = await Promise.all([raw('gbrp'), raw('yuv444p')]);
  const n = gbr.length / 3;
  return { g: gbr.subarray(0, n), b: gbr.subarray(n, 2 * n), r: gbr.subarray(2 * n), y: yuv.subarray(0, n) };
}

// PSNR (ffmpeg, per channel and averaged) and SSIM (ffmpeg: per channel, their mean and luma) of a decoded image
// against its reference. An image under SSIM_MIN_SIDE on a side gets its SSIM from windowSsim on the planes ffmpeg's
// own conversions give, marked ssimWindow: 'whole image'. A metric that ffmpeg doesn't give comes back undefined (or
// NaN), which metricProblems turns into a failure.
async function imageMetrics(refPng, decPng) {
  const fc = '[0:v]split=3[a1][a2][a3];[1:v]split=3[b1][b2][b3];[a1]format=gbrp[ag1];[b1]format=gbrp[bg1];[ag1][bg1]psnr;'
    + '[a2]format=gbrp[ag2];[b2]format=gbrp[bg2];[ag2][bg2]ssim;[a3]format=yuv444p[ay];[b3]format=yuv444p[by];[ay][by]ssim';
  const { stderr } = await run(TOOLS.ffmpeg, ['-hide_banner', '-nostats', '-i', refPng, '-i', decPng, '-filter_complex', fc, '-f', 'null', '-']);
  const psnr = parseMetricLine(stderr, 'PSNR')[0] || {};
  const ssims = parseMetricLine(stderr, 'SSIM');
  const rgb = ssims.find((s) => 'R' in s || 'G' in s) || {};
  const yuv = ssims.find((s) => 'Y' in s) || {};
  const out = {
    psnr: { r: round(psnr.r, 2), g: round(psnr.g, 2), b: round(psnr.b, 2), average: round(psnr.average, 2) },
    ssim: { r: round(rgb.R, 4), g: round(rgb.G, 4), b: round(rgb.B, 4), all: round(rgb.All, 4), y: round(yuv.Y, 4) },
  };
  const meta = await sharp(refPng).metadata();
  if (Math.min(meta.width, meta.height) < SSIM_MIN_SIDE) {
    const [A, B] = await Promise.all([ffmpegPlanes(refPng), ffmpegPlanes(decPng)]);
    if (A.y.length !== B.y.length || A.y.length !== meta.width * meta.height) throw new AssetError(`${path.basename(decPng)}: ${B.y.length} texels against ${A.y.length}`);
    const [r, g, b, y] = ['r', 'g', 'b', 'y'].map((k) => windowSsim(A[k], B[k]));
    out.ssim = { r: round(r, 4), g: round(g, 4), b: round(b, 4), all: round((r + g + b) / 3, 4), y: round(y, 4) };
    out.ssimWindow = 'whole image';
  }
  return out;
}

async function rawRGB(file) {
  const { data, info } = await sharp(file, { limitInputPixels: false }).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  if (info.channels !== 3) throw new AssetError(`${path.basename(file)}: expected 3 channels, got ${info.channels}`);
  return { data, width: info.width, height: info.height, ch: info.channels };
}

function normalAngles(ref, dec) {
  const n = ref.width * ref.height, ang = new Float32Array(n);
  for (let p = 0, i = 0; p < n; p++, i += 3) {
    const ax = ref.data[i] / 127.5 - 1, ay = ref.data[i + 1] / 127.5 - 1, az = ref.data[i + 2] / 127.5 - 1;
    const bx = dec.data[i] / 127.5 - 1, by = dec.data[i + 1] / 127.5 - 1, bz = dec.data[i + 2] / 127.5 - 1;
    const d = (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1);
    ang[p] = Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
  }
  const sorted = Float32Array.from(ang).sort();
  let sum = 0; for (const a of ang) sum += a;
  return { meanDeg: round(sum / n, 3), p95Deg: round(sorted[Math.floor(n * 0.95)], 2), p99Deg: round(sorted[Math.floor(n * 0.99)], 2), maxDeg: round(sorted[n - 1], 2) };
}

// The chain's reference: every level from level 0 by repeated lanczos3 halving (one level from the one above), in
// floating point, one channel at a time, so nothing but the filter and the edges stands between it and the
// texels: sRGB color channels filtered in linear light, everything else as stored, normal maps renormalized at
// each level's output, alpha on its own and RGB never weighted by it (as ktx filters). At the edges it reads the
// texture as its sampler does, with the encode's own --mipmap-wrap: wrap (repeat), reflect (mirror, the edge
// texel repeated) or clamp. Each output texel's center maps to (i + 0.5) x factor - 0.5 in the level above, and
// the kernel is stretched by the factor (2, or less where a side reaches 1).
const SRGB_TO_LINEAR = Float32Array.from({ length: 256 }, (_, v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
function linearToSrgb8(v) { v = v <= 0 ? 0 : v >= 1 ? 1 : v; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
function lanczos3(x) { if (x === 0) return 1; if (Math.abs(x) >= 3) return 0; const p = Math.PI * x; return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p); }
function edgeTexel(j, n, wrap) {
  if (wrap === 'wrap') return ((j % n) + n) % n;
  if (wrap === 'reflect') { const p = 2 * n, k = ((j % p) + p) % p; return k < n ? k : p - 1 - k; }
  return j < 0 ? 0 : j >= n ? n - 1 : j;
}
function axisWeights(n, m, wrap) {
  const f = n / m, s = Math.max(1, f), sup = 3 * s, idx = [], wt = [], first = new Int32Array(m), count = new Int32Array(m);
  for (let i = 0; i < m; i++) {
    const c = (i + 0.5) * f - 0.5;
    first[i] = idx.length;
    let sum = 0;
    for (let j = Math.ceil(c - sup); j <= Math.floor(c + sup); j++) { const w = lanczos3((j - c) / s); if (w === 0) continue; idx.push(edgeTexel(j, n, wrap)); wt.push(w); sum += w; }
    count[i] = idx.length - first[i];
    for (let t = first[i]; t < idx.length; t++) wt[t] /= sum;
  }
  return { idx: Int32Array.from(idx), wt: Float64Array.from(wt), first, count };
}
function resamplePlane(src, W, H, w, h, wrap) {
  const ax = axisWeights(W, w, wrap), ay = axisWeights(H, h, wrap), tmp = new Float32Array(w * H), out = new Float32Array(w * h);
  for (let y = 0; y < H; y++) for (let i = 0; i < w; i++) {
    let s = 0;
    for (let t = ax.first[i], e = t + ax.count[i]; t < e; t++) s += ax.wt[t] * src[y * W + ax.idx[t]];
    tmp[y * w + i] = s;
  }
  for (let j = 0; j < h; j++) for (let t = ay.first[j], e = t + ay.count[j]; t < e; t++) {
    const wv = ay.wt[t], r = ay.idx[t] * w, o = j * w;
    for (let i = 0; i < w; i++) out[o + i] += wv * tmp[r + i];
  }
  return out;
}
// levels 1 to levels - 1 of an 8-bit image (ch channels, 3 or 4), each as a Buffer of ch channels
export function mipReference(data, W, H, ch, levels, { wrap = 'clamp', srgb = false, normal = false } = {}) {
  const out = [], sizes = [];
  for (let l = 1; l < levels; l++) { sizes.push([Math.max(1, W >> l), Math.max(1, H >> l)]); out.push(Buffer.alloc(sizes[l - 1][0] * sizes[l - 1][1] * ch)); }
  const normals = [];
  for (let c = 0; c < ch; c++) {
    const lin = srgb && c < 3;
    let cur = new Float32Array(W * H), cw = W, chh = H;
    for (let p = 0; p < W * H; p++) cur[p] = lin ? SRGB_TO_LINEAR[data[p * ch + c]] : data[p * ch + c] / 255;
    for (let l = 1; l < levels; l++) {
      const [w, h] = sizes[l - 1];
      cur = resamplePlane(cur, cw, chh, w, h, wrap); cw = w; chh = h;
      if (normal && c < 3) { (normals[l] ||= [])[c] = cur; continue; }
      const o = out[l - 1];
      for (let p = 0; p < w * h; p++) o[p * ch + c] = lin ? linearToSrgb8(cur[p]) : Math.max(0, Math.min(255, Math.round(cur[p] * 255)));
    }
  }
  if (normal) for (let l = 1; l < levels; l++) {
    const [x, y, z] = normals[l], o = out[l - 1];
    for (let p = 0; p < x.length; p++) {
      const a = x[p] * 2 - 1, b = y[p] * 2 - 1, d = z[p] * 2 - 1, len = Math.hypot(a, b, d) || 1;
      o[p * ch] = Math.round((a / len + 1) * 127.5); o[p * ch + 1] = Math.round((b / len + 1) * 127.5); o[p * ch + 2] = Math.round((d / len + 1) * 127.5);
    }
  }
  return out;
}

// The KTX2's own mip levels, every one it holds below level 0 (down to 1 x 1): what an engine samples once the
// texture is minified (the renders can't show them: Blender builds its own mips from level 0). Two measurements at
// each level (QUALITY_WHY.mip). The codec: the decoded level against the same level of an uncompressed KTX2 made with
// the encode's own chain settings (its ktx create arguments up to the codec), so the codec alone. The chain: that
// uncompressed level against the same level of an independent lanczos3 chain of the encoded PNG (mipReference).
// PSNR and luma SSIM for color (a level under 8 px on a side gets windowSsim, as imageMetrics gives it), angle error
// for normal maps, PSNR per used channel for data, and alpha on its own where the texture has it. The levels are
// read from the KTX2 itself (its header's level count, and every level ktx extract gives), so none is left out.
export function ktx2LevelCount(header) {
  if (header.length < 44 || header.toString('latin1', 1, 7) !== 'KTX 20') throw new AssetError('not a KTX2 file');
  return Math.max(1, header.readUInt32LE(40));
}
export async function mipMetrics(ktxFile, refPng, kind, used, work, encArgs) {
  const fh = await fsp.open(ktxFile, 'r');
  let header;
  try { header = Buffer.alloc(48); await fh.read(header, 0, 48, 0); } finally { await fh.close(); }
  const levels = ktx2LevelCount(header);
  if (levels < 2) return [];
  const tag = path.basename(ktxFile, '.ktx2');
  const codecAt = encArgs.indexOf('--encode'), fmtAt = encArgs.indexOf('--format'), wrapAt = encArgs.indexOf('--mipmap-wrap');
  if (encArgs[1] !== 'create' || codecAt < 0 || fmtAt < 0) throw new Error(`mip check: unexpected ktx arguments ${encArgs.join(' ')}`);
  const wrap = wrapAt >= 0 ? encArgs[wrapAt + 1] : 'clamp';
  const plainCh = /A8_/.test(encArgs[fmtAt + 1]) ? 4 : 3; // the uncompressed KTX2's texels, as its --format stores them
  const plainKtx = path.join(work, `${tag}.mips-plain.ktx2`);
  const decDir = path.join(work, `${tag}.mips-dec`), plainDir = path.join(work, `${tag}.mips-plain`);
  await run(TOOLS.ktx, [...encArgs.slice(1, codecAt), '--levels', String(levels), refPng, plainKtx], { env: ktxEnv() });
  const measure = async (a, b) => {
    if (kind === 'normal') return { normal: normalAngles(await rawRGB(a), await rawRGB(b)) };
    const im = await imageMetrics(a, b);
    const w = im.ssimWindow ? { ssimWindow: im.ssimWindow } : {};
    if (kind === 'color') return { psnr: im.psnr.average, ssimY: im.ssim.y, ...w };
    const byChannel = [im.psnr.r, im.psnr.g, im.psnr.b];
    return { psnrByChannel: byChannel, psnr: Math.min(...[...used].filter((c) => c < 3).map((c) => byChannel[c])) };
  };
  const src = await sharp(refPng, { limitInputPixels: false }).raw().toBuffer({ resolveWithObject: true });
  const W = src.info.width, H = src.info.height, ch = src.info.channels;
  if (ch !== 3 && ch !== 4) throw new AssetError(`${path.basename(refPng)}: ${ch} channels, expected RGB or RGBA`);
  const refs = mipReference(src.data, W, H, ch, levels, { wrap, srgb: kind === 'color', normal: kind === 'normal' });
  const out = [];
  try {
    // every level of both files at once, as raw texels: the decoded KTX2 as RGBA, the uncompressed one as stored
    await run(TOOLS.ktx, ['extract', '--level', 'all', '--transcode', 'rgba8', '--raw', ktxFile, decDir], { env: ktxEnv() });
    await run(TOOLS.ktx, ['extract', '--level', 'all', '--raw', plainKtx, plainDir], { env: ktxEnv() });
    const levelFile = (dir, l) => path.join(dir, `output_level${l}.raw`);
    for (const [dir, what] of [[decDir, path.basename(ktxFile)], [plainDir, 'the uncompressed chain']]) {
      const have = (await fsp.readdir(dir)).filter((f) => /^output_level\d+\.raw$/.test(f)).length;
      if (have !== levels) throw new AssetError(`${what}: ktx extract gave ${have} levels, the KTX2 holds ${levels}`);
    }
    for (let l = 1; l < levels; l++) {
      const w = Math.max(1, W >> l), h = Math.max(1, H >> l);
      const dec = path.join(work, `${tag}.mip${l}.png`), plain = path.join(work, `${tag}.mip${l}-plain.png`), ref = path.join(work, `${tag}.mip${l}-ref.png`);
      for (const [file, png, c, what] of [[levelFile(decDir, l), dec, 4, path.basename(ktxFile)], [levelFile(plainDir, l), plain, plainCh, 'the uncompressed chain']]) {
        const raw = await fsp.readFile(file);
        if (raw.length !== w * h * c) throw new AssetError(`${what} mip level ${l}: ${raw.length} bytes, expected ${w}x${h}x${c}`);
        await sharp(raw, { raw: { width: w, height: h, channels: c } }).png({ compressionLevel: 1 }).toFile(png);
      }
      let refPipe = sharp(refs[l - 1], { raw: { width: w, height: h, channels: ch } });
      if (ch === 4) refPipe = refPipe.removeAlpha();
      await refPipe.png({ compressionLevel: 1 }).toFile(ref);
      const lv = { level: l, size: [w, h], codec: await measure(plain, dec), chain: await measure(ref, plain) };
      if (ch === 4) {
        const refA = Buffer.alloc(w * h);
        for (let p = 0; p < w * h; p++) refA[p] = refs[l - 1][p * 4 + 3];
        const plainA = await alphaChannel(plain);
        lv.codec.alpha = alphaCompare(plainA, await alphaChannel(dec));
        lv.chain.alpha = alphaCompare(refA, plainA);
      }
      out.push(lv);
      refs[l - 1] = null;
      await Promise.all([dec, plain, ref].map((f) => fsp.rm(f, { force: true })));
    }
  } finally {
    await Promise.all([plainKtx, decDir, plainDir].map((f) => fsp.rm(f, { recursive: true, force: true })));
  }
  return out;
}

// Mip filters whose chains are judged: the lanczos3 reference (mipReference) is measured to match their chains within
// the chain guards at every level (QUALITY_WHY.mip). box, tent, bell, b-spline and mitchell blur more than lanczos3 by
// design, so their chains are measured and reported but not judged; the codec check is judged whatever the filter.
// lanczos6 and catmullrom, whose chains part from lanczos3 at the smaller levels, are not accepted (REFUSED_MIP_FILTERS):
// every filter the tool accepts is judged at every level (the codec with every one, the chain with these three), and
// no asset uses those two. If one is ever needed, it comes back with guards measured on real assets then.
const CHAIN_JUDGED_FILTERS = ['lanczos3', 'lanczos4', 'kaiser'];

// The mip levels against their guards (QUALITY_WHY.mip): the codec's own loss at each level, and the
// uncompressed chain against an independent lanczos3 chain (a broken chain: wrong color space, filter or wrap)
export function judgeMips(kind, mips, q = QUALITY, filter = 'lanczos4') {
  const flags = [], g = q.mip, judgeChain = CHAIN_JUDGED_FILTERS.includes(filter);
  for (const m of mips || []) {
    const at = `mip level ${m.level} (${m.size[0]}x${m.size[1]})`, c = m.codec, h = m.chain;
    const chain = '(its uncompressed level against an independent lanczos3 chain: the mip chain)';
    if (kind === 'normal') {
      if (c.normal.meanDeg > g.codecNormalMeanDeg) flags.push(`${at}: mean normal error ${c.normal.meanDeg} deg > ${g.codecNormalMeanDeg} (the codec)`);
      if (judgeChain && h.normal.p99Deg > g.chainNormalP99Deg) flags.push(`${at}: p99 normal error ${h.normal.p99Deg} deg > ${g.chainNormalP99Deg} ${chain}`);
    } else if (kind === 'color') {
      if (c.psnr < g.codecColorPsnr) flags.push(`${at}: PSNR ${c.psnr} dB < ${g.codecColorPsnr} (the codec)`);
      const ssimGuard = c.ssimWindow ? g.codecColorSsimYSmall : g.codecColorSsimY;
      if (c.ssimY < ssimGuard) flags.push(`${at}: luma SSIM ${c.ssimY}${c.ssimWindow ? ' (one window over the whole level)' : ''} < ${ssimGuard} (the codec)`);
      if (judgeChain && h.psnr < g.chainColorPsnr) flags.push(`${at}: PSNR ${h.psnr} dB < ${g.chainColorPsnr} ${chain}`);
    } else {
      if (c.psnr < g.codecDataPsnr) flags.push(`${at}: PSNR ${c.psnr} dB < ${g.codecDataPsnr} in the lowest used channel (the codec)`);
      if (judgeChain && h.psnr < g.chainDataPsnr) flags.push(`${at}: PSNR ${h.psnr} dB < ${g.chainDataPsnr} in the lowest used channel ${chain}`);
    }
    if (c.alpha && c.alpha.psnr < g.codecAlphaPsnr) flags.push(`${at}: alpha PSNR ${c.alpha.psnr} dB < ${g.codecAlphaPsnr} (the codec)`);
    // the alpha chain: chainAlphaPsnr at levels 1 to 3, chainAlphaPsnrBelow3 at every level below them (QUALITY_WHY.mip)
    const alphaGuard = m.level > 3 ? g.chainAlphaPsnrBelow3 : g.chainAlphaPsnr;
    if (judgeChain && h.alpha && h.alpha.psnr < alphaGuard) flags.push(`${at}: alpha PSNR ${h.alpha.psnr} dB < ${alphaGuard} ${chain}`);
  }
  return flags;
}

// Blotches: ETC1S shares one color pair across many blocks, which shows on smooth areas (a cheek, a painted wall)
// as patches of shifted color that whole-image PSNR barely sees. Measured only where the source is smooth (5x5
// luma standard deviation < 3, luma > 40): the mean change of the two chroma differences R-G and B-G, and the
// 99.9th percentile of the RMS error of fully smooth 4x4 blocks.
export function smoothRegionMetrics(ref, dec) {
  const W = ref.width, H = ref.height, n = W * H, rc = ref.ch, dc = dec.ch;
  const S = (W + 1) * (H + 1), I = new Float64Array(S), I2 = new Float64Array(S);
  for (let y = 0; y < H; y++) {
    let r1 = 0, r2 = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * rc, v = 0.2126 * ref.data[i] + 0.7152 * ref.data[i + 1] + 0.0722 * ref.data[i + 2];
      r1 += v; r2 += v * v;
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + r1; I2[(y + 1) * (W + 1) + x + 1] = I2[y * (W + 1) + x + 1] + r2;
    }
  }
  const smooth = new Uint8Array(n);
  let ns = 0, crg = 0, cbg = 0;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const a = (y - 2) * (W + 1) + (x - 2), b = (y - 2) * (W + 1) + (x + 3), c = (y + 3) * (W + 1) + (x - 2), d = (y + 3) * (W + 1) + (x + 3);
    const s1 = I[d] - I[b] - I[c] + I[a], s2 = I2[d] - I2[b] - I2[c] + I2[a], m = s1 / 25, sd = Math.sqrt(Math.max(0, s2 / 25 - m * m));
    if (sd < 3 && m > 40) {
      const p = y * W + x, i = p * rc, j = p * dc;
      smooth[p] = 1; ns++;
      crg += Math.abs((ref.data[i] - ref.data[i + 1]) - (dec.data[j] - dec.data[j + 1]));
      cbg += Math.abs((ref.data[i + 2] - ref.data[i + 1]) - (dec.data[j + 2] - dec.data[j + 1]));
    }
  }
  const blocks = [];
  for (let by = 0; by + 4 <= H; by += 4) for (let bx = 0; bx + 4 <= W; bx += 4) {
    let all = true, se = 0;
    for (let y = by; y < by + 4 && all; y++) for (let x = bx; x < bx + 4; x++) {
      const p = y * W + x; if (!smooth[p]) { all = false; break; }
      for (let c = 0; c < 3; c++) { const e = ref.data[p * rc + c] - dec.data[p * dc + c]; se += e * e; }
    }
    if (all) blocks.push(Math.sqrt(se / 48));
  }
  blocks.sort((a, b) => a - b);
  return {
    smoothPct: round(100 * ns / n, 1), texels: ns, blocks: blocks.length,
    chromaRG: round(ns ? crg / ns : 0, 3), chromaBG: round(ns ? cbg / ns : 0, 3), chroma: round(ns ? Math.max(crg, cbg) / ns : 0, 3),
    blockRmsP999: round(blocks.length ? blocks[Math.min(blocks.length - 1, Math.floor(blocks.length * 0.999))] : 0, 2),
    blockRmsMax: round(blocks.length ? blocks[blocks.length - 1] : 0, 2),
  };
}

// Metal-rough maps per texel (G roughness, B metalness): the share of texels whose roughness moved by more than
// 0.1, and whose metal class flipped (B on the other side of 0.5). PSNR averages these away.
export function mrTexelMetrics(ref, dec) {
  const n = ref.width * ref.height, rc = ref.ch, dc = dec.ch;
  let rough = 0, flip = 0, sumG = 0;
  for (let p = 0; p < n; p++) {
    const dg = Math.abs(ref.data[p * rc + 1] - dec.data[p * dc + 1]);
    sumG += dg; if (dg > 25.5) rough++;
    if ((ref.data[p * rc + 2] > 127.5) !== (dec.data[p * dc + 2] > 127.5)) flip++;
  }
  return { roughnessMeanErr: round(sumG / n / 255, 4), roughnessOffPct: round(100 * rough / n, 2), metalFlipPct: round(100 * flip / n, 3) };
}

// Alpha channel PSNR (and largest error) of a texture with alpha, decoded against the resized source.
async function alphaMetrics(refPng, decPng) { return alphaCompare(await alphaChannel(refPng), await alphaChannel(decPng)); }
async function alphaChannel(file) { return sharp(file, { limitInputPixels: false }).ensureAlpha().extractChannel(3).raw().toBuffer(); }
function alphaCompare(a, b) {
  if (a.length !== b.length) throw new AssetError(`alpha check: ${a.length} texels against ${b.length}`);
  let se = 0, mx = 0, translucent = 0;
  for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; se += d * d; mx = Math.max(mx, Math.abs(d)); if (a[i] > 0 && a[i] < 255) translucent++; }
  return { psnr: round(10 * Math.log10(255 * 255 / Math.max(se / a.length, 1e-12)), 2), maxErr: mx, translucentPct: round(100 * translucent / a.length, 2) };
}

// The window with the largest mean error, and the center window, each as [source | KTX2 decoded | difference x4]
// at 1:1 pixels.
async function makeCrops(ref, dec, outPrefix, label) {
  const S = Math.min(384, ref.width, ref.height), W = ref.width, H = ref.height;
  const err = new Float64Array((W + 1) * (H + 1)); // integral image of per-texel max channel error
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      row += Math.max(Math.abs(ref.data[i] - dec.data[i]), Math.abs(ref.data[i + 1] - dec.data[i + 1]), Math.abs(ref.data[i + 2] - dec.data[i + 2]));
      err[(y + 1) * (W + 1) + x + 1] = err[y * (W + 1) + x + 1] + row;
    }
  }
  const sumAt = (x, y) => err[(y + S) * (W + 1) + x + S] - err[y * (W + 1) + x + S] - err[(y + S) * (W + 1) + x] + err[y * (W + 1) + x];
  let best = { x: 0, y: 0, v: -1 };
  const step = Math.max(1, S >> 2);
  for (let y = 0; y + S <= H; y += step) for (let x = 0; x + S <= W; x += step) { const v = sumAt(x, y); if (v > best.v) best = { x, y, v }; }
  const windows = [{ name: 'worst', x: best.x, y: best.y }, { name: 'center', x: (W - S) >> 1, y: (H - S) >> 1 }];
  const files = [];
  for (const w of windows) {
    const crop = (src) => { const out = Buffer.alloc(S * S * 3); for (let y = 0; y < S; y++) src.data.copy(out, y * S * 3, ((w.y + y) * W + w.x) * 3, ((w.y + y) * W + w.x + S) * 3); return out; };
    const a = crop(ref), b = crop(dec), d = Buffer.alloc(S * S * 3);
    for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.abs(a[i] - b[i]) * 4);
    const LH = 28;
    const text = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${LH}"><rect width="100%" height="100%" fill="#111"/><text x="6" y="19" font-family="Helvetica" font-size="15" fill="#fff">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
    const tile = (buf) => sharp(buf, { raw: { width: S, height: S, channels: 3 } }).png().toBuffer();
    const img = sharp({ create: { width: S * 3, height: S + LH, channels: 3, background: '#111' } }).composite([
      { input: await tile(a), left: 0, top: LH }, { input: await tile(b), left: S, top: LH }, { input: await tile(d), left: 2 * S, top: LH },
      { input: text(`source ${label} @${w.x},${w.y}`), left: 0, top: 0 }, { input: text('KTX2 decoded'), left: S, top: 0 }, { input: text('difference x4'), left: 2 * S, top: 0 },
    ]);
    const f = `${outPrefix}-${w.name}.png`;
    await img.png().toFile(f);
    files.push(f);
  }
  return files;
}

// Texture-space checks against the resized source. The color blotch checks (smooth-area chroma shift and block
// error) look at the texture 1:1, closer than most of it is ever seen: ETC1S measures 2.4-3.4 there at every
// quality from 64 to 255, and UASTC 0.5-1.2. For a model whose renders are judged (render_check close or full)
// they are reported but don't flag: the renders judge that error where it is seen (every view against the
// source, none more magnified than the game's closest view). They flag standalone textures and models with
// render_check none, which nothing else judges.
function judgeTexture(kind, slots, m, q = QUALITY, { rendersJudge = false } = {}) {
  const flags = [];
  if (kind === 'color') {
    if (m.psnr.average < q.color.psnr) flags.push(`PSNR ${m.psnr.average} dB < ${q.color.psnr}`);
    if (m.ssim.y < q.color.ssimY) flags.push(`luma SSIM ${m.ssim.y} < ${q.color.ssimY}`);
    // only where there is enough smooth area to judge (1000 texels, about a 32x32 patch)
    if (m.smooth && m.smooth.texels >= 1000 && !rendersJudge) {
      if (m.smooth.chroma > q.color.smoothChroma) flags.push(`color shift in smooth areas ${m.smooth.chroma} > ${q.color.smoothChroma} (blotches)`);
      if (m.smooth.blockRmsP999 > q.color.smoothBlockRms) flags.push(`smooth-area block error p99.9 ${m.smooth.blockRmsP999} > ${q.color.smoothBlockRms} (blotches)`);
    }
  } else if (kind === 'normal') {
    if (m.normal.meanDeg > q.normal.meanDeg) flags.push(`mean normal error ${m.normal.meanDeg} deg > ${q.normal.meanDeg}`);
    if (m.normal.p99Deg > q.normal.p99Deg) flags.push(`p99 normal error ${m.normal.p99Deg} deg > ${q.normal.p99Deg}`);
  } else {
    const used = [];
    if (slots.includes('metallicRoughnessTexture')) used.push('g', 'b');
    if (slots.includes('occlusionTexture')) used.push('r');
    if (!used.length) used.push('r', 'g', 'b');
    for (const c of used) if (m.psnr[c] < q.data.psnr) flags.push(`PSNR ${c.toUpperCase()} ${m.psnr[c]} dB < ${q.data.psnr}`);
    if (m.texels && slots.includes('metallicRoughnessTexture')) {
      if (m.texels.roughnessOffPct > q.data.roughnessOffPct) flags.push(`${m.texels.roughnessOffPct}% of texels have roughness off by more than 0.1 (limit ${q.data.roughnessOffPct}%)`);
      if (m.texels.metalFlipPct > q.data.metalFlipPct) flags.push(`${m.texels.metalFlipPct}% of texels flipped between metal and non-metal (limit ${q.data.metalFlipPct}%)`);
    }
  }
  if (m.alpha && m.alpha.psnr < q.alpha.psnr) flags.push(`alpha PSNR ${m.alpha.psnr} dB < ${q.alpha.psnr}`);
  return flags;
}

// Every metric judgeTexture and judgeMips compare, which must have come back as a number: a comparison with a
// missing value or NaN is false, so it would pass. Each one missing is an error that fails the asset (Infinity is a
// number: the PSNR of identical images). With mipmaps on, the mips must cover the full chain ktx create makes, every
// level down to 1 x 1 (mipMetrics reads them from the KTX2 itself).
export function metricProblems(kind, slots, m, { rendersJudge = false, filter = 'lanczos4', hasAlpha = false, size = null, mipmaps = true } = {}) {
  const out = [];
  const need = (v, what) => { if (typeof v !== 'number' || Number.isNaN(v)) out.push(`${what} came back ${v === undefined || v === null ? 'missing' : String(v)}, and a metric that is missing or not a number never counts as a pass`); };
  if (kind === 'color') {
    need(m.psnr?.average, 'PSNR'); need(m.ssim?.y, 'luma SSIM');
    if (!rendersJudge && m.smooth && m.smooth.texels >= 1000) { need(m.smooth.chroma, 'smooth-area color shift'); need(m.smooth.blockRmsP999, 'smooth-area block error'); }
  } else if (kind === 'normal') {
    need(m.normal?.meanDeg, 'mean normal error'); need(m.normal?.p99Deg, 'p99 normal error');
  } else {
    const used = [];
    if (slots.includes('metallicRoughnessTexture')) used.push('g', 'b');
    if (slots.includes('occlusionTexture')) used.push('r');
    if (!used.length) used.push('r', 'g', 'b');
    for (const c of used) need(m.psnr?.[c], `PSNR ${c.toUpperCase()}`);
    if (slots.includes('metallicRoughnessTexture')) { need(m.texels?.roughnessOffPct, 'roughness texels off'); need(m.texels?.metalFlipPct, 'metal texels flipped'); }
  }
  if (hasAlpha) need(m.alpha?.psnr, 'alpha PSNR');
  if (!mipmaps) return out;
  if (!Array.isArray(m.mips)) { out.push('the mip levels were not measured'); return out; }
  const full = size ? Math.floor(Math.log2(Math.max(size[0], size[1], 1))) : null;
  if (full != null && m.mips.length !== full) out.push(`${m.mips.length} mip levels measured below level 0, where the full chain of a ${size[0]}x${size[1]} texture has ${full}`);
  const judgeChain = CHAIN_JUDGED_FILTERS.includes(filter);
  for (const lv of m.mips) {
    const at = `mip level ${lv.level} (${lv.size?.[0]}x${lv.size?.[1]})`;
    for (const [part, x, judged] of [['codec', lv.codec, true], ['chain', lv.chain, judgeChain]]) {
      if (!judged) continue;
      if (kind === 'normal') need(part === 'codec' ? x?.normal?.meanDeg : x?.normal?.p99Deg, `${at} ${part} ${part === 'codec' ? 'mean' : 'p99'} normal error`);
      else need(x?.psnr, `${at} ${part} PSNR`);
      if (kind === 'color' && part === 'codec') need(x?.ssimY, `${at} codec luma SSIM`);
      if (hasAlpha) need(x?.alpha?.psnr, `${at} ${part} alpha PSNR`);
    }
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------------- */
/* glTF IO                                                                                                 */
/* ----------------------------------------------------------------------------------------------------- */

let ioPromise = null;
async function getIO() {
  if (!ioPromise) ioPromise = (async () => {
    await MeshoptEncoder.ready; await MeshoptDecoder.ready;
    return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
  })();
  return ioPromise;
}

function silenceLogger(doc) {
  const warnings = [];
  doc.setLogger({ debug() {}, info() {}, warn(m) { warnings.push(String(m)); }, error(m) { warnings.push(String(m)); } });
  return warnings;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Structure snapshot and comparison                                                                       */
/* ----------------------------------------------------------------------------------------------------- */

// A property's own values (numbers, strings, arrays, plain objects), read through property-graph's attribute map,
// so the snapshot holds every extension's values (KHR_materials_*, lights, cameras, instancing) without a list of
// getters per extension. A reference is written as what it points to: a texture, node or accessor by index or
// shape, a texture info or extension property by its own values. Raw bytes (images) are compared elsewhere.
function propDump(p, ctx, depth = 0) {
  if (!p) return null;
  const a = p[$attributes];
  if (!a || depth > 5) return { propertyType: p.propertyType };
  const out = {};
  for (const k of Object.keys(a).sort()) {
    const v = a[k];
    if (v instanceof GraphEdge) out[k] = refDump(v.getChild(), ctx, depth);
    else if (v instanceof RefList || v instanceof RefSet) out[k] = Array.from(v.values(), (e) => refDump(e.getChild(), ctx, depth));
    else if (v instanceof RefMap) { const o = {}; for (const kk of [...v.keys()].sort()) o[kk] = refDump(v.get(kk).getChild(), ctx, depth); out[k] = o; }
    else if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) out[k] = `${v.byteLength} bytes`;
    else out[k] = v === undefined ? null : v;
  }
  return out;
}
function refDump(c, ctx, depth) {
  if (!c) return null;
  if (c instanceof Texture) return `texture ${ctx.textures.get(c)}`;
  if (c instanceof Accessor) return `accessor ${c.getCount()} x ${c.getType()}`;
  if (c.propertyType === 'Node') return `node ${ctx.nodes.get(c)}`;
  return propDump(c, ctx, depth + 1);
}
const extValues = (p, ctx) => Object.fromEntries(p.listExtensions().map((e) => [e.extensionName, propDump(e, ctx)]).sort((x, y) => (x[0] < y[0] ? -1 : 1)));

function textureInfoSnap(tex, info, ctx) {
  if (!tex) return null;
  // texture: which image the slot shows (its index in the document), so a copy whose materials point at the wrong
  // images can't pass
  const s = { texture: ctx.textures.get(tex) ?? null, texCoord: info?.getTexCoord() ?? 0, wrapS: info?.getWrapS(), wrapT: info?.getWrapT(), minFilter: info?.getMinFilter() ?? null, magFilter: info?.getMagFilter() ?? null };
  const tr = info?.getExtension?.('KHR_texture_transform');
  if (tr) s.transform = { offset: tr.getOffset(), scale: tr.getScale(), rotation: tr.getRotation(), texCoord: tr.getTexCoord() };
  if (info && info.listExtensions().length) s.extensionValues = extValues(info, ctx);
  return s;
}

export function snapshot(doc) {
  const root = doc.getRoot();
  const nodes = root.listNodes(), meshes = root.listMeshes(), materials = root.listMaterials(), skins = root.listSkins(), textures = root.listTextures();
  const idx = (list) => new Map(list.map((x, i) => [x, i]));
  const nI = idx(nodes), meI = idx(meshes), maI = idx(materials), sI = idx(skins);
  const ctx = { textures: idx(textures), nodes: nI };
  const parent = new Map();
  for (const n of nodes) for (const c of n.listChildren()) parent.set(c, n);
  const extNames = (p) => p.listExtensions().map((e) => e.extensionName).sort();
  return {
    asset: { extras: root.getAsset().extras ?? null },
    rootExtras: root.getExtras(),
    defaultScene: root.getDefaultScene() ? root.listScenes().indexOf(root.getDefaultScene()) : null,
    scenes: root.listScenes().map((s) => ({ name: s.getName(), roots: s.listChildren().map((n) => nI.get(n)), extras: s.getExtras() })),
    nodes: nodes.map((n) => {
      const light = n.getExtension('KHR_lights_punctual');
      return {
        name: n.getName(),
        parent: parent.has(n) ? nI.get(parent.get(n)) : null,
        children: n.listChildren().map((c) => nI.get(c)),
        mesh: n.getMesh() ? meI.get(n.getMesh()) : null,
        skin: n.getSkin() ? sI.get(n.getSkin()) : null,
        camera: n.getCamera() ? root.listCameras().indexOf(n.getCamera()) : null,
        light: light ? propDump(light, ctx) : null,
        translation: n.getTranslation(), rotation: n.getRotation(), scale: n.getScale(),
        weights: n.getWeights(),
        extras: n.getExtras(),
        extensions: extNames(n),
        extensionValues: extValues(n, ctx),
      };
    }),
    meshes: meshes.map((m) => ({
      name: m.getName(), weights: m.getWeights(), extras: m.getExtras(),
      prims: m.listPrimitives().map((p) => ({
        mode: p.getMode(),
        material: p.getMaterial() ? maI.get(p.getMaterial()) : null,
        attributes: p.listSemantics().slice().sort(),
        vertexCount: p.getAttribute('POSITION')?.getCount() ?? 0,
        indexCount: p.getIndices()?.getCount() ?? null,
        targets: p.listTargets().map((t) => t.listSemantics().slice().sort()),
        extras: p.getExtras(),
        extensions: extNames(p),
        extensionValues: extValues(p, ctx),
      })),
    })),
    materials: materials.map((m) => ({
      name: m.getName(), alphaMode: m.getAlphaMode(), alphaCutoff: m.getAlphaCutoff(), doubleSided: m.getDoubleSided(),
      extras: m.getExtras(), extensions: extNames(m), extensionValues: extValues(m, ctx),
      baseColorFactor: m.getBaseColorFactor(), emissiveFactor: m.getEmissiveFactor(), metallicFactor: m.getMetallicFactor(),
      roughnessFactor: m.getRoughnessFactor(), normalScale: m.getNormalScale(), occlusionStrength: m.getOcclusionStrength(),
      slots: {
        baseColorTexture: textureInfoSnap(m.getBaseColorTexture(), m.getBaseColorTextureInfo(), ctx),
        normalTexture: textureInfoSnap(m.getNormalTexture(), m.getNormalTextureInfo(), ctx),
        metallicRoughnessTexture: textureInfoSnap(m.getMetallicRoughnessTexture(), m.getMetallicRoughnessTextureInfo(), ctx),
        occlusionTexture: textureInfoSnap(m.getOcclusionTexture(), m.getOcclusionTextureInfo(), ctx),
        emissiveTexture: textureInfoSnap(m.getEmissiveTexture(), m.getEmissiveTextureInfo(), ctx),
      },
    })),
    textures: textures.map((t) => ({ name: t.getName(), slots: listTextureSlots(t).slice().sort(), extras: t.getExtras() })),
    skins: skins.map((s) => ({
      name: s.getName(), joints: s.listJoints().map((j) => nI.get(j)), skeleton: s.getSkeleton() ? nI.get(s.getSkeleton()) : null,
      inverseBindMatrices: s.getInverseBindMatrices()?.getCount() ?? null, extras: s.getExtras(),
    })),
    animations: root.listAnimations().map((a) => ({
      name: a.getName(), extras: a.getExtras(), samplers: a.listSamplers().length,
      channels: a.listChannels().map((c) => {
        const smp = c.getSampler(), inp = smp.getInput();
        return { node: c.getTargetNode() ? nI.get(c.getTargetNode()) : null, path: c.getTargetPath(), interpolation: smp.getInterpolation(), keys: inp.getCount(), t0: inp.getMin([])[0], t1: inp.getMax([])[0] };
      }),
    })),
    cameras: root.listCameras().map((c) => propDump(c, ctx)),
    extensionsUsed: root.listExtensionsUsed().map((e) => e.extensionName).sort(),
  };
}

// Compare two snapshots; returns a list of differences (each a readable string). Numbers in transforms and
// material factors must match to 1e-6; everything else must match exactly.
export function compareSnapshots(a, b, { ignore = [] } = {}) {
  const diffs = [];
  const nodeName = (s, i) => (i == null ? 'none' : `${i}:"${s.nodes[i]?.name}"`);
  const cmp = (pathStr, x, y, tol = 0) => {
    if (ignore.some((p) => pathStr.startsWith(p))) return;
    if (typeof x === 'number' && typeof y === 'number') {
      if (!(x === y || Math.abs(x - y) <= tol * Math.max(1, Math.abs(x)))) diffs.push(`${pathStr}: ${x} -> ${y}`);
      return;
    }
    if (Array.isArray(x) && Array.isArray(y) && x.every((v) => typeof v === 'number') && y.every((v) => typeof v === 'number') && tol > 0) {
      if (x.length !== y.length || x.some((v, i) => !(v === y[i] || Math.abs(v - y[i]) <= tol * Math.max(1, Math.abs(v))))) diffs.push(`${pathStr}: [${x}] -> [${y}]`);
      return;
    }
    if (!deepEqual(x, y)) diffs.push(`${pathStr}: ${JSON.stringify(x)?.slice(0, 300)} -> ${JSON.stringify(y)?.slice(0, 300)}`);
  };
  cmp('asset.extras', a.asset.extras, b.asset.extras);
  cmp('root.extras', a.rootExtras, b.rootExtras);
  cmp('defaultScene', a.defaultScene, b.defaultScene);
  cmp('scenes', a.scenes, b.scenes);
  if (a.nodes.length !== b.nodes.length) diffs.push(`node count: ${a.nodes.length} -> ${b.nodes.length}`);
  const nn = Math.min(a.nodes.length, b.nodes.length);
  for (let i = 0; i < nn; i++) {
    const x = a.nodes[i], y = b.nodes[i], p = `node ${nodeName(a, i)}`;
    cmp(`${p}.name`, x.name, y.name);
    if (x.parent !== y.parent) diffs.push(`${p}.parent: ${nodeName(a, x.parent)} -> ${nodeName(b, y.parent)}`);
    cmp(`${p}.children`, x.children, y.children);
    cmp(`${p}.mesh`, x.mesh, y.mesh); cmp(`${p}.skin`, x.skin, y.skin); cmp(`${p}.camera`, x.camera, y.camera); cmp(`${p}.light`, x.light, y.light);
    cmp(`${p}.translation`, x.translation, y.translation, 1e-6); cmp(`${p}.rotation`, x.rotation, y.rotation, 1e-6); cmp(`${p}.scale`, x.scale, y.scale, 1e-6);
    cmp(`${p}.weights`, x.weights, y.weights, 1e-6);
    cmp(`${p}.extras`, x.extras, y.extras);
    cmp(`${p}.extensions`, x.extensions, y.extensions);
    cmp(`${p}.extensionValues`, x.extensionValues, y.extensionValues);
  }
  if (a.meshes.length !== b.meshes.length) diffs.push(`mesh count: ${a.meshes.length} -> ${b.meshes.length}`);
  for (let i = 0; i < Math.min(a.meshes.length, b.meshes.length); i++) {
    const x = a.meshes[i], y = b.meshes[i], p = `mesh ${i}:"${x.name}"`;
    cmp(`${p}.name`, x.name, y.name); cmp(`${p}.weights`, x.weights, y.weights, 1e-6); cmp(`${p}.extras`, x.extras, y.extras);
    if (x.prims.length !== y.prims.length) { diffs.push(`${p} primitive count: ${x.prims.length} -> ${y.prims.length}`); continue; }
    x.prims.forEach((px, j) => {
      const py = y.prims[j], q = `${p}.prim ${j}`;
      for (const k of ['mode', 'material', 'attributes', 'vertexCount', 'indexCount', 'targets', 'extras', 'extensionValues']) cmp(`${q}.${k}`, px[k], py[k]);
      cmp(`${q}.extensions`, px.extensions.filter((e) => e !== 'KHR_draco_mesh_compression'), py.extensions.filter((e) => e !== 'KHR_draco_mesh_compression'));
    });
  }
  if (a.materials.length !== b.materials.length) diffs.push(`material count: ${a.materials.length} -> ${b.materials.length}`);
  for (let i = 0; i < Math.min(a.materials.length, b.materials.length); i++) {
    const x = a.materials[i], y = b.materials[i], p = `material ${i}:"${x.name}"`;
    for (const k of ['name', 'alphaMode', 'doubleSided', 'extras', 'extensions', 'extensionValues', 'slots']) cmp(`${p}.${k}`, x[k], y[k]);
    for (const k of ['alphaCutoff', 'metallicFactor', 'roughnessFactor', 'normalScale', 'occlusionStrength', 'baseColorFactor', 'emissiveFactor']) cmp(`${p}.${k}`, x[k], y[k], 1e-6);
  }
  if (a.textures.length !== b.textures.length) diffs.push(`texture count: ${a.textures.length} -> ${b.textures.length}`);
  for (let i = 0; i < Math.min(a.textures.length, b.textures.length); i++) {
    cmp(`texture ${i}:"${a.textures[i].name}"`, { ...a.textures[i] }, { ...b.textures[i] });
  }
  cmp('skins', a.skins, b.skins);
  if (a.animations.length !== b.animations.length) diffs.push(`animation count: ${a.animations.length} -> ${b.animations.length}`);
  for (let i = 0; i < Math.min(a.animations.length, b.animations.length); i++) {
    const x = a.animations[i], y = b.animations[i], p = `animation ${i}:"${x.name}"`;
    cmp(`${p}.name`, x.name, y.name); cmp(`${p}.extras`, x.extras, y.extras); cmp(`${p}.samplers`, x.samplers, y.samplers);
    if (x.channels.length !== y.channels.length) { diffs.push(`${p} channel count: ${x.channels.length} -> ${y.channels.length}`); continue; }
    x.channels.forEach((cx, j) => {
      const cy = y.channels[j];
      for (const k of ['node', 'path', 'interpolation', 'keys']) cmp(`${p}.channel ${j}.${k}`, cx[k], cy[k]);
      cmp(`${p}.channel ${j}.t0`, cx.t0, cy.t0, 1e-6); cmp(`${p}.channel ${j}.t1`, cx.t1, cy.t1, 1e-6);
    });
  }
  cmp('cameras', a.cameras, b.cameras);
  return diffs;
}

// Accessors nothing refers to any more (reorder() and quantize() leave the originals behind when they make new
// ones, and prune() can't be used: it would also drop empty leaf nodes). Returns how many were removed.
function disposeUnusedAccessors(doc) {
  let n = 0;
  for (const a of doc.getRoot().listAccessors()) {
    if (a.listParents().every((p) => p.propertyType === 'Root')) { a.dispose(); n++; }
  }
  return n;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Raw JSON structure: read straight from the file's JSON, independent of gltf-transform's reader          */
/* ----------------------------------------------------------------------------------------------------- */

export function gltfJson(bytes) {
  const b = Buffer.from(bytes.buffer ? bytes : new Uint8Array(bytes));
  if (b.length >= 20 && b.toString('latin1', 0, 4) === 'glTF') {
    const len = b.readUInt32LE(12);
    if (b.readUInt32LE(16) !== 0x4e4f534a) throw new AssetError('GLB: first chunk is not JSON');
    return JSON.parse(b.toString('utf8', 20, 20 + len));
  }
  return JSON.parse(b.toString('utf8'));
}

// gltf-transform's writer leaves out a node's translation, rotation or scale when it is within 1e-5 of the default,
// and a material's baseColorFactor or emissiveFactor when within 1e-5 of theirs: Rafi's R_Thigh scale of
// [1.000007, 1.0000004, 1.0000002] came out as [1, 1, 1]. The copies must keep every transform exactly, so after
// writing, each node's transform goes back exactly as the source's JSON has it (TRS, or the matrix when the source
// used one), and each material's two factors exactly as the converted document holds them (after any configured
// drops). The BIN chunk is kept byte for byte. Returns the new GLB and any transform the conversion really changed.
function restoreExactValues(glb, doc, srcJson) {
  const b = Buffer.from(glb.buffer ? glb : new Uint8Array(glb));
  if (b.length < 20 || b.toString('latin1', 0, 4) !== 'glTF' || b.readUInt32LE(16) !== 0x4e4f534a) throw new AssetError('restoreExactValues: not a GLB with a JSON chunk first');
  const jsonLen = b.readUInt32LE(12);
  const json = JSON.parse(b.toString('utf8', 20, 20 + jsonLen));
  const rest = b.subarray(20 + jsonLen);
  const problems = [];
  const docNodes = doc.getRoot().listNodes(), srcNodes = srcJson.nodes || [], outNodes = json.nodes || [];
  if (docNodes.length !== srcNodes.length || outNodes.length !== srcNodes.length) {
    problems.push(`node count ${srcNodes.length} in the source, ${docNodes.length} converted, ${outNodes.length} written`);
  } else {
    srcNodes.forEach((s, i) => {
      const n = outNodes[i], d = docNodes[i], label = `node ${i}:"${s.name ?? ''}"`;
      if (s.name === '' && n.name == null) n.name = ''; // gltf-transform leaves an empty name out: write it back
      if ((s.name ?? null) !== (n.name ?? null)) { problems.push(`${label} was written as "${n.name}"`); return; }
      const t = d.getTranslation(), r = d.getRotation(), sc = d.getScale();
      if (s.matrix) {
        // gltf-transform turned the matrix into TRS when reading it; the TRS must still compose to it
        const m = localMatrix({ translation: t, rotation: r, scale: sc });
        if (m.some((v, k) => Math.abs(v - s.matrix[k]) > 1e-6 * Math.max(1, Math.abs(s.matrix[k])))) problems.push(`${label} matrix changed while converting`);
        delete n.translation; delete n.rotation; delete n.scale; n.matrix = s.matrix.slice();
        return;
      }
      const want = { translation: s.translation || [0, 0, 0], rotation: s.rotation || [0, 0, 0, 1], scale: s.scale || [1, 1, 1] };
      const have = { translation: t, rotation: r, scale: sc };
      for (const k of ['translation', 'rotation', 'scale']) {
        if (!deepEqual(Array.from(have[k]), want[k])) problems.push(`${label} ${k} changed while converting: ${JSON.stringify(want[k])} -> ${JSON.stringify(Array.from(have[k]))}`);
        if (s[k]) n[k] = s[k].slice(); else delete n[k];
      }
      delete n.matrix;
    });
  }
  // the same for the other named things whose order the conversion keeps
  for (const k of ['meshes', 'materials', 'skins', 'animations', 'scenes', 'cameras']) {
    const a = srcJson[k] || [], b = json[k] || [];
    if (a.length === b.length) a.forEach((s, i) => { if (s.name === '' && b[i].name == null) b[i].name = ''; });
  }
  const docMats = doc.getRoot().listMaterials();
  (json.materials || []).forEach((m, i) => {
    const d = docMats[i];
    if (!d) return;
    const bc = Array.from(d.getBaseColorFactor()), em = Array.from(d.getEmissiveFactor());
    if (!deepEqual(bc, [1, 1, 1, 1])) { m.pbrMetallicRoughness ||= {}; m.pbrMetallicRoughness.baseColorFactor = bc; }
    if (!deepEqual(em, [0, 0, 0])) m.emissiveFactor = em;
  });
  // gltf-transform folds the glTF textures[] and samplers[] entries into its images and texture infos, so their
  // names and extras would be lost: each written entry gets them back from the source's entry that the same slot
  // of the same material used. Two source entries with different names or extras that became one written entry
  // can't both be kept: that is a problem. A sampler the writer left out (default settings) comes back as an
  // empty sampler entry carrying its name and extras, which samples the same.
  const srcMatsJ = srcJson.materials || [], outMatsJ = json.materials || [];
  if (srcMatsJ.length === outMatsJ.length) {
    const texFrom = new Map(), smpFrom = new Map();
    const want = (map, k, label, v) => { if (!map.has(k)) map.set(k, v); else if (!deepEqual(map.get(k), v)) problems.push(`${label} ${k} would need two different names or extras: ${JSON.stringify(map.get(k)).slice(0, 120)} and ${JSON.stringify(v).slice(0, 120)}`); };
    srcMatsJ.forEach((sm, i) => {
      const outInfos = new Map(materialTextureInfos(outMatsJ[i]));
      for (const [at, si] of materialTextureInfos(sm)) {
        const oi = outInfos.get(at); if (!oi) continue; // the slot was dropped
        const st = (srcJson.textures || [])[si.index] || {}, ot = (json.textures || [])[oi.index];
        if (!ot) continue;
        want(texFrom, oi.index, 'written textures[]', { name: st.name ?? null, extras: ex(st.extras) });
        if (st.sampler == null) continue;
        const ss = (srcJson.samplers || [])[st.sampler] || {}, sv = { name: ss.name ?? null, extras: ex(ss.extras) };
        if (ot.sampler == null) { if (sv.name == null && !sv.extras) continue; json.samplers ||= []; ot.sampler = json.samplers.push({}) - 1; }
        want(smpFrom, ot.sampler, 'written samplers[]', sv);
      }
    });
    for (const [k, v] of texFrom) { const t = json.textures[k]; if (v.name != null) t.name = v.name; else delete t.name; if (v.extras) t.extras = v.extras; else delete t.extras; }
    for (const [k, v] of smpFrom) { const t = json.samplers[k]; if (v.name != null) t.name = v.name; else delete t.name; if (v.extras) t.extras = v.extras; else delete t.extras; }
  } else problems.push(`material count ${srcMatsJ.length} in the source, ${outMatsJ.length} written`);
  const text = JSON.stringify(json);
  const pad = (4 - (Buffer.byteLength(text, 'utf8') % 4)) % 4;
  const jsonBuf = Buffer.from(text + ' '.repeat(pad), 'utf8');
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'latin1'); header.writeUInt32LE(2, 4); header.writeUInt32LE(20 + jsonBuf.length + rest.length, 8);
  header.writeUInt32LE(jsonBuf.length, 12); header.writeUInt32LE(0x4e4f534a, 16);
  return { bytes: Buffer.concat([header, jsonBuf, rest]), problems };
}

function localMatrix(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

// What the brief asks to be kept, as the file's own JSON says it: node names, parents, children, empty nodes,
// extras, local transforms, animation names, channel and sampler counts and targets, skins and their joints,
// meshes with their primitive and morph target counts, scenes.
// Empty extras ({} or none) count as none: writers differ on whether they keep an empty object.
const ex = (v) => (v == null || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0) ? null : v);

export function rawStructure(j) {
  const nodes = j.nodes || [];
  const parent = new Array(nodes.length).fill(null);
  nodes.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const accUsed = new Set();
  for (const m of j.meshes || []) for (const p of m.primitives || []) {
    for (const v of Object.values(p.attributes || {})) accUsed.add(v);
    if (p.indices != null) accUsed.add(p.indices);
    for (const t of p.targets || []) for (const v of Object.values(t)) accUsed.add(v);
  }
  for (const a of j.animations || []) for (const s of a.samplers || []) { accUsed.add(s.input); accUsed.add(s.output); }
  for (const s of j.skins || []) if (s.inverseBindMatrices != null) accUsed.add(s.inverseBindMatrices);
  for (const n of nodes) for (const v of Object.values(n.extensions?.EXT_mesh_gpu_instancing?.attributes || {})) accUsed.add(v);
  return {
    nodes: nodes.map((n, i) => ({
      name: n.name ?? null, parent: parent[i], children: n.children || [],
      mesh: n.mesh ?? null, skin: n.skin ?? null, camera: n.camera ?? null,
      light: n.extensions?.KHR_lights_punctual?.light ?? null,
      empty: n.mesh == null && n.camera == null && n.extensions?.KHR_lights_punctual == null,
      extras: ex(n.extras), matrix: localMatrix(n), weights: n.weights ?? null,
      xform: n.matrix ? { matrix: n.matrix } : { translation: n.translation || [0, 0, 0], rotation: n.rotation || [0, 0, 0, 1], scale: n.scale || [1, 1, 1] },
    })),
    scenes: (j.scenes || []).map((s) => ({ name: s.name ?? null, nodes: s.nodes || [], extras: ex(s.extras) })),
    scene: j.scene ?? null,
    animations: (j.animations || []).map((a) => ({
      name: a.name ?? null, channels: (a.channels || []).length, samplers: (a.samplers || []).length, extras: ex(a.extras),
      targets: (a.channels || []).map((c) => `${c.target?.node}:${c.target?.path}`),
    })),
    skins: (j.skins || []).map((s) => ({ name: s.name ?? null, joints: (s.joints || []).length, jointNodes: s.joints || [], skeleton: s.skeleton ?? null, extras: ex(s.extras) })),
    meshes: (j.meshes || []).map((m) => ({ name: m.name ?? null, primitives: (m.primitives || []).length, targets: (m.primitives || []).map((p) => (p.targets || []).length), extras: ex(m.extras) })),
    materials: (j.materials || []).map((m) => ({ name: m.name ?? null, extras: ex(m.extras) })),
    // every texture slot of every material (the five core slots and any extension's), by its path in the
    // material: the image it shows, its texture coordinate set, and the names and extras of its textures[] and
    // samplers[] entries
    materialTextures: (j.materials || []).map((m) => Object.fromEntries(materialTextureInfos(m).map(([p, info]) => {
      const t = (j.textures || [])[info.index] || {}, smp = t.sampler != null ? (j.samplers || [])[t.sampler] || {} : {};
      return [p, { image: textureImage(t), texCoord: info.texCoord ?? 0, name: t.name ?? null, extras: ex(t.extras), samplerName: smp.name ?? null, samplerExtras: ex(smp.extras) }];
    }))),
    extensionsUsed: (j.extensionsUsed || []).slice().sort(),
    extensionsRequired: (j.extensionsRequired || []).slice().sort(),
    assetExtras: ex(j.asset?.extras),
    unusedAccessors: (j.accessors || []).map((_, i) => i).filter((i) => !accUsed.has(i)).length,
  };
}

// The extras the manifest repeats for a model, exactly as its source's JSON has them, for engines whose importers
// drop glTF extras. Nodes come under their names; manifest_extras narrows which nodes (all; root: only nodes
// without a parent; none: no node). Every other object with extras comes under a key in parentheses: (asset),
// (scene NAME), then the clips, (clip NAME), then (mesh NAME), (material NAME), (skin NAME), (camera NAME) and
// (light NAME) (KHR_lights_punctual), then (texture NAME), (sampler NAME), (image NAME), (accessor NAME),
// (bufferView NAME) and (buffer NAME). A name that is missing, repeats among its kind or holds a "#" gets the
// object's index after a "#" ((clip #3), (clip walk#3)), and so does a node name that starts with "(": a key
// ending in "#<index>" decodes to one object, and every other key is a unique name, so no two keys can be the
// same and no node's key can be taken for another object's.
export function manifestExtrasOf(json, nodes = 'all') {
  const out = {};
  const has = (v) => !(v == null || (typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 0));
  const nameOf = (o) => (o?.name == null ? null : String(o.name));
  const counts = (objs) => { const c = new Map(); objs.forEach((o) => { const n = nameOf(o); c.set(n, (c.get(n) || 0) + 1); }); return c; };
  const list = json.nodes || [], parent = new Array(list.length).fill(null);
  list.forEach((n, i) => (n.children || []).forEach((c) => { parent[c] = i; }));
  const nc = counts(list);
  list.forEach((n, i) => {
    if (!has(n.extras) || nodes === 'none' || (nodes === 'root' && parent[i] != null)) return;
    const name = nameOf(n);
    out[name == null || nc.get(name) > 1 || name.includes('#') || name.startsWith('(') ? `${name}#${i}` : name] = n.extras;
  });
  if (has(json.asset?.extras)) out['(asset)'] = json.asset.extras;
  const kinds = [['scene', json.scenes], ['clip', json.animations], ['mesh', json.meshes], ['material', json.materials], ['skin', json.skins], ['camera', json.cameras], ['light', json.extensions?.KHR_lights_punctual?.lights],
    ['texture', json.textures], ['sampler', json.samplers], ['image', json.images], ['accessor', json.accessors], ['bufferView', json.bufferViews], ['buffer', json.buffers]];
  for (const [kind, objs] of kinds) {
    const c = counts(objs || []);
    (objs || []).forEach((o, i) => {
      if (!has(o?.extras)) return;
      const name = nameOf(o) || null;
      out[name == null ? `(${kind} #${i})` : c.get(name) > 1 || name.includes('#') ? `(${kind} ${name}#${i})` : `(${kind} ${name})`] = o.extras;
    });
  }
  return out;
}

// The texture info objects of one material, by their path in its JSON: the five core slots and every extension's
// (any object under the material whose key ends in "Texture" and that has an index).
export function materialTextureInfos(m) {
  const out = [];
  const walk = (o, at, depth) => {
    if (!o || typeof o !== 'object' || depth > 6) return;
    for (const [k, v] of Object.entries(o)) {
      if (!v || typeof v !== 'object' || Array.isArray(v) || k === 'extras') continue;
      if (/Texture$/.test(k) && Number.isInteger(v.index)) out.push([`${at}${k}`, v]);
      else walk(v, `${at}${k}.`, depth + 1);
    }
  };
  walk(m, '', 0);
  return out.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0));
}
// the image a textures[] entry shows (KTX2, WebP and AVIF copies name theirs in their extension)
const textureImage = (t) => t.extensions?.KHR_texture_basisu?.source ?? t.extensions?.EXT_texture_webp?.source ?? t.extensions?.EXT_texture_avif?.source ?? t.source ?? null;

// Differences between two raw structures (source vs a written copy). Transforms must match to 1e-6. imageMap:
// where each of a's images went in b (null where the slots that showed it were dropped); without it, the same index.
export function compareRaw(a, b, { imageMap = null } = {}) {
  const d = [];
  const nm = (s, i) => (i == null ? 'none' : `${i}:"${s.nodes[i]?.name}"`);
  if (a.nodes.length !== b.nodes.length) d.push(`node count ${a.nodes.length} -> ${b.nodes.length}`);
  for (let i = 0; i < Math.min(a.nodes.length, b.nodes.length); i++) {
    const x = a.nodes[i], y = b.nodes[i], p = `node ${nm(a, i)}`;
    if (x.name !== y.name) d.push(`${p} name -> "${y.name}"`);
    if (x.parent !== y.parent) d.push(`${p} parent ${nm(a, x.parent)} -> ${nm(b, y.parent)}`);
    if (!deepEqual(x.children, y.children)) d.push(`${p} children [${x.children}] -> [${y.children}]`);
    for (const k of ['mesh', 'skin', 'camera', 'light', 'empty']) if (x[k] !== y[k]) d.push(`${p} ${k} ${x[k]} -> ${y[k]}`);
    if (!deepEqual(x.extras, y.extras)) d.push(`${p} extras ${JSON.stringify(x.extras)?.slice(0, 200)} -> ${JSON.stringify(y.extras)?.slice(0, 200)}`);
    // exact: the same numbers in the same form (TRS or matrix)
    if (!deepEqual(x.xform, y.xform)) d.push(`${p} local transform ${JSON.stringify(x.xform)} -> ${JSON.stringify(y.xform)}`);
    if (!deepEqual(x.weights, y.weights) && !(x.weights && y.weights && x.weights.every((v, k) => Math.abs(v - y.weights[k]) <= 1e-6))) d.push(`${p} morph weights changed`);
  }
  if (!deepEqual(a.scenes, b.scenes)) d.push(`scenes ${JSON.stringify(a.scenes).slice(0, 200)} -> ${JSON.stringify(b.scenes).slice(0, 200)}`);
  if (a.scene !== b.scene) d.push(`default scene ${a.scene} -> ${b.scene}`);
  if (a.animations.length !== b.animations.length) d.push(`animation count ${a.animations.length} -> ${b.animations.length}`);
  for (let i = 0; i < Math.min(a.animations.length, b.animations.length); i++) {
    const x = a.animations[i], y = b.animations[i], p = `animation ${i}:"${x.name}"`;
    if (x.name !== y.name) d.push(`${p} name -> "${y.name}"`);
    if (x.channels !== y.channels) d.push(`${p} channels ${x.channels} -> ${y.channels}`);
    if (x.samplers !== y.samplers) d.push(`${p} samplers ${x.samplers} -> ${y.samplers}`);
    if (!deepEqual(x.targets, y.targets)) d.push(`${p} channel targets changed`);
    if (!deepEqual(x.extras, y.extras)) d.push(`${p} extras changed`);
  }
  if (a.skins.length !== b.skins.length) d.push(`skin count ${a.skins.length} -> ${b.skins.length}`);
  for (let i = 0; i < Math.min(a.skins.length, b.skins.length); i++) {
    const x = a.skins[i], y = b.skins[i], p = `skin ${i}:"${x.name}"`;
    if (x.joints !== y.joints) d.push(`${p} joints ${x.joints} -> ${y.joints}`);
    if (!deepEqual(x.jointNodes, y.jointNodes)) d.push(`${p} joint nodes changed`);
    if (x.skeleton !== y.skeleton || x.name !== y.name || !deepEqual(x.extras, y.extras)) d.push(`${p} name, skeleton or extras changed`);
  }
  if (a.meshes.length !== b.meshes.length) d.push(`mesh count ${a.meshes.length} -> ${b.meshes.length}`);
  for (let i = 0; i < Math.min(a.meshes.length, b.meshes.length); i++) {
    const x = a.meshes[i], y = b.meshes[i];
    if (!deepEqual(x, y)) d.push(`mesh ${i}:"${x.name}" ${JSON.stringify(x).slice(0, 160)} -> ${JSON.stringify(y).slice(0, 160)}`);
  }
  if (a.materials.length !== b.materials.length) d.push(`material count ${a.materials.length} -> ${b.materials.length}`);
  for (let i = 0; i < Math.min(a.materials.length, b.materials.length); i++) if (!deepEqual(a.materials[i], b.materials[i])) d.push(`material ${i} name or extras changed`);
  const what = { name: 'its texture\'s name', extras: 'its texture\'s extras', samplerName: 'its sampler\'s name', samplerExtras: 'its sampler\'s extras' };
  for (let i = 0; i < Math.min(a.materials.length, b.materials.length); i++) {
    const x = a.materialTextures?.[i] || {}, y = b.materialTextures?.[i] || {}, p = `material ${i}:"${a.materials[i].name}"`;
    for (const [slot, sx] of Object.entries(x)) {
      const want = imageMap && sx.image != null ? imageMap[sx.image] ?? null : sx.image, sy = y[slot];
      if (imageMap && sx.image != null && want === null) { if (sy) d.push(`${p} ${slot}: its texture was dropped, but the copy still has the slot`); continue; }
      if (!sy) { d.push(`${p} ${slot}: missing from the copy`); continue; }
      if (sy.image !== want) d.push(`${p} ${slot}: shows image ${sy.image}, should show ${want}${imageMap ? ` (the source's image ${sx.image})` : ''}`);
      if (sy.texCoord !== sx.texCoord) d.push(`${p} ${slot}: texture coordinate set ${sx.texCoord} -> ${sy.texCoord}`);
      for (const k of Object.keys(what)) if (!deepEqual(sx[k], sy[k])) d.push(`${p} ${slot}: ${what[k]} ${JSON.stringify(sx[k])?.slice(0, 120)} -> ${JSON.stringify(sy[k])?.slice(0, 120)}`);
    }
    for (const slot of Object.keys(y)) if (!(slot in x)) d.push(`${p} ${slot}: in the copy but not in the source`);
  }
  if (!deepEqual(a.assetExtras, b.assetExtras)) d.push('asset extras changed');
  return d;
}

// A short, readable account of a raw structure for the evidence folder and the manifest.
function rawSummary(r) {
  return {
    nodes: r.nodes.length,
    // empty nodes that are not skin joints: the marker nodes (spots, sockets, areas); joints are listed apart
    emptyNodes: r.nodes.filter((n, i) => n.empty && !r.skins.some((s) => s.jointNodes.includes(i))).map((n) => n.name),
    jointNodes: [...new Set(r.skins.flatMap((s) => s.jointNodes))].length,
    collisionNodes: r.nodes.filter((n) => typeof n.name === 'string' && n.name.endsWith('.collision')).map((n) => n.name),
    nodesWithExtras: r.nodes.filter((n) => n.extras && Object.keys(n.extras).length).map((n) => n.name),
    animations: r.animations.map((a) => ({ name: a.name, channels: a.channels })),
    skins: r.skins.map((s) => ({ name: s.name, joints: s.joints })),
    morphTargets: r.meshes.reduce((s, m) => s + m.targets.reduce((t, v) => t + v, 0), 0),
    unusedAccessors: r.unusedAccessors,
  };
}

// Triangles: a list's indices / 3, a strip's or fan's minus 2. Vertices: each POSITION accessor once (with the
// document; primitives can share one), else per primitive.
function structureSummary(s, doc) {
  const empties = s.nodes.filter((n) => n.mesh == null && n.camera == null && n.light == null);
  const tri = (mode, n) => (mode === 4 ? Math.floor(n / 3) : mode === 5 || mode === 6 ? Math.max(0, n - 2) : 0);
  let vertices = s.meshes.reduce((a, m) => a + m.prims.reduce((b, p) => b + p.vertexCount, 0), 0);
  if (doc) { const seen = new Set(); vertices = 0; for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('POSITION'); if (a && !seen.has(a)) { seen.add(a); vertices += a.getCount(); } } }
  return {
    nodes: s.nodes.length,
    emptyNodes: empties.length,
    emptyNodeNames: empties.map((n) => n.name),
    meshes: s.meshes.length,
    primitives: s.meshes.reduce((a, m) => a + m.prims.length, 0),
    triangles: s.meshes.reduce((a, m) => a + m.prims.reduce((b, p) => b + tri(p.mode, p.indexCount ?? p.vertexCount), 0), 0),
    vertices,
    morphTargets: s.meshes.reduce((a, m) => a + m.prims.reduce((b, p) => b + p.targets.length, 0), 0),
    materials: s.materials.length,
    nodesWithExtras: s.nodes.filter((n) => n.extras && Object.keys(n.extras).length).length,
    skins: s.skins.map((k) => ({ name: k.name, joints: k.joints.length })),
    animations: s.animations.map((a) => ({ name: a.name, channels: a.channels.length })),
    collisionNodes: s.nodes.filter((n) => n.name.endsWith('.collision')).map((n) => n.name),
  };
}

/* ----------------------------------------------------------------------------------------------------- */
/* Geometry and animation checks (values, not just structure)                                              */
/* ----------------------------------------------------------------------------------------------------- */

function readAll(acc) {
  if (!acc) return null;
  const n = acc.getCount(), k = acc.getElementSize(), out = new Float64Array(n * k), el = new Array(k);
  for (let i = 0; i < n; i++) { acc.getElement(i, el); for (let c = 0; c < k; c++) out[i * k + c] = el[c]; }
  return { n, k, a: out };
}

function sameValues(x, y) { if (!x || !y) return x === y; if (x.n !== y.n || x.k !== y.k) return false; for (let i = 0; i < x.a.length; i++) if (x.a[i] !== y.a[i] && !(Number.isNaN(x.a[i]) && Number.isNaN(y.a[i]))) return false; return true; }

// The plain copy must carry the source's geometry, skins and animations value for value.
function checkPlainValues(srcDoc, outDoc) {
  const diffs = [];
  const sm = srcDoc.getRoot().listMeshes(), om = outDoc.getRoot().listMeshes();
  sm.forEach((m, i) => m.listPrimitives().forEach((p, j) => {
    const q = om[i]?.listPrimitives()[j]; if (!q) return;
    for (const s of p.listSemantics()) if (!sameValues(readAll(p.getAttribute(s)), readAll(q.getAttribute(s)))) diffs.push(`mesh ${i}:"${m.getName()}" prim ${j} ${s} values differ`);
    if (!sameValues(readAll(p.getIndices()), readAll(q.getIndices()))) diffs.push(`mesh ${i}:"${m.getName()}" prim ${j} indices differ`);
    p.listTargets().forEach((t, k) => { for (const s of t.listSemantics()) if (!sameValues(readAll(t.getAttribute(s)), readAll(q.listTargets()[k]?.getAttribute(s)))) diffs.push(`mesh ${i} prim ${j} target ${k} ${s} values differ`); });
  }));
  srcDoc.getRoot().listSkins().forEach((s, i) => { if (!sameValues(readAll(s.getInverseBindMatrices()), readAll(outDoc.getRoot().listSkins()[i]?.getInverseBindMatrices()))) diffs.push(`skin ${i} inverse bind matrices differ`); });
  srcDoc.getRoot().listAnimations().forEach((a, i) => a.listSamplers().forEach((s, j) => {
    const t = outDoc.getRoot().listAnimations()[i]?.listSamplers()[j];
    if (!t || !sameValues(readAll(s.getInput()), readAll(t.getInput())) || !sameValues(readAll(s.getOutput()), readAll(t.getOutput()))) diffs.push(`animation ${i}:"${a.getName()}" sampler ${j} values differ`);
  }));
  // and per channel: the values each channel plays (two channels whose samplers were swapped keep every sampler)
  srcDoc.getRoot().listAnimations().forEach((a, i) => a.listChannels().forEach((c, j) => {
    const s = c.getSampler(), t = outDoc.getRoot().listAnimations()[i]?.listChannels()[j]?.getSampler();
    if (!s || !t || s.getInterpolation() !== t.getInterpolation() || !sameValues(readAll(s.getInput()), readAll(t.getInput())) || !sameValues(readAll(s.getOutput()), readAll(t.getOutput()))) diffs.push(`animation ${i}:"${a.getName()}" channel ${j} values differ`);
  }));
  return diffs;
}

// A triangle's (or line's) key that keeps its winding but not its starting corner: the smallest of its whole
// rotations, compared as complete joined strings. Comparing only the first corner's key is not enough: in a sliver
// triangle two corners can fall in the same grid cell and share a key, and then the starting corner decides.
export function canonicalPolygon(keys) {
  let best = null;
  for (let r = 0; r < keys.length; r++) {
    const s = keys.slice(r).concat(keys.slice(0, r)).join(' / ');
    if (best === null || s < best) best = s;
  }
  return best ?? '';
}

// joint -> summed weight of one vertex over every JOINTS_n/WEIGHTS_n set (quantize() sorts influences across sets,
// so set 0 alone can hold different joints than the source's set 0)
function skinSets(attrs) { const out = []; for (let s = 0; attrs[`WEIGHTS_${s}`] && attrs[`JOINTS_${s}`]; s++) out.push([attrs[`JOINTS_${s}`], attrs[`WEIGHTS_${s}`]]); return out; }
function skinMap(sets, i) {
  const o = new Map();
  for (const [J, W] of sets) for (let c = 0; c < W.k; c++) { const w = W.a[i * W.k + c]; if (w > 0) { const j = J.a[i * J.k + c]; o.set(j, (o.get(j) || 0) + w); } }
  return o;
}
function skinError(a, b) { let e = 0; for (const jt of new Set([...a.keys(), ...b.keys()])) e = Math.max(e, Math.abs((a.get(jt) || 0) - (b.get(jt) || 0))); return e; }

// A primitive's index list as glTF draws it: its triangles, line segments or points, each as a list of indices in
// drawing order. A triangle strip's odd triangles take their second and third corners in swapped order (so every
// triangle keeps the strip's winding), a fan's triangles all end at its first vertex, and a line loop gets its
// closing segment, from its last vertex back to its first.
export function primitiveElements(mode, idx) {
  const out = [], n = idx.length, M = Primitive.Mode;
  if (mode === M.TRIANGLES) for (let i = 0; i + 3 <= n; i += 3) out.push([idx[i], idx[i + 1], idx[i + 2]]);
  else if (mode === M.TRIANGLE_STRIP) for (let i = 0; i + 2 < n; i++) out.push(i % 2 ? [idx[i], idx[i + 2], idx[i + 1]] : [idx[i], idx[i + 1], idx[i + 2]]);
  else if (mode === M.TRIANGLE_FAN) for (let i = 1; i + 1 < n; i++) out.push([idx[i], idx[i + 1], idx[0]]);
  else if (mode === M.LINES) for (let i = 0; i + 2 <= n; i += 2) out.push([idx[i], idx[i + 1]]);
  else if (mode === M.LINE_STRIP || mode === M.LINE_LOOP) {
    for (let i = 0; i + 1 < n; i++) out.push([idx[i], idx[i + 1]]);
    if (mode === M.LINE_LOOP && n > 1) out.push([idx[n - 1], idx[0]]);
  } else for (let i = 0; i < n; i++) out.push([idx[i]]);
  return out;
}

// Matching within one group of vertices that share a key: source vertices `as` against copy vertices `bs`, one to
// one, by cost(a, b). The pairing with the smallest total cost over every pairing when the larger side has at most
// 6 vertices (at most 720 pairings), else greedily: the cheapest remaining pair first (ties in index order). With
// sides of different sizes the smaller one is matched completely. Returns [[a, b], ...].
export function matchGroup(as, bs, cost) {
  if (as.length === 1 && bs.length === 1) return [[as[0], bs[0]]];
  const swap = as.length > bs.length, S = swap ? bs : as, L = swap ? as : bs;
  const c = S.map((x) => L.map((y) => (swap ? cost(y, x) : cost(x, y))));
  const pairs = (pick) => pick.map((li, si) => (swap ? [L[li], S[si]] : [S[si], L[li]]));
  if (L.length <= 6) {
    let best = null, bestCost = Infinity;
    const used = new Array(L.length).fill(false), pick = [];
    const walk = (si, sum) => {
      if (si === S.length) { if (best === null || sum < bestCost) { best = pick.slice(); bestCost = sum; } return; }
      for (let li = 0; li < L.length; li++) {
        if (used[li]) continue;
        used[li] = true; pick.push(li);
        walk(si + 1, sum + c[si][li]);
        pick.pop(); used[li] = false;
      }
    };
    walk(0, 0);
    return pairs(best);
  }
  const all = [];
  for (let si = 0; si < S.length; si++) for (let li = 0; li < L.length; li++) all.push([c[si][li], si, li]);
  all.sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : x[1] - y[1] || x[2] - y[2]));
  const sDone = new Array(S.length).fill(false), lDone = new Array(L.length).fill(false), pick = new Array(S.length);
  let left = S.length;
  for (const [, si, li] of all) { if (sDone[si] || lDone[li]) continue; sDone[si] = lDone[li] = true; pick[si] = li; if (!--left) break; }
  return pairs(pick);
}

// The web copy is reordered and quantized, so vertices are matched by key: position on the snapping grid plus
// texture coordinates on the quantization grid. The multiset of vertex keys and of triangles, line segments or
// points (as key lists in their drawing order, winding included: primitiveElements) must be identical. Within each
// group of vertices that share a key, source and copy vertices are matched one to one (matchGroup: the pairing with
// the smallest total error, each attribute's error divided by its limit below, and exact attributes weighing more
// than any of those), and normals, tangents, colors, every other texture coordinate set, skin weights (over every
// set), morph deltas and the other attributes are measured on that matching. The skins' inverse bind matrices must
// be the source's exactly, as in the plain copy (POSITION is snapped, not quantized, so they don't change).
export function checkWebValues(srcDoc, outDoc, steps, geometry) {
  const diffs = [], stats = { maxNormalDeg: 0, maxTangentDeg: 0, maxWeightError: 0, maxColorError: 0, maxTexcoordError: 0, maxMorphError: 0, maxOtherAttributeError: 0, maxPositionErrorM: 0, vertices: 0, triangles: 0 };
  const sm = srcDoc.getRoot().listMeshes(), om = outDoc.getRoot().listMeshes();
  const uvQ = geometry.texcoord_bits ? 2 ** geometry.texcoord_bits - 1 : 0;
  // limits: texture coordinates within one quantization step (exact when they were left as floats)
  const uvLimit = uvQ ? 1 / uvQ : 1e-6;
  sm.forEach((m, mi) => m.listPrimitives().forEach((p, pj) => {
    const q = om[mi]?.listPrimitives()[pj];
    if (!q) return;
    const where = `mesh ${mi}:"${m.getName()}" prim ${pj}`;
    const step = steps.get(`${mi}/${pj}`) || 0;
    const srcUv = readAll(p.getAttribute('TEXCOORD_0'));
    let srcUvInRange = false;
    if (srcUv) { srcUvInRange = true; for (const v of srcUv.a) if (v < 0 || v > 1) { srcUvInRange = false; break; } }
    const keysOf = (prim) => {
      const pos = readAll(prim.getAttribute('POSITION')), uv = readAll(prim.getAttribute('TEXCOORD_0'));
      // quantize() leaves UVs outside [0,1] as floats, so they are keyed as floats on both sides
      const uvQuant = uv && uvQ && srcUvInRange;
      const keys = new Array(pos.n);
      for (let i = 0; i < pos.n; i++) {
        let k = step
          ? `${Math.round(pos.a[i * 3] / step)},${Math.round(pos.a[i * 3 + 1] / step)},${Math.round(pos.a[i * 3 + 2] / step)}`
          : `${Math.fround(pos.a[i * 3])},${Math.fround(pos.a[i * 3 + 1])},${Math.fround(pos.a[i * 3 + 2])}`;
        if (uv) k += uvQuant ? `|${Math.round(uv.a[i * 2] * uvQ)},${Math.round(uv.a[i * 2 + 1] * uvQ)}` : `|${Math.fround(uv.a[i * 2])},${Math.fround(uv.a[i * 2 + 1])}`;
        keys[i] = k;
      }
      return { keys, pos };
    };
    const A = keysOf(p), B = keysOf(q);
    stats.vertices += B.keys.length;
    const count = (keys) => { const m2 = new Map(); for (const k of keys) m2.set(k, (m2.get(k) || 0) + 1); return m2; };
    const ca = count(A.keys), cb = count(B.keys);
    let vertexDiff = 0;
    for (const [k, v] of ca) if (cb.get(k) !== v) vertexDiff++;
    for (const [k, v] of cb) if (ca.get(k) !== v) vertexDiff++;
    if (vertexDiff) diffs.push(`${where}: ${vertexDiff} vertex keys differ between source and web copy`);
    const tris = (prim, keys) => {
      const idx = prim.getIndices() ? readAll(prim.getIndices()).a : Float64Array.from({ length: keys.length }, (_, i) => i);
      const out = new Map();
      for (const el of primitiveElements(prim.getMode(), idx)) {
        const kk = canonicalPolygon(el.map((v) => keys[v]));
        out.set(kk, (out.get(kk) || 0) + 1);
      }
      return out;
    };
    const ta = tris(p, A.keys), tb = tris(q, B.keys);
    let triDiff = 0;
    for (const [k, v] of ta) if (tb.get(k) !== v) triDiff++;
    for (const [k, v] of tb) if (ta.get(k) !== v) triDiff++;
    if (triDiff) diffs.push(`${where}: ${triDiff} triangles differ between source and web copy (winding included)`);
    stats.triangles += [...tb.values()].reduce((s, v) => s + v, 0);
    // per matched vertex attributes: source and copy vertices matched one to one within each key's group
    const byKey = new Map(), byKeyB = new Map();
    A.keys.forEach((k, i) => { if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(i); });
    B.keys.forEach((k, j) => { if (!byKeyB.has(k)) byKeyB.set(k, []); byKeyB.get(k).push(j); });
    const sa = {}, sb = {};
    for (const s of p.listSemantics()) sa[s] = readAll(p.getAttribute(s));
    for (const s of q.listSemantics()) sb[s] = readAll(q.getAttribute(s));
    const skA = skinSets(sa), skB = skinSets(sb);
    const tgA = p.listTargets().map((t) => Object.fromEntries(t.listSemantics().map((s) => [s, readAll(t.getAttribute(s))])));
    const tgB = q.listTargets().map((t) => Object.fromEntries(t.listSemantics().map((s) => [s, readAll(t.getAttribute(s))])));
    const angle = (x, i, y, j) => {
      const ax = x.a[i * x.k], ay = x.a[i * x.k + 1], az = x.a[i * x.k + 2], bx = y.a[j * y.k], by = y.a[j * y.k + 1], bz = y.a[j * y.k + 2];
      const d = (ax * bx + ay * by + az * bz) / ((Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz)) || 1);
      return Math.acos(Math.max(-1, Math.min(1, d))) * 180 / Math.PI;
    };
    const maxAbs = (x, i, y, j) => { let e = 0; for (let c = 0; c < x.k; c++) e = Math.max(e, Math.abs(x.a[i * x.k + c] - y.a[j * y.k + c])); return e; };
    const otherUv = Object.keys(sa).filter((s) => /^TEXCOORD_[1-9]\d*$/.test(s) && sb[s]);
    // every other attribute (custom ones such as _ID): neither quantized nor filtered, so exact
    const otherAttrs = Object.keys(sa).filter((s) => !/^(POSITION|NORMAL|TANGENT|(TEXCOORD|COLOR|JOINTS|WEIGHTS)_\d+)$/.test(s));
    for (const s of otherAttrs) if (!sb[s]) diffs.push(`${where}: attribute ${s} is missing from the web copy`);
    const colorSets = Object.keys(sa).filter((s) => s.startsWith('COLOR_') && sb[s]);
    // every attribute's error between source vertex i and copy vertex j
    const errorsOf = (i, j) => {
      const e = { normal: 0, tangent: 0, color: 0, texcoord: 0, other: 0, weight: 0, morph: 0 };
      if (sa.NORMAL && sb.NORMAL) e.normal = angle(sa.NORMAL, i, sb.NORMAL, j);
      if (sa.TANGENT && sb.TANGENT) e.tangent = angle(sa.TANGENT, i, sb.TANGENT, j) + (Math.sign(sa.TANGENT.a[i * 4 + 3]) === Math.sign(sb.TANGENT.a[j * 4 + 3]) ? 0 : 180);
      for (const s of colorSets) e.color = Math.max(e.color, maxAbs(sa[s], i, sb[s], j));
      for (const s of otherUv) e.texcoord = Math.max(e.texcoord, maxAbs(sa[s], i, sb[s], j));
      for (const s of otherAttrs) if (sb[s]) e.other = Math.max(e.other, sa[s].k === sb[s].k ? maxAbs(sa[s], i, sb[s], j) : Infinity);
      if (skA.length && skB.length) e.weight = skinError(skinMap(skA, i), skinMap(skB, j));
      tgA.forEach((ta2, t) => { for (const s of Object.keys(ta2)) { const y = tgB[t]?.[s]; if (y) e.morph = Math.max(e.morph, maxAbs(ta2[s], i, y, j)); } });
      return e;
    };
    // a pairing's cost: each error over its limit (the limits below), plus 1e9 for any difference in an attribute
    // that must be exact, so a pairing that keeps those is always preferred
    const costOf = (e) => e.normal / 3 + e.tangent / 3 + e.color / 0.01 + e.texcoord / uvLimit + e.weight / 0.02 + e.morph / 1e-6 + (e.other > 0 ? 1e9 * (1 + Math.min(e.other, 1e9)) : 0);
    for (const [k, js] of byKeyB) {
      const is = byKey.get(k); if (!is) continue;
      const memo = new Map(), errOf = (i, j) => { const kk = `${i}/${j}`; if (!memo.has(kk)) memo.set(kk, errorsOf(i, j)); return memo.get(kk); };
      for (const [i, j] of matchGroup(is, js, (i2, j2) => costOf(errOf(i2, j2)))) {
        const e = errOf(i, j);
        const pe = Math.max(...[0, 1, 2].map((c) => Math.abs(B.pos.a[j * 3 + c] - A.pos.a[i * 3 + c])));
        stats.maxPositionErrorM = Math.max(stats.maxPositionErrorM, pe);
        stats.maxNormalDeg = Math.max(stats.maxNormalDeg, e.normal);
        stats.maxTangentDeg = Math.max(stats.maxTangentDeg, e.tangent);
        stats.maxColorError = Math.max(stats.maxColorError, e.color);
        stats.maxTexcoordError = Math.max(stats.maxTexcoordError, e.texcoord);
        stats.maxOtherAttributeError = Math.max(stats.maxOtherAttributeError, e.other);
        stats.maxWeightError = Math.max(stats.maxWeightError, e.weight);
        stats.maxMorphError = Math.max(stats.maxMorphError, e.morph);
      }
    }
    if (skA.length !== skB.length && (skA.length === 0 || skB.length === 0)) diffs.push(`${where}: skin weight sets ${skA.length} -> ${skB.length}`);
  }));
  if (stats.maxNormalDeg > 3) diffs.push(`normals off by up to ${round(stats.maxNormalDeg, 2)} deg (limit 3)`);
  if (stats.maxTangentDeg > 3) diffs.push(`tangents off by up to ${round(stats.maxTangentDeg, 2)} deg (limit 3)`);
  if (stats.maxWeightError > 0.02) diffs.push(`skin weights off by up to ${round(stats.maxWeightError, 4)} (limit 0.02)`);
  if (stats.maxColorError > 0.01) diffs.push(`vertex colors off by up to ${round(stats.maxColorError, 4)} (limit 0.01)`);
  if (stats.maxTexcoordError > uvLimit) diffs.push(`texture coordinates (sets 1 and up) off by up to ${stats.maxTexcoordError} (limit ${round(uvLimit, 8)})`);
  if (stats.maxMorphError > 1e-6) diffs.push(`morph target deltas off by up to ${stats.maxMorphError} (they are not quantized; limit 1e-6)`);
  if (stats.maxOtherAttributeError > 0) diffs.push(`other vertex attributes (such as custom _ attributes) off by up to ${stats.maxOtherAttributeError} (they are kept exactly)`);
  // the skins' inverse bind matrices, value for value, as the plain copy's are compared (checkPlainValues)
  srcDoc.getRoot().listSkins().forEach((s, i) => { if (!sameValues(readAll(s.getInverseBindMatrices()), readAll(outDoc.getRoot().listSkins()[i]?.getInverseBindMatrices()))) diffs.push(`skin ${i} inverse bind matrices differ`); });
  for (const k of Object.keys(stats)) stats[k] = round(stats[k], 6);
  return { diffs, stats };
}

// Animation outputs in the web copy pass through meshopt's filters (rotation: 16-bit quaternions; translation
// and scale: 12-bit exponential). Keyframe times are stored losslessly.
function checkWebAnimations(srcDoc, outDoc) {
  const diffs = [], err = { rotation: 0, translation: 0, scale: 0, weights: 0, timesMax: 0 };
  srcDoc.getRoot().listAnimations().forEach((a, i) => {
    const b = outDoc.getRoot().listAnimations()[i]; if (!b) return;
    a.listChannels().forEach((c, j) => {
      const d = b.listChannels()[j]; if (!d) return;
      const si = readAll(c.getSampler().getInput()), di = readAll(d.getSampler().getInput());
      for (let t = 0; t < Math.min(si.a.length, di.a.length); t++) err.timesMax = Math.max(err.timesMax, Math.abs(si.a[t] - di.a[t]));
      const so = readAll(c.getSampler().getOutput()), dout = readAll(d.getSampler().getOutput());
      const path2 = c.getTargetPath();
      if (!so || !dout || so.a.length !== dout.a.length) { diffs.push(`animation ${i}:"${a.getName()}" channel ${j}: output size differs`); return; }
      if (path2 === 'rotation') {
        for (let e = 0; e < so.n; e++) {
          let dp = 0, dm = 0;
          for (let c2 = 0; c2 < 4; c2++) { dp = Math.max(dp, Math.abs(so.a[e * 4 + c2] - dout.a[e * 4 + c2])); dm = Math.max(dm, Math.abs(so.a[e * 4 + c2] + dout.a[e * 4 + c2])); }
          err.rotation = Math.max(err.rotation, Math.min(dp, dm));
        }
      } else {
        for (let e = 0; e < so.a.length; e++) {
          const rel = Math.abs(so.a[e] - dout.a[e]) / Math.max(1, Math.abs(so.a[e]));
          err[path2] = Math.max(err[path2] || 0, rel);
        }
      }
    });
  });
  if (err.timesMax > 0) diffs.push(`keyframe times changed by up to ${err.timesMax}`);
  if (err.rotation > 2e-3) diffs.push(`rotation keys off by up to ${err.rotation} (limit 2e-3, about 0.2 degrees)`);
  if (err.translation > 2e-3) diffs.push(`translation keys off by up to ${err.translation} relative (limit 2e-3)`);
  if (err.scale > 2e-3) diffs.push(`scale keys off by up to ${err.scale} relative (limit 2e-3)`);
  if (err.weights > 1e-6) diffs.push(`morph weight keys off by up to ${err.weights}`);
  for (const k of Object.keys(err)) err[k] = round(err[k], 7);
  return { diffs, stats: err };
}

/* ----------------------------------------------------------------------------------------------------- */
/* Validation (gltf-transform validate)                                                                    */
/* ----------------------------------------------------------------------------------------------------- */

function parseCsv(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; } else field += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows;
}

async function validateGltf(file, evidenceFile) {
  if (!TOOLS.gltfTransform) throw new Error('node_modules/.bin/gltf-transform not found');
  const { stdout } = await run(TOOLS.gltfTransform, ['validate', file, '--format', 'csv']);
  const rows = parseCsv(stdout.trim()).filter((r) => r.length >= 4);
  const header = rows.findIndex((r) => r[0] === 'code');
  const issues = (header >= 0 ? rows.slice(header + 1) : rows).map(([code, message, severity, pointer]) => ({ code, message, severity: +severity, pointer }));
  if (evidenceFile) await fsp.writeFile(evidenceFile, stdout);
  const count = (s) => issues.filter((i) => i.severity === s).length;
  return { errors: count(0), warnings: count(1), infos: count(2), hints: count(3), issues: issues.filter((i) => i.severity <= 1) };
}

/* ----------------------------------------------------------------------------------------------------- */
/* Model pipeline                                                                                          */
/* ----------------------------------------------------------------------------------------------------- */

function slotKeyOf(slot) { return SLOT_KEYS[slot] || 'other'; }

function textureKind(slots, colorSpace) {
  if (slots.includes('normalTexture') || slots.some((s) => /normal/i.test(s))) return 'normal';
  return colorSpace === 'srgb' ? 'color' : 'data';
}

// Every use of a texture: each slot that draws it, in a material or in one of its extensions (clearcoat, sheen,
// ...), with that slot's texture info (its texCoord, its sampler's wrap modes, its KHR_texture_transform) and the
// material it belongs to, in the order the file's graph lists them.
export function textureUses(doc, texture) {
  const graph = doc.getGraph(), root = doc.getRoot(), out = [];
  for (const e of graph.listParentEdges(texture)) {
    const holder = e.getParent();
    if (holder === root) continue;
    let info = null;
    for (const ce of graph.listChildEdges(holder)) if (ce.getName() === `${e.getName()}Info`) { info = ce.getChild(); break; }
    let material = holder.propertyType === 'Material' ? holder : null;
    if (!material) for (const pe of graph.listParentEdges(holder)) if (pe.getParent().propertyType === 'Material') { material = pe.getParent(); break; }
    out.push({ material, slot: e.getName(), info });
  }
  return out;
}

// The wrap mode KTX uses at the borders while making mips (ktx create --mipmap-wrap, one mode for both axes): the
// sampler's wrap S and wrap T from every use of the texture (textureUses). Where they all agree, that mode; where
// they disagree (S against T, or one use against another), wrap if any of them repeats, else reflect if any mirrors,
// else clamp: a seam at a repeat shows across a whole tiled surface, while an edge blended with the opposite edge on
// a clamped axis shows only past the texture's border at small mips. Returns { wrap, modes, mixed }: modes lists
// each use's slot and its S and T modes, for the warning a mixed texture gets.
const WRAP_MODES = { 33071: 'clamp', 33648: 'reflect', 10497: 'wrap' };
export function wrapOf(doc, texture) {
  const uses = textureUses(doc, texture).filter((u) => u.info);
  if (!uses.length) return { wrap: 'wrap', modes: [], mixed: false };
  const modes = uses.map((u) => ({ slot: u.slot, material: u.material?.getName() ?? null, s: WRAP_MODES[u.info.getWrapS()] || 'wrap', t: WRAP_MODES[u.info.getWrapT()] || 'wrap' }));
  const all = new Set(modes.flatMap((m) => [m.s, m.t]));
  const wrap = all.size === 1 ? [...all][0] : all.has('wrap') ? 'wrap' : all.has('reflect') ? 'reflect' : 'clamp';
  return { wrap, modes, mixed: all.size > 1 };
}

// Remove `texture` from the given slots of every material, and replace what it carried by factors.
function dropTextureSlots(doc, texture, slots, stats, drop, report) {
  for (const m of doc.getRoot().listMaterials()) {
    if (slots.includes('baseColorTexture') && m.getBaseColorTexture() === texture) {
      const f = m.getBaseColorFactor();
      const c = drop.color || [stats.meanLinear[0], stats.meanLinear[1], stats.meanLinear[2], stats.channels > 3 ? stats.meanLinear[3] : 1];
      m.setBaseColorFactor([f[0] * c[0], f[1] * c[1], f[2] * c[2], f[3] * (c[3] ?? 1)]); m.setBaseColorTexture(null);
      report.push({ material: m.getName(), slot: 'baseColorTexture', baseColorFactor: m.getBaseColorFactor() });
    }
    if (slots.includes('metallicRoughnessTexture') && m.getMetallicRoughnessTexture() === texture) {
      const metallic = drop.metallic ?? m.getMetallicFactor() * stats.mean[2];
      const roughness = drop.roughness ?? m.getRoughnessFactor() * stats.mean[1];
      m.setMetallicFactor(round(metallic, 4)); m.setRoughnessFactor(round(roughness, 4)); m.setMetallicRoughnessTexture(null);
      report.push({ material: m.getName(), slot: 'metallicRoughnessTexture', metallicFactor: m.getMetallicFactor(), roughnessFactor: m.getRoughnessFactor() });
    }
    // normalTexture.scale and occlusionTexture.strength live in the texture info, so they go with the map (a file
    // can't keep a scale without the texture); they are reset to 1 and the old value recorded
    if (slots.includes('normalTexture') && m.getNormalTexture() === texture) {
      const was = m.getNormalScale(); m.setNormalTexture(null); m.setNormalScale(1);
      report.push({ material: m.getName(), slot: 'normalTexture', ...(was !== 1 ? { normalScale_was: was } : {}) });
    }
    if (slots.includes('occlusionTexture') && m.getOcclusionTexture() === texture) {
      const was = m.getOcclusionStrength(); m.setOcclusionTexture(null); m.setOcclusionStrength(1);
      report.push({ material: m.getName(), slot: 'occlusionTexture', ...(was !== 1 ? { occlusionStrength_was: was } : {}) });
    }
    if (slots.includes('emissiveTexture') && m.getEmissiveTexture() === texture) {
      const f = m.getEmissiveFactor(), c = drop.color || stats.meanLinear;
      m.setEmissiveFactor([f[0] * c[0], f[1] * c[1], f[2] * c[2]]); m.setEmissiveTexture(null);
      report.push({ material: m.getName(), slot: 'emissiveTexture', emissiveFactor: m.getEmissiveFactor() });
    }
  }
  const others = listTextureSlots(texture).filter((s) => !slots.includes(s));
  if (others.length) throw new AssetError(`texture "${texture.getName()}" is dropped from ${slots.join(', ')} but still used by ${others.join(', ')}; drop those slots too or keep it`);
  if (!texture.listParents().some((p) => p.propertyType !== 'Root')) texture.dispose();
}

// Snap every POSITION value to a power-of-two grid: step = 2^(ceil(log2(largest |coordinate|)) - bits), taken
// over the whole file (grid "file", the default: pieces that share an edge in the source still share it, so no
// cracks open between them) or over each accessor (grid "mesh": finer for small parts in a big file). Positions
// stay float32, so no node transform, inverse bind matrix or hierarchy changes; snapped floats have zeroed low
// mantissa bits, which meshopt compresses better. Morph target deltas are left untouched. The grid's size comes
// from the vertices the indices use: a stray unused vertex far away would otherwise coarsen it for everything.
function snapPositions(doc, bits, grid = 'file') {
  const steps = new Map(), done = new Map();
  const accs = [];
  doc.getRoot().listMeshes().forEach((m, mi) => m.listPrimitives().forEach((p, pj) => accs.push([`${mi}/${pj}`, p.getAttribute('POSITION'), p.getIndices()])));
  const stepFor = (maxAbs) => (maxAbs > 0 ? 2 ** (Math.ceil(Math.log2(maxAbs)) - bits) : 0);
  const usedMax = new Map(); // accessor -> largest |coordinate| over the vertices some index uses
  for (const [, acc, idx] of accs) {
    if (!acc || !(acc.getArray() instanceof Float32Array)) continue;
    const a = acc.getArray();
    let mx = usedMax.get(acc) ?? 0;
    if (idx) { const ia = idx.getArray(); for (let i = 0; i < ia.length; i++) { const v = ia[i] * 3; mx = Math.max(mx, Math.abs(a[v]), Math.abs(a[v + 1]), Math.abs(a[v + 2])); } }
    else for (const v of a) mx = Math.max(mx, Math.abs(v));
    usedMax.set(acc, mx);
  }
  let fileMax = 0;
  for (const v of usedMax.values()) fileMax = Math.max(fileMax, v);
  for (const [key, acc] of accs) {
    if (!acc) continue;
    if (done.has(acc)) { steps.set(key, done.get(acc)); continue; }
    const a = acc.getArray();
    if (!(a instanceof Float32Array)) { steps.set(key, 0); done.set(acc, 0); continue; }
    const step = grid === 'mesh' ? stepFor(usedMax.get(acc) ?? 0) : stepFor(fileMax);
    if (step) { const out = new Float32Array(a.length); for (let i = 0; i < a.length; i++) out[i] = Math.round(a[i] / step) * step; acc.setArray(out); }
    steps.set(key, step); done.set(acc, step);
  }
  return steps;
}

function primitivesWithUnusedVertices(doc) {
  const out = [];
  doc.getRoot().listMeshes().forEach((m, mi) => m.listPrimitives().forEach((p, pj) => {
    const idx = p.getIndices(), pos = p.getAttribute('POSITION');
    if (!idx || !pos) return;
    const used = new Uint8Array(pos.getCount()), a = idx.getArray();
    for (let i = 0; i < a.length; i++) used[a[i]] = 1;
    let n = 0; for (const u of used) if (!u) n++;
    if (n) out.push({ prim: p, text: `mesh ${mi}:"${m.getName()}" prim ${pj}: ${n} of ${pos.getCount()}` });
  }));
  return out;
}

// Vertex colors are quantized per attribute: a float color with values outside 0..1 keeps its floats (it is held
// under a temporary name while quantize() runs), normalized integers are already compact and stay as they are,
// and every other float color goes to color_bits.
function holdOutOfRangeColors(doc) {
  const held = [];
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) {
    if (!/^COLOR_\d+$/.test(s)) continue;
    const a = p.getAttribute(s);
    if (a.getComponentType() !== Accessor.ComponentType.FLOAT) continue;
    let out = false; for (const v of a.getArray()) if (v < 0 || v > 1) { out = true; break; }
    if (out) { p.setAttribute(s, null); p.setAttribute(`_HELD_${s}`, a); held.push([p, s, a]); }
  }
  return held;
}
function restoreHeldColors(held) { for (const [p, s, a] of held) { p.setAttribute(`_HELD_${s}`, null); p.setAttribute(s, a); } }

// GPU memory of one texture once uploaded, by what the browser offers: every mip level, in 4x4 blocks for the
// compressed formats. compressed: UASTC transcodes to ASTC 4x4 or BC7 (8 bits per texel: Chrome and Safari offer
// both, and that is the quality this tool scores), ETC1S to a 4-bit format without alpha (BC1, ETC2 RGB) and an
// 8-bit one with alpha. bc1_bc3: where only S3TC is offered (Firefox on macOS), both codecs transcode to BC1
// (4 bits, no alpha) or BC3 (8 bits, alpha), at lower quality than ASTC/BC7 (not scored here). rgba8: a loader
// that expands KTX2 to plain RGBA needs 32 bits per texel.
export function gpuBytes(w, h, { mipmaps = true, codec, alpha }) {
  let blocks = 0, texels = 0;
  for (let l = 0; ; l++) {
    const lw = Math.max(1, w >> l), lh = Math.max(1, h >> l);
    blocks += Math.ceil(lw / 4) * Math.ceil(lh / 4); texels += lw * lh;
    if (!mipmaps || (lw === 1 && lh === 1)) break;
  }
  return { compressed: blocks * (codec === 'etc1s' && !alpha ? 8 : 16), bc1_bc3: blocks * (alpha ? 16 : 8), rgba8: texels * 4 };
}

// Every triangle of every drawn primitive, in world space at the file's default pose, with the node that draws
// it: a mesh node's world matrix, or for a skinned mesh its bind pose (the positions as stored, which is where
// glTF's skinning puts them when every joint is at its bind pose). Nodes named *.collision and everything under
// them are left out, as the renders leave them out.
function forEachWorldTriangle(doc, fn) {
  const isCollision = (n) => { for (let x = n; x; x = x.getParentNode()) if ((x.getName() || '').endsWith('.collision')) return true; return false; };
  const P = [0, 0, 0];
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || isCollision(node)) continue;
    const m = node.getSkin() ? null : node.getWorldMatrix();
    for (const prim of mesh.listPrimitives()) {
      const mode = prim.getMode();
      if (![4, 5, 6].includes(mode)) continue;
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const n = pos.getCount(), w = new Float64Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos.getElement(i, P);
        if (m) { w[i * 3] = m[0] * P[0] + m[4] * P[1] + m[8] * P[2] + m[12]; w[i * 3 + 1] = m[1] * P[0] + m[5] * P[1] + m[9] * P[2] + m[13]; w[i * 3 + 2] = m[2] * P[0] + m[6] * P[1] + m[10] * P[2] + m[14]; }
        else { w[i * 3] = P[0]; w[i * 3 + 1] = P[1]; w[i * 3 + 2] = P[2]; }
      }
      const idx = prim.getIndices()?.getArray() ?? Uint32Array.from({ length: n }, (_, i) => i);
      const tris = [];
      if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) tris.push(idx[i], idx[i + 1], idx[i + 2]);
      else if (mode === 5) for (let i = 0; i + 2 < idx.length; i++) tris.push(idx[i], idx[i + 1], idx[i + 2]);
      else for (let i = 1; i + 1 < idx.length; i++) tris.push(idx[0], idx[i], idx[i + 1]);
      fn({ node, prim, world: w, tris });
    }
  }
}

// The model's extent in file units over what is drawn (see forEachWorldTriangle).
export function modelExtent(doc) {
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  forEachWorldTriangle(doc, ({ world, tris }) => {
    for (const v of tris) for (let c = 0; c < 3; c++) { const x = world[v * 3 + c]; if (x < mn[c]) mn[c] = x; if (x > mx[c]) mx[c] = x; }
  });
  if (mn[0] === Infinity) return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], maxDim: 0 };
  const size = mx.map((v, i) => v - mn[i]);
  return { min: mn, max: mx, size, maxDim: Math.max(...size) };
}

// For every texture: the surface it covers (m2, at scale real metres per file unit) and its UV area (in units of
// the whole image, through each slot's own UV set, KHR_texture_transform's texCoord where it sets one and the
// slot's texCoord otherwise, and the transform's scale; a repeat or an overlap counts each time it is drawn), over
// every drawn primitive whose material uses it, in any slot (textureUses: material extensions' slots too). Its
// average density at a size of W x H texels is then sqrt(uvArea x W x H / area) texels per metre.
export function textureCoverage(doc, scale = 1) {
  const uses = new Map(); // texture -> [{ material, texCoord, uvScale }]
  for (const tex of doc.getRoot().listTextures()) {
    for (const u of textureUses(doc, tex)) {
      if (!u.material) continue;
      const tt = u.info?.getExtension?.('KHR_texture_transform');
      const sc = tt ? tt.getScale() : [1, 1];
      if (!uses.has(tex)) uses.set(tex, []);
      uses.get(tex).push({ material: u.material, texCoord: tt?.getTexCoord() ?? u.info?.getTexCoord() ?? 0, uvScale: Math.abs(sc[0] * sc[1]) });
    }
  }
  const byMaterial = new Map();
  for (const [tex, list] of uses) for (const u of list) { if (!byMaterial.has(u.material)) byMaterial.set(u.material, []); byMaterial.get(u.material).push({ tex, ...u }); }
  const out = new Map(doc.getRoot().listTextures().map((t) => [t, { area: 0, uvArea: 0 }]));
  const UV = [0, 0];
  forEachWorldTriangle(doc, ({ prim, world, tris }) => {
    const list = byMaterial.get(prim.getMaterial());
    if (!list) return;
    let area = 0;
    for (let i = 0; i < tris.length; i += 3) {
      const a = tris[i] * 3, b = tris[i + 1] * 3, c = tris[i + 2] * 3;
      const ux = world[b] - world[a], uy = world[b + 1] - world[a + 1], uz = world[b + 2] - world[a + 2];
      const vx = world[c] - world[a], vy = world[c + 1] - world[a + 1], vz = world[c + 2] - world[a + 2];
      area += 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    }
    area *= scale * scale;
    const uvAreas = new Map();
    for (const u of list) {
      if (!uvAreas.has(u.texCoord)) {
        const acc = prim.getAttribute(`TEXCOORD_${u.texCoord}`);
        let s = 0;
        if (acc) {
          const n = acc.getCount(), uv = new Float64Array(n * 2);
          for (let i = 0; i < n; i++) { acc.getElement(i, UV); uv[i * 2] = UV[0]; uv[i * 2 + 1] = UV[1]; }
          for (let i = 0; i < tris.length; i += 3) {
            const a = tris[i] * 2, b = tris[i + 1] * 2, c = tris[i + 2] * 2;
            s += 0.5 * Math.abs((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1]));
          }
        }
        uvAreas.set(u.texCoord, s);
      }
      const o = out.get(u.tex);
      o.area += area; o.uvArea += uvAreas.get(u.texCoord) * u.uvScale;
    }
  });
  return out;
}

export const texelsPerM = (cov, w, h) => (cov && cov.area > 0 && cov.uvArea > 0 ? Math.sqrt((cov.uvArea * w * h) / cov.area) : 0);

// max_size: auto. The smallest halving of the source's long side (not below 64 px) whose average density still
// reaches the target; the source's own size when even the source falls short, or when nothing drawn uses it.
export function autoSize(srcLong, densityAtSource, target) {
  if (!(densityAtSource > 0) || !(target > 0)) return srcLong;
  let n = srcLong;
  while (n / 2 >= 64 && (densityAtSource * (n / 2)) / srcLong >= target) n /= 2;
  return Math.round(n);
}

const KNOWN_EXTENSIONS = new Set(ALL_EXTENSIONS.map((E) => E.EXTENSION_NAME));

// The separate files a .gltf loads (its buffers' and images' URIs, other than data: URIs, from its own folder), as
// absolute paths; none for a .glb. bytes: the file's bytes when they are already read (otherwise only a .gltf is read
// whole).
async function gltfResourceFiles(file, bytes = null) {
  if (!bytes) {
    const fh = await fsp.open(file, 'r');
    try { const head = Buffer.alloc(4), { bytesRead } = await fh.read(head, 0, 4, 0); if (bytesRead === 4 && head.toString('latin1') === 'glTF') return []; } finally { await fh.close(); }
    bytes = await fsp.readFile(file);
  } else if (bytes.length >= 4 && Buffer.from(bytes.buffer, bytes.byteOffset, 4).toString('latin1') === 'glTF') return [];
  const json = gltfJson(bytes);
  return [...(json.buffers || []), ...(json.images || [])].filter((r) => r.uri && !r.uri.startsWith('data:')).map((r) => path.resolve(path.dirname(file), decodeURIComponent(r.uri)));
}

// The source's bytes and provenance. A .glb is one file; a .gltf also lists every buffer and image it loads.
async function readSource(file) {
  const bytes = await fsp.readFile(file);
  const json = gltfJson(bytes);
  const resources = [];
  for (const f of await gltfResourceFiles(file, bytes)) {
    const b = await fsp.readFile(f);
    resources.push({ path: relRepo(f), bytes: b.length, sha256: sha256(b) });
  }
  return { bytes, json, sha: sha256(bytes), resources, isGlb: resources.length === 0 && bytes.toString('latin1', 0, 4) === 'glTF' };
}

const COMPRESSION_EXTENSIONS = ['KHR_texture_basisu', 'EXT_meshopt_compression', 'KHR_mesh_quantization'];
const stripCompression = (s) => ({ ...s, extensionsUsed: s.extensionsUsed.filter((e) => !COMPRESSION_EXTENSIONS.includes(e)) });

async function processModel(asset, ctx) {
  const t0 = Date.now();
  const io = await getIO();
  const q = asset.quality || QUALITY;
  const ev = ctx.evidenceDir ? path.join(ctx.evidenceDir, asset.id, ctx.evidenceSub || '') : null;
  if (ev) await fsp.mkdir(ev, { recursive: true });
  const work = await fsp.mkdtemp(path.join(ctx.tmpDir, `${asset.id}-`));
  const src = await readSource(asset.source);
  const srcBytes = src.bytes;
  const srcSha = src.sha;
  // the bytes read here are the source for everything below, the source render included (a .gltf with separate
  // files is rendered from disk, and main checks after the run that none of its files changed). The snapshot is
  // named .source.glb: an asset id starts with a letter or digit, so none of the model's own files (<id>.glb and the
  // rest) can take that name, as a model whose id is source would take source.glb with its web copy.
  const sourceCopy = src.isGlb ? path.join(work, '.source.glb') : null;
  if (sourceCopy) await fsp.writeFile(sourceCopy, srcBytes);
  // Every extension the source uses must be one gltf-transform reads; anything else would be dropped silently.
  const unknown = [...new Set([...(src.json.extensionsUsed || []), ...(src.json.extensionsRequired || [])])].filter((e) => !KNOWN_EXTENSIONS.has(e));
  if (unknown.length) throw new AssetError(`the source uses ${unknown.join(', ')}, which gltf-transform can't read; it would be lost`);
  const srcRaw = rawStructure(src.json);
  const read = async () => (src.isGlb ? io.readBinary(new Uint8Array(srcBytes)) : io.read(asset.source));
  const srcDoc = await read();
  silenceLogger(srcDoc);
  const srcSnap = snapshot(srcDoc);
  const result = { id: asset.id, kind: 'model', ok: false, errors: [], warnings: [], flags: [], textures: [], drops: [] };
  // gltf-transform's reader against the file's own JSON: the same nodes, names, parents and extras
  if (srcSnap.nodes.length !== srcRaw.nodes.length || srcSnap.nodes.some((n, i) => (n.name || null) !== (srcRaw.nodes[i].name || null) || (n.parent ?? null) !== srcRaw.nodes[i].parent || !deepEqual(n.extras || {}, srcRaw.nodes[i].extras || {}))) {
    throw new AssetError('gltf-transform read the source\'s nodes differently from its JSON; refusing to convert');
  }
  if (srcRaw.unusedAccessors) result.warnings.push(`the source has ${srcRaw.unusedAccessors} accessors nothing uses; the copies leave them out`);
  // How close the game's camera comes: screen pixels per real metre at seen_from_m, and the file's scale (real
  // metres per file unit: size_m over its largest dimension for a stand-in, else 1)
  const extent = modelExtent(srcDoc);
  if (asset.sizeM && !(extent.maxDim > 0)) throw new AssetError('size_m: the model draws no triangles to measure');
  const scale = asset.sizeM ? asset.sizeM / extent.maxDim : 1;
  const pxPerM = screenPxPerM(ctx.render, asset.seenFromM);
  const coverage = textureCoverage(srcDoc, scale);
  result.view = { seenFromM: asset.seenFromM, screenPxPerM: round(pxPerM, 1), sizeM: round(extent.maxDim * scale, 3), metresPerFileUnit: round(scale, 6), extentFileUnits: extent.size.map((v) => round(v, 4)), render: ctx.render, pxPerUnit: pxPerM * scale };

  // expected nodes
  for (const name of asset.expectNodes) {
    const count = srcSnap.nodes.filter((n) => n.name === name).length;
    if (!count) result.errors.push(`expected node "${name}" is missing from the source`);
    else if (count > 1) result.warnings.push(`expected node "${name}" appears ${count} times in the source, so a lookup by name is ambiguous`);
  }
  // expected markers: empty nodes (no mesh, camera or light) whose names are unique, in the file's own JSON
  const markerErrors = (raw, label) => {
    const out = [];
    for (const name of asset.expectMarkers || []) {
      const hits = raw.nodes.filter((n) => n.name === name);
      if (!hits.length) out.push(`${label}: expected marker "${name}" is missing`);
      else if (hits.length > 1) out.push(`${label}: expected marker "${name}" appears ${hits.length} times (a marker's name must be unique)`);
      else if (!hits[0].empty) out.push(`${label}: expected marker "${name}" has ${[hits[0].mesh != null && 'a mesh', hits[0].camera != null && 'a camera', hits[0].light != null && 'a light'].filter(Boolean).join(' and ')} (a marker is an empty node)`);
    }
    return out;
  };
  result.errors.push(...markerErrors(srcRaw, 'the source'));
  for (const name of asset.detailViews || []) if (!srcSnap.nodes.some((n) => n.name === name)) result.errors.push(`detail view "${name}": the source has no node with that name`);
  for (const t of srcDoc.getRoot().listTextures()) if (!['image/png', 'image/jpeg', 'image/webp'].includes(t.getMimeType())) throw new AssetError(`texture "${t.getName()}" is ${t.getMimeType()}; sources must use PNG, JPEG or WebP`);

  // Two independent copies of the source: plain and web. Both get identical texture edits.
  const plainDoc = await read(), webDoc = await read();
  const plainWarn = silenceLogger(plainDoc), webWarn = silenceLogger(webDoc);
  const srcTex = srcDoc.getRoot().listTextures(), plainTex = plainDoc.getRoot().listTextures(), webTex = webDoc.getRoot().listTextures();
  const decodedImages = []; // for the render of the decoded KTX2 textures
  const threads = Math.max(1, Math.floor(NCPU / ctx.jobs));
  for (let ti = 0; ti < srcTex.length; ti++) {
    const t = srcTex[ti];
    const slots = listTextureSlots(t);
    const keys = [...new Set(slots.map(slotKeyOf))];
    if (!keys.length) keys.push('other');
    // A texture shared by several slots (an ORM texture used for occlusion and metal-rough, say) uses the
    // settings of its most demanding slot, in this order.
    keys.sort((a, b) => SLOT_PRIORITY.indexOf(a) - SLOT_PRIORITY.indexOf(b));
    const s = asset.textures[keys[0]];
    if (keys.some((k) => !deepEqual(asset.textures[k], s))) result.warnings.push(`texture ${ti} "${t.getName()}" is shared by ${keys.join(', ')} with different settings; it uses the ${keys[0]} settings`);
    const colorSpace = getTextureColorSpace(t) === 'srgb' ? 'srgb' : 'linear';
    const kind = textureKind(slots, colorSpace);
    const image = t.getImage();
    const stats = await channelStats(image, kind), ranges = await channelRanges(image);
    // the channels its slots read: metal-rough G and B, occlusion R, colors RGB (and A for base color)
    const used = new Set();
    for (const sl of slots) {
      if (sl === 'metallicRoughnessTexture') { used.add(1); used.add(2); }
      else if (sl === 'occlusionTexture') used.add(0);
      else { used.add(0); used.add(1); used.add(2); if (sl === 'baseColorTexture' && stats.channels > 3) used.add(3); }
    }
    if (!used.size) [0, 1, 2].forEach((c) => used.add(c));
    // flat: one value in every used channel at the source's full resolution (FLAT_LEVELS)
    const flat = [...used].every((c) => ranges[c] != null && ranges[c].range <= FLAT_LEVELS);
    // Flat and droppable without changing the look: factors can carry a flat color, emissive or metal-rough
    // value exactly, but a normal map only when it is the flat "straight up" normal, and occlusion only when
    // it is about 1 (no occlusion), since glTF has no factor for either.
    const m255 = (c) => stats.mean[c] * 255;
    const droppable = flat && slots.every((sl) => sl === 'normalTexture' ? Math.abs(m255(0) - 127.5) <= 3 && Math.abs(m255(1) - 127.5) <= 3 && m255(2) >= 250
      : sl === 'occlusionTexture' ? m255(0) >= 250 : true);
    const eff = (k) => { const d = asset.textures[k].drop; return d === 'if_flat' ? droppable : !!d; };
    const dropIt = eff(keys[0]);
    if (dropIt && keys.some((k) => !eff(k))) throw new AssetError(`texture "${t.getName()}" is shared by ${keys.join(', ')}: ${keys[0]} drops it but ${keys.filter((k) => !eff(k)).join(', ')} does not`);
    const tinfo = { index: ti, name: t.getName(), slots, kind, colorSpace, sourceBytes: image.byteLength, sourceMime: t.getMimeType(), channelMean: stats.mean.map((v) => round(v * 255, 1)), channelStd: stats.std.map((v) => round(v, 1)), channelRange: ranges.map((c) => (c ? [c.min, c.max] : null)), flat, droppable };
    if (dropIt) {
      const drop = s.drop === true || s.drop === 'if_flat' ? {} : s.drop;
      dropTextureSlots(plainDoc, plainTex[ti], slots, stats, drop, result.drops);
      dropTextureSlots(webDoc, webTex[ti], slots, stats, drop, []);
      result.textures.push({ ...tinfo, dropped: true });
      continue;
    }
    // max_size: auto -> the smallest halving of the source whose average density reaches texel_ratio texels per
    // screen pixel at seen_from_m
    const meta = await sharp(Buffer.from(image), { limitInputPixels: false }).metadata();
    const cov = coverage.get(t), atSource = texelsPerM(cov, meta.width, meta.height);
    let maxSize = s.max_size, auto = null;
    if (s.max_size === 'auto') {
      const target = s.texel_ratio * pxPerM;
      maxSize = autoSize(Math.max(meta.width, meta.height), atSource, target);
      auto = { texelRatio: s.texel_ratio, targetTexelsPerM: round(target, 1), sourceTexelsPerM: round(atSource, 1), maxSize };
      if (!(atSource > 0)) result.warnings.push(`texture ${ti} "${t.getName()}": max_size auto found no drawn surface using it, so it keeps the source's size`);
      else if (atSource < target) { auto.note = `the source itself has fewer texels than that (${round(atSource, 1)} per metre), so it keeps the source's size`; auto.belowTarget = true; }
    }
    // the renders decide sizes after the first copy (sizeByRenders: the step-up and the halving trial): asset.sizes
    // holds the long sides being tried, and the ones kept, by texture index
    const trialSize = asset.sizes?.[ti] ?? null;
    if (trialSize != null) maxSize = trialSize;
    // the resize's cache key: the sha256 of this image's own bytes (a .gltf's separate image can change while its
    // JSON stays the same), the texture's index and kind and the size; resizeTexture adds the resize method's
    // version and the alpha bleeding
    const cacheKey = `${sha256(image).slice(0, 16)}-t${ti}-${kind}-${maxSize}`;
    // alpha bleeding (bleedAlpha) only where the alpha is transparency wherever the texture is used: base color
    // alone, in materials that blend or cut out (an OPAQUE material ignores alpha and shows the color under it)
    const bleed = slots.length > 0 && slots.every((sl) => sl === 'baseColorTexture')
      && srcDoc.getRoot().listMaterials().filter((mt) => mt.getBaseColorTexture() === t).every((mt) => mt.getAlphaMode() !== 'OPAQUE');
    const r = await resizeTexture(image, { maxSize, kind, cacheDir: ctx.cacheDir, cacheKey, bleed });
    const base = `${asset.id}-t${ti}-${keys.join('+')}`;
    const pngFile = path.join(work, `${base}.png`), ktxFile = path.join(work, `${base}.ktx2`), decFile = path.join(work, `${base}.decoded.png`);
    await fsp.writeFile(pngFile, r.png);
    const wr = wrapOf(srcDoc, t);
    if (wr.mixed) result.warnings.push(`texture ${ti} "${t.getName()}": its samplers wrap differently (${wr.modes.map((m) => `${m.slot}${m.material != null ? ` of material "${m.material}"` : ''}: S ${m.s}, T ${m.t}`).join('; ')}); ktx create --mipmap-wrap takes one mode for both axes, so its mips are made with ${wr.wrap}`);
    const enc = await encodeKtx2(pngFile, ktxFile, s, { colorSpace, channels: r.channels, wrap: wr.wrap, threads, isNormal: kind === 'normal' });
    const ktx = await fsp.readFile(ktxFile);
    await decodeKtx2(ktxFile, decFile);
    plainTex[ti].setImage(new Uint8Array(r.png)).setMimeType('image/png').setURI(`${asset.id}-${keys.join('+')}.png`);
    webTex[ti].setImage(new Uint8Array(ktx)).setMimeType('image/ktx2').setURI(`${asset.id}-${keys.join('+')}.ktx2`);
    decodedImages.push({ index: ti, file: decFile, png: pngFile });
    // quality: the codec against the resized source (and, reported apart, what the resize itself lost);
    // ctx.imageMetrics stands in for imageMetrics in the self-test
    const metrics = await (ctx.imageMetrics || imageMetrics)(pngFile, decFile);
    const ref = await rawRGB(pngFile), dec = await rawRGB(decFile);
    if (ref.width !== dec.width || ref.height !== dec.height) throw new AssetError(`texture "${t.getName()}": KTX2 is ${dec.width}x${dec.height}, PNG is ${ref.width}x${ref.height}`);
    if (kind === 'normal') metrics.normal = normalAngles(ref, dec);
    if (kind === 'color') metrics.smooth = smoothRegionMetrics(ref, dec);
    if (kind === 'data' && slots.includes('metallicRoughnessTexture')) metrics.texels = mrTexelMetrics(ref, dec);
    if (r.hasAlpha) metrics.alpha = await alphaMetrics(pngFile, decFile);
    metrics.resolutionLoss = r.resolutionLoss ?? null;
    if (s.mipmaps !== false) {
      metrics.mips = await mipMetrics(ktxFile, pngFile, kind, used, work, enc.args);
      metrics.mipChainJudged = CHAIN_JUDGED_FILTERS.includes(s.mipmap_filter || 'lanczos4');
    }
    const flags = [...judgeTexture(kind, slots, metrics, q, { rendersJudge: asset.renderCheck !== 'none' }), ...judgeMips(kind, metrics.mips, q, s.mipmap_filter || 'lanczos4')];
    for (const p of metricProblems(kind, slots, metrics, { rendersJudge: asset.renderCheck !== 'none', filter: s.mipmap_filter || 'lanczos4', hasAlpha: r.hasAlpha, size: [r.width, r.height], mipmaps: s.mipmaps !== false })) result.errors.push(`texture ${ti} (${keys.join('+')}): ${p}`);
    let crops = [];
    if (ev && ctx.crops) crops = await makeCrops(ref, dec, path.join(ev, `crop-t${ti}-${keys.join('+')}`), `${keys.join('+')} ${r.width}x${r.height}`);
    if (ev && ctx.keepTextures) { await fsp.copyFile(pngFile, path.join(ev, `${base}.png`)); await fsp.copyFile(decFile, path.join(ev, `${base}.decoded.png`)); await fsp.copyFile(ktxFile, path.join(ev, `${base}.ktx2`)); }
    for (const f of flags) result.flags.push(`texture ${ti} (${keys.join('+')}): ${f}`);
    const gpu = gpuBytes(r.width, r.height, { mipmaps: s.mipmaps !== false, codec: s.codec, alpha: r.hasAlpha });
    const density = texelsPerM(cov, r.width, r.height);
    result.textures.push({ ...tinfo, settings: s, settingKey: keys[0], auto, maxSize, trialSize, texelsPerM: round(density, 1), texelsPerScreenPx: round(density / pxPerM, 3), size: [r.width, r.height], sourceSize: [r.srcWidth, r.srcHeight], alpha: r.hasAlpha, alphaBleedTexels: r.bled ?? 0, ktx2Bytes: ktx.length, pngBytes: r.png.length, gpuBytes: gpu.compressed, gpuBytesBc1Bc3: gpu.bc1_bc3, gpuBytesRgba8: gpu.rgba8, metrics, flags, crops: crops.map((f) => path.relative(ctx.evidenceDir, f)), ktxArgs: enc.args.join(' ') });
  }

  // Every material slot still shows the texture made from the source's texture in that slot, or none where that slot
  // was dropped (a copy whose materials point at the wrong images would pass every per-texture check); and where
  // each source image went in each copy, for the raw JSON check below.
  const SLOT_GETTERS = { baseColorTexture: 'getBaseColorTexture', normalTexture: 'getNormalTexture', metallicRoughnessTexture: 'getMetallicRoughnessTexture', occlusionTexture: 'getOcclusionTexture', emissiveTexture: 'getEmissiveTexture' };
  const droppedTex = new Set(result.textures.filter((x) => x.dropped).map((x) => x.index));
  const srcMats = srcDoc.getRoot().listMaterials();
  for (const [label, d, list] of [['plain', plainDoc, plainTex], ['web', webDoc, webTex]]) {
    const mats = d.getRoot().listMaterials();
    if (mats.length !== srcMats.length) { result.errors.push(`${label} copy: ${mats.length} materials, the source has ${srcMats.length}`); continue; }
    srcMats.forEach((m, mi) => {
      for (const [slot, get] of Object.entries(SLOT_GETTERS)) {
        const st = m[get](), ti = st ? srcTex.indexOf(st) : -1, have = mats[mi][get]();
        const want = ti < 0 || droppedTex.has(ti) ? null : list[ti];
        if (have !== want) result.errors.push(`${label} copy: material ${mi}:"${m.getName()}" ${slot} shows ${have ? `texture "${have.getName()}"` : 'no texture'}, should show ${want ? `texture ${ti} "${want.getName()}"` : 'none'}`);
      }
    });
  }
  const imageMapOf = (list) => { let k = 0; return list.map((t) => (t.isDisposed() ? null : k++)); };
  const plainImageMap = imageMapOf(plainTex), webImageMap = imageMapOf(webTex);

  // Web geometry: explicit steps only. No join, flatten, instance, palette, dedup, prune or weld: every node,
  // name, transform, extra and empty node stays exactly as it was.
  const g = asset.geometry;
  let steps = new Map();
  const geometryNotes = [];
  if (g.meshopt) {
    // reorder() and quantize() drop vertices no index uses, which would change vertex counts: a primitive that has
    // any is taken out of its mesh while they run (so it keeps its vertices, still meshopt-compressed), and every
    // primitive goes back in its original order afterwards.
    const unused = primitivesWithUnusedVertices(webDoc);
    // gltf-transform 4.5.1's quantize() reads every morph target's POSITION and throws on a target without one
    // (glTF allows it): such primitives are left out of reorder and quantize the same way
    const noPos = [];
    webDoc.getRoot().listMeshes().forEach((m, mi) => m.listPrimitives().forEach((p, pj) => { const t = p.listTargets().findIndex((x) => !x.getAttribute('POSITION')); if (t >= 0) noPos.push({ prim: p, text: `mesh ${mi}:"${m.getName()}" prim ${pj}: morph target ${t} has no POSITION` }); }));
    if (noPos.length) geometryNotes.push(`reorder and quantize skipped for ${noPos.length} primitive(s) with a morph target without POSITION (${noPos.slice(0, 4).map((u) => u.text).join('; ')})`);
    for (const u of noPos) if (!unused.some((x) => x.prim === u.prim)) unused.push({ ...u, noPos: true });
    const unusedSet = new Set(unused.map((u) => u.prim)), detached = [], placeholders = [];
    if (unused.some((u) => !u.noPos)) {
      geometryNotes.push(`reorder and quantize skipped for ${unused.filter((u) => !u.noPos).length} primitive(s) with vertices no index uses (${unused.filter((u) => !u.noPos).slice(0, 4).map((u) => u.text).join('; ')})`);
    }
    if (unused.length) {
      for (const m of webDoc.getRoot().listMeshes()) {
        const prims = m.listPrimitives();
        if (!prims.some((p) => unusedSet.has(p))) continue;
        detached.push([m, prims]);
        for (const p of prims) if (unusedSet.has(p)) m.removePrimitive(p);
        // quantize() refuses a mesh with no primitive at all: a one-point stand-in without indices (which reorder
        // skips and quantize leaves alone, since POSITION is not quantized) holds its place until they are back
        if (!m.listPrimitives().length) {
          const ph = webDoc.createPrimitive().setAttribute('POSITION', webDoc.createAccessor().setType('VEC3').setArray(new Float32Array(3)).setBuffer(webDoc.getRoot().listBuffers()[0]));
          m.addPrimitive(ph); placeholders.push(ph);
        }
      }
    }
    await webDoc.transform(reorder({ encoder: MeshoptEncoder, target: 'size', cleanup: false }));
    const sem = [];
    if (g.texcoord_bits) sem.push('TEXCOORD_\\d+');
    if (g.weight_bits) sem.push('JOINTS_\\d+', 'WEIGHTS_\\d+');
    let held = [];
    if (g.color_bits) {
      sem.push('COLOR_\\d+');
      held = holdOutOfRangeColors(webDoc);
      if (held.length) geometryNotes.push(`vertex colors kept as floats in ${held.length} attribute(s) with values outside 0..1 (${held.slice(0, 4).map(([, s2]) => s2).join(', ')})`);
    }
    if (sem.length) {
      await webDoc.transform(quantize({
        // POSITION is not quantized (that would move node transforms, add nodes and clone skins); it is
        // snapped to a grid below instead. Morph targets are untouched.
        pattern: new RegExp(`^(${sem.join('|')})$`), patternTargets: /^$/,
        quantizeTexcoord: g.texcoord_bits || 16, quantizeColor: g.color_bits || 16, quantizeWeight: g.weight_bits || 16,
        normalizeWeights: !!g.weight_bits, cleanup: false,
      }));
    }
    restoreHeldColors(held);
    for (const [m, prims] of detached) { for (const p of m.listPrimitives()) m.removePrimitive(p); for (const p of prims) m.addPrimitive(p); }
    for (const ph of placeholders) { const a = ph.getAttribute('POSITION'); ph.dispose(); a.dispose(); }
    if (g.position_bits) steps = snapPositions(webDoc, g.position_bits, g.position_grid);
    webDoc.createExtension(KHRMeshQuantization).setRequired(true);
    // meshopt's quaternion filter treats every rotation output as a unit quaternion, but a CUBICSPLINE sampler's
    // outputs include tangents, which it would normalize: such files are written without filters (lossless).
    const cubicRotation = webDoc.getRoot().listAnimations().some((a) => a.listChannels().some((c) => c.getTargetPath() === 'rotation' && c.getSampler()?.getInterpolation() === 'CUBICSPLINE'));
    if (cubicRotation) geometryNotes.push('meshopt filters off (normals, tangents and animation stored unfiltered): a CUBICSPLINE rotation\'s tangents would be normalized by the quaternion filter');
    webDoc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: cubicRotation ? EXTMeshoptCompression.EncoderMethod.QUANTIZE : EXTMeshoptCompression.EncoderMethod.FILTER });
  }
  if (webTex.some((t) => t.getMimeType() === 'image/ktx2')) webDoc.createExtension(KHRTextureBasisu).setRequired(true);
  // The plain copy: dequantize and drop compression extensions if the source had them, so any importer reads it.
  for (const e of plainDoc.getRoot().listExtensionsUsed()) {
    if (['EXT_meshopt_compression', 'KHR_draco_mesh_compression', 'KHR_texture_basisu', 'EXT_texture_webp', 'EXT_texture_avif'].includes(e.extensionName)) e.dispose();
  }
  if (plainDoc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_mesh_quantization')) {
    await plainDoc.transform(dequantize());
    plainDoc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_mesh_quantization')?.dispose();
  }
  // reorder() and quantize() make new accessors and leave the old ones behind: without this, the web copy would
  // carry the source's whole uncompressed geometry as dead weight.
  disposeUnusedAccessors(webDoc);
  disposeUnusedAccessors(plainDoc);

  const webOut = restoreExactValues(await io.writeBinary(webDoc), webDoc, src.json);
  const plainOut = restoreExactValues(await io.writeBinary(plainDoc), plainDoc, src.json);
  for (const p of webOut.problems) result.errors.push(`web copy: ${p}`);
  for (const p of plainOut.problems) result.errors.push(`plain copy: ${p}`);
  const webBytes = webOut.bytes, plainBytes = plainOut.bytes;
  const webFile = path.join(work, `${asset.id}.glb`), plainFile = path.join(work, `${asset.id}.plain.glb`);
  await fsp.writeFile(webFile, webBytes); await fsp.writeFile(plainFile, plainBytes);

  // Read both back and prove the structure survived.
  const webBack = await io.readBinary(new Uint8Array(webBytes)); silenceLogger(webBack);
  const plainBack = await io.readBinary(new Uint8Array(plainBytes)); silenceLogger(plainBack);
  // the source as it should look after the configured drops
  const expected = snapshot(plainDoc);
  const dropDiffs = compareSnapshots(srcSnap, expected, { ignore: [] });
  const allowedDrop = (d) => /^material \d+:".*"\.(slots|metallicFactor|roughnessFactor|baseColorFactor|emissiveFactor|normalScale|occlusionStrength)/.test(d) || /^texture (count|\d+)/.test(d);
  for (const d of dropDiffs) if (!allowedDrop(d)) result.errors.push(`unexpected change before writing: ${d}`);
  const webSnap = snapshot(webBack), plainSnap = snapshot(plainBack);
  for (const d of compareSnapshots(stripCompression(expected), stripCompression(webSnap))) result.errors.push(`web copy: ${d}`);
  for (const d of compareSnapshots(stripCompression(expected), stripCompression(plainSnap))) result.errors.push(`plain copy: ${d}`);
  for (const name of asset.expectNodes) {
    for (const [label, s] of [['web', webSnap], ['plain', plainSnap]]) {
      const n = s.nodes.find((x) => x.name === name);
      if (!n) result.errors.push(`${label} copy: expected node "${name}" is missing`);
    }
  }
  // The same comparison again from the written files' own JSON, without gltf-transform's reader in the way:
  // node names, parents, children, empty nodes, extras, transforms, animation names, channel and sampler
  // counts, skins and joint counts, meshes, morph targets.
  const webRaw = rawStructure(gltfJson(webBytes)), plainRaw = rawStructure(gltfJson(plainBytes));
  for (const d of compareRaw(srcRaw, webRaw, { imageMap: webImageMap })) result.errors.push(`web copy (raw JSON): ${d}`);
  for (const d of compareRaw(srcRaw, plainRaw, { imageMap: plainImageMap })) result.errors.push(`plain copy (raw JSON): ${d}`);
  result.errors.push(...markerErrors(webRaw, 'web copy'), ...markerErrors(plainRaw, 'plain copy'));
  if (webRaw.unusedAccessors) result.errors.push(`web copy: ${webRaw.unusedAccessors} accessors nothing uses (dead weight)`);
  if (plainRaw.unusedAccessors) result.errors.push(`plain copy: ${plainRaw.unusedAccessors} accessors nothing uses`);
  const needExt = ['EXT_meshopt_compression', 'KHR_mesh_quantization'].filter(() => g.meshopt);
  if (webTex.some((t) => t.getMimeType() === 'image/ktx2')) needExt.push('KHR_texture_basisu');
  for (const e of needExt) if (!webRaw.extensionsRequired.includes(e)) result.errors.push(`web copy: ${e} is not in extensionsRequired`);
  for (const e of ['EXT_meshopt_compression', 'KHR_texture_basisu', 'KHR_mesh_quantization', 'KHR_draco_mesh_compression', 'EXT_texture_webp', 'EXT_texture_avif']) if (plainRaw.extensionsUsed.includes(e)) result.errors.push(`plain copy uses ${e}`);
  result.rawStructure = { source: rawSummary(srcRaw), web: rawSummary(webRaw), plain: rawSummary(plainRaw), same: !result.errors.some((e) => e.includes('(raw JSON)')) };
  // values
  for (const d of checkPlainValues(srcDoc, plainBack)) result.errors.push(`plain copy: ${d}`);
  const wv = g.meshopt ? checkWebValues(srcDoc, webBack, steps, g) : { diffs: checkPlainValues(srcDoc, webBack), stats: {} };
  for (const d of wv.diffs) result.errors.push(`web copy: ${d}`);
  const wa = g.meshopt ? checkWebAnimations(srcDoc, webBack) : { diffs: [], stats: {} };
  for (const d of wa.diffs) result.errors.push(`web copy: ${d}`);
  // texture sizes: the plain PNG and the web KTX2 must match
  webBack.getRoot().listTextures().forEach((t, i) => {
    const p = plainBack.getRoot().listTextures()[i];
    const a = t.getSize(), b = p?.getSize();
    if (!b || a[0] !== b[0] || a[1] !== b[1]) result.errors.push(`texture ${i}: web ${a} vs plain ${b} sizes differ`);
  });
  // validation
  const vWeb = await validateGltf(webFile, ev ? path.join(ev, 'validate-web.csv') : null);
  const vPlain = await validateGltf(plainFile, ev ? path.join(ev, 'validate-plain.csv') : null);
  if (vWeb.errors) result.errors.push(`gltf-transform validate: ${vWeb.errors} errors in the web copy: ${vWeb.issues.filter((i) => i.severity === 0).map((i) => `${i.code} ${i.pointer}`).slice(0, 8).join('; ')}`);
  if (vPlain.errors) result.errors.push(`gltf-transform validate: ${vPlain.errors} errors in the plain copy: ${vPlain.issues.filter((i) => i.severity === 0).map((i) => `${i.code} ${i.pointer}`).slice(0, 8).join('; ')}`);

  // The KTX2 + float copy: the plain copy's document (float geometry, the same drops) carrying the web copy's
  // KTX2 files byte for byte, for engines that read KTX2 but not meshopt. Checked like the plain copy, and its
  // textures must be the web copy's exactly.
  let floatInfo = null, floatFile = null, vFloat = null;
  if (ctx.ktx2Float) {
    const floatDoc = cloneDocument(plainDoc); silenceLogger(floatDoc);
    const ft = floatDoc.getRoot().listTextures(), wt = webDoc.getRoot().listTextures();
    if (ft.length !== wt.length) throw new AssetError(`KTX2 + float copy: ${ft.length} textures, web copy ${wt.length}`);
    ft.forEach((tex, i) => tex.setImage(wt[i].getImage()).setMimeType(wt[i].getMimeType()).setURI(wt[i].getURI()));
    if (ft.some((tex) => tex.getMimeType() === 'image/ktx2')) floatDoc.createExtension(KHRTextureBasisu).setRequired(true);
    const floatOut = restoreExactValues(await io.writeBinary(floatDoc), floatDoc, src.json);
    for (const p of floatOut.problems) result.errors.push(`KTX2 + float copy: ${p}`);
    floatFile = path.join(work, `${asset.id}.ktx2-float.glb`);
    await fsp.writeFile(floatFile, floatOut.bytes);
    const floatBack = await io.readBinary(new Uint8Array(floatOut.bytes)); silenceLogger(floatBack);
    for (const d of compareSnapshots(stripCompression(expected), stripCompression(snapshot(floatBack)))) result.errors.push(`KTX2 + float copy: ${d}`);
    const floatRaw = rawStructure(gltfJson(floatOut.bytes));
    for (const d of compareRaw(srcRaw, floatRaw, { imageMap: plainImageMap })) result.errors.push(`KTX2 + float copy (raw JSON): ${d}`);
    result.errors.push(...markerErrors(floatRaw, 'KTX2 + float copy'));
    if (floatRaw.unusedAccessors) result.errors.push(`KTX2 + float copy: ${floatRaw.unusedAccessors} accessors nothing uses`);
    for (const e of ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_draco_mesh_compression']) if (floatRaw.extensionsUsed.includes(e)) result.errors.push(`KTX2 + float copy uses ${e}`);
    if (ft.some((tex) => tex.getMimeType() === 'image/ktx2') && !floatRaw.extensionsRequired.includes('KHR_texture_basisu')) result.errors.push('KTX2 + float copy: KHR_texture_basisu is not in extensionsRequired');
    for (const d of checkPlainValues(srcDoc, floatBack)) result.errors.push(`KTX2 + float copy: ${d}`);
    const wbt = webBack.getRoot().listTextures(), fbt = floatBack.getRoot().listTextures();
    if (wbt.length !== fbt.length || wbt.some((tex, i) => sha256(tex.getImage()) !== sha256(fbt[i].getImage()))) result.errors.push('KTX2 + float copy: its textures are not byte for byte the web copy\'s');
    vFloat = await validateGltf(floatFile, ev ? path.join(ev, 'validate-ktx2-float.csv') : null);
    if (vFloat.errors) result.errors.push(`gltf-transform validate: ${vFloat.errors} errors in the KTX2 + float copy: ${vFloat.issues.filter((i) => i.severity === 0).map((i) => `${i.code} ${i.pointer}`).slice(0, 8).join('; ')}`);
    floatInfo = { bytes: floatOut.bytes.length, sha256: sha256(floatOut.bytes) };
  }
  result.warnings.push(...geometryNotes, ...new Set([...webWarn, ...plainWarn]));

  // bytes by part of the web copy
  const textureBytes = result.textures.reduce((s, t) => s + (t.ktx2Bytes || 0), 0);
  // the extras the manifest repeats, for engines whose importers drop glTF extras (exactly as the file has them)
  const extras = manifestExtrasOf(src.json, asset.manifestExtras);
  const animationBytes = webBack.getRoot().listAnimations().reduce((s, a) => s + a.listSamplers().reduce((t, sm) => t + sm.getInput().getByteLength() + sm.getOutput().getByteLength(), 0), 0);
  const clipTimes = (a) => { const t0c = a.channels.length ? Math.min(...a.channels.map((c) => c.t0 ?? 0)) : 0, t1c = Math.max(t0c, ...a.channels.map((c) => c.t1 ?? 0)); return { start_s: round(t0c, 4), end_s: round(t1c, 4), duration_s: round(t1c - t0c, 4) }; };
  Object.assign(result, {
    source: { path: asset.source, bytes: srcBytes.length, sha256: srcSha, resources: src.resources.length ? src.resources : undefined },
    web: { bytes: webBytes.length, sha256: sha256(webBytes), textureBytes, otherBytes: webBytes.length - textureBytes },
    plain: { bytes: plainBytes.length, sha256: sha256(plainBytes) },
    ktx2Float: floatInfo,
    gpu: { compressed: result.textures.reduce((s, t) => s + (t.gpuBytes || 0), 0), bc1_bc3: result.textures.reduce((s, t) => s + (t.gpuBytesBc1Bc3 || 0), 0), rgba8: result.textures.reduce((s, t) => s + (t.gpuBytesRgba8 || 0), 0) },
    clips: webSnap.animations.map((a) => a.name),
    // duration is end minus start: a clip whose keys start at 0.5 s and end at 1.5 s lasts 1 s
    clipDetails: webSnap.animations.map((a) => ({ name: a.name, ...clipTimes(a), channels: a.channels.length })),
    extras,
    structure: structureSummary(webSnap, webBack),
    checks: { geometry: wv.stats, animation: wa.stats, animationRawBytes: animationBytes, validateWeb: vWeb, validatePlain: vPlain, validateKtx2Float: vFloat, sourceVsWeb: 'compared', sourceVsPlain: 'compared', sourceVsKtx2Float: floatInfo ? 'compared' : undefined },
    // the settings of the slots this model uses (all of them are in the config)
    settings: { preset: asset.preset, textures: Object.fromEntries(Object.entries(asset.textures).filter(([k]) => result.textures.some((t) => t.slots.some((sl) => slotKeyOf(sl) === k)))), geometry: g },
    files: { web: webFile, plain: plainFile, ktx2Float: floatFile },
    work, decodedImages, sourceCopy,
  });
  if (ev) {
    await fsp.writeFile(path.join(ev, 'structure-source.json'), JSON.stringify(srcSnap, null, 1));
    await fsp.writeFile(path.join(ev, 'structure-web.json'), JSON.stringify(webSnap, null, 1));
    await fsp.writeFile(path.join(ev, 'structure-plain.json'), JSON.stringify(plainSnap, null, 1));
    await fsp.writeFile(path.join(ev, 'structure-raw.json'), JSON.stringify({ source: srcRaw, web: webRaw, plain: plainRaw, differences: result.errors.filter((e) => e.includes('raw JSON')) }, null, 1));
  }
  result.ok = result.errors.length === 0;
  result.seconds = round((Date.now() - t0) / 1000, 1);
  return result;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Blender renders: source, plain copy and decoded KTX2, from the same cameras; judged against the source  */
/* ----------------------------------------------------------------------------------------------------- */

// Lit by one of Blender's own outdoor HDRIs (so reflections show roughness and metal errors) plus a sun for
// shape, on a transparent film (the alpha is the model's mask). The views from each of the four sides (sides:
// RENDER_SIDES) are at most as magnified as the game's closest view of the model (px_per_unit: screen pixels per
// file unit at seen_from_m): the whole model (framed to fit, or at the game's magnification when fitting would
// magnify it more, for a small model); when the whole view is less magnified than the game's, a close view at the
// game's magnification centred on the first surface seen in the upper half; and at the game's magnification, one
// view per detail view (a bone: the vertices it and its child bones move, such as a character's head or hand; any
// other node: the meshes under it). With near set, the run makes one view instead, from near.side at near.factor
// times the game's magnification (renderModel: half seen_from_m): the whole model when it fits, else a close view
// aimed the same way. The framing comes from the first file (the source) and is reused for the others, so every
// file is seen through exactly the same cameras.
const BLENDER_SCRIPT = String.raw`
import bpy, sys, math, os, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree
cfg = json.load(open(sys.argv[sys.argv.index('--') + 1]))
out_dir, size = cfg['out_dir'], int(cfg['size'])
os.makedirs(out_dir, exist_ok=True)

def pick_engine(scene):
    for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT', 'CYCLES'):
        try:
            scene.render.engine = eng
            return eng
        except TypeError:
            continue
    return scene.render.engine

def hidden(ob):
    # a collision shell: a node named *.collision and everything under one (as the tool's own measures leave them out)
    p = ob
    while p is not None:
        if p.name.endswith('.collision'):
            return True
        p = p.parent
    if ob.hide_render:
        return True
    # objects the importer keeps out of the render, such as the bone shapes in its glTF_not_exported collection
    for c in bpy.data.collections:
        if c.hide_render and ob.name in c.all_objects:
            return True
    try:
        if ob.get('render') is False or ob.get('render') == 0:
            return True
    except Exception:
        pass
    return False

def eval_coords(ob, dg):
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    pts = [ev.matrix_world @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return pts

def box(pts):
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    return mn, mx

def detail_points(name, dg):
    # a bone: the vertices weighted (>= 0.5 in all) to it and the bones under it
    for arm in [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']:
        bone = arm.data.bones.get(name)
        if bone is None:
            continue
        names = {bone.name} | {b.name for b in bone.children_recursive}
        pts = []
        for ob in bpy.context.scene.objects:
            if ob.type != 'MESH' or hidden(ob):
                continue
            gi = {g.index for g in ob.vertex_groups if g.name in names}
            if not gi:
                continue
            co = eval_coords(ob, dg)
            for v in ob.data.vertices:
                if sum(g.weight for g in v.groups if g.group in gi) >= 0.5 and v.index < len(co):
                    pts.append(co[v.index])
        return pts, 'bone'
    # any other node: the meshes under it
    ob = bpy.context.scene.objects.get(name)
    if ob is not None:
        pts = []
        for o in [ob] + list(ob.children_recursive):
            if o.type == 'MESH' and not hidden(o):
                pts += eval_coords(o, dg)
        return pts, 'node'
    return [], 'missing'

aim_trees = None
def shown_trees(scene, dg):
    # one BVH tree for each mesh the render shows (hidden() leaves out the collision shells), in the mesh's own space,
    # with its world matrix and its inverse, and for each face whether the render culls it from behind (its material
    # has backface culling; a face with no material is drawn from both sides)
    global aim_trees
    if aim_trees is None:
        aim_trees = []
        for ob in scene.objects:
            if ob.type != 'MESH' or hidden(ob):
                continue
            ev = ob.evaluated_get(dg)
            m = ev.matrix_world.copy()
            if abs(m.determinant()) < 1e-30:
                continue
            me = ev.to_mesh()
            mats = [s.material for s in ev.material_slots]
            polys = [tuple(p.vertices) for p in me.polygons]
            cull = [p.material_index < len(mats) and mats[p.material_index] is not None and bool(mats[p.material_index].use_backface_culling) for p in me.polygons]
            verts = [v.co.copy() for v in me.vertices]
            ev.to_mesh_clear()
            if polys:
                aim_trees.append((BVHTree.FromPolygons(verts, polys), m, m.inverted(), cull))
    return aim_trees

fixed = None
fixed_views = None
report = {'jobs': {}, 'details': {}}
for job in cfg['jobs']:
    label, path = job[0], job[1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    eng = pick_engine(scene)
    bpy.ops.import_scene.gltf(filepath=path)
    for ob in list(scene.objects):
        if ob.type == 'ARMATURE':
            ob.data.pose_position = 'REST'
        if hidden(ob):
            ob.hide_render = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    aim_trees = None
    if fixed is None:
        pts = []
        for ob in scene.objects:
            if ob.type == 'MESH' and not hidden(ob):
                pts += eval_coords(ob, dg)
        mn, mx = box(pts) if pts else (Vector((-1, -1, -1)), Vector((1, 1, 1)))
        details = {}
        for name in cfg['details']:
            dp, how = detail_points(name, dg)
            if dp:
                a, b = box(dp)
                details[name] = {'center': list((a + b) / 2), 'radius': max((b - a).length / 2, 1e-4), 'verts': len(dp), 'how': how}
            else:
                details[name] = {'verts': 0, 'how': how}
        fixed = (mn.copy(), mx.copy(), details, len(pts))
        report['details'] = details
    mn, mx, details, nverts = fixed
    center = (mn + mx) / 2
    radius = max((mx - mn).length / 2, 1e-3)
    world = bpy.data.worlds.new('w'); scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    nt = world.node_tree
    bg = nt.nodes.get('Background')
    if cfg.get('hdri') and os.path.exists(cfg['hdri']):
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(cfg['hdri'])
        nt.links.new(env.outputs['Color'], bg.inputs['Color'])
        bg.inputs['Strength'].default_value = cfg.get('hdri_strength', 1.0)
    else:
        bg.inputs[0].default_value = (0.55, 0.57, 0.62, 1.0); bg.inputs[1].default_value = 0.9
    sun_data = bpy.data.lights.new('sun', 'SUN'); sun_data.energy = cfg.get('sun', 2.0); sun_data.angle = math.radians(3)
    sun = bpy.data.objects.new('sun', sun_data); scene.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    cam_data = bpy.data.cameras.new('cam'); cam_data.lens = 50; cam_data.sensor_width = 36
    cam = bpy.data.objects.new('cam', cam_data); scene.collection.objects.link(cam); scene.camera = cam
    scene.render.resolution_x = size; scene.render.resolution_y = size; scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    try:
        scene.view_settings.look = 'None'
    except Exception:
        pass
    try:
        scene.eevee.taa_render_samples = 64
    except Exception:
        pass
    try:
        scene.cycles.samples = 64
    except Exception:
        pass
    fov = 2 * math.atan(18 / 50)
    tanh = math.tan(fov / 2)
    ppu = float(cfg['px_per_unit'])
    def dist_for(res, p):
        # the distance at which res pixels span res / p file units at the target
        return res / (2 * tanh * p)
    def fit_res(r, p):
        # pixels for a frame that holds a sphere of radius r at p pixels per unit (whole multiple of 4)
        return int(max(64, min(size, math.ceil(2 * r * p / math.cos(fov / 2) * 1.04 / 4) * 4)))
    def aim_for(direction):
        # the first surface a camera on this side sees on a ray from outside to the middle of the upper half (then
        # to the middle, then to points around it), so a close view looks at the model from outside it: the nearest
        # face of a mesh the render shows that faces the camera, or whose material draws its back too. A hidden
        # mesh is never in the way (a collision shell can lie exactly on the ground it covers, and stepping past it
        # stepped past the ground too), and a face the render culls from behind is looked through, as the render does.
        aim = center + Vector((0, 0, (mx.z - center.z) * 0.5))
        side = direction.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(direction).normalized()
        tries = [aim, center] + [aim + side * (radius * 0.25 * i) + up * (radius * 0.25 * j) for i in (-2, -1, 1, 2) for j in (-1, 0, 1)]
        step = max(radius * 1e-5, 1e-7)
        for t in tries:
            origin = t + direction * (radius * 4)
            best = None
            for tree, m, mi, cull in shown_trees(scene, dg):
                # the ray in the mesh's own space: a step of eps there is a step of step along the ray in the world
                o, d = mi @ origin, mi.to_3x3() @ -direction
                if d.length == 0:
                    continue
                eps = step * d.length
                d = d.normalized()
                for _ in range(64):
                    loc, nrm, idx, _dist = tree.ray_cast(o, d)
                    if loc is None:
                        break
                    # drawn: facing the camera, or not culled; a drawn face within eps of the hit (one lying on it)
                    # counts too
                    if any(n.dot(d) < 0 or not cull[i] for _l, n, i, _e in [(loc, nrm, idx, 0)] + tree.find_nearest_range(loc, eps)):
                        w = m @ loc
                        if best is None or (w - origin).length < (best - origin).length:
                            best = w
                        break
                    o = loc + d * eps
            if best is not None:
                return best
        return aim
    if fixed_views is None:
        fit_dist = radius / math.sin(fov / 2) * 1.02
        fit_ppu = size / (2 * tanh * fit_dist)
        views = []
        # (name, side, kind, direction, target, distance, resolution, pixels per unit)
        near = cfg.get('near')
        for sname, sdir in cfg.get('sides') or [['front', [1.0, -1.3, 0.75]]]:
            direction = Vector(sdir).normalized()
            if near:
                # one view at near['factor'] times the game's magnification: the whole model when it fits, else a
                # close view of it from this side
                if sname != near['side']:
                    continue
                p = ppu * float(near['factor'])
                if fit_ppu > p:
                    res = fit_res(radius, p)
                    views.append((sname + '-near', sname, 'near', direction, center, dist_for(res, p), res, p))
                else:
                    views.append((sname + '-near', sname, 'near', direction, aim_for(direction), dist_for(size, p), size, p))
                continue
            if fit_ppu > ppu:
                res = fit_res(radius, ppu)
                views.append((sname + '-full', sname, 'full', direction, center, dist_for(res, ppu), res, ppu))
            else:
                views.append((sname + '-full', sname, 'full', direction, center, fit_dist, size, fit_ppu))
                if fit_ppu < 0.95 * ppu:
                    views.append((sname + '-close', sname, 'close', direction, aim_for(direction), dist_for(size, ppu), size, ppu))
            for name, d in details.items():
                if d['verts']:
                    res = int(max(256, min(size, round(2 * d['radius'] * ppu * 1.3 / 4) * 4)))
                    views.append((sname + '-detail-' + ''.join(c if c.isalnum() or c in '._-' else '_' for c in name), sname, 'detail', direction, Vector(d['center']), dist_for(res, ppu), res, ppu))
        fixed_views = views
        report['views'] = {v[0]: {'side': v[1], 'kind': v[2], 'direction': list(v[3]), 'target': list(v[4]), 'distance': v[5], 'resolution': v[6], 'px_per_unit': v[7], 'px_per_m': v[7] / cfg.get('metres_per_unit', 1.0)} for v in views}
    done = []
    for view, sname, kind, direction, target, dist, res, p in fixed_views:
        done.append(view)
        scene.render.resolution_x = res; scene.render.resolution_y = res
        cam.location = target + direction * dist
        cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
        cam_data.clip_start = max(dist / 1000, 1e-5); cam_data.clip_end = dist * 100 + radius * 4
        scene.render.filepath = os.path.join(out_dir, f'{label}-{view}.png')
        bpy.ops.render.render(write_still=True)
    report['jobs'][label] = {'engine': eng, 'verts': nverts, 'bbox': [list(mn), list(mx)], 'views': done}
with open(os.path.join(out_dir, cfg.get('report', 'render-report.json')), 'w') as f:
    json.dump(report, f, indent=1)
print('RENDER-DONE')
`;

// Blender's own bundled outdoor HDRI (studiolights/world/courtyard.exr), wherever this Blender keeps it.
function findHdri() {
  if (!TOOLS.blender) return null;
  // The studio launcher lives outside the app bundle and uses the same bundled lighting data.
  const res = path.join(BLENDER_APP, 'Resources');
  try {
    const versions = fs.readdirSync(res).filter((d) => /^\d+\.\d+$/.test(d)).sort((a, b) => b.split('.').map(Number).reduce((s, v, i) => s || v - a.split('.').map(Number)[i], 0));
    for (const v of versions) {
      const f = path.join(res, v, 'datafiles', 'studiolights', 'world', 'courtyard.exr');
      if (fs.existsSync(f)) return f;
    }
  } catch { /* no Blender resources */ }
  return null;
}

async function rgbaOf(file) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

function gaussianKernel(sigma = 1.5, r = 5) {
  const k = []; let s = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); s += v; }
  return k.map((v) => v / s);
}

// separable blur of a w x h float image, edges normalized by the kernel weight inside the image
function blur(src, w, h, k) {
  const r = (k.length - 1) / 2, tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0, ws = 0;
      for (let i = -r; i <= r; i++) { const xx = x + i; if (xx < 0 || xx >= w) continue; s += src[o + xx] * k[i + r]; ws += k[i + r]; }
      tmp[o + x] = s / ws;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0, ws = 0;
      for (let i = -r; i <= r; i++) { const yy = y + i; if (yy < 0 || yy >= h) continue; s += tmp[yy * w + x] * k[i + r]; ws += k[i + r]; }
      out[y * w + x] = s / ws;
    }
  }
  return out;
}

// SSIM map (Wang et al. 2004: Gaussian window sigma 1.5, K1 0.01, K2 0.03) of two luma images in 0..255
export function ssimMap(a, b, w, h) {
  const k = gaussianKernel();
  const n = w * h, a2 = new Float32Array(n), b2 = new Float32Array(n), ab = new Float32Array(n);
  for (let i = 0; i < n; i++) { a2[i] = a[i] * a[i]; b2[i] = b[i] * b[i]; ab[i] = a[i] * b[i]; }
  const m1 = blur(a, w, h, k), m2 = blur(b, w, h, k), s11 = blur(a2, w, h, k), s22 = blur(b2, w, h, k), s12 = blur(ab, w, h, k);
  const C1 = (0.01 * 255) ** 2, C2 = (0.03 * 255) ** 2, out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const mu1 = m1[i], mu2 = m2[i], v1 = s11[i] - mu1 * mu1, v2 = s22[i] - mu2 * mu2, cv = s12[i] - mu1 * mu2;
    out[i] = ((2 * mu1 * mu2 + C1) * (2 * cv + C2)) / ((mu1 * mu1 + mu2 * mu2 + C1) * (v1 + v2 + C2));
  }
  return out;
}

const RENDER_GREY = 140; // the background both renders are laid on before comparing (and in the sheets)

// Two renders of the same view, compared over the model's own pixels only (where either render has alpha), so
// the empty background can't inflate the score: luma SSIM averaged over those pixels, RGB PSNR over them, and
// the share of them whose coverage differs by more than half (a silhouette change: geometry, not textures).
export function compareRenders(A, B) {
  if (A.width !== B.width || A.height !== B.height) throw new Error(`renders differ in size: ${A.width}x${A.height} vs ${B.width}x${B.height}`);
  const W = A.width, H = A.height;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (A.data[i + 3] > 5 || B.data[i + 3] > 5) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return { ssimY: null, psnr: null, maskPct: 0, silhouettePct: 0 };
  const m = 6; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
  const ya = new Float32Array(n), yb = new Float32Array(n), mask = new Uint8Array(n);
  let se = 0, cnt = 0, sil = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = ((y + y0) * W + (x + x0)) * 4, j = y * w + x;
    const aa = A.data[i + 3] / 255, ba = B.data[i + 3] / 255;
    const c = (D, al, ch) => D[i + ch] * al + RENDER_GREY * (1 - al);
    const ra = c(A.data, aa, 0), ga = c(A.data, aa, 1), bA = c(A.data, aa, 2);
    const rb = c(B.data, ba, 0), gb = c(B.data, ba, 1), bB = c(B.data, ba, 2);
    ya[j] = 0.299 * ra + 0.587 * ga + 0.114 * bA; yb[j] = 0.299 * rb + 0.587 * gb + 0.114 * bB;
    if (aa > 0.02 || ba > 0.02) { mask[j] = 1; cnt++; se += (ra - rb) ** 2 + (ga - gb) ** 2 + (bA - bB) ** 2; if (Math.abs(aa - ba) > 0.5) sil++; }
  }
  const map = ssimMap(ya, yb, w, h);
  let s = 0; for (let j = 0; j < n; j++) if (mask[j]) s += map[j];
  const mse = se / (cnt * 3);
  return { ssimY: round(s / cnt, 4), psnr: mse === 0 ? 99 : round(10 * Math.log10((255 * 255) / mse), 2), maskPct: round((cnt / (W * H)) * 100, 1), silhouettePct: round((sil / cnt) * 100, 3) };
}

// The four sides every model is rendered from: the three-quarter view from above (from the front right for a
// model facing glTF's +Z, Blender's -Y) turned a quarter at a time about the vertical, so each side is seen
// mostly face-on in one view: front, left (glTF +X), back and right. The near view comes from one of them at
// NEAR_FACTOR times the game's magnification: the camera at half seen_from_m.
const RENDER_SIDES = [['front', [1.0, -1.3, 0.75]], ['left', [1.3, 1.0, 0.75]], ['back', [-1.0, 1.3, 0.75]], ['right', [-1.3, -1.0, 0.75]]];
const NEAR_FACTOR = 2;

// A view's kind from its name ("front-close" -> close, "back-detail-Head" -> detail, "left-near" -> near; a name
// without a side, as the renders were named before 2026-11-01, is its kind).
export function viewKind(view) {
  const p = String(view).split('-');
  return RENDER_SIDES.some(([s]) => s === p[0]) && p.length > 1 ? p[1] : p[0];
}

// which views a render_check judges: close judges every view (the whole model, the close view and the detail
// views from the four sides, none of them more magnified than the game's closest view, and the near view at half
// seen_from_m), full only the whole model from the four sides, none nothing (the renders are still made and
// measured)
export function judgedViews(renderCheck, views) {
  if (renderCheck === 'none') return [];
  if (renderCheck === 'full') return views.filter((v) => viewKind(v) === 'full');
  return views;
}

// The side the near view is made from: the one whose views at seen_from_m scored lowest, so the closer camera is
// tried where the web copy is already furthest from the source. A side's score is its lowest luma SSIM over its
// judged views (every view when none is judged), ties broken by its lowest PSNR, then by RENDER_SIDES' order.
export function worstSide(metrics) {
  const scores = {};
  let worst = null;
  for (const [s] of RENDER_SIDES) {
    const ms = Object.entries(metrics).filter(([v, m]) => v.split('-')[0] === s && viewKind(v) !== 'near' && m.sourceVsWeb.ssimY != null).map(([, m]) => m);
    const use = ms.some((m) => m.judged) ? ms.filter((m) => m.judged) : ms;
    if (!use.length) continue;
    scores[s] = { ssimY: Math.min(...use.map((m) => m.sourceVsWeb.ssimY)), psnr: Math.min(...use.map((m) => m.sourceVsWeb.psnr)) };
    if (worst == null || scores[s].ssimY < scores[worst].ssimY || (scores[s].ssimY === scores[worst].ssimY && scores[s].psnr < scores[worst].psnr)) worst = s;
  }
  return { side: worst ?? RENDER_SIDES[0][0], scores };
}

// Every judged view against the given floor (ssimY, psnr): the views that miss it.
export function viewsBelow(metrics, floor) {
  return Object.entries(metrics).filter(([, m]) => m.judged && m.sourceVsWeb.ssimY != null && (m.sourceVsWeb.ssimY < floor.ssimY || m.sourceVsWeb.psnr < floor.psnr)).map(([v, m]) => ({ view: v, ssimY: m.sourceVsWeb.ssimY, psnr: m.sourceVsWeb.psnr }));
}

// How far a decision the renders made is from going the other way: for each measure, the judged view with the
// lowest score (the first such view in render order on a tie) and that score minus the threshold, as the scores are
// compared (luma SSIM to 4 decimals, PSNR to 2). 0 or more: every view keeps the threshold, and the decision changes
// only if that view drops below it; below 0: that view misses it by this much, and the decision changes only if it
// rises above (and every other view that misses does too). null when no view is judged.
export function toThreshold(metrics, threshold) {
  const judged = Object.entries(metrics || {}).filter(([, m]) => m.judged && m.sourceVsWeb.ssimY != null);
  if (!judged.length) return null;
  const lowest = (k, d) => {
    let [v, m] = judged[0];
    for (const [v2, m2] of judged) if (m2.sourceVsWeb[k] < m.sourceVsWeb[k]) [v, m] = [v2, m2];
    return { view: v, score: m.sourceVsWeb[k], threshold: threshold[k], by: round(m.sourceVsWeb[k] - threshold[k], d) };
  };
  return { ssimY: lowest('ssimY', 4), psnr: lowest('psnr', 2) };
}

// The flag a judged view gets when neither the source's render nor the web copy's shows a pixel (compareRenders
// gives no score), and the test for it: the size trials leave these flags out of their decisions, since no texture
// size can change them, and the model keeps them.
const emptyViewFlag = (view) => `render ${view}: the view shows nothing (neither the source's render nor the web copy's has a visible pixel, so it judges nothing; check the view's node or framing)`;
const isEmptyViewFlag = (f) => /^render \S+: the view shows nothing /.test(f);

// Blender in the background on one render job (BLENDER_SCRIPT); ctx.renderJob stands in for it in the self-test.
// --python-exit-code 1, before --python, makes Blender exit with 1 when the script raises: without it Blender exits
// 0 whatever the script did. Resolves with Blender's output ({ stdout, stderr }).
async function runRenderJob(script, job, ctx) {
  if (ctx.renderJob) return ctx.renderJob(job);
  return run(TOOLS.blender, ['-b', '--factory-startup', '--python-exit-code', '1', '--python', script, '--', job], { timeout: 30 * 60 * 1000 });
}

// The three files every view is rendered from, in the render job's order: the source, the plain copy and the web copy
// with its KTX2 textures decoded.
const RENDER_LABELS = ['source', 'plain', 'ktx2'];

async function renderModel(result, asset, ctx) {
  if (!TOOLS.blender && !ctx.renderJob) throw new Error('Blender not found');
  const ev = ctx.evidenceDir ? path.join(ctx.evidenceDir, asset.id, ctx.evidenceSub || '') : null;
  // The web copy as Blender can import it: its own geometry (meshopt decoded, quantized attributes turned
  // back into floats) with every KTX2 texture replaced by the PNG it decodes to.
  const io = await getIO();
  const doc = await io.read(result.files.web); silenceLogger(doc);
  const texs = doc.getRoot().listTextures();
  const survivors = result.textures.filter((t) => !t.dropped).map((t) => t.index); // web texture k = source texture survivors[k]
  for (const d of result.decodedImages) {
    const k = survivors.indexOf(d.index);
    const hasAlpha = result.textures.find((t) => t.index === d.index)?.alpha;
    const png = await (hasAlpha ? sharp(d.file) : sharp(d.file).removeAlpha()).png().toBuffer();
    texs[k].setImage(new Uint8Array(png)).setMimeType('image/png');
  }
  for (const e of doc.getRoot().listExtensionsUsed()) if (['KHR_texture_basisu', 'EXT_meshopt_compression'].includes(e.extensionName)) e.dispose();
  await doc.transform(dequantize());
  doc.getRoot().listExtensionsUsed().find((e) => e.extensionName === 'KHR_mesh_quantization')?.dispose();
  const decGlb = path.join(result.work, `${asset.id}.web-decoded.glb`);
  await fsp.writeFile(decGlb, Buffer.from(await io.writeBinary(doc)));
  const script = path.join(result.work, 'render.py');
  await fsp.writeFile(script, BLENDER_SCRIPT);
  const size = ctx.renderSize; // the largest view; the views of a small model, and detail views, are smaller
  const hdri = findHdri();
  const base = { size, hdri, hdri_strength: 1.0, sun: 2.0, details: asset.detailViews, px_per_unit: result.view.pxPerUnit, metres_per_unit: result.view.pxPerUnit / screenPxPerM(ctx.render, asset.seenFromM), sides: RENDER_SIDES, jobs: [[RENDER_LABELS[0], result.sourceCopy || asset.source], [RENDER_LABELS[1], result.files.plain], [RENDER_LABELS[2], decGlb]] };
  // Each render job renders into a fresh folder of its own in the model's work folder (inside the run's temporary
  // folder), and only that folder is read. A job counts only once it finished: Blender's exit status 0 (runRenderJob),
  // RENDER-DONE on its output, and its report and every render the report lists in its folder; only then are its
  // files copied into the evidence folder (renders/). So no report or render an earlier run left (in a persistent
  // evidence folder, say) can stand in for this run's: a job that fails fails the render check.
  const blender = async (name, extra) => {
    const out = await fsp.mkdtemp(path.join(result.work, `render-${name}-`));
    const job = path.join(result.work, `render-${name}.json`), report = `render-report-${name}.json`;
    await fsp.writeFile(job, JSON.stringify({ ...base, ...extra, out_dir: out, report }));
    const ran = await runRenderJob(script, job, ctx);
    if (!/^RENDER-DONE$/m.test(String(ran?.stdout ?? ''))) throw new Error(`render job ${name}: Blender's output has no RENDER-DONE, so the render script did not finish`);
    let rep;
    try { rep = JSON.parse(await fsp.readFile(path.join(out, report), 'utf8')); } catch (e) { throw new Error(`render job ${name}: no readable report in its folder (${e.code || e.message})`); }
    const views = rep?.jobs?.source?.views;
    if (!Array.isArray(views) || !views.length) throw new Error(`render job ${name}: its report lists no views`);
    const missing = RENDER_LABELS.flatMap((l) => views.map((v) => `${l}-${v}.png`)).filter((f) => !fs.existsSync(path.join(out, f)));
    if (missing.length) throw new Error(`render job ${name}: ${missing.length} of the renders its report lists are not in its folder (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', ...' : ''})`);
    if (ev) {
      const keep = path.join(ev, 'renders');
      await fsp.mkdir(keep, { recursive: true });
      for (const f of await fsp.readdir(out)) await fsp.copyFile(path.join(out, f), path.join(keep, f), fs.constants.COPYFILE_FICLONE);
    }
    return { rep, out };
  };
  // the four sides at seen_from_m, then (unless near_view is false) the near view, at half seen_from_m, from the
  // side that scored lowest
  const sides = await blender('sides', {}), rr = sides.rep;
  for (const [name, d] of Object.entries(rr.details || {})) if (!d.verts) result.errors.push(`detail view "${name}": ${d.how === 'missing' ? 'Blender found no bone or node with that name' : 'nothing to frame (no vertices under it)'}`);
  const q = asset.quality || QUALITY;
  const sheets = [];
  result.renderMetrics = {};
  const geometry = {};
  const measure = async ({ rep, out: dir }) => {
    const views = rep.jobs.source.views;
    const judged = new Set(judgedViews(asset.renderCheck, views));
    Object.assign(geometry, rep.views);
    for (const view of views) {
      const files = RENDER_LABELS.map((l) => path.join(dir, `${l}-${view}.png`));
      const [S, P, K] = await Promise.all(files.map(rgbaOf));
      const vinfo = rep.views?.[view] || {};
      const m = { sourceVsWeb: compareRenders(S, K), sourceVsPlain: compareRenders(S, P), plainVsWeb: compareRenders(P, K), judged: judged.has(view), pxPerM: round(vinfo.px_per_m, 1), resolution: S.width };
      result.renderMetrics[view] = m;
      // a judged view in which neither the source nor the web copy shows a pixel judges nothing: it is flagged, and
      // since no texture size can change it, the size trials neither react to it nor drop it (sizeByRenders)
      if (m.judged && m.sourceVsWeb.ssimY == null) result.flags.push(emptyViewFlag(view));
      if (m.judged && m.sourceVsWeb.ssimY != null) {
        const sw = m.sourceVsWeb, at = `at ${m.pxPerM} px/m`;
        if (sw.ssimY < q.render.ssimY) result.flags.push(`render ${view} (${at}): web copy vs source, luma SSIM ${sw.ssimY} < ${q.render.ssimY} (the resize alone: ${m.sourceVsPlain.ssimY}; the codec alone: ${m.plainVsWeb.ssimY})`);
        if (sw.psnr < q.render.psnr) result.flags.push(`render ${view} (${at}): web copy vs source, PSNR ${sw.psnr} dB < ${q.render.psnr} (the resize alone: ${m.sourceVsPlain.psnr} dB; the codec alone: ${m.plainVsWeb.psnr} dB)`);
      }
      if (!ev) continue;
      // contact sheet: source, plain, web, and the difference between source and web (x4), on grey
      const LH = 34, size = S.width;
      const flat = async (f) => sharp(f).flatten({ background: { r: RENDER_GREY, g: RENDER_GREY, b: RENDER_GREY } }).png().toBuffer();
      const diff = Buffer.alloc(size * size * 3);
      for (let i = 0, j = 0; i < S.data.length; i += 4, j += 3) {
        const as = S.data[i + 3] / 255, ak = K.data[i + 3] / 255;
        for (let c = 0; c < 3; c++) diff[j + c] = Math.min(255, Math.round(Math.abs((S.data[i + c] * as + RENDER_GREY * (1 - as)) - (K.data[i + c] * ak + RENDER_GREY * (1 - ak))) * 4));
      }
      const diffPng = await sharp(diff, { raw: { width: size, height: size, channels: 3 } }).png().toBuffer();
      const labels = ['source (original textures)', 'plain copy (PNG)', 'web copy (KTX2 decoded)', `difference x4 (SSIM ${m.sourceVsWeb.ssimY}, ${m.sourceVsWeb.psnr} dB)`];
      const text = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${LH}"><rect width="100%" height="100%" fill="#111"/><text x="10" y="23" font-family="Helvetica" font-size="${size >= 700 ? 20 : 13}" fill="#fff">${t.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text></svg>`);
      const panels = [await flat(files[0]), await flat(files[1]), await flat(files[2]), diffPng];
      const comp = [];
      for (let i = 0; i < 4; i++) { comp.push({ input: panels[i], left: i * size, top: LH }); comp.push({ input: text(`${i ? '' : `${asset.id} ${view} ${m.pxPerM} px/m: `}${labels[i]}`), left: i * size, top: 0 }); }
      const out = path.join(ev, `render-${view}.png`);
      await sharp({ create: { width: size * 4, height: size + LH, channels: 3, background: '#111' } }).composite(comp).png().toFile(out);
      sheets.push(path.relative(ctx.evidenceDir, out));
    }
    return views;
  };
  const sideViews = await measure(sides);
  const near = worstSide(result.renderMetrics);
  const nearView = asset.nearView !== false;
  const nearViews = nearView ? await measure(await blender('near', { near: { side: near.side, factor: NEAR_FACTOR } })) : [];
  const views = [...sideViews, ...nearViews];
  result.renderCheck = {
    setting: asset.renderCheck, nearView, judged: views.filter((v) => result.renderMetrics[v].judged), views, viewGeometry: geometry,
    sides: RENDER_SIDES.map(([s]) => s), sideScores: near.scores,
    near: nearView ? { view: nearViews[0], side: near.side, seenFromM: round(asset.seenFromM / NEAR_FACTOR, 4), magnification: NEAR_FACTOR, why: 'one view with the camera at half seen_from_m, from the side whose views at seen_from_m scored lowest (lowest luma SSIM of the web copy against the source over its judged views, then lowest PSNR)' }
      : { view: null, why: 'near_view: false (the preset or the entry turns the near view off), so only the four sides at seen_from_m are rendered and judged' },
  };
  result.renders = sheets;
}

// The texture sizes the renders decide. The model is first made and rendered at the sizes max_size auto picks or
// the config gives (the start); then:
//   - the step-up: when a judged view misses the margin (QUALITY.render.halveSsimY and halvePsnr: luma SSIM 0.975
//     and 36 dB against the source, above the render check's floor of 0.97 and 35), every texture below its cap (its
//     source's own size, or a numeric max_size the config sets) is doubled at once, up to the cap, and the model is
//     made and rendered again, round after round, until every judged view is at or above the margin or no texture
//     can grow (if the largest sizes still miss the floor, the render check flags the model, as it always has);
//   - then the halving trial: each texture the step-up doubled is halved back toward its start, one step at a time
//     (the largest first, by texels, then in texture order), and each texture that max_size auto kept at its
//     source's size although the source is below its texel target gets one halving tried, in texture order. A half
//     is kept only when every judged view stays at or above the margin and the halved copy passes every other
//     check, and each is tried on top of the sizes kept before it.
// A texture whose source reaches its texel target is never tried below auto's size: quality comes first and there
// is no download limit, and the judged views are still frames under one fixed lighting setup (the HDRI and the sun),
// so they can't show every light and motion in the game; a map at its texel target keeps the density auto's
// arithmetic gives.
// A model's trials run one after another on its own renders, so nothing here depends on --jobs. Every round and
// trial is in the result (stepUp, with its rounds and halvingBack, and belowTarget) with its scores and, for each
// measure, the judged view nearest the margin and its distance from it (toMargin: toThreshold); each texture says
// what set its size (sizeDecision). A trial's evidence is in the model's evidence folder under stepup-<round>/ or
// halved-t<texture>-<size>/. hooks.make and hooks.render stand in for processModel and renderModel in the self-test.
async function sizeByRenders(m, asset, ctx, hooks = {}) {
  const make = hooks.make || processModel, render = hooks.render || renderModel;
  const q = asset.quality || QUALITY, margin = { ssimY: q.render.halveSsimY, psnr: q.render.halvePsnr };
  const live = (m.textures || []).filter((t) => !t.dropped);
  // sizes are the long sides asked for (max_size), by texture index; a texture is never made larger than its source
  const start = Object.fromEntries(live.map((t) => [t.index, t.maxSize]));
  const srcLong = (t) => Math.max(...t.sourceSize);
  const capOf = (t) => { const c = asset.maxSizeCaps?.[t.settingKey]; return c != null ? Math.min(srcLong(t), c) : srcLong(t); };
  const texOf = (r, ti) => r.textures.find((x) => x.index === Number(ti));
  const changed = (sizes) => Object.fromEntries(Object.entries(sizes).filter(([ti, v]) => v !== start[ti]));
  const judge = (r) => {
    const judged = Object.entries(r.renderMetrics || {}).filter(([, x]) => x.judged && x.sourceVsWeb.ssimY != null);
    return {
      judged: judged.length,
      views: Object.fromEntries(judged.map(([v, x]) => [v, { ssimY: x.sourceVsWeb.ssimY, psnr: x.sourceVsWeb.psnr, pxPerM: x.pxPerM }])),
      worst: judged.length ? { ssimY: Math.min(...judged.map(([, x]) => x.sourceVsWeb.ssimY)), psnr: Math.min(...judged.map(([, x]) => x.sourceVsWeb.psnr)) } : null,
      below: viewsBelow(r.renderMetrics || {}, margin),
      toMargin: toThreshold(r.renderMetrics, margin),
    };
  };
  const listViews = (below) => `${below.slice(0, 4).map((x) => `${x.view} ${x.ssimY} / ${x.psnr} dB`).join(', ')}${below.length > 4 ? ', ...' : ''}`;
  // a copy at the given sizes, made and rendered the way the first one was
  const trialOf = async (sizes, sub, what) => {
    const trialAsset = { ...asset, sizes: changed(sizes) };
    const tctx = { ...ctx, evidenceSub: sub };
    const evidence = ctx.evidenceDir ? path.join(asset.id, sub) : undefined;
    let trial;
    try { trial = await make(trialAsset, tctx); } catch (e) { return { evidence, fail: `the ${what} copy failed: ${e.message.split('\n')[0]}` }; }
    if (!trial.ok) return { evidence, fail: `the ${what} copy failed: ${trial.errors.slice(0, 3).join('; ')}` };
    try { await render(trial, trialAsset, tctx); } catch (e) { return { evidence, fail: `the ${what} copy's renders failed: ${e.message.split('\n')[0]}` }; }
    trial.ok = trial.errors.length === 0;
    if (!trial.ok) return { evidence, fail: `the ${what} copy's renders failed: ${trial.errors.slice(0, 3).join('; ')}` };
    return { evidence, trial, ...judge(trial) };
  };
  const stepUp = { margin, start: { sizes: { ...start }, ...judge(m) }, needed: false, rounds: [], halvingBack: [] };
  let cur = m, sizes = { ...start };
  const doubled = new Map(); // texture index -> the sizes it went through, from its start
  if (!live.length) stepUp.result = 'no textures';
  else if (asset.renderCheck === 'none') stepUp.result = 'render_check none: no render judges the sizes';
  else if (!m.renderCheck) stepUp.result = 'no renders (--no-renders, or Blender failed): nothing judges the sizes, so they stay as auto or the config gives them';
  else if (!stepUp.start.judged) stepUp.result = 'no view is judged';
  else if (!stepUp.start.below.length) stepUp.result = 'not needed: every judged view is at or above the margin at the start sizes';
  else {
    stepUp.needed = true;
    let below = stepUp.start.below, judgedCount = stepUp.start.judged;
    for (let round = 1; ; round++) {
      const grow = live.filter((t) => Math.min(2 * sizes[t.index], capOf(t)) > Math.min(sizes[t.index], srcLong(t)));
      if (!grow.length) { stepUp.result = `every texture is at its largest size (its source's, or the config's max_size) and ${below.length} of ${judgedCount} views are still below the margin, ${listViews(below)}`; break; }
      const next = { ...sizes };
      for (const t of grow) next[t.index] = Math.min(2 * sizes[t.index], capOf(t));
      const rec = { round, doubled: grow.map((t) => ({ texture: t.index, name: t.name, slots: t.slots, from: sizes[t.index], to: next[t.index], cap: capOf(t) })) };
      stepUp.rounds.push(rec);
      const tr = await trialOf(next, `stepup-${round}`, 'doubled');
      rec.evidence = tr.evidence;
      if (tr.fail) { rec.result = 'failed'; rec.why = tr.fail; stepUp.result = `stopped in round ${round}: ${tr.fail}; the sizes before it stay`; break; }
      Object.assign(rec, { views: tr.views, worst: tr.worst, toMargin: tr.toMargin, bytes: { web: tr.trial.web.bytes, webBefore: cur.web.bytes } });
      for (const t of grow) { if (!doubled.has(t.index)) doubled.set(t.index, [sizes[t.index]]); doubled.get(t.index).push(next[t.index]); }
      sizes = next; cur = tr.trial; below = tr.below; judgedCount = tr.judged;
      if (!below.length) { rec.result = 'every judged view at or above the margin'; stepUp.result = `reached the margin in round ${round}`; break; }
      rec.result = `${below.length} of ${tr.judged} views below the margin, ${listViews(below)}`;
    }
    // the halving trial back: each doubled texture toward its start, the largest first
    const texels = (ti) => { const t = texOf(cur, ti); return t.size[0] * t.size[1]; };
    for (const ti of [...doubled.keys()].sort((a, b) => texels(b) - texels(a) || a - b)) {
      const chain = doubled.get(ti);
      for (let k = chain.length - 1; k > 0; k--) {
        const t = texOf(cur, ti), from = sizes[ti], to = chain[k - 1];
        const rec = { texture: ti, name: t.name, slots: t.slots, size: t.size, from, tried: to, start: start[ti], margin, alsoChanged: changed(sizes) };
        stepUp.halvingBack.push(rec);
        const keep = (why) => { rec.result = 'kept'; rec.why = why; };
        const tr = await trialOf({ ...sizes, [ti]: to }, `halved-t${ti}-${to}`, 'halved');
        rec.evidence = tr.evidence;
        if (tr.fail) { keep(tr.fail); break; }
        Object.assign(rec, { views: tr.views, worst: tr.worst, toMargin: tr.toMargin, bytes: { web: tr.trial.web.bytes, webBefore: cur.web.bytes } });
        if (!tr.judged) { keep('no view is judged'); break; }
        if (tr.below.length) { keep(`${tr.below.length} of ${tr.judged} views below the margin, ${listViews(tr.below)}`); break; }
        const flagsB = tr.trial.flags.filter((f) => !isEmptyViewFlag(f));
        if (flagsB.length) { keep(`the halved copy has quality flags: ${flagsB.slice(0, 3).join('; ')}`); break; }
        rec.result = 'halved'; sizes = { ...sizes, [ti]: to }; cur = tr.trial;
      }
    }
  }
  // the halving trial of textures whose source is below its texel target (max_size auto kept the source's size)
  const list = [];
  for (const { index } of live.filter((t) => t.auto?.belowTarget)) {
    const t = texOf(cur, index);
    const from = Math.max(...t.size), to = Math.floor(from / 2);
    const other = changed(sizes);
    const rec = { texture: index, name: t.name, slots: t.slots, sourceSize: t.sourceSize, size: t.size, texelsPerScreenPx: t.texelsPerScreenPx, targetTexelsPerM: t.auto.targetTexelsPerM, sourceTexelsPerM: t.auto.sourceTexelsPerM, tried: to, margin, alsoChanged: Object.keys(other).length ? other : undefined };
    list.push(rec);
    const keep = (why) => { rec.result = 'kept'; rec.why = why; };
    if (to < 64) { keep('half would be under 64 px'); continue; }
    if (asset.renderCheck === 'none') { keep('render_check none: no render judges a halving'); continue; }
    if (!cur.renderCheck) { keep('no renders (--no-renders, or Blender failed): nothing judges a halving'); continue; }
    const tr = await trialOf({ ...sizes, [index]: to }, `halved-t${index}-${to}`, 'halved');
    rec.evidence = tr.evidence;
    if (tr.fail) { keep(tr.fail); continue; }
    Object.assign(rec, { views: tr.views, worst: tr.worst, toMargin: tr.toMargin, bytes: { web: tr.trial.web.bytes, webAtSourceSize: cur.web.bytes } });
    if (!tr.judged) keep('no view is judged');
    else if (tr.below.length) keep(`${tr.below.length} of ${tr.judged} views below the margin, ${listViews(tr.below)}`);
    else if (tr.trial.flags.some((f) => !isEmptyViewFlag(f))) keep(`the halved copy has quality flags: ${tr.trial.flags.filter((f) => !isEmptyViewFlag(f)).slice(0, 3).join('; ')}`);
    else { rec.result = 'halved'; sizes = { ...sizes, [index]: to }; cur = tr.trial; }
  }
  // what set each texture's size: the start's auto or config, or the step-up (larger) or a halving (smaller)
  const steps = new Map(live.map((t) => [t.index, []]));
  for (const r of stepUp.rounds) for (const d of r.doubled) steps.get(d.texture).push({ step: `step-up round ${r.round}`, from: d.from, to: d.to, result: r.result === 'failed' ? 'failed' : 'doubled' });
  for (const h of stepUp.halvingBack) steps.get(h.texture).push({ step: 'halving back', from: h.from, to: h.tried, result: h.result });
  for (const b of list) steps.get(b.texture).push({ step: 'halving (below target)', from: Math.max(...b.size), to: b.tried, result: b.result });
  for (const t of cur.textures) {
    if (t.dropped) continue;
    const s0 = start[t.index], s1 = sizes[t.index];
    const startBy = t.settings.max_size === 'auto' ? 'auto' : asset.maxSizeCaps?.[t.settingKey] != null ? 'config' : 'built-in';
    t.sizeDecision = { by: s1 > s0 ? 'step-up' : s1 < s0 ? 'halving' : startBy, startBy, start: s0, maxSize: s1, steps: steps.get(t.index) || [] };
  }
  cur.stepUp = stepUp;
  if (list.length) cur.belowTarget = list;
  return cur;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Standalone textures                                                                                     */
/* ----------------------------------------------------------------------------------------------------- */

async function processTexture(asset, ctx) {
  const t0 = Date.now();
  const ev = ctx.evidenceDir ? path.join(ctx.evidenceDir, asset.id) : null;
  if (ev) await fsp.mkdir(ev, { recursive: true });
  const work = await fsp.mkdtemp(path.join(ctx.tmpDir, `${asset.id}-`));
  const srcBytes = await fsp.readFile(asset.source);
  const srcSha = sha256(srcBytes);
  const s = asset.settings;
  const kind = asset.colorSpace === 'srgb' ? 'color' : 'data';
  const r = await resizeTexture(srcBytes, { maxSize: s.max_size, kind, cacheDir: ctx.cacheDir, cacheKey: `${srcSha.slice(0, 16)}-tex-${kind}-${s.max_size}`, bleed: asset.alphaBleed });
  const pngFile = path.join(work, `${asset.id}.png`), ktxFile = path.join(work, `${asset.id}.ktx2`), decFile = path.join(work, `${asset.id}.decoded.png`);
  await fsp.writeFile(pngFile, r.png);
  const enc = await encodeKtx2(pngFile, ktxFile, s, { colorSpace: asset.colorSpace, channels: r.channels, wrap: { repeat: 'wrap', clamp: 'clamp', mirror: 'reflect' }[asset.wrap], threads: Math.max(1, Math.floor(NCPU / ctx.jobs)), isNormal: false });
  await decodeKtx2(ktxFile, decFile);
  const metrics = await (ctx.imageMetrics || imageMetrics)(pngFile, decFile); // ctx.imageMetrics: the self-test's stand-in
  const ref = await rawRGB(pngFile), dec = await rawRGB(decFile);
  if (kind === 'color') metrics.smooth = smoothRegionMetrics(ref, dec);
  if (r.hasAlpha) metrics.alpha = await alphaMetrics(pngFile, decFile);
  metrics.resolutionLoss = r.resolutionLoss ?? null;
  if (s.mipmaps !== false) {
    metrics.mips = await mipMetrics(ktxFile, pngFile, kind, new Set(r.hasAlpha ? [0, 1, 2, 3] : [0, 1, 2]), work, enc.args);
    metrics.mipChainJudged = CHAIN_JUDGED_FILTERS.includes(s.mipmap_filter || 'lanczos4');
  }
  const flags = [...judgeTexture(kind, [], metrics, asset.quality || QUALITY), ...judgeMips(kind, metrics.mips, asset.quality || QUALITY, s.mipmap_filter || 'lanczos4')];
  const errors = metricProblems(kind, [], metrics, { filter: s.mipmap_filter || 'lanczos4', hasAlpha: r.hasAlpha, size: [r.width, r.height], mipmaps: s.mipmaps !== false });
  let crops = [];
  if (ev && ctx.crops) crops = await makeCrops(ref, dec, path.join(ev, 'crop'), `${r.width}x${r.height}`);
  const ktx = await fsp.readFile(ktxFile);
  const gpu = gpuBytes(r.width, r.height, { mipmaps: s.mipmaps !== false, codec: s.codec, alpha: r.hasAlpha });
  return {
    id: asset.id, kind: 'texture', ok: errors.length === 0, errors, warnings: [], flags,
    source: { path: asset.source, bytes: srcBytes.length, sha256: srcSha },
    web: { bytes: ktx.length, sha256: sha256(ktx) }, plain: { bytes: r.png.length, sha256: sha256(r.png) },
    gpu: { compressed: gpu.compressed, bc1_bc3: gpu.bc1_bc3, rgba8: gpu.rgba8 }, alpha: r.hasAlpha, alphaBleedTexels: r.bled ?? 0,
    size: [r.width, r.height], sourceSize: [r.srcWidth, r.srcHeight], metrics, crops: crops.map((f) => path.relative(ctx.evidenceDir, f)),
    settings: { ...s, color_space: asset.colorSpace, wrap: asset.wrap }, ktxArgs: enc.args.join(' '),
    files: { web: ktxFile, plain: pngFile }, seconds: round((Date.now() - t0) / 1000, 1),
  };
}

// Data files (lines.json, wind.json, ...): copied as they are, listed with their size and hash.
// A data file is copied into the work folder, and that copy is hashed, measured and written (a source that changes
// during the run can't put other bytes in out_dir than the manifest lists).
async function processFile(asset, ctx) {
  const dir = await fsp.mkdtemp(path.join(ctx.tmpDir, `${asset.id}-`));
  const copy = path.join(dir, path.basename(asset.path));
  await fsp.copyFile(asset.source, copy);
  const bytes = await fsp.readFile(copy);
  const h = sha256(bytes);
  return { id: asset.id, kind: 'file', ok: true, errors: [], warnings: [], flags: [], source: { path: asset.source, bytes: bytes.length, sha256: h }, web: { bytes: bytes.length, sha256: h }, files: { web: copy }, seconds: 0 };
}

/* ----------------------------------------------------------------------------------------------------- */
/* Sounds: WAV, Apple AAC, gapless MP4                                                                     */
/* ----------------------------------------------------------------------------------------------------- */

export function readWav(buf) {
  if (buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WAVE') throw new AssetError('not a RIFF/WAVE file');
  let off = 12, fmt = null, data = null;
  while (off + 8 <= buf.length) {
    const id = buf.toString('latin1', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      let format = buf.readUInt16LE(off + 8);
      if (format === 0xfffe) format = buf.readUInt16LE(off + 8 + 24); // WAVE_FORMAT_EXTENSIBLE sub-format
      fmt = { format, channels: buf.readUInt16LE(off + 10), sampleRate: buf.readUInt32LE(off + 12), blockAlign: buf.readUInt16LE(off + 20), bits: buf.readUInt16LE(off + 22) };
    }
    if (id === 'data') data = buf.subarray(off + 8, off + 8 + Math.min(size, buf.length - off - 8));
    off += 8 + size + (size & 1);
  }
  if (!fmt || !data) throw new AssetError('WAV without fmt or data chunk');
  if (!((fmt.format === 1 && [16, 24, 32].includes(fmt.bits)) || (fmt.format === 3 && fmt.bits === 32))) throw new AssetError(`unsupported WAV sample format ${fmt.format}/${fmt.bits}-bit`);
  return { ...fmt, data, frames: Math.floor(data.length / fmt.blockAlign) };
}

function writeWav(w, data) {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8, 'latin1');
  h.write('fmt ', 12, 'latin1'); h.writeUInt32LE(16, 16); h.writeUInt16LE(w.format, 20); h.writeUInt16LE(w.channels, 22);
  h.writeUInt32LE(w.sampleRate, 24); h.writeUInt32LE(w.sampleRate * w.blockAlign, 28); h.writeUInt16LE(w.blockAlign, 32); h.writeUInt16LE(w.bits, 34);
  h.write('data', 36, 'latin1'); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

function wavToFloat(w) {
  const n = w.frames, ch = w.channels, out = Array.from({ length: ch }, () => new Float32Array(n));
  const bps = w.bits / 8;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const o = i * w.blockAlign + c * bps;
    let v;
    if (w.format === 3) v = w.data.readFloatLE(o);
    else if (w.bits === 16) v = w.data.readInt16LE(o) / 32768;
    else if (w.bits === 24) v = w.data.readIntLE(o, 3) / 8388608;
    else v = w.data.readInt32LE(o) / 2147483648;
    out[c][i] = v;
  }
  return out;
}

// MP4 boxes, enough to rewrite one audio track's timing.
const MP4_CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'udta', 'dinf', 'ilst']);
function mp4Parse(buf, start, end) {
  const out = [];
  let off = start;
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off); const type = buf.toString('latin1', off + 4, off + 8); let header = 8;
    if (size === 1) { size = Number(buf.readBigUInt64BE(off + 8)); header = 16; } else if (size === 0) size = end - off;
    if (size < header || off + size > end) throw new AssetError(`m4a: bad box "${type}" at ${off}`);
    const box = { type, offset: off };
    if (MP4_CONTAINERS.has(type)) box.children = mp4Parse(buf, off + header, off + size);
    else if (type === 'meta') { box.prefix = buf.subarray(off + header, off + header + 4); box.children = mp4Parse(buf, off + header + 4, off + size); }
    else box.payload = buf.subarray(off + header, off + size);
    out.push(box);
    off += size;
  }
  return out;
}
function mp4Serialize(boxes) {
  return Buffer.concat(boxes.map((b) => {
    const body = b.children ? Buffer.concat([b.prefix || Buffer.alloc(0), mp4Serialize(b.children)]) : b.payload;
    const h = Buffer.alloc(8); h.writeUInt32BE(body.length + 8, 0); h.write(b.type, 4, 'latin1');
    return Buffer.concat([h, body]);
  }));
}
const mp4Kid = (b, t) => (b.children || []).find((c) => c.type === t);
const mp4Path = (b, p) => p.split('/').reduce((x, t) => x && mp4Kid(x, t), b);

function mp4ReadSmpb(top) {
  const ilst = mp4Path({ children: top }, 'moov/udta/meta/ilst');
  for (const b of ilst?.children || []) {
    if (b.type !== '----') continue;
    const sub = mp4Parse(b.payload, 0, b.payload.length);
    const name = sub.find((s) => s.type === 'name'), data = sub.find((s) => s.type === 'data');
    if (name && data && name.payload.toString('latin1', 4) === 'iTunSMPB') {
      const f = data.payload.toString('latin1', 8).trim().split(/\s+/);
      return { box: b, priming: parseInt(f[1], 16), padding: parseInt(f[2], 16), frames: parseInt(f[3], 16) };
    }
  }
  return null;
}

// Rewrite afconvert's .m4a so every browser plays exactly `frames` samples starting at `skip`:
//   - an edit list (edts/elst): media_time = skip (the encoder priming plus our lead-in), duration = frames;
//   - the last AAC frame's stts duration shortened by any end padding (Chrome and Firefox honor it);
//   - an AAC 'roll' sample group (sgpd/sbgp, roll distance -1), as ffmpeg writes: without it WebKit trims the
//     priming a second time on top of the edit list;
//   - the iTunSMPB tag removed, so no player applies a second trim.
// WebKit ignores end trims, which is why the encoder input is padded so the end padding is zero.
function mp4Gapless(input, { skip, frames }) {
  const buf = Buffer.from(input);
  const top = mp4Parse(buf, 0, buf.length);
  const moov = mp4Kid({ children: top }, 'moov'), mdatIdx = top.findIndex((b) => b.type === 'mdat');
  if (!moov || mdatIdx < 0) throw new AssetError('m4a: no moov or mdat');
  const traks = moov.children.filter((b) => b.type === 'trak');
  if (traks.length !== 1) throw new AssetError(`m4a: expected one track, found ${traks.length}`);
  const trak = traks[0];
  const smpb = mp4ReadSmpb(top);
  const mdhd = mp4Path(trak, 'mdia/mdhd'), mvhd = mp4Kid(moov, 'mvhd'), tkhd = mp4Kid(trak, 'tkhd');
  const mediaTs = mdhd.payload.readUInt32BE(mdhd.payload[0] === 1 ? 20 : 12);
  const movieTs = mvhd.payload.readUInt32BE(mvhd.payload[0] === 1 ? 20 : 12);
  const stbl = mp4Path(trak, 'mdia/minf/stbl'), stts = mp4Kid(stbl, 'stts');
  const n = stts.payload.readUInt32BE(4);
  const runs = []; for (let i = 0; i < n; i++) runs.push([stts.payload.readUInt32BE(8 + i * 8), stts.payload.readUInt32BE(12 + i * 8)]);
  const total = runs.reduce((a, [c, d]) => a + c * d, 0);
  const padding = total - skip - frames;
  if (padding < 0) throw new AssetError(`m4a: stream has ${total} samples, fewer than skip ${skip} + frames ${frames}`);
  if (padding > 0) {
    const last = runs[runs.length - 1];
    if (last[1] <= padding) throw new AssetError(`m4a: end padding ${padding} is longer than the last frame`);
    if (last[0] === 1) last[1] -= padding; else { last[0] -= 1; runs.push([1, last[1] - padding]); }
  }
  const sttsP = Buffer.alloc(8 + runs.length * 8); stts.payload.copy(sttsP, 0, 0, 4); sttsP.writeUInt32BE(runs.length, 4);
  runs.forEach(([c, d], i) => { sttsP.writeUInt32BE(c, 8 + i * 8); sttsP.writeUInt32BE(d, 12 + i * 8); });
  stts.payload = sttsP;
  const setDur = (box, at32, at64, value) => { const p = Buffer.from(box.payload); if (p[0] === 1) p.writeBigUInt64BE(BigInt(value), at64); else p.writeUInt32BE(value, at32); box.payload = p; };
  setDur(mdhd, 16, 24, skip + frames);
  const playDur = Math.round(frames * movieTs / mediaTs);
  setDur(mvhd, 16, 24, playDur); setDur(tkhd, 20, 28, playDur);
  // afconvert stamps the encode time into mvhd, tkhd and mdhd. Zeroing them makes the same encode give a
  // byte-identical file (and, with --cache, the same source and settings: afconvertCached), so a re-export doesn't
  // change the manifest's sha256 or show every sound as changed in git.
  for (const box of [mvhd, tkhd, mdhd]) { const p = Buffer.from(box.payload); p.fill(0, 4, p[0] === 1 ? 20 : 12); box.payload = p; }
  const elstP = Buffer.alloc(20); elstP.writeUInt32BE(1, 4); elstP.writeUInt32BE(playDur, 8); elstP.writeInt32BE(skip, 12); elstP.writeInt16BE(1, 16);
  if (playDur * mediaTs !== frames * movieTs) throw new AssetError(`m4a: movie timescale ${movieTs} can't express ${frames} samples at ${mediaTs} Hz exactly`);
  trak.children = trak.children.filter((c) => c.type !== 'edts');
  trak.children.splice(trak.children.indexOf(tkhd) + 1, 0, { type: 'edts', children: [{ type: 'elst', payload: elstP }] });
  const nSamples = runs.reduce((a, [c]) => a + c, 0);
  const sgpd = Buffer.from('01000000726f6c6c0000000200000001ffff', 'hex');
  const sbgp = Buffer.alloc(20); sbgp.write('roll', 4, 'latin1'); sbgp.writeUInt32BE(1, 8); sbgp.writeUInt32BE(nSamples, 12); sbgp.writeUInt32BE(1, 16);
  stbl.children = stbl.children.filter((c) => c.type !== 'sgpd' && c.type !== 'sbgp');
  stbl.children.push({ type: 'sgpd', payload: sgpd }, { type: 'sbgp', payload: sbgp });
  if (smpb) { const ilst = mp4Path(moov, 'udta/meta/ilst'); ilst.children = ilst.children.filter((c) => c !== smpb.box); }
  const oldPayload = top[mdatIdx].offset + (buf.readUInt32BE(top[mdatIdx].offset) === 1 ? 16 : 8);
  // afconvert reserves about 2.6 KB of empty 'free' space for later metadata edits: nothing reads it, so it goes
  for (let i = top.length - 1; i >= 0; i--) if (top[i].type === 'free' || top[i].type === 'skip') top.splice(i, 1);
  let out = mp4Serialize(top);
  const nm = mp4Parse(out, 0, out.length).find((b) => b.type === 'mdat');
  const delta = nm.offset + 8 - oldPayload;
  if (delta !== 0) {
    const stco = mp4Kid(stbl, 'stco'), co64 = mp4Kid(stbl, 'co64');
    if (stco) { const p = Buffer.from(stco.payload); const c = p.readUInt32BE(4); for (let i = 0; i < c; i++) p.writeUInt32BE(p.readUInt32BE(8 + i * 4) + delta, 8 + i * 4); stco.payload = p; }
    if (co64) { const p = Buffer.from(co64.payload); const c = p.readUInt32BE(4); for (let i = 0; i < c; i++) p.writeBigUInt64BE(p.readBigUInt64BE(8 + i * 8) + BigInt(delta), 8 + i * 8); co64.payload = p; }
    out = mp4Serialize(top);
  }
  return { buf: out, padding, mediaTs, movieTs };
}

async function decodeToFloat(file) {
  const { stdout: probe } = await run(TOOLS.ffprobe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels,sample_rate', '-of', 'csv=p=0', file]);
  const [sr, ch] = probe.trim().split(',').map(Number);
  const { stdout } = await run(TOOLS.ffmpeg, ['-v', 'error', '-i', file, '-f', 'f32le', '-acodec', 'pcm_f32le', '-'], { encoding: 'buffer' });
  const all = new Float32Array(stdout.buffer, stdout.byteOffset, stdout.byteLength / 4);
  const n = all.length / ch;
  const chans = Array.from({ length: ch }, (_, c) => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = all[i * ch + c]; return a; });
  return { sr, ch, n, chans };
}

function fftInPlace(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const br = re[b] * cr - im[b] * ci, bi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - br; im[b] = im[a] - bi; re[a] += br; im[a] += bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// Objective comparison with the source: waveform SNR, and over 1/3-octave bands of 2048-sample frames (50 Hz up
// to 20 kHz or half the sample rate) the log-spectral distance (LSD, how far the spectrum's level moves) and
// noise-to-signal ratio, counting only frame-bands within 60 dB of that band's loudest frame. A clip shorter than
// one frame is zero-padded to one, so every clip gets the comparison. A frame-band where the source has no power at
// all (digital silence: a silent channel, a sound's silent tail) has no level to compare, so it is left out of the
// LSD and the decoded power there is measured on its own instead: silentBandDb, the loudest such decoded
// frame-band in dB under the file's loudest source frame-band (any channel; -Infinity where the copy decodes
// exact zeros there, null where the source has no such frame-band), judged against the codecs' measured noise
// there (QUALITY_WHY.sound). Above 12 kHz the level of every 1 kHz band over the whole file is compared
// too: a band the source has real energy in (within 40 dB of its loudest 1/3-octave band) must not lose more than
// hfLossDb (an encoder's low-pass shows up here; LSD alone hides it, because such bands are few and quiet next to
// the rest).
export function audioQuality(src, dec, sr) {
  const N = 2048, HOP = 1024, win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  const top = Math.min(20000, sr / 2);
  const edges = []; for (let f = 50; f < top * 0.999; f *= 2 ** (1 / 3)) edges.push(f);
  edges.push(top);
  const hfEdges = []; for (let f = 12000; f < top; f += 1000) hfEdges.push(f);
  if (hfEdges.length) hfEdges.push(top);
  const binsOf = (lo, hi) => [Math.max(1, Math.round(lo / sr * N)), Math.max(Math.max(1, Math.round(lo / sr * N)) + 1, Math.round(hi / sr * N))];
  const bandBins = edges.slice(0, -1).map((f, b) => binsOf(f, edges[b + 1]));
  const hfBins = hfEdges.slice(0, -1).map((f, b) => binsOf(f, hfEdges[b + 1]));
  const spectrum = (x, s) => {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) re[i] = (x[s + i] || 0) * win[i];
    fftInPlace(re, im);
    const p = new Float64Array(N / 2); for (let k = 0; k < N / 2; k++) p[k] = re[k] * re[k] + im[k] * im[k];
    return p;
  };
  const sumBins = (p, [k0, k1]) => { let s2 = 0; for (let k = k0; k < k1 && k < p.length; k++) s2 += p[k]; return s2; };
  let sig = 0, err = 0; const lsd = [], nsr = [];
  const hf = hfBins.map((_, b) => ({ fromHz: hfEdges[b], toHz: hfEdges[b + 1], src: 0, dec: 0 }));
  let loudestThird = 0, loudestBand = 0, silentBands = 0, silentMax = 0;
  const perChannel = [];
  for (let c = 0; c < src.length; c++) {
    const x = src[c], y = dec[Math.min(c, dec.length - 1)], n = Math.min(x.length, y.length);
    const e = new Float32Array(n);
    for (let i = 0; i < n; i++) { e[i] = y[i] - x[i]; sig += x[i] * x[i]; err += e[i] * e[i]; }
    const frames = [];
    const thirdTotal = new Float64Array(bandBins.length);
    // frame starts: every hop while a whole frame fits, and one zero-padded frame for a clip shorter than a frame
    const starts = []; for (let s = 0; s + N <= n; s += HOP) starts.push(s);
    if (!starts.length && n > 0) starts.push(0);
    for (const s of starts) {
      const sx = spectrum(x, s), sy = spectrum(y, s), se = spectrum(e, s);
      const px = bandBins.map((r) => sumBins(sx, r)), py = bandBins.map((r) => sumBins(sy, r)), pe = bandBins.map((r) => sumBins(se, r));
      frames.push([px, py, pe]);
      px.forEach((v, b) => { thirdTotal[b] += v; });
      hfBins.forEach((r, b) => { hf[b].src += sumBins(sx, r); hf[b].dec += sumBins(sy, r); });
    }
    loudestThird = Math.max(loudestThird, ...thirdTotal);
    const maxB = new Float64Array(bandBins.length); for (const [px] of frames) for (let b = 0; b < px.length; b++) maxB[b] = Math.max(maxB[b], px[b]);
    loudestBand = Math.max(loudestBand, ...maxB);
    perChannel.push({ frames, maxB });
  }
  for (const { frames, maxB } of perChannel) {
    const gmax = Math.max(...maxB);
    for (const [px, py, pe] of frames) {
      const fmax = Math.max(...px);
      for (let b = 0; b < px.length; b++) {
        // a source band with no power has no level to compare: its decoded power is measured apart
        if (!(px[b] > 0)) { silentBands++; silentMax = Math.max(silentMax, py[b]); continue; }
        // audible frame-bands only: within 50 dB of the frame's loudest band, 60 dB of the band's loudest frame
        // and 70 dB of the loudest band anywhere (a pure tone's window leakage would otherwise dominate)
        if (px[b] < fmax * 1e-5 || px[b] < maxB[b] * 1e-6 || px[b] < gmax * 1e-7) continue;
        lsd.push(Math.abs(10 * Math.log10(Math.max(py[b], 1e-30) / px[b]))); nsr.push(10 * Math.log10(Math.max(pe[b], 1e-30) / px[b]));
      }
    }
  }
  // the silent bands' decoded power against the loudest source frame-band (a full-scale sine's, (N/4)^2 in its
  // peak bin, where the whole source is silent)
  const silentRef = loudestBand > 0 ? loudestBand : (N / 4) ** 2;
  lsd.sort((a, b) => a - b); nsr.sort((a, b) => a - b);
  const q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : NaN;
  const hfBands = hf.map((h) => {
    const rel = 10 * Math.log10(Math.max(h.src, 1e-30) / Math.max(loudestThird, 1e-30));
    return { fromHz: h.fromHz, toHz: Math.round(h.toHz), sourceRelDb: round(rel, 1), lossDb: round(-10 * Math.log10(Math.max(h.dec, 1e-30) / Math.max(h.src, 1e-30)), 1), judged: rel >= -40 };
  });
  const judgedHf = hfBands.filter((h) => h.judged);
  return {
    snrDb: round(10 * Math.log10(sig / Math.max(err, 1e-30)), 2), lsdMeanDb: round(lsd.reduce((a, b) => a + b, 0) / Math.max(1, lsd.length), 3), lsdP95Db: round(q(lsd, 0.95), 2), nsrMedianDb: round(q(nsr, 0.5), 1), nsrP95Db: round(q(nsr, 0.95), 1),
    bandsTopHz: Math.round(top),
    hfLossDb: judgedHf.length ? Math.max(...judgedHf.map((h) => h.lossDb)) : null,
    hfBands,
    frames: perChannel.reduce((a, c) => a + c.frames.length, 0), lsdFrameBands: lsd.length,
    silentBands, silentBandDb: silentBands ? (silentMax > 0 ? round(10 * Math.log10(silentMax / silentRef), 1) : -Infinity) : null,
  };
}

// The level of a decoded copy against its WAV, in dB, over every channel at lag 0 (the decode checks have already
// required lag 0). Where the codec keeps the waveform, the least-squares gain g = <x,y> / <x,x>: the error the
// codec adds doesn't move it. Where it doesn't (noise such as the wind beds: the fitted copy keeps less than
// LEVEL_FIT_SNR_DB of signal over error), the part of the copy that doesn't follow the source's waveform pulls g
// down although it is heard as level, so the rms ratio is used. At LEVEL_FIT_SNR_DB the two measures differ by
// 10 log10(1 + 10^-2) = 0.043 dB, and less above it. Also the decoded peak (linear and dBFS), for the MP3 encode.
const LEVEL_FIT_SNR_DB = 20;
export function levelOf(src, dec) {
  let sx = 0, sy = 0, sxy = 0, peak = 0;
  for (let c = 0; c < src.length; c++) {
    const x = src[c], y = dec[Math.min(c, dec.length - 1)], n = Math.min(x.length, y.length);
    for (let i = 0; i < n; i++) { sx += x[i] * x[i]; sy += y[i] * y[i]; sxy += x[i] * y[i]; }
  }
  for (const y of dec) for (let i = 0; i < y.length; i++) { const a = Math.abs(y[i]); if (a > peak) peak = a; }
  const peakDb = peak > 0 ? round(20 * Math.log10(peak), 2) : null;
  if (!(sx > 0) || !(sy > 0)) return { db: null, method: 'none: silence', lsDb: null, rmsDb: null, fitSnrDb: null, peak, peakDb };
  const g = sxy / sx, err = Math.max(sy - g * sxy, 0); // the least-squares residual's energy: sy - 2g<x,y> + g^2<x,x>
  const fitSnrDb = g > 0 ? (err > 0 ? 10 * Math.log10((g * sxy) / err) : 99) : -99;
  const lsDb = g > 0 ? 20 * Math.log10(g) : null, rmsDb = 10 * Math.log10(sy / sx);
  const useLs = g > 0 && fitSnrDb >= LEVEL_FIT_SNR_DB;
  return { db: round(useLs ? lsDb : rmsDb, 3), method: useLs ? 'least-squares gain at lag 0' : `rms ratio (the copy keeps under ${LEVEL_FIT_SNR_DB} dB of the waveform: noise)`, lsDb: lsDb == null ? null : round(lsDb, 3), rmsDb: round(rmsDb, 3), fitSnrDb: round(fitSnrDb, 2), peak, peakDb };
}

// The level flag every decoded copy gets: more than qa.sound.levelDb louder or quieter than the WAV.
function levelFlag(level, qa, label = '') {
  if (level.db == null || Math.abs(level.db) <= qa.sound.levelDb) return [];
  return [`${label}level ${level.db > 0 ? '+' : ''}${level.db} dB against the WAV (${level.method}; limit +-${qa.sound.levelDb} dB)`];
}

// Best alignment of `dec` against `src` (in samples, positive = dec starts late), searched over +-2048 by
// normalized cross-correlation over a window that starts just before the sound's onset (samples outside the
// file count as silence, so the file's start pins the lag even for a steady tone). Ties go to the smaller shift.
export function alignmentLag(x, y, R = 2048) {
  let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak === 0) return 0;
  let onset = 0; while (onset < x.length && Math.abs(x[onset]) < peak * 0.1) onset++;
  const ws = Math.max(0, onset - 1024), W = Math.min(8192, x.length - ws);
  let ex = 0; for (let i = 0; i < W; i++) ex += x[ws + i] * x[ws + i];
  const order = [], nccs = [];
  for (let a = 0; a <= 2 * R; a++) {
    const lag = a % 2 ? (a + 1) / 2 : -a / 2; // 0, 1, -1, 2, -2, ...
    let acc = 0, ey = 0;
    for (let i = 0; i < W; i++) { const j = ws + i + lag; if (j >= 0 && j < y.length) { const v = y[j]; acc += x[ws + i] * v; ey += v * v; } }
    order.push(lag); nccs.push(ey > 0 ? acc / Math.sqrt(ex * ey) : -Infinity);
  }
  // A periodic sound matches itself one period later as well as at 0: take the smallest shift whose match is
  // as good as the best, within half the coding noise.
  const best = Math.max(...nccs), tol = Math.max(1e-6, (1 - best) * 0.5);
  return order[nccs.findIndex((v) => v >= best - tol)];
}

// The loop seam (last sample -> first sample): the second difference's RMS over 1 ms around the seam against
// the file's median 1 ms window (a click stands out), and the level of the 10 ms either side of the seam against
// the file's median 10 ms level (a gap shows as a dip).
export function seamMetrics(chans, sr) {
  const W = Math.round(sr / 1000), W10 = Math.round(sr / 100);
  let worstRatio = 0, worstPct = 0, worstGap = 0;
  for (const x of chans) {
    const n = x.length, at = (i) => x[((i % n) + n) % n];
    const d2rms = (c) => { let s = 0; for (let i = c - W; i < c + W; i++) { const d = at(i + 1) - 2 * at(i) + at(i - 1); s += d * d; } return Math.sqrt(s / (2 * W)); };
    const seam = d2rms(0);
    const vals = []; for (let c = W + 1; c < n - W - 1; c += W) vals.push(d2rms(c));
    vals.sort((a, b) => a - b);
    let below = 0; while (below < vals.length && vals[below] < seam) below++;
    worstPct = Math.max(worstPct, 100 * below / Math.max(1, vals.length));
    worstRatio = Math.max(worstRatio, seam / Math.max(1e-12, vals[Math.floor(vals.length / 2)] || 1e-12));
    const rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += at(i) * at(i); return Math.sqrt(s / (b - a)); };
    const r10 = []; for (let c = 0; c + W10 <= n; c += W10) r10.push(rms(c, c + W10));
    r10.sort((a, b) => a - b);
    const med = r10[Math.floor(r10.length / 2)] || 1e-12;
    worstGap = Math.min(worstGap, 20 * Math.log10(Math.max(1e-12, Math.min(rms(-W10, 0), rms(0, W10))) / med));
  }
  return { clickRatio: round(worstRatio, 3), clickPercentile: round(worstPct, 2), gapDb: round(worstGap, 2) };
}

// Coding error at a loop's two ends: error-to-signal ratio (decoded minus source) over the first and last 256
// samples of each channel, against the file's median 256-sample window, with the end's percentile among all of
// them. An encoder that never saw what follows the loop's end codes it worse than the middle; that error becomes
// a burst at the seam every time the loop wraps. Windows where the source is silent (below -80 dBFS RMS) are left
// out. Returns the worst end (by excess over the median) with every end in .ends, or null.
export function edgeError(src, dec, W = 256) {
  const ends = [];
  for (let c = 0; c < src.length; c++) {
    const x = src[c], y = dec[Math.min(c, dec.length - 1)], n = Math.min(x.length, y.length);
    if (n < 4 * W) continue;
    const esr = (a) => { let s = 0, e = 0; for (let i = a; i < a + W; i++) { s += x[i] * x[i]; const d = y[i] - x[i]; e += d * d; } return s < 1e-8 * W ? null : 10 * Math.log10(Math.max(e, 1e-20) / s); };
    const vals = []; for (let a = 0; a + W <= n; a += W) { const v = esr(a); if (v != null) vals.push(v); }
    if (!vals.length) continue;
    vals.sort((p, q) => p - q);
    const med = vals[Math.floor(vals.length / 2)];
    for (const [where, v] of [['first', esr(0)], ['last', esr(n - W)]]) {
      if (v == null) continue;
      let below = 0; while (below < vals.length && vals[below] < v) below++;
      ends.push({ channel: c, where, edgeDb: round(v, 1), medianDb: round(med, 1), excessDb: round(v - med, 1), percentile: round((100 * below) / vals.length, 1) });
    }
  }
  if (!ends.length) return null;
  return { ...ends.reduce((a, b) => (b.excessDb > a.excessDb ? b : a)), ends };
}

// The loop checks against limits: the seam's click ratio at most max(clickRatioMax, the source's own ratio x
// sourceFactor), and no dip deeper than gapDbMin (or the source's own): errors. The coding error at an end more
// than edgeErrorDb above the file's median is flagged where it can be heard: only when the codec keeps the sound's
// waveform (median error at most edgeWaveformDb; for noise such as wind AAC keeps the sound but not the waveform,
// so the error says nothing and the click and gap checks judge the seam) and the end's error is above
// edgeFloorDb (far enough below the sound, a burst is inaudible however it compares with the median).
// Returns [errors, flags].
function judgeSeam(seam, edge, qs, label = '') {
  const errors = [], flags = [];
  const lim = Math.max(qs.clickRatioMax, seam.source.clickRatio * qs.sourceFactor);
  if (seam.decoded.clickRatio > lim) errors.push(`${label}loop seam click: ratio ${seam.decoded.clickRatio} > ${round(lim, 2)} (source ${seam.source.clickRatio}, at the ${seam.source.clickPercentile}th percentile of its 1 ms windows; decoded at the ${seam.decoded.clickPercentile}th)`);
  if (seam.decoded.gapDb < Math.min(qs.gapDbMin, seam.source.gapDb - 1)) errors.push(`${label}loop seam gap: ${seam.decoded.gapDb} dB (source ${seam.source.gapDb} dB)`);
  const loud = (edge?.ends || (edge ? [edge] : [])).filter((e) => e.excessDb > qs.edgeErrorDb && e.medianDb <= qs.edgeWaveformDb && e.edgeDb > qs.edgeFloorDb);
  if (loud.length) {
    const e = loud.reduce((a, b) => (b.excessDb > a.excessDb ? b : a));
    flags.push(`${label}coding error at the loop's ${e.where} 256 samples (channel ${e.channel}) is ${e.excessDb} dB above the file's median (${e.edgeDb} vs ${e.medianDb} dB, ${e.percentile}th percentile; limit ${qs.edgeErrorDb} dB where the error is above ${qs.edgeFloorDb} dB)`);
  }
  return [errors, flags];
}

// Keep the first `keep` AAC frames of afconvert's single track, and only their bytes in mdat (the frames after
// them coded the context that follows a loop's end, and are not played).
function mp4KeepSamples(input, keep) {
  const buf = Buffer.from(input);
  const top = mp4Parse(buf, 0, buf.length);
  const moov = mp4Kid({ children: top }, 'moov'), mdat = top.find((b) => b.type === 'mdat');
  const traks = (moov?.children || []).filter((b) => b.type === 'trak');
  if (!moov || !mdat || traks.length !== 1) throw new AssetError('m4a: expected one track and one mdat');
  const stbl = mp4Path(traks[0], 'mdia/minf/stbl');
  const stsz = mp4Kid(stbl, 'stsz'), stsc = mp4Kid(stbl, 'stsc'), stco = mp4Kid(stbl, 'stco'), stts = mp4Kid(stbl, 'stts');
  if (!stsz || !stsc || !stco || !stts || mp4Kid(stbl, 'co64')) throw new AssetError('m4a: unexpected sample tables');
  const fixed = stsz.payload.readUInt32BE(4), count = stsz.payload.readUInt32BE(8);
  if (keep > count) throw new AssetError(`m4a: ${count} frames, can't keep ${keep}`);
  const sizes = []; for (let i = 0; i < count; i++) sizes.push(fixed || stsz.payload.readUInt32BE(12 + i * 4));
  const nChunks = stco.payload.readUInt32BE(4), chunkOff = []; for (let i = 0; i < nChunks; i++) chunkOff.push(stco.payload.readUInt32BE(8 + i * 4));
  const nE = stsc.payload.readUInt32BE(4), ents = []; for (let i = 0; i < nE; i++) ents.push([stsc.payload.readUInt32BE(8 + i * 12), stsc.payload.readUInt32BE(12 + i * 12)]);
  const offsets = []; let si = 0;
  for (let c = 0; c < nChunks; c++) {
    let per = 0; for (const [first, spc] of ents) if (first - 1 <= c) per = spc;
    let o = chunkOff[c]; for (let k = 0; k < per && si < count; k++) { offsets.push(o); o += sizes[si++]; }
  }
  const payloadStart = mdat.offset + (buf.readUInt32BE(mdat.offset) === 1 ? 16 : 8);
  if (offsets.length !== count || offsets.some((o, i) => o !== (i ? offsets[i - 1] + sizes[i - 1] : payloadStart))) throw new AssetError('m4a: frames are not stored in order in one block');
  mdat.payload = mdat.payload.subarray(0, sizes.slice(0, keep).reduce((a, b) => a + b, 0));
  const sz = Buffer.alloc(12 + (fixed ? 0 : keep * 4)); stsz.payload.copy(sz, 0, 0, 4); sz.writeUInt32BE(fixed, 4); sz.writeUInt32BE(keep, 8);
  if (!fixed) for (let i = 0; i < keep; i++) sz.writeUInt32BE(sizes[i], 12 + i * 4);
  stsz.payload = sz;
  const sc = Buffer.alloc(20); stsc.payload.copy(sc, 0, 0, 4); sc.writeUInt32BE(1, 4); sc.writeUInt32BE(1, 8); sc.writeUInt32BE(keep, 12); sc.writeUInt32BE(stsc.payload.readUInt32BE(16), 16);
  stsc.payload = sc;
  const runs = []; { const n = stts.payload.readUInt32BE(4); let left = keep; for (let i = 0; i < n && left > 0; i++) { const c = Math.min(left, stts.payload.readUInt32BE(8 + i * 8)); runs.push([c, stts.payload.readUInt32BE(12 + i * 8)]); left -= c; } }
  const tt = Buffer.alloc(8 + runs.length * 8); stts.payload.copy(tt, 0, 0, 4); tt.writeUInt32BE(runs.length, 4); runs.forEach(([c, d], i) => { tt.writeUInt32BE(c, 8 + i * 8); tt.writeUInt32BE(d, 12 + i * 8); });
  stts.payload = tt;
  const co = Buffer.alloc(12); stco.payload.copy(co, 0, 0, 4); co.writeUInt32BE(1, 4);
  stco.payload = co;
  co.writeUInt32BE(0, 8);
  let out = mp4Serialize(top);
  const nm = mp4Parse(out, 0, out.length).find((b) => b.type === 'mdat');
  co.writeUInt32BE(nm.offset + 8, 8);
  out = mp4Serialize(top);
  return out;
}

/* Ogg Vorbis: Blender's bundled FFmpeg has libvorbis (Homebrew's ffmpeg has only its experimental encoder), so
   the Ogg copies are encoded by Blender's Audaspace in one batch, then laid out again in pages here. */

// Ogg's CRC-32 (polynomial 0x04c11db7, no reflection, initial value and final xor 0)
const OGG_CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? ((r << 1) ^ 0x04c11db7) >>> 0 : (r << 1) >>> 0; t[i] = r; } return t; })();
function oggCrc(buf) { let c = 0; for (let i = 0; i < buf.length; i++) c = ((c << 8) ^ OGG_CRC[((c >>> 24) ^ buf[i]) & 0xff]) >>> 0; return c; }

export function oggPages(buf) {
  const pages = [];
  for (let i = 0; i < buf.length;) {
    if (i + 27 > buf.length || buf.toString('latin1', i, i + 4) !== 'OggS' || buf[i + 4] !== 0) throw new AssetError(`ogg: no page at byte ${i}`);
    const nseg = buf[i + 26], lace = Array.from(buf.subarray(i + 27, i + 27 + nseg)), start = i + 27 + nseg, len = lace.reduce((a, b) => a + b, 0);
    if (start + len > buf.length) throw new AssetError('ogg: the last page is cut short');
    const pg = Buffer.from(buf.subarray(i, start + len)), crc = pg.readUInt32LE(22); pg.writeUInt32LE(0, 22);
    if (oggCrc(pg) !== crc) throw new AssetError(`ogg: bad checksum on the page at byte ${i}`);
    pages.push({ htype: buf[i + 5], granule: buf.readBigInt64LE(i + 6), serial: buf.readUInt32LE(i + 14), lace, body: buf.subarray(start, start + len) });
    i = start + len;
  }
  return pages;
}

function oggPackets(pages) {
  const packets = []; let cur = [];
  pages.forEach((p, page) => {
    let off = 0;
    for (const l of p.lace) { cur.push(p.body.subarray(off, off + l)); off += l; if (l < 255) { packets.push({ data: Buffer.concat(cur), page }); cur = []; } }
  });
  if (cur.length) throw new AssetError('ogg: the last packet is unfinished');
  return packets;
}

// The Vorbis identification and setup headers: channels, rate, the nominal bitrate, the two block sizes and each
// mode's block flag. The mode table sits at the end of the setup header, so it is read backwards from the framing
// bit, as FFmpeg's parser does (the codebooks before it would need a full decoder).
export function vorbisInfo(id, setup) {
  if (id.length < 30 || id[0] !== 1 || id.toString('latin1', 1, 7) !== 'vorbis') throw new AssetError('vorbis: bad identification header');
  if (setup[0] !== 5 || setup.toString('latin1', 1, 7) !== 'vorbis') throw new AssetError('vorbis: bad setup header');
  const bit = (i) => (setup[i >> 3] >> (i & 7)) & 1;
  const bits = (i, n) => { let v = 0; for (let k = 0; k < n; k++) v |= bit(i + k) << k; return v; };
  let F = setup.length * 8 - 1; while (F >= 0 && !bit(F)) F--;
  let count = 0;
  for (let c = 1; c <= 64; c++) {
    const S = F - 41 * c;
    if (S - 6 < 56 || bits(S + 1, 16) !== 0 || bits(S + 17, 16) !== 0 || bits(S + 33, 8) > 63) break;
    if (bits(S - 6, 6) + 1 === c) count = c;
  }
  if (!count) throw new AssetError('vorbis: no mode table in the setup header');
  const S0 = F - 41 * count;
  return { channels: id[11], rate: id.readUInt32LE(12), nominal: id.readInt32LE(20), blocksizes: [1 << (id[28] & 15), 1 << (id[28] >> 4)], blockflags: Array.from({ length: count }, (_, m) => bit(S0 + 41 * m)), modeBits: Math.ceil(Math.log2(count)) };
}

// libvorbis keeps a bitrate only within a range that depends on the sample rate and the channel count; above the
// range the encode falls back to a lower setting (a smaller file with more error), and below it to a higher one
// (two channels under 45000 bps at 44.1 and 48 kHz came out at nominal 128000, under 36000 at 32 kHz at 120000;
// 2026-11-02), without an error of its own, and the identification header's nominal bitrate then says the one it
// used (measured through Blender's Audaspace, noise: QUALITY_WHY.sound). So every Ogg copy's nominal bitrate is
// read back, and any other than ogg_bitrate fails it.
export function oggBitrateError(info, wanted) {
  if (info.nominal === wanted) return null;
  const [side, to] = info.nominal > wanted ? ['below the lowest', 'a higher'] : ['above the highest', 'a lower'];
  return `libvorbis used ${info.nominal} bps (the nominal bitrate in its identification header), not ogg_bitrate ${wanted}: ${side} bitrate it keeps for ${info.channels} channel${info.channels === 1 ? '' : 's'} at ${info.rate} Hz it falls back to ${to} setting`;
}

// Lays an Ogg Vorbis stream out again: the identification header alone on the first page, the comment and setup
// headers on the second, the first two audio packets on the third, then pages of up to 4096 bytes, each with the
// sample position its packets end at (from the block sizes, checked against every position the encoder wrote),
// the last with the encoder's end position, a fixed serial number and fresh checksums. FFmpeg's muxer puts about
// a second of audio on a page, so a sound under a second lands on one page that is first and last at once, and
// FFmpeg's own demuxer (Chrome's too) then cuts 128 samples too many from the end (measured 2026-11-01 on the
// Gearling chirps).
export function oggRelayout(buf, serial) {
  const pages = oggPages(buf);
  if (!pages.length || !(pages[0].htype & 2) || !(pages[pages.length - 1].htype & 4)) throw new AssetError('ogg: first or last page missing');
  if (pages.some((p) => p.serial !== pages[0].serial)) throw new AssetError('ogg: more than one stream');
  const packets = oggPackets(pages);
  if (packets.length < 4) throw new AssetError('ogg: no audio packets');
  const v = vorbisInfo(packets[0].data, packets[2].data);
  const audio = packets.slice(3), pos = [];
  let prev = null, at = 0;
  for (const p of audio) {
    if (p.data.length) {
      if (p.data[0] & 1) throw new AssetError('vorbis: a header packet among the audio packets');
      const mode = (p.data[0] >> 1) & ((1 << v.modeBits) - 1);
      if (mode >= v.blockflags.length) throw new AssetError(`vorbis: audio packet with mode ${mode} of ${v.blockflags.length}`);
      const bs = v.blocksizes[v.blockflags[mode]];
      if (prev != null) at += (prev + bs) / 4;
      prev = bs;
    }
    pos.push(at);
  }
  const lastOnPage = new Map(); audio.forEach((p, k) => lastOnPage.set(p.page, k));
  for (const [page, k] of lastOnPage) if (page !== pages.length - 1 && pages[page].granule !== -1n && pages[page].granule !== BigInt(pos[k])) throw new AssetError(`ogg: page ${page} ends at sample ${pages[page].granule}, its packets at ${pos[k]}`);
  const end = Number(pages[pages.length - 1].granule);
  if (!(end <= pos[pos.length - 1] && (audio.length < 2 || end > pos[pos.length - 2]))) throw new AssetError(`ogg: the stream ends at sample ${end}, outside its last packet (${pos[pos.length - 2]}-${pos[pos.length - 1]})`);
  const out = []; let seq = 0;
  const page = (list, granule, htype) => {
    const lace = []; for (const d of list) { let n = d.length; while (n >= 255) { lace.push(255); n -= 255; } lace.push(n); }
    if (lace.length > 255) throw new AssetError('ogg: a packet too large for one page');
    const h = Buffer.alloc(27 + lace.length);
    h.write('OggS', 0, 'latin1'); h[5] = htype; h.writeBigInt64LE(BigInt(granule), 6); h.writeUInt32LE(serial >>> 0, 14); h.writeUInt32LE(seq++, 18); h[26] = lace.length; Buffer.from(lace).copy(h, 27);
    const pg = Buffer.concat([h, ...list]); pg.writeUInt32LE(oggCrc(pg), 22); out.push(pg);
  };
  page([packets[0].data], 0, 2);
  page([packets[1].data, packets[2].data], 0, 0);
  const groups = [[0, Math.min(2, audio.length)]];
  for (let i = groups[0][1]; i < audio.length;) {
    let j = i, size = 0, segs = 0;
    while (j < audio.length) { const d = audio[j].data.length, sg = Math.floor(d / 255) + 1; if (j > i && (size + d > 4096 || segs + sg > 255)) break; size += d; segs += sg; j++; }
    groups.push([i, j]); i = j;
  }
  groups.forEach(([a, b], g) => { const last = g === groups.length - 1; page(audio.slice(a, b).map((p) => p.data), last ? end : pos[b - 1], last ? 4 : 0); });
  return { buf: Buffer.concat(out), pages: out.length, samples: end, info: v };
}

const OGG_JOB_PY = `import sys, os, json, aud
job = json.load(open(sys.argv[sys.argv.index('--') + 1]))
res = []
for j in job:
    try:
        snd = aud.Sound(j['src'])
        rate, ch = snd.specs
        if int(rate) != j['rate'] or int(ch) != j['channels']: raise Exception('Audaspace reads %d Hz, %d channels' % (int(rate), int(ch)))
        snd.write(j['out'], rate=int(rate), channels=int(ch), format=aud.FORMAT_FLOAT32, container=aud.CONTAINER_OGG, codec=aud.CODEC_VORBIS, bitrate=int(j['bitrate']))
        res.append({'id': j['id'], 'bytes': os.path.getsize(j['out'])})
    except Exception as e:
        res.append({'id': j['id'], 'error': repr(e)})
print('OGG-JOB ' + json.dumps(res))
`;

// Every sound's source is copied into the work folder first: the copy is hashed, encoded (AAC, MP3, Ogg),
// measured and written, so a source that changes during the run can't make the plain WAV differ from what the
// rest was made from. The Ogg copies are then encoded in one Blender run.
async function prepareSounds(assets, ctx) {
  const prep = new Map();
  const dir = await fsp.mkdtemp(path.join(ctx.tmpDir, 'sounds-'));
  const job = [];
  for (const a of assets) {
    const p = { dir: path.join(dir, a.id) };
    try {
      await fsp.mkdir(p.dir);
      p.copy = path.join(p.dir, 'source.wav');
      await fsp.copyFile(a.source, p.copy);
      p.bytes = await fsp.readFile(p.copy);
      p.wav = readWav(p.bytes);
      if (a.settings.ogg_bitrate) {
        const monoError = oggMonoError(p.wav.channels, a.settings.ogg_bitrate);
        if (monoError) p.oggError = monoError;
        else job.push({ id: a.id, src: p.copy, out: path.join(p.dir, 'blender.ogg'), bitrate: a.settings.ogg_bitrate, rate: p.wav.sampleRate, channels: p.wav.channels });
      }
    } catch (e) { p.error = e.message; }
    prep.set(a.id, p);
  }
  if (job.length) {
    if (!TOOLS.blender) { for (const j of job) prep.get(j.id).oggError = 'Blender not found (the Ogg Vorbis copies are encoded with its libvorbis)'; return prep; }
    const jf = path.join(dir, 'ogg-job.json'), py = path.join(dir, 'ogg_job.py');
    await fsp.writeFile(jf, JSON.stringify(job)); await fsp.writeFile(py, OGG_JOB_PY);
    let res = null, why = '';
    try {
      const { stdout } = await run(TOOLS.blender, ['-b', '--factory-startup', '--python', py, '--', jf], { timeout: 30 * 60 * 1000 });
      const line = String(stdout).split('\n').find((l) => l.startsWith('OGG-JOB '));
      res = line ? JSON.parse(line.slice(8)) : null;
      if (!res) why = 'Blender printed no result';
    } catch (e) { why = e.message.split('\n').slice(0, 2).join(' '); }
    for (const j of job) {
      const r = res?.find((x) => x.id === j.id);
      if (!r || r.error) prep.get(j.id).oggError = `Blender's Ogg Vorbis encode failed: ${r?.error || why}`;
      else prep.get(j.id).oggRaw = j.out;
    }
  }
  return prep;
}

// A copy that is silent while its source is not fails, channel by channel (QUALITY_WHY.sound): every decoded sample
// 0, the codecs' measured noise floor (AAC, MP3 and Vorbis all decode digital silence to exact zeros), or a level
// more than SILENT_COPY_DB under the source channel's (rms). A source channel with no sample other than 0 is silent
// itself and is not judged here.
const SILENT_COPY_DB = 20;
export function silentCopyErrors(src, dec, label = '') {
  const out = [];
  for (let c = 0; c < src.length; c++) {
    const x = src[c], y = dec[c] || new Float32Array(0);
    let sx = 0, sy = 0;
    for (let i = 0; i < x.length; i++) sx += x[i] * x[i];
    if (!(sx > 0)) continue;
    for (let i = 0; i < y.length; i++) sy += y[i] * y[i];
    const ch = src.length > 1 ? ` (channel ${c + 1})` : '';
    if (!(sy > 0)) { out.push(`${label}the copy is silent${ch}: every sample decodes to 0 where the WAV has sound`); continue; }
    const db = 10 * Math.log10((sy / Math.max(1, y.length)) / (sx / x.length));
    if (db < -SILENT_COPY_DB) out.push(`${label}the copy is silent${ch}: its level is ${round(db, 1)} dB against the WAV's (rms), more than ${SILENT_COPY_DB} dB under it`);
  }
  return out;
}

// The decode checks every encoded form gets against the WAV, from ffmpeg's decode: exactly the WAV's samples,
// aligned, not silent where the WAV has sound (silentCopyErrors), at the WAV's level (levelOf), close to it (LSD,
// high frequencies, no decoded energy above the codecs' noise where the WAV is silent) and, for a loop, with a seam
// no worse than the source's. The .m4a, MP3 and Ogg copies all go through it.
function decodedChecks(dec, w, src, s, qa, label = '') {
  const N = w.frames, errors = [], flags = [];
  if (dec.sr !== w.sampleRate) errors.push(`${label}decoded sample rate ${dec.sr} != ${w.sampleRate}`);
  if (dec.ch !== w.channels) errors.push(`${label}decoded channels ${dec.ch} != ${w.channels}`);
  if (dec.n !== N) errors.push(`${label}decoded length ${dec.n} samples != WAV ${N}`);
  const lag = alignmentLag(src[0], dec.chans[0]);
  if (lag !== 0) errors.push(`${label}decoded audio is shifted by ${lag} samples`);
  errors.push(...silentCopyErrors(src, dec.chans, label));
  const level = levelOf(src, dec.chans);
  flags.push(...levelFlag(level, qa, label));
  const quality = audioQuality(src, dec.chans, w.sampleRate);
  if (quality.lsdMeanDb > qa.sound.lsdMeanDb) flags.push(`${label}LSD mean ${quality.lsdMeanDb} dB > ${qa.sound.lsdMeanDb}`);
  if (quality.lsdP95Db > qa.sound.lsdP95Db) flags.push(`${label}LSD p95 ${quality.lsdP95Db} dB > ${qa.sound.lsdP95Db}`);
  if (quality.hfLossDb != null && quality.hfLossDb > qa.sound.hfLossDb) {
    const bad = quality.hfBands.filter((h) => h.judged && h.lossDb > qa.sound.hfLossDb);
    flags.push(`${label}high frequencies lost: ${bad.map((h) => `${h.fromHz / 1000}-${h.toHz / 1000} kHz ${h.lossDb} dB`).join(', ')} (limit ${qa.sound.hfLossDb} dB where the source has energy; a higher bitrate keeps them)`);
  }
  if (quality.silentBandDb != null && quality.silentBandDb > qa.sound.silentBandDb) flags.push(`${label}decoded energy where the WAV is silent: ${quality.silentBandDb} dB against the loudest frame-band (limit ${qa.sound.silentBandDb} dB; the codecs' own noise there measured -71.8 dB or less)`);
  let seam = null, edge = null;
  if (s.loop) {
    seam = { source: seamMetrics(src, w.sampleRate), decoded: seamMetrics(dec.chans, w.sampleRate) };
    edge = edgeError(src, dec.chans);
    const [errs, fl] = judgeSeam(seam, edge, qa.seam, label);
    errors.push(...errs); flags.push(...fl);
  }
  return { errors, flags, checks: { ffmpegFrames: dec.n, lag, level, quality, seam, edgeError: edge } };
}

async function checkDecoded(file, w, src, s, qa, result, label) {
  const r = decodedChecks(await decodeToFloat(file), w, src, s, qa, label);
  result.errors.push(...r.errors); result.flags.push(...r.flags);
  return r.checks;
}

// LAME scales what it encodes by a gain of its own, the same in every band (measured 2026-11-01 on first encodes:
// -0.34 to -0.74 dB from 64 to 160 kbps, -0.24 to -0.30 at 192, -0.16 to -0.22 at 224, at most 0.04 from 256;
// QUALITY_WHY.sound). So the MP3 is encoded twice: once to measure that gain against the WAV (levelOf), then again
// with --scale 1/gain, which undoes it. The scale is written with six decimals, so the
// same source and settings give the same scale and the same bytes on every run. A scale that would put the decoded
// peak above full scale is refused, as is a second encode whose decoded peak is above it.
async function encodeMp3(asset, prep, w, src, qa, result) {
  const s = asset.settings, kbps = s.mp3_bitrate / 1000;
  if (!TOOLS.lame) throw new AssetError('lame not found (Homebrew: lame)');
  if (w.channels > 2) throw new AssetError(`MP3 holds one or two channels; this WAV has ${w.channels} (set mp3_bitrate: false)`);
  if (!MP3_SAMPLE_RATES.includes(w.sampleRate)) throw new AssetError(`MP3 can't store ${w.sampleRate} Hz without resampling (rates: ${MP3_SAMPLE_RATES.join(', ')}; set mp3_bitrate: false)`);
  const allowed = w.sampleRate >= 32000 ? MP3_RATES.mpeg1 : MP3_RATES.mpeg2;
  if (!allowed.includes(kbps)) throw new AssetError(`mp3_bitrate ${s.mp3_bitrate} doesn't exist for ${w.sampleRate} Hz MP3 (${allowed.join(', ')} kbps)`);
  const first = path.join(prep.dir, `${asset.id}.lame-first.mp3`), out = path.join(prep.dir, `${asset.id}.mp3`);
  const args = ['--silent', '--noreplaygain', '-q', '0', '--cbr', '-b', String(kbps), '--resample', String(w.sampleRate / 1000), '-m', w.channels === 1 ? 'm' : 'j'];
  if (s.mp3_lowpass_hz) args.push('--lowpass', String(s.mp3_lowpass_hz / 1000));
  await run(TOOLS.lame, [...args, prep.copy, first]);
  const lame = levelOf(src, (await decodeToFloat(first)).chans);
  if (lame.db == null) throw new AssetError('LAME\'s gain can\'t be measured: the WAV or its first encode is silent');
  const scale = (10 ** (-lame.db / 20)).toFixed(6);
  const peakDb = 20 * Math.log10(lame.peak * Number(scale));
  if (peakDb > 0) throw new AssetError(`undoing LAME's gain of ${lame.db} dB (--scale ${scale}) would put the decoded peak at +${round(peakDb, 2)} dBFS, above full scale`);
  const args2 = [...args, '--scale', scale];
  await run(TOOLS.lame, [...args2, prep.copy, out]);
  const buf = await fsp.readFile(out);
  const checks = await checkDecoded(out, w, src, s, qa, result, 'MP3: ');
  if (checks.level.peak > 1) throw new AssetError(`the decoded peak is +${checks.level.peakDb} dBFS, above full scale (LAME's gain of ${lame.db} dB undone with --scale ${scale})`);
  return { file: out, bytes: buf.length, sha256: sha256(buf), settings: { bitrate: s.mp3_bitrate, lowpass_hz: s.mp3_lowpass_hz ?? null, encoder: `lame ${args2.join(' ')}`, lame_gain: { first_encode_db: lame.db, measured_by: lame.method, scale: Number(scale), what: 'LAME\'s own gain, measured on a first encode against the WAV and undone by encoding again with --scale' }, gapless: 'LAME tag: encoder delay and padding, which ffmpeg, Chrome and Firefox honor' }, checks };
}

async function encodeOgg(asset, prep, w, src, qa, result) {
  if (prep.oggError) throw new AssetError(prep.oggError);
  const raw = await fsp.readFile(prep.oggRaw);
  const serial = parseInt(sha256(Buffer.from(asset.id)).slice(0, 8), 16);
  const lay = oggRelayout(raw, serial);
  if (lay.samples !== w.frames) result.errors.push(`Ogg: the stream ends at sample ${lay.samples}, the WAV has ${w.frames}`);
  if (lay.info.channels !== w.channels || lay.info.rate !== w.sampleRate) result.errors.push(`Ogg: ${lay.info.channels} channels at ${lay.info.rate} Hz, the WAV ${w.channels} at ${w.sampleRate}`);
  const fellBack = oggBitrateError(lay.info, asset.settings.ogg_bitrate);
  if (fellBack) result.errors.push(`Ogg: ${fellBack}`);
  const out = path.join(prep.dir, `${asset.id}.ogg`);
  await fsp.writeFile(out, lay.buf);
  const checks = await checkDecoded(out, w, src, asset.settings, qa, result, 'Ogg: ');
  return { file: out, bytes: lay.buf.length, sha256: sha256(lay.buf), settings: { bitrate: asset.settings.ogg_bitrate, encoder: 'libvorbis (Blender 5.2\'s FFmpeg, through Audaspace), pages laid out again by this tool', pages: lay.pages }, checks: { ...checks, nominalBitrate: lay.info.nominal } };
}

// Apple's encoder (afconvert) has given two different encodes of the same input with the same arguments on the
// same macOS build (2026-11-01: the meadow wind bed's .m4a came out at 692,105 bytes in some runs and 692,099 in
// others, with different AAC frames; the rest of the .m4a is made from those frames the same way every time). So
// with --cache every encode is kept under a key made from the sha256 of the WAV afconvert reads, its arguments and
// the macOS build, and later runs read it back instead of encoding again. Without --cache, or when the build can't
// be read, afconvert runs every time and an .m4a can differ from run to run in its AAC frames (every copy is still
// checked the same way). An encode goes into the cache only where its key isn't there yet, and never replaces one
// (cacheInstall): where two sounds of one run have the same input, both miss the empty cache and Apple's encoder can
// give them two encodes, the one the cache keeps first is the one both use, as every later run does.
const AAC_CACHE_VERSION = 'a1';
export function aacCacheKey(inputSha256, args, osBuild) {
  return sha256(Buffer.from(JSON.stringify(['afconvert', AAC_CACHE_VERSION, inputSha256, args, osBuild]))).slice(0, 32);
}
// Puts buf in the cache as file unless file is there already: written whole under a temporary name, then linked to
// file, which fails when file exists, so a cached file is never replaced and never seen half-written. Returns the
// bytes the cache holds for file (buf, or those already there) and whether buf went in.
async function cacheInstall(file, buf) {
  await fsp.mkdir(path.dirname(file), { recursive: true });
  const tmp = path.join(path.dirname(file), `.${path.basename(file)}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`);
  await fsp.writeFile(tmp, buf);
  try {
    await fsp.link(tmp, file);
    return { buf, installed: true };
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
    return { buf: await fsp.readFile(file), installed: false };
  } finally { await fsp.rm(tmp, { force: true }); }
}
// ctx.aacEncode(args, input, out) stands in for afconvert in the self-test.
async function afconvertCached(input, args, out, ctx) {
  const key = ctx.cacheDir && ctx.osBuild ? aacCacheKey(sha256(await fsp.readFile(input)), args, ctx.osBuild) : null;
  const file = key && path.join(ctx.cacheDir, `aac-${key}.m4a`);
  if (file && fs.existsSync(file)) return { buf: await fsp.readFile(file), cache: { key, reused: true, macosBuild: ctx.osBuild } };
  await (ctx.aacEncode ? ctx.aacEncode(args, input, out) : run(TOOLS.afconvert, [...args, input, out]));
  const buf = await fsp.readFile(out);
  if (!file) return { buf, cache: null };
  const got = await cacheInstall(file, buf);
  // raced: another sound of this run with the same input put its encode in the cache first, and its bytes are used
  return { buf: got.buf, cache: got.installed ? { key, reused: false, macosBuild: ctx.osBuild } : { key, reused: true, raced: true, macosBuild: ctx.osBuild } };
}

async function encodeSound(asset, ctx) {
  const t0 = Date.now();
  if (!TOOLS.afconvert) throw new Error('afconvert (macOS) not found');
  const prep = ctx.soundPrep?.get(asset.id);
  if (!prep || prep.error) throw new AssetError(`source ${asset.source}: ${prep?.error || 'not read'}`);
  const work = prep.dir;
  const srcBytes = prep.bytes;
  const w = prep.wav;
  const s = asset.settings;
  const qa = asset.quality || QUALITY;
  const N = w.frames;
  const result = { id: asset.id, kind: 'sound', ok: false, errors: [], warnings: [], flags: [] };
  if (N < 2) throw new AssetError('WAV has no audio');
  // Loops are coded with their own context on both sides: a lead-in copied from the loop's end, and after the end
  // a tail copied from its start (loop_context samples each), so the encoder codes the seam as the middle of a
  // longer sound. The frames that code the tail are dropped afterwards.
  const tail = s.loop ? s.loop_context : 0;
  let priming = APPLE_AAC_PRIMING, attempt = 0, smpb, encoded, lead;
  const B = w.blockAlign;
  const wrapCopy = (from, count) => { const parts = []; let need = count, at = from; while (need > 0) { const take = Math.min(need, N - at); parts.push(w.data.subarray(at * B, (at + take) * B)); need -= take; at = 0; } return Buffer.concat(parts); };
  while (true) {
    // Lead-in so that priming + lead + frames is a whole number of AAC frames: the loop's end (or the sound's end)
    // then falls on a frame boundary, the encoder adds no end padding to a one-shot sound, and WebKit (which
    // ignores end trims) plays exactly the WAV's length.
    lead = (AAC_FRAME - ((priming + N) % AAC_FRAME)) % AAC_FRAME + (s.loop ? s.loop_context : 0);
    const leadData = s.loop ? wrapCopy(((N - (lead % N)) % N), lead) : Buffer.alloc(lead * B);
    const tailData = tail ? wrapCopy(0, tail) : Buffer.alloc(0);
    const padded = path.join(work, 'input.wav');
    await fsp.writeFile(padded, writeWav(w, Buffer.concat([leadData, w.data.subarray(0, N * B), tailData])));
    const raw = path.join(work, 'raw.m4a');
    const strategy = { cbr: '0', abr: '1', cvbr: '2', vbr: '3' }[s.mode];
    const args = ['-f', 'm4af', '-d', `aac@${w.sampleRate}`, '-s', strategy, '-q', '127'];
    if (s.mode === 'vbr') args.push('-u', 'vbrq', String(s.vbr_quality)); else args.push('-b', String(s.bitrate));
    const enc = await afconvertCached(padded, args, raw, ctx);
    encoded = enc.buf;
    if (enc.cache) (result.aacCache ||= []).push(enc.cache);
    smpb = mp4ReadSmpb(mp4Parse(encoded, 0, encoded.length));
    if (!smpb) throw new AssetError('afconvert wrote no iTunSMPB (priming) tag');
    if (smpb.frames !== N + lead + tail) throw new AssetError(`afconvert: ${smpb.frames} frames in, expected ${N + lead + tail}`);
    if ((smpb.priming + lead + N) % AAC_FRAME === 0 && (tail || smpb.padding === 0)) break;
    if (++attempt >= 2) break;
    priming = smpb.priming;
  }
  result.afconvertArgs = `afconvert -f m4af -d aac@${w.sampleRate} -s ${{ cbr: 0, abr: 1, cvbr: 2, vbr: 3 }[s.mode]} -q 127 ${s.mode === 'vbr' ? `-u vbrq ${s.vbr_quality}` : `-b ${s.bitrate}`}`;
  const keepFrames = (smpb.priming + lead + N) / AAC_FRAME;
  if (!Number.isInteger(keepFrames)) throw new AssetError(`afconvert's priming ${smpb.priming} keeps the sound's end off an AAC frame boundary`);
  if (!tail && smpb.padding !== 0) result.warnings.push(`end padding ${smpb.padding} samples remains: WebKit will play them`);
  if (tail) encoded = mp4KeepSamples(encoded, keepFrames);
  const g = mp4Gapless(encoded, { skip: smpb.priming + lead, frames: N });
  const outFile = path.join(work, `${asset.id}.m4a`);
  await fsp.writeFile(outFile, g.buf);
  // verify: ffmpeg decodes exactly the WAV's samples, aligned, and close to it (decodedChecks)
  const src = wavToFloat(w);
  const m4a = decodedChecks(await decodeToFloat(outFile), w, src, s, qa);
  result.errors.push(...m4a.errors); result.flags.push(...m4a.flags);
  const out = g.buf;
  // the plain MP3 and Ogg Vorbis copies (kit BOC-53), from the same copy of the source, checked the same way
  const forms = {};
  for (const [key, fn, on] of [['mp3', encodeMp3, s.mp3_bitrate], ['ogg', encodeOgg, s.ogg_bitrate]]) {
    if (!on) continue;
    try { forms[key] = await fn(asset, prep, w, src, qa, result); } catch (e) { result.errors.push(`${key === 'mp3' ? 'MP3' : 'Ogg'}: ${e instanceof AssetError ? e.message : e.message.split('\n').slice(0, 3).join(' ')}`); }
  }
  Object.assign(result, {
    source: { path: asset.source, bytes: srcBytes.length, sha256: sha256(srcBytes) },
    web: { bytes: out.length, sha256: sha256(out) },
    plain: { bytes: srcBytes.length, sha256: sha256(srcBytes) },
    mp3: forms.mp3 ? { bytes: forms.mp3.bytes, sha256: forms.mp3.sha256, settings: forms.mp3.settings } : undefined,
    ogg: forms.ogg ? { bytes: forms.ogg.bytes, sha256: forms.ogg.sha256, settings: forms.ogg.settings } : undefined,
    frames: N, sampleRate: w.sampleRate, channels: w.channels, durationS: round(N / w.sampleRate, 6),
    loop: !!s.loop, gapless: { priming: smpb.priming, leadIn: lead, tail, editListSkip: smpb.priming + lead, endPadding: tail ? 0 : smpb.padding, aacFrames: keepFrames },
    checks: { ...m4a.checks, mp3: forms.mp3?.checks, ogg: forms.ogg?.checks },
    settings: { ...s, encoder: 'afconvert (Apple AAC-LC)' },
    quality: qa,
    files: { web: outFile, plain: prep.copy, mp3: forms.mp3?.file, ogg: forms.ogg?.file }, work,
  });
  result.ok = result.errors.length === 0;
  result.seconds = round((Date.now() - t0) / 1000, 1);
  return result;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Browser decode check (Playwright): Chrome, Firefox, WebKit                                             */
/* ----------------------------------------------------------------------------------------------------- */

// Every .m4a and its WAV are decoded by each browser's own decodeAudioData. Length, lag, waveform SNR and each
// channel's level against the WAV's (silent: all zeros or 20 dB under it, silentCopyErrors' rule) are
// checked in a context at the WAV's own sample rate (decodeAudioData resamples to the context's rate, so a
// 44.1 kHz file would otherwise come back longer). A loop's seam is also checked at 44.1 and 48 kHz, the two
// rates a game's audio context runs at on most devices: there the browser resamples both files, so the .m4a's
// seam is judged against the WAV's seam after the same resampling.
async function browserCheck(sounds, standIn = null) {
  let pw = standIn; // standIn: a stand-in for Playwright in the self-test
  if (!pw) try { pw = requireRepo('playwright'); } catch { throw new Error('--browser-check needs the playwright package (it comes with @playwright/test)'); }
  const http = await import('node:http');
  const files = new Map();
  const FORMS = ['m4a', 'mp3', 'ogg'];
  const fileOf = (s, f) => (f === 'm4a' ? s.files.web : s.files[f]);
  sounds.forEach((s, i) => { files.set(`/${i}.wav`, s.files.plain); for (const f of FORMS) if (fileOf(s, f)) files.set(`/${i}.${f}`, fileOf(s, f)); });
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x').pathname;
    if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<!doctype html><title>audio check</title>'); return; }
    const f = files.get(u);
    if (!f) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': { wav: 'audio/wav', m4a: 'audio/mp4', mp3: 'audio/mpeg', ogg: 'audio/ogg' }[u.split('.').pop()] });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const results = {};
  // The three engines, each of which must give a completed result (browserEngineErrors): Chromium (Google Chrome,
  // or Playwright's Chromium where Chrome isn't installed), Firefox and WebKit.
  const engines = [['Chromium', [['chrome', pw.chromium, { channel: 'chrome' }], ['chromium', pw.chromium, {}]]], ['Firefox', [['firefox', pw.firefox, {}]]], ['WebKit', [['webkit', pw.webkit, {}]]]];
  const ran = {};
  for (const [engine, tries] of engines) for (const [label, type, opts] of tries) {
    let browser;
    try {
      browser = await type.launch({ headless: true, ...opts });
      const page = await browser.newPage();
      await page.goto(base + '/');
      // the page runs the same lag and seam functions as this tool
      await page.addScriptTag({ content: `${round.toString()}\n${alignmentLag.toString()}\n${seamMetrics.toString()}` });
      const r = await page.evaluate(async ({ base, list }) => {
        const out = [];
        const chans = (b) => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c));
        for (const { i, sr, loop, forms } of list) {
          const one = { i, forms: {} };
          const decAt = async (rate, f) => {
            const ctx = new OfflineAudioContext(1, 1, rate);
            return ctx.decodeAudioData(await (await fetch(`${base}/${i}.${f}`)).arrayBuffer());
          };
          let w = null;
          try { w = await decAt(sr, 'wav'); one.wavLength = w.length; } catch (e) { one.error = `the WAV: ${String(e)}`; out.push(one); continue; }
          const W = chans(w);
          for (const f of forms) {
            try {
              const m = await decAt(sr, f), M = chans(m);
              const lag = alignmentLag(W[0], M[0]);
              let sig = 0, err = 0; const nn = Math.min(W[0].length, M[0].length);
              for (let c = 0; c < Math.min(W.length, M.length); c++) for (let k = 0; k < nn; k++) { const d = M[c][k] - W[c][k]; sig += W[c][k] * W[c][k]; err += d * d; }
              const seams = {};
              if (loop) {
                seams[sr] = { wav: seamMetrics(W, sr), m4a: seamMetrics(M, sr) };
                for (const rate of [44100, 48000]) {
                  if (rate === sr) continue;
                  const w2 = await decAt(rate, 'wav'), m2 = await decAt(rate, f);
                  seams[rate] = { wav: seamMetrics(chans(w2), rate), m4a: seamMetrics(chans(m2), rate), wavLength: w2.length, m4aLength: m2.length };
                }
              }
              const ms = (X) => X.map((x) => { let e = 0; for (let k = 0; k < x.length; k++) e += x[k] * x[k]; return e / Math.max(1, x.length); });
              one.forms[f] = { length: m.length, channels: m.numberOfChannels, lag, snrDb: 10 * Math.log10(sig / Math.max(err, 1e-30)), seams, sampleRate: m.sampleRate, msWav: ms(W), msCopy: ms(M) };
            } catch (e) { one.forms[f] = { error: String(e) }; }
          }
          out.push(one);
        }
        return out;
      }, { base, list: sounds.map((s, i) => ({ i, sr: s.sampleRate, loop: s.loop, forms: FORMS.filter((f) => fileOf(s, f)) })) });
      results[label] = { engine, version: browser.version(), results: r };
      ran[engine] = label;
    } catch (e) {
      results[label] = { engine, error: String(e).split('\n')[0] };
    } finally { if (browser) await browser.close(); }
    // Chromium is tried only where Chrome isn't installed (Playwright: "Chromium distribution 'chrome' is not found")
    if (ran[engine] || !(label === 'chrome' && /distribution 'chrome' is not found/i.test(results[label].error))) break;
  }
  server.close();
  // attach to each sound. The .m4a is the web copy: every browser must decode it exactly (an error otherwise). The
  // MP3 and Ogg copies are plain copies for engines that import sounds with their own tools; ffmpeg's decode of
  // them is judged like the .m4a's, and what each browser's decodeAudioData does with them is measured the same
  // way and written into the manifest as notes (browser_notes), not judged: on 2026-11-01 Chrome 156 and Firefox
  // 157 decoded both exactly, while WebKit 27.2 decoded every Ogg Vorbis file 128 samples early (Blender's own
  // layout too) and left the last 196-529 samples of an MP3 silent, which the export can't change.
  for (const [label, r] of Object.entries(results)) {
    for (const x of r.results || []) {
      const s = sounds[x.i];
      const qs = (s.quality || QUALITY).seam;
      s.checks.browsers = s.checks.browsers || {};
      if (x.error) { s.checks.browsers[label] = { error: x.error }; s.errors.push(`${label}: decode failed: ${x.error}`); s.ok = false; continue; }
      const b = { version: r.version, wavLength: x.wavLength };
      if (x.wavLength !== s.frames) s.errors.push(`${label}: decodes the WAV itself to ${x.wavLength} samples, expected ${s.frames}`);
      for (const [f, y] of Object.entries(x.forms)) {
        const name = f === 'm4a' ? '.m4a' : f === 'mp3' ? 'MP3' : 'Ogg';
        const notes = ((s.formNotes = s.formNotes || {})[f] = s.formNotes[f] || []);
        const sink = f === 'm4a' ? s.errors : { push: (...m) => notes.push(...m.map((x) => `${x} (${label} ${r.version})`)) };
        if (y.error) {
          b[f] = { error: y.error };
          if (f === 'm4a') s.errors.push(`${label}: decode failed: ${y.error}`);
          else notes.push(`${label} ${r.version}: can't decode the ${name} copy (${y.error.split('\n')[0]})`);
          continue;
        }
        b[f] = { sampleRate: y.sampleRate, length: y.length, lengthDiff: y.length - s.frames, channels: y.channels, lag: y.lag, snrDb: round(y.snrDb, 2), seams: y.seams, levelDb: (y.msWav || []).map((mw, c) => (mw > 0 && y.msCopy?.[c] > 0 ? round(10 * Math.log10(y.msCopy[c] / mw), 3) : null)) };
        if (y.length !== s.frames) sink.push(`${label}: the ${name} copy decodes to ${y.length} samples at ${y.sampleRate} Hz, WAV has ${s.frames}`);
        if (y.channels !== s.channels) sink.push(`${label}: the ${name} copy decodes to ${y.channels} channels, WAV has ${s.channels}`);
        if (y.lag !== 0) sink.push(`${label}: the ${name} copy's decoded audio is shifted by ${y.lag} samples`);
        // silent where the WAV has sound (silentCopyErrors' rule, on this browser's own decode of both)
        (y.msWav || []).forEach((mw, c) => {
          if (!(mw > 0)) return;
          const mc = y.msCopy?.[c], ch = s.channels > 1 ? ` (channel ${c + 1})` : '';
          if (!(mc > 0)) sink.push(`${label}: the ${name} copy decodes to silence${ch} where the WAV has sound`);
          else if (10 * Math.log10(mc / mw) < -SILENT_COPY_DB) sink.push(`${label}: the ${name} copy decodes ${round(10 * Math.log10(mc / mw), 1)} dB under the WAV${ch} (rms), more than ${SILENT_COPY_DB} dB: silent`);
        });
        // the browser's decoder may differ from ffmpeg's, but not by much: a trim or gain mistake costs far more
        const ff = f === 'm4a' ? s.checks.quality.snrDb : s.checks[f]?.quality.snrDb;
        if (ff != null && y.snrDb < ff - 3) sink.push(`${label}: the ${name} copy's waveform SNR ${round(y.snrDb, 1)} dB, ffmpeg's decode ${ff} dB`);
        if (s.loop) {
          for (const [rate, sm] of Object.entries(y.seams || {})) {
            if (sm.m4aLength != null && sm.wavLength != null && sm.m4aLength !== sm.wavLength) sink.push(`${label} at ${rate} Hz: the ${name} copy decodes to ${sm.m4aLength} samples, the WAV to ${sm.wavLength}`);
            const [errs] = judgeSeam({ source: sm.wav, decoded: sm.m4a }, null, qs, `${label} at ${rate} Hz, ${name}: `);
            sink.push(...errs);
          }
        }
      }
      // the .m4a's fields stay where earlier manifests had them
      Object.assign(b, b.m4a && !b.m4a.error ? { sampleRate: b.m4a.sampleRate, length: b.m4a.length, lengthDiff: b.m4a.lengthDiff, channels: b.m4a.channels, lag: b.m4a.lag, snrDb: b.m4a.snrDb, seams: b.m4a.seams } : {});
      s.checks.browsers[label] = b;
      s.ok = s.errors.length === 0;
    }
  }
  for (const s of sounds) {
    for (const e of browserEngineErrors(results, sounds.indexOf(s))) s.errors.push(e);
    if (ran.Chromium === 'chromium') s.warnings.push(`Chrome is not installed, so Playwright's Chromium ${results.chromium.version} decoded the copies for Chromium`);
    s.ok = s.errors.length === 0;
  }
  return results;
}

// --browser-check asks for three engines, and each must give a completed result for every sound: Chromium (Chrome,
// or Chromium where Chrome isn't installed), Firefox and WebKit. An engine that didn't launch, or whose page stopped
// before it had decoded every sound, fails the sound check (exit 1), whatever the others found.
export function browserEngineErrors(results, index) {
  const out = [];
  for (const engine of ['Chromium', 'Firefox', 'WebKit']) {
    const tried = Object.entries(results).filter(([, r]) => r.engine === engine);
    const done = tried.find(([, r]) => !r.error && Array.isArray(r.results) && r.results.some((x) => x.i === index));
    if (done) continue;
    const why = tried.length ? tried.map(([label, r]) => `${label}: ${r.error || 'no result for this sound'}`).join('; ') : 'not run';
    out.push(`browser check: ${engine} gave no completed result (${why}); --browser-check needs Chrome or Chromium, Firefox and WebKit to decode every copy`);
  }
  return out;
}

/* ----------------------------------------------------------------------------------------------------- */
/* Main                                                                                                    */
/* ----------------------------------------------------------------------------------------------------- */

function packageVersion(name) {
  for (let dir = TOOL_DIR; ; dir = path.dirname(dir)) {
    const f = path.join(dir, 'node_modules', name, 'package.json');
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')).version;
    if (path.dirname(dir) === dir) return null;
  }
}

async function toolVersions() {
  const v = { node: process.version, gltfTransform: packageVersion('@gltf-transform/core'), meshoptimizer: packageVersion('meshoptimizer'), sharp: packageVersion('sharp') };
  try { v.ktx = (await run(TOOLS.ktx, ['--version'], { env: ktxEnv() })).stdout.trim().split(/\s+/).pop(); } catch { v.ktx = null; }
  try { v.ffmpeg = (await run(TOOLS.ffmpeg, ['-version'])).stdout.split('\n')[0].split(' ')[2]; } catch { v.ffmpeg = null; }
  try { v.macos = (await run('/usr/bin/sw_vers', ['-productVersion'])).stdout.trim(); } catch { v.macos = null; }
  try { v.blender = TOOLS.blender ? (await run(TOOLS.blender, ['-b', '--factory-startup', '--version'])).stdout.split('\n').find((l) => l.startsWith('Blender'))?.trim() ?? null : null; } catch { v.blender = null; }
  return v;
}

function parseArgs(argv) {
  const cli = { jobs: 2, renders: true, crops: true, renderSize: 1024, brotliQuality: 11, tolerance: 0 };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const val = () => { if (i + 1 >= argv.length) throw new UsageError(`${a} needs a value`); return argv[++i]; };
    if (a === '--only') cli.only = val().split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--out') cli.out = val();
    else if (a === '--evidence') cli.evidence = val();
    else if (a === '--jobs') { cli.jobs = parseInt(val(), 10); if (!(cli.jobs >= 1 && cli.jobs <= 64)) throw new UsageError('--jobs: 1 to 64'); }
    else if (a === '--cache') cli.cache = path.resolve(expandHome(val()));
    else if (a === '--no-renders') cli.renders = false;
    else if (a === '--no-crops') cli.crops = false;
    else if (a === '--render-size') { cli.renderSize = parseInt(val(), 10); if (!(cli.renderSize >= 128 && cli.renderSize <= 4096)) throw new UsageError('--render-size: 128 to 4096 pixels'); }
    else if (a === '--keep-textures') cli.keepTextures = true;
    else if (a === '--keep-temp') cli.keepTemp = true;
    else if (a === '--browser-check') cli.browserCheck = true;
    else if (a === '--allow-quality-flags') cli.allowQualityFlags = true;
    else if (a === '--strict-quality') cli.strictQuality = true; // the default now; kept so older commands still run
    else if (a === '--brotli-quality') { cli.brotliQuality = parseInt(val(), 10); if (!(cli.brotliQuality >= 0 && cli.brotliQuality <= 11)) throw new UsageError('--brotli-quality: 0 to 11'); }
    else if (a === '--compare') { cli.compare = [val(), val()]; }
    else if (a === '--structure-only') cli.structureOnly = true;
    else if (a === '--tolerance') { cli.tolerance = Number(val()); if (!(cli.tolerance >= 0)) throw new UsageError('--tolerance: a number, 0 or more'); }
    else if (a === '--selftest') cli.selftest = true;
    else if (a === '-h' || a === '--help') cli.help = true;
    else if (a.startsWith('--')) throw new UsageError(`unknown option ${a}`);
    else rest.push(a);
  }
  cli.config = rest[0];
  if (rest.length > 1) throw new UsageError(`one config file, got ${rest.length}`);
  return cli;
}

// Every value of two documents, element by element in their own order, after turning quantized attributes back
// into floats: every vertex attribute set, indices, morph targets, inverse bind matrices, animation keys (per
// sampler and per channel), and each texture's image bytes (by sha256). Copies whose vertices were reordered (a
// web copy against its plain copy) differ here by design: the export checks those vertex by vertex.
async function compareValues(da, db, tolerance) {
  const diffs = [];
  for (const d of [da, db]) if (d.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_mesh_quantization')) await d.transform(dequantize());
  const close = (x, y, where) => {
    if (!x && !y) return;
    if (!x || !y || x.n !== y.n || x.k !== y.k) { diffs.push(`${where}: ${x ? `${x.n} x ${x.k}` : 'none'} -> ${y ? `${y.n} x ${y.k}` : 'none'}`); return; }
    let worst = 0, at = -1;
    for (let i = 0; i < x.a.length; i++) { const e = Math.abs(x.a[i] - y.a[i]); if (e > worst || (Number.isNaN(e) && !(Number.isNaN(x.a[i]) && Number.isNaN(y.a[i])))) { worst = Number.isNaN(e) ? Infinity : e; at = i; } }
    if (worst > tolerance) diffs.push(`${where}: values differ by up to ${worst} (element ${Math.floor(at / x.k)}, tolerance ${tolerance})`);
  };
  const ma = da.getRoot().listMeshes(), mb = db.getRoot().listMeshes();
  ma.forEach((m, i) => m.listPrimitives().forEach((p, j) => {
    const q = mb[i]?.listPrimitives()[j]; if (!q) return;
    const where = `mesh ${i}:"${m.getName()}" prim ${j}`;
    for (const s of new Set([...p.listSemantics(), ...q.listSemantics()])) close(readAll(p.getAttribute(s)), readAll(q.getAttribute(s)), `${where} ${s}`);
    close(readAll(p.getIndices()), readAll(q.getIndices()), `${where} indices`);
    p.listTargets().forEach((t, k) => { const u = q.listTargets()[k]; for (const s of new Set([...t.listSemantics(), ...(u?.listSemantics() || [])])) close(readAll(t.getAttribute(s)), readAll(u?.getAttribute(s)), `${where} target ${k} ${s}`); });
  }));
  da.getRoot().listSkins().forEach((s, i) => close(readAll(s.getInverseBindMatrices()), readAll(db.getRoot().listSkins()[i]?.getInverseBindMatrices()), `skin ${i} inverse bind matrices`));
  da.getRoot().listAnimations().forEach((a, i) => a.listSamplers().forEach((s, j) => {
    const t = db.getRoot().listAnimations()[i]?.listSamplers()[j];
    close(readAll(s.getInput()), readAll(t?.getInput()), `animation ${i}:"${a.getName()}" sampler ${j} input`);
    close(readAll(s.getOutput()), readAll(t?.getOutput()), `animation ${i}:"${a.getName()}" sampler ${j} output`);
  }));
  da.getRoot().listAnimations().forEach((a, i) => a.listChannels().forEach((c, j) => {
    const t = db.getRoot().listAnimations()[i]?.listChannels()[j]?.getSampler();
    close(readAll(c.getSampler()?.getInput()), readAll(t?.getInput()), `animation ${i}:"${a.getName()}" channel ${j} input`);
    close(readAll(c.getSampler()?.getOutput()), readAll(t?.getOutput()), `animation ${i}:"${a.getName()}" channel ${j} output`);
  }));
  const ta = da.getRoot().listTextures(), tb = db.getRoot().listTextures();
  ta.forEach((t, i) => { const u = tb[i]; if (u && (t.getMimeType() !== u.getMimeType() || sha256(t.getImage() || Buffer.alloc(0)) !== sha256(u.getImage() || Buffer.alloc(0)))) diffs.push(`texture ${i}:"${t.getName()}": image differs (${t.getMimeType()} ${t.getImage()?.byteLength ?? 0} B -> ${u.getMimeType()} ${u.getImage()?.byteLength ?? 0} B)`); });
  return diffs;
}

async function compareFiles(a, b, { structureOnly = false, tolerance = 0 } = {}) {
  const io = await getIO();
  const da = await io.read(path.resolve(a)), db = await io.read(path.resolve(b));
  silenceLogger(da); silenceLogger(db);
  const sa = snapshot(da), sb = snapshot(db);
  const diffs = compareSnapshots(stripCompression(sa), stripCompression(sb));
  // the files' own JSON too (texture and sampler names and extras, which gltf-transform doesn't read)
  const ja = gltfJson(await fsp.readFile(path.resolve(a))), jb = gltfJson(await fsp.readFile(path.resolve(b)));
  const rawDiffs = compareRaw(rawStructure(ja), rawStructure(jb)).map((d) => `raw JSON: ${d}`);
  const valueDiffs = structureOnly ? [] : await compareValues(da, db, tolerance);
  const all = [...diffs, ...rawDiffs, ...valueDiffs];
  const reordered = !structureOnly && [ja, jb].filter((j) => (j.extensionsUsed || []).includes('EXT_meshopt_compression')).length === 1;
  console.log(JSON.stringify({ a, b, same: all.length === 0, compared: structureOnly ? 'structure' : `structure and values (tolerance ${tolerance})`, note: reordered ? 'one file is a meshopt web copy: its vertices are reordered and quantized, so element-by-element values differ from the other file by design (the export checks a web copy vertex by vertex); compare its structure with --structure-only' : undefined, differences: all.length, summaryA: structureSummary(sa, da), summaryB: structureSummary(sb, db), diffs: all.slice(0, 400) }, null, 1));
  return all.length ? 1 : 0;
}

const brotli = promisify(zlib.brotliCompress);
async function brotliSize(buf, quality) {
  const out = await brotli(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: quality, [zlib.constants.BROTLI_PARAM_LGWIN]: 24, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } });
  return out.length;
}

// The tool's own tests: small documents and signals built in memory, no files needed. Returns the failures.
async function selftest() {
  const fails = [], ok = (cond, what) => { if (!cond) fails.push(what); };
  const throwsUsage = (fn, what) => { try { fn(); fails.push(`${what}: no error`); } catch (e) { if (!(e instanceof UsageError)) fails.push(`${what}: ${e.message}`); } };
  // triangles: rotation-invariant, winding kept (STR-01, BP-1)
  ok(canonicalPolygon(['A', 'A', 'B']) === canonicalPolygon(['A', 'B', 'A']) && canonicalPolygon(['B', 'A', 'A']) === canonicalPolygon(['A', 'A', 'B']), 'tied keys: rotations must match');
  ok(canonicalPolygon(['A', 'B', 'C']) !== canonicalPolygon(['A', 'C', 'B']), 'reversed winding must differ');
  const doc = (positions, indices, extra = {}) => {
    const d = new Document(); const b = d.createBuffer();
    const prim = d.createPrimitive().setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array(positions)).setBuffer(b)).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array(indices)).setBuffer(b));
    for (const [s, [type, arr]] of Object.entries(extra)) prim.setAttribute(s, d.createAccessor().setType(type).setArray(arr).setBuffer(b));
    d.createMesh('m').addPrimitive(prim); return d;
  };
  // a sliver: corners 0 and 1 fall in the same grid cell, so their keys tie
  const P = [0, 0, 0, 1e-7, 0, 0, 0, 1, 0];
  const g16 = { texcoord_bits: 0 };
  const steps = new Map([['0/0', 2 ** -10]]);
  ok(checkWebValues(doc(P, [0, 1, 2]), doc(P, [1, 2, 0]), steps, g16).diffs.length === 0, 'a sliver triangle rotated A,A,B -> A,B,A must pass');
  // eight influences over two sets, sorted across sets by quantize (STR-07)
  const P2 = [0, 0, 0, 1, 0, 0, 0, 1, 0];
  ok(checkWebValues(doc(P2, [0, 1, 2]), doc(P2, [0, 2, 1]), steps, g16).diffs.some((d) => d.includes('triangles differ')), 'a normal triangle reversed A,B,C -> A,C,B must fail');
  ok(checkWebValues(doc(P2, [0, 1, 2]), doc(P2, [2, 0, 1]), steps, g16).diffs.length === 0, 'a normal triangle rotated must pass');
  const J0 = new Uint16Array([0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3]), J1 = new Uint16Array([4, 5, 6, 7, 4, 5, 6, 7, 4, 5, 6, 7]);
  const W0 = new Float32Array([0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05]), W1 = new Float32Array([0.4, 0.2, 0.1, 0.1, 0.4, 0.2, 0.1, 0.1, 0.4, 0.2, 0.1, 0.1]);
  const skinned = (j0, w0, j1, w1) => doc(P2, [0, 1, 2], { JOINTS_0: ['VEC4', j0], WEIGHTS_0: ['VEC4', w0], JOINTS_1: ['VEC4', j1], WEIGHTS_1: ['VEC4', w1] });
  const steps0 = new Map([['0/0', 0]]);
  ok(checkWebValues(skinned(J0, W0, J1, W1), skinned(J1, W1, J0, W0), steps0, { texcoord_bits: 0 }).stats.maxWeightError === 0, '8 influences swapped between sets must compare equal');
  const W1b = W1.slice(); W1b[0] = 0.3;
  ok(checkWebValues(skinned(J0, W0, J1, W1), skinned(J0, W0, J1, W1b), steps0, { texcoord_bits: 0 }).diffs.some((d) => d.includes('skin weights')), 'a changed weight in set 1 must fail');
  // plain values: a moved vertex, a changed TEXCOORD_1, a changed morph delta, an inverse bind matrix
  const base = () => { const d = doc(P2, [0, 1, 2], { TEXCOORD_1: ['VEC2', new Float32Array([0, 0, 1, 0, 0, 1])] }); return d; };
  const moved = base(); moved.getRoot().listAccessors()[0].setElement(1, [1.05, 0, 0]);
  ok(checkPlainValues(base(), moved).length > 0, 'a moved vertex must fail the plain check');
  const uv1 = base(); uv1.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute('TEXCOORD_1').setElement(0, [0.5, 0.5]);
  ok(checkPlainValues(base(), uv1).some((d) => d.includes('TEXCOORD_1')), 'a changed TEXCOORD_1 must fail the plain check');
  // snapshots: camera, light cone, emissive strength, extras, empty names (STR-09, STR-11)
  const scene = (f) => {
    const d = new Document(); const s = d.createScene('s');
    const cam = d.createCamera('c').setType('perspective').setYFov(0.8).setZNear(0.1).setZFar(100);
    const n1 = d.createNode('cam').setCamera(cam), n2 = d.createNode('').setExtras({ k: 1 });
    const L = d.createExtension(ALL_EXTENSIONS.find((E) => E.EXTENSION_NAME === 'KHR_lights_punctual'));
    const light = L.createLight('l').setType('spot').setInnerConeAngle(0.2).setOuterConeAngle(0.6);
    n2.setExtension('KHR_lights_punctual', light);
    const ES = d.createExtension(ALL_EXTENSIONS.find((E) => E.EXTENSION_NAME === 'KHR_materials_emissive_strength'));
    const mat = d.createMaterial('m'); mat.setExtension('KHR_materials_emissive_strength', ES.createEmissiveStrength().setEmissiveStrength(2));
    s.addChild(n1).addChild(n2);
    f?.({ cam, n2, light, mat });
    return snapshot(d);
  };
  const s0 = scene();
  ok(compareSnapshots(s0, scene()).length === 0, 'identical scenes must compare equal');
  ok(compareSnapshots(s0, scene(({ cam }) => cam.setYFov(0.9))).length > 0, 'a camera yfov change must be found');
  ok(compareSnapshots(s0, scene(({ light }) => light.setOuterConeAngle(0.7))).length > 0, 'a spot cone change must be found');
  ok(compareSnapshots(s0, scene(({ mat }) => mat.getExtension('KHR_materials_emissive_strength').setEmissiveStrength(3))).length > 0, 'an emissive strength change must be found');
  ok(compareSnapshots(s0, scene(({ n2 }) => n2.setExtras({ k: 2 }))).length > 0, 'an extras change must be found');
  // settings: drop false over a preset's drop, if_flat over drop, bad numbers (STR-02, STR-06, STR-13)
  const m1 = mergeTextureSettings(DEFAULT_TEXTURE, { normal: { max_size: 2048, codec: 'uastc', level: 3 } }, { normal: { drop: true } }, { normal: normTextureSetting({ drop: false }, 't') });
  ok(m1.normal.drop === undefined && m1.normal.max_size === 2048 && m1.normal.level === 3, 'drop: false must bring back the settings before the drop');
  const m2 = mergeTextureSettings(DEFAULT_TEXTURE, { normal: { drop: true } }, { normal: normTextureSetting({ drop: 'if_flat' }, 't') });
  ok(m2.normal.drop === 'if_flat' && m2.normal.codec === 'uastc' && m2.normal.max_size === DEFAULT_TEXTURE.normal.max_size, 'if_flat over drop must carry complete settings');
  throwsUsage(() => normTextureSetting({ effort: 4.5 }, 't'), 'effort 4.5');
  throwsUsage(() => normTextureSetting({ rdo: true }, 't'), 'rdo true');
  throwsUsage(() => normTextureSetting({ codec: 'uastc', quality: 200 }, 't'), 'quality on a UASTC slot');
  // GPU bytes: 1024x1024 with mips, ETC1S without alpha -> 4 bits per texel
  const gb = gpuBytes(1024, 1024, { codec: 'etc1s', alpha: false });
  ok(gb.compressed === 699064 && gb.rgba8 === 5592404, `gpuBytes 1024 ETC1S: ${gb.compressed} / ${gb.rgba8}`);
  // color blotch checks: flagged for a standalone texture, left to the renders for a model whose renders are judged
  const blotchy = { psnr: { average: 31 }, ssim: { y: 0.97 }, smooth: { texels: 5000, chroma: 3.2, blockRmsP999: 4 } };
  ok(judgeTexture('color', ['baseColorTexture'], blotchy).length === 1 && judgeTexture('color', ['baseColorTexture'], blotchy, QUALITY, { rendersJudge: true }).length === 0, 'judgeTexture: blotch flag only where no render judges');
  ok(judgedViews('full', ['full', 'close', 'detail-Head']).join() === 'full' && judgedViews('none', ['full']).length === 0 && judgedViews('close', ['full', 'close']).length === 2, 'judgedViews');
  // the game's magnification: 1800 px tall at 45 degrees, 3 m away -> 724 px per metre
  ok(Math.abs(screenPxPerM({ capture_height_px: 1800, fov_deg: 45 }, 3) - 724.3) < 0.1, `screenPxPerM: ${screenPxPerM({ capture_height_px: 1800, fov_deg: 45 }, 3)}`);
  // max_size auto: the smallest halving that still reaches the target, never below 64 px, the source when short
  ok(autoSize(8192, 2000, 700) === 4096 && autoSize(8192, 2000, 400) === 2048 && autoSize(8192, 2000, 2500) === 8192 && autoSize(4096, 1e6, 1) === 64 && autoSize(4096, 0, 100) === 4096, 'autoSize');
  // coverage: a 2 m x 1 m quad in a node scaled 2x (so 4 m x 2 m) whose UVs cover half the image, used as
  // base color; at 1024 x 1024 that is sqrt(0.5 x 1024^2 / 8) = 256 texels per metre; at scale 0.5 (a stand-in
  // drawn twice too big) 512
  {
    const d = new Document(); const b = d.createBuffer();
    const prim = d.createPrimitive()
      .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 2, 0, 0, 2, 1, 0, 0, 1, 0])).setBuffer(b))
      .setAttribute('TEXCOORD_0', d.createAccessor().setType('VEC2').setArray(new Float32Array([0, 0, 1, 0, 1, 0.5, 0, 0.5])).setBuffer(b))
      .setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint32Array([0, 1, 2, 0, 2, 3])).setBuffer(b));
    const tex = d.createTexture('bc').setMimeType('image/png').setImage(new Uint8Array(8));
    prim.setMaterial(d.createMaterial('m').setBaseColorTexture(tex));
    const node = d.createNode('n').setMesh(d.createMesh('q').addPrimitive(prim)).setScale([2, 2, 2]);
    const coll = d.createNode('n.collision').setMesh(d.createMesh('c').addPrimitive(d.createPrimitive().setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 50, 0, 0, 0, 50, 0])).setBuffer(b))));
    d.createScene('s').addChild(node).addChild(coll);
    const ext = modelExtent(d), cov = textureCoverage(d).get(tex), cov2 = textureCoverage(d, 0.5).get(tex);
    ok(ext.maxDim === 4 && ext.size[1] === 2, `modelExtent: ${ext.size} (the collision node must not count)`);
    ok(Math.abs(texelsPerM(cov, 1024, 1024) - 256) < 1e-6 && Math.abs(texelsPerM(cov2, 1024, 1024) - 512) < 1e-6, `textureCoverage: ${texelsPerM(cov, 1024, 1024)} / ${texelsPerM(cov2, 1024, 1024)}`);
  }
  // auto settings: texel ratio by slot, refused where it can't work
  ok(mergeTextureSettings(DEFAULT_TEXTURE, { normal: { max_size: 'auto' } }).normal.texel_ratio === DEFAULT_TEXEL_RATIO.normal, 'max_size auto must bring its slot\'s texel ratio');
  // alpha bleeding: transparent texels take the nearest visible color, visible ones and every alpha stay
  { const px = Uint8Array.from([0, 0, 0, 0, 200, 100, 50, 255, 0, 0, 0, 0, 0, 0, 0, 0, 10, 20, 30, 128, 0, 0, 0, 0]);
    const nb = bleedAlpha(px, 3, 2);
    ok(nb === 4 && px[0] === 200 && px[9] === 100 && px[12] === 10 && px[22] === 30 && px[3] === 0 && px[23] === 0 && px[4] === 200 && px[16] === 10, 'bleedAlpha'); }
  // mip guards, with numbers measured on 2026-10-31 and 2026-11-03 (QUALITY_WHY.mip): UASTC passes at every level;
  // ETC1S, ETC1S normal maps and deliberately broken chains are flagged
  const lvl = (level, codec, chain) => ({ level, size: [Math.max(1, 1024 >> level), Math.max(1, 1024 >> level)], codec, chain });
  ok(judgeMips('color', [lvl(1, { psnr: 38.4, ssimY: 0.9946 }, { psnr: 38.5, ssimY: 0.9972 }), lvl(3, { psnr: 32.3, ssimY: 0.9931 }, { psnr: 34.1, ssimY: 0.9940 })]).length === 0
    && judgeMips('color', [lvl(3, { psnr: 32.3, ssimY: 0.9931 }, { psnr: 23.4, ssimY: 0.953 })]).length === 1
    && judgeMips('color', [lvl(3, { psnr: 41.97, ssimY: 0.9948 }, { psnr: 34.57, ssimY: 0.984 })]).length === 0
    && judgeMips('normal', [lvl(3, { normal: { meanDeg: 5.13, p99Deg: 20.9 } }, { normal: { meanDeg: 1.35, p99Deg: 4.0 } }), lvl(3, { normal: { meanDeg: 4.41, p99Deg: 32.7 } }, { normal: { meanDeg: 0.95, p99Deg: 6.14 } })]).length === 0
    && judgeMips('normal', [lvl(1, { normal: { meanDeg: 9.61, p99Deg: 39.7 } }, { normal: { meanDeg: 0.41, p99Deg: 1.4 } })]).length === 1
    && judgeMips('normal', [lvl(3, { normal: { meanDeg: 3.4, p99Deg: 20.9 } }, { normal: { meanDeg: 2.18, p99Deg: 12.1 } })]).length === 1
    && judgeMips('data', [lvl(1, { psnr: 12 }, { psnr: 35 })]).length === 1 && judgeMips('data', [lvl(3, { psnr: 28.9 }, { psnr: 34.5 })]).length === 0
    // a soft filter's chain is reported, not judged (b-spline on the bakery measured 22.3 dB at level 3); the codec still is
    && judgeMips('color', [lvl(3, { psnr: 32.3, ssimY: 0.9931 }, { psnr: 22.3, ssimY: 0.95 })], QUALITY, 'b-spline').length === 0
    && judgeMips('color', [lvl(3, { psnr: 22.3, ssimY: 0.9931 }, { psnr: 22.3, ssimY: 0.95 })], QUALITY, 'box').length === 1
    // a judged filter's chain is judged at every level: 30.8 dB at level 5 (lanczos6's chain on the Skywright's base
    // color) flags with lanczos4
    && judgeMips('color', [lvl(5, { psnr: 35, ssimY: 0.99 }, { psnr: 30.8, ssimY: 0.99 })], QUALITY, 'lanczos4').length === 1
    // every level: ETC1S's worst levels (21.5 dB at quality 255) don't pass; one window over a 4 x 4 level (Tassel's base
    // color, 0.8344) passes its own guard and would not pass the windowed one
    && judgeMips('color', [lvl(4, { psnr: 21.48, ssimY: 0.9707 }, { psnr: 34.2, ssimY: 0.99 })]).length === 1
    && judgeMips('color', [lvl(8, { psnr: 29.69, ssimY: 0.8344, ssimWindow: 'whole image' }, { psnr: 45.7, ssimY: 0.99, ssimWindow: 'whole image' })]).length === 0
    && judgeMips('color', [lvl(8, { psnr: 29.69, ssimY: 0.79, ssimWindow: 'whole image' }, { psnr: 45.7, ssimY: 0.99, ssimWindow: 'whole image' })]).length === 1
    && judgeMips('color', [lvl(7, { psnr: 29.69, ssimY: 0.8344 }, { psnr: 45.7, ssimY: 0.99 })]).length === 1
    // alpha: a correct chain (lanczos4 on the grass blade at 1 x 1, 29.05 dB) passes, a point-sampled one (25.4 dB at
    // level 1) and a codec at 31 dB don't
    && judgeMips('color', [lvl(9, { psnr: 40, ssimY: 0.99, alpha: { psnr: 45 } }, { psnr: 40, ssimY: 0.99, alpha: { psnr: 29.05 } })]).length === 0
    && judgeMips('color', [lvl(1, { psnr: 40, ssimY: 0.99, alpha: { psnr: 45 } }, { psnr: 40, ssimY: 0.99, alpha: { psnr: 25.4 } })]).length === 1
    && judgeMips('color', [lvl(1, { psnr: 40, ssimY: 0.99, alpha: { psnr: 31 } }, { psnr: 40, ssimY: 0.99, alpha: { psnr: 45 } })]).length === 1, 'judgeMips');
  // the codec's color guard (Y1): 28 dB, the level-0 guard, at every level below level 0, as small as 1 x 1: UASTC
  // level 3's loss at 64 px (gearling.08's base color, 28.97 dB) passes; level 2's there (27.71 dB at the 1024 px copy's
  // level 4, 27.70 at the 512 px copy's level 3) doesn't, nor does 27.9 dB at 2 x 2; and at each level of a 16384 px
  // texture's chain (the largest numeric max_size: level 1, 8192 px, to level 14, 1 x 1), 28 dB passes and 27.99 dB
  // gives the guard's one flag
  {
    const small = { ssimWindow: 'whole image' };
    const cc = (level, psnr) => judgeMips('color', [lvl(level, { psnr, ssimY: 0.98, ...(level >= 8 ? small : {}) }, { psnr: 40, ssimY: 0.99, ...(level >= 8 ? small : {}) })]);
    const r = { l3: cc(3, 28.97), l4: cc(4, 28.97), l10: cc(10, 28), l4lo: cc(4, 27.71), l3lo: cc(3, 27.7), l9lo: cc(9, 27.9) };
    const wrongAt = []; // the levels of that chain where the guard is not 28 dB
    for (let level = 1; level <= 14; level++) {
      const s = 16384 >> level, w = s < 8 ? small : {};
      const at = (psnr) => judgeMips('color', [{ level, size: [s, s], codec: { psnr, ssimY: 0.98, ...w }, chain: { psnr: 40, ssimY: 0.99, ...w } }]);
      const pass = at(28), fail = at(27.99);
      if (pass.length !== 0 || fail.length !== 1 || fail[0] !== `mip level ${level} (${s}x${s}): PSNR 27.99 dB < 28 (the codec)`) wrongAt.push(level);
    }
    ok(wrongAt.length === 0 && r.l3.length === 0 && r.l4.length === 0 && r.l10.length === 0 && r.l4lo.length === 1 && r.l4lo[0] === 'mip level 4 (64x64): PSNR 27.71 dB < 28 (the codec)' && r.l3lo.length === 1 && r.l9lo.length === 1, `judgeMips: the codec's color guard is 28 dB at every level (${JSON.stringify({ ...r, wrongAt })})`);
  }
  // the alpha chain's guards (Y2), for lanczos3, lanczos4 and kaiser: 32 dB at levels 1 to 3, where the lowest correct
  // chain measured 35.58 dB (kaiser on the chalk digits at level 3) and a point-sampled one at level 1 up to 28.5 dB
  // (which 27 passed); 25 dB below level 3, where correct chains measured down to 27.30 dB (lanczos4 on the clamped
  // chalk stroke at 2 x 1), so one at 25 to 27 dB passes, and a point-sampled one (21.3 dB or less) doesn't
  {
    const al = (level, psnr, filter = 'lanczos4') => judgeMips('color', [lvl(level, { psnr: 40, ssimY: 0.99, alpha: { psnr: 45 } }, { psnr: 40, ssimY: 0.99, alpha: { psnr } })], QUALITY, filter).length;
    const upper = { kaiserL3: al(3, 35.58, 'kaiser'), at32: al(2, 32), pointL1: al(1, 28.5), pointL2: al(2, 28.5, 'lanczos3'), l3: al(3, 31.9, 'kaiser') };
    ok(upper.kaiserL3 === 0 && upper.at32 === 0 && upper.pointL1 === 1 && upper.pointL2 === 1 && upper.l3 === 1, `judgeMips: the alpha chain at levels 1 to 3 is judged at 32 dB (flags per case: ${JSON.stringify(upper)})`);
    const lower = { strokeL7: al(7, 27.3), l4: al(4, 26), l9: al(9, 25.5, 'lanczos3'), at25: al(10, 25, 'kaiser'), under: al(4, 24.9), pointL9: al(9, 21.3) };
    ok(lower.strokeL7 === 0 && lower.l4 === 0 && lower.l9 === 0 && lower.at25 === 0 && lower.under === 1 && lower.pointL9 === 1, `judgeMips: the alpha chain below level 3 is judged at 25 dB (flags per case: ${JSON.stringify(lower)})`);
  }
  // every level of a chain given in one call is judged (X15: the mip checks account for every level the KTX2 holds),
  // each once and in order, by every guard, with every mipmap filter the tool accepts and with and without alpha (Y2:
  // the chain's guards with lanczos3, lanczos4 and kaiser, the codec's with every filter): a 16384 px texture's levels
  // 1 to 14 (8192 px to 1 x 1) in one call, each level just past every guard of its kind at that level (QUALITY.mip's
  // value less 0.01, less 0.0001 for luma SSIM, or 0.01 over it for the normal angles), give the same flags, in the
  // same order, as fourteen one-level calls, each of which gives every guard's flag: the codec's PSNR and luma SSIM
  // for color, its mean angle for a normal map or its PSNR for data; with a judged filter the chain's PSNR (color,
  // data) or p99 (a normal map); with alpha the codec's alpha and, with a judged filter, the chain's
  {
    const g = QUALITY.mip, small = { ssimWindow: 'whole image' };
    const past = (kind, level, alpha) => {
      const s = 16384 >> level, w = s < 8 ? small : {};
      const [codec, chain] = {
        color: [{ psnr: g.codecColorPsnr - 0.01, ssimY: (s < 8 ? g.codecColorSsimYSmall : g.codecColorSsimY) - 0.0001, ...w }, { psnr: g.chainColorPsnr - 0.01, ssimY: 0.99, ...w }],
        normal: [{ normal: { meanDeg: g.codecNormalMeanDeg + 0.01, p99Deg: 1 } }, { normal: { meanDeg: 1, p99Deg: g.chainNormalP99Deg + 0.01 } }],
        data: [{ psnr: g.codecDataPsnr - 0.01 }, { psnr: g.chainDataPsnr - 0.01 }],
      }[kind];
      if (!alpha) return { level, size: [s, s], codec, chain };
      return { level, size: [s, s], codec: { ...codec, alpha: { psnr: g.codecAlphaPsnr - 0.01 } }, chain: { ...chain, alpha: { psnr: (level > 3 ? g.chainAlphaPsnrBelow3 : g.chainAlphaPsnr) - 0.01 } } };
    };
    const wrong = {}; // per kind, filter and alpha: the levels whose one-level call misses a guard's flag, and the one call's flag count
    for (const kind of ['color', 'normal', 'data']) for (const filter of MIP_FILTERS) for (const alpha of [true, false]) {
      const judged = CHAIN_JUDGED_FILTERS.includes(filter), n = (kind === 'color' ? 2 : 1) + (judged ? 1 : 0) + (alpha ? (judged ? 2 : 1) : 0);
      const levels = Array.from({ length: 14 }, (_, i) => past(kind, i + 1, alpha));
      const one = levels.map((m) => judgeMips(kind, [m], QUALITY, filter)), whole = judgeMips(kind, levels, QUALITY, filter);
      const partial = levels.filter((m, i) => one[i].length !== n || one[i].some((f) => !f.startsWith(`mip level ${m.level} (${m.size[0]}x${m.size[1]}): `))).map((m) => m.level);
      if (partial.length || JSON.stringify(whole) !== JSON.stringify(one.flat())) wrong[`${kind} ${filter}${alpha ? ' alpha' : ''}`] = { partial, flags: whole.length, of: 14 * n };
    }
    ok(Object.keys(wrong).length === 0, `judgeMips: every level of a chain given in one call is judged, each once and in order, by every guard, with every filter and with and without alpha (${JSON.stringify(wrong)})`);
  }
  // lanczos6 and catmullrom are not accepted (Y2): a setting that names either is a usage error naming the filters whose
  // chains are judged; every filter the tool keeps is accepted
  for (const f of ['lanczos6', 'catmullrom']) {
    let why = 'taken';
    try { normTextureSetting({ mipmap_filter: f }, 't'); } catch (e) { why = e instanceof UsageError ? e.message : `not a usage error: ${e.message}`; }
    ok(why.startsWith(`t.mipmap_filter: ${f} is not accepted:`) && why.includes('judged at every level: lanczos3, lanczos4 and kaiser'), `normTextureSetting: mipmap_filter ${f} is refused, naming the filters whose chains are judged (${why})`);
  }
  {
    const keep = ['box', 'tent', 'bell', 'b-spline', 'mitchell', 'lanczos3', 'lanczos4', 'kaiser'];
    const refused = keep.filter((f) => { try { return normTextureSetting({ mipmap_filter: f }, 't').mipmap_filter !== f; } catch { return true; } });
    ok(MIP_FILTERS.join() === keep.join() && !refused.length, `normTextureSetting: the filters the tool keeps are accepted (${MIP_FILTERS.join(', ')}${refused.length ? `; refused: ${refused.join(', ')}` : ''})`);
  }
  // ... wherever a config names one (a model slot in model_defaults, a preset or an entry; a standalone texture, its
  // preset's texture block, or texture_defaults, used or not), and the command line exits 64 with nothing written
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const places = {
        'model_defaults.textures.baseColor': (f) => `model_defaults: { textures: { baseColor: { mipmap_filter: ${f} } } }\nmodels:\n  - { id: a, source: a.glb, before_first_play: true }\n`,
        'presets.p.textures.normal': (f) => `presets:\n  p: { textures: { normal: { mipmap_filter: ${f} } } }\nmodels:\n  - { id: a, source: a.glb, before_first_play: true, preset: p }\n`,
        'models[0].textures.metallicRoughness': (f) => `models:\n  - { id: a, source: a.glb, before_first_play: true, textures: { metallicRoughness: { mipmap_filter: ${f} } } }\n`,
        'textures[0]': (f) => `textures:\n  - { id: t, source: t.png, before_first_play: true, max_size: 64, mipmap_filter: ${f} }\n`,
        'presets.s.texture': (f) => `presets:\n  s: { texture: { max_size: 64, mipmap_filter: ${f} } }\nmodels:\n  - { id: a, source: a.glb, before_first_play: true }\n`,
        texture_defaults: (f) => `texture_defaults: { mipmap_filter: ${f} }\nmodels:\n  - { id: a, source: a.glb, before_first_play: true }\n`,
      };
      const conf = async (name, body) => { const file = path.join(dir, `${name}.yaml`); await fsp.writeFile(file, `schema: aetherwild-web-export/1\nout_dir: out\n${body}`); return file; };
      const loadWhy = async (file) => { try { await loadConfig(file, {}); return 'taken'; } catch (x) { return x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; } };
      for (const f of ['lanczos6', 'catmullrom']) {
        const missed = [];
        for (const [where, body] of Object.entries(places)) {
          const why = await loadWhy(await conf(`${f}-${where.replace(/[^A-Za-z0-9]+/g, '_')}`, body(f)));
          if (!(why.startsWith(`${where}.mipmap_filter: ${f} is not accepted:`) && why.includes('lanczos3, lanczos4 and kaiser'))) missed.push(`${where}: ${why}`);
        }
        ok(!missed.length, `loadConfig: mipmap_filter ${f} is refused wherever the config names it (${missed.join(' | ') || `all ${Object.keys(places).length} places`})`);
        const file = await conf(`${f}-command-line`, places['models[0].textures.metallicRoughness'](f));
        const child = await new Promise((res) => { execFile(process.execPath, [TOOL_FILE, file, '--no-renders'], { cwd: dir }, (err, stdout, stderr) => res({ code: err ? err.code : 0, stderr })); });
        ok(child.code === 64 && child.stderr.includes(`models[0].textures.metallicRoughness.mipmap_filter: ${f} is not accepted:`) && child.stderr.includes('lanczos3, lanczos4 and kaiser') && !fs.existsSync(path.join(dir, 'out')), `the command line: a config whose mipmap_filter is ${f} exits 64 and writes nothing (exit ${child.code}; ${child.stderr.trim().split('\n').pop()})`);
      }
      // the same places with a filter the tool keeps load
      const kept = [];
      for (const [where, body] of Object.entries(places)) { const why = await loadWhy(await conf(`kept-${where.replace(/[^A-Za-z0-9]+/g, '_')}`, body('kaiser'))); if (why !== 'taken') kept.push(`${where}: ${why}`); }
      ok(!kept.length, `loadConfig: mipmap_filter kaiser is taken in every place (${kept.join(' | ') || 'all taken'})`);
    } catch (x) { fails.push(`refused mipmap filters in the config: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  throwsUsage(() => normTextureSetting({ max_size: 'big' }, 't'), 'max_size big');
  throwsUsage(() => normTextureSetting({ texel_ratio: 0 }, 't'), 'texel_ratio 0');
  // renders: identical images score 1, a darker patch scores lower
  const img = (f) => { const d = Buffer.alloc(64 * 64 * 4); for (let i = 0; i < 64 * 64; i++) { const v = f(i % 64, Math.floor(i / 64)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; } return { data: d, width: 64, height: 64 }; };
  const A = img((x, y) => (x * 3 + y * 2) & 255), Bp = img((x, y) => (x > 20 && x < 40 && y > 20 && y < 40 ? 40 : (x * 3 + y * 2) & 255));
  ok(compareRenders(A, A).ssimY === 1, 'identical renders must score SSIM 1');
  ok(compareRenders(A, Bp).ssimY < 0.95, 'a changed patch must lower SSIM');
  // sound: a loop with a click at the seam; coding error at the end; an encoder low-pass
  const sr = 48000, n = sr;
  const tone = new Float32Array(n); for (let i = 0; i < n; i++) tone[i] = 0.5 * Math.sin(2 * Math.PI * 440 * i / sr);
  ok(seamMetrics([tone], sr).clickRatio < 1.5, 'a seamless tone loop must have no click');
  const clicked = tone.slice(); clicked[n - 1] += 0.3;
  ok(seamMetrics([clicked], sr).clickRatio > 3, 'a click at the seam must be found');
  const noisyEnd = tone.slice(); for (let i = n - 256; i < n; i++) noisyEnd[i] += 0.05 * Math.sin(i * 1.7);
  const almost = tone.map((v, i) => v + 1e-4 * Math.sin(i * 0.37));
  ok(edgeError([tone], [noisyEnd]).excessDb > 6 && edgeError([tone], [almost]).excessDb < 6, 'coding error at the loop end must be found');
  // the edge error is flagged only where it can be heard: tonal file, error above the floor
  const qs0 = QUALITY.seam, seam0 = { source: { clickRatio: 1, clickPercentile: 50, gapDb: 0 }, decoded: { clickRatio: 1, clickPercentile: 50, gapDb: 0 } };
  const edgeAt = (edgeDb, medianDb) => ({ ends: [{ channel: 0, where: 'last', edgeDb, medianDb, excessDb: edgeDb - medianDb, percentile: 100 }] });
  ok(judgeSeam(seam0, edgeError([tone], [noisyEnd]), qs0)[1].length === 1, 'a noisy loop end on a tone must be flagged');
  ok(judgeSeam(seam0, edgeAt(-35, -60), qs0)[1].length === 1 && judgeSeam(seam0, edgeAt(-50, -60), qs0)[1].length === 0 && judgeSeam(seam0, edgeAt(-8, -16), qs0)[1].length === 0, 'edge error: flagged on a tone above the floor, not below it, not on noise');
  let seed = 1; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff - 0.5; };
  const noise = new Float32Array(n); for (let i = 0; i < n; i++) noise[i] = rnd() * 0.5;
  const lp = new Float32Array(n); { let y = 0; for (let i = 0; i < n; i++) { y += 0.25 * (noise[i] - y); lp[i] = y; } } // about 2 kHz one-pole low-pass
  ok(audioQuality([noise], [noise], sr).hfLossDb === 0, 'identical noise must lose no high frequencies');
  ok(audioQuality([noise], [lp], sr).hfLossDb > 6, 'a low-passed copy must lose high frequencies');
  // which image each slot shows is part of the snapshot; the raw JSON check follows images through drops and
  // compares texture and sampler names and extras (STR2-04, STR2-05)
  {
    const mk = (swap) => {
      const d = new Document();
      const t0 = d.createTexture('a').setMimeType('image/png').setImage(new Uint8Array(8)), t1 = d.createTexture('b').setMimeType('image/png').setImage(new Uint8Array(9));
      d.createMaterial('m0').setBaseColorTexture(swap ? t1 : t0); d.createMaterial('m1').setBaseColorTexture(swap ? t0 : t1);
      return snapshot(d);
    };
    ok(compareSnapshots(mk(false), mk(false)).length === 0 && compareSnapshots(mk(false), mk(true)).length > 0, 'swapped texture bindings must be found');
    const ja = { materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, normalTexture: { index: 1 } }], textures: [{ source: 0, name: 'warm', extras: { role: 'paint' } }, { source: 1 }], images: [{}, {}] };
    const jb = JSON.parse(JSON.stringify(ja)); delete jb.textures[0].name;
    ok(compareRaw(rawStructure(ja), rawStructure(ja)).length === 0 && compareRaw(rawStructure(ja), rawStructure(jb)).some((x) => x.includes('name')), 'a lost texture name must be found in the raw JSON');
    const jc = { materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }], textures: [{ extensions: { KHR_texture_basisu: { source: 0 } }, name: 'warm', extras: { role: 'paint' } }], images: [{}] };
    ok(compareRaw(rawStructure(ja), rawStructure(jc), { imageMap: [0, null] }).length === 0, 'a dropped normal map whose image is gone must pass the raw check');
    ok(compareRaw(rawStructure(ja), rawStructure(jc), { imageMap: [1, null] }).some((x) => x.includes('should show')), 'a slot showing the wrong image must be found');
    ok(compareRaw(rawStructure(ja), rawStructure(jc)).some((x) => x.includes('normalTexture')), 'a slot missing from a copy must be found');
    // the writer drops textures[] and samplers[] names and extras; restoreExactValues writes them back
    const d = new Document(); d.createBuffer();
    const t = d.createTexture('img').setMimeType('image/png').setImage(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]));
    d.createMaterial('m').setBaseColorTexture(t);
    d.createScene('s').addChild(d.createNode('n'));
    const io = await getIO();
    const glb = await io.writeBinary(d);
    const want = gltfJson(glb);
    want.textures[0].name = 'warm-tex'; want.textures[0].extras = { role: 'paint' }; want.samplers = [{ name: 'smp' }]; want.textures[0].sampler = 0;
    const back = gltfJson(restoreExactValues(glb, d, want).bytes);
    ok(back.textures[0].name === 'warm-tex' && back.textures[0].extras?.role === 'paint' && back.samplers?.[back.textures[0].sampler]?.name === 'smp', `texture and sampler names and extras must be written back (${JSON.stringify(back.textures)} ${JSON.stringify(back.samplers)})`);
  }
  // custom vertex attributes are compared in the web check; two channels with swapped samplers in the plain check
  const withId = (v) => doc(P2, [0, 1, 2], { _ID: ['SCALAR', new Float32Array(v)] });
  ok(checkWebValues(withId([1, 2, 3]), withId([1, 2, 3]), steps0, { texcoord_bits: 0 }).diffs.length === 0 && checkWebValues(withId([1, 2, 3]), withId([1, 2, 4]), steps0, { texcoord_bits: 0 }).diffs.some((x) => x.includes('other vertex attributes')), 'a changed custom attribute must be found in the web check');
  {
    const anim = (swap) => {
      const d = new Document(); const b = d.createBuffer();
      const n1 = d.createNode('a'), n2 = d.createNode('b'); d.createScene('s').addChild(n1).addChild(n2);
      const inp = d.createAccessor().setType('SCALAR').setArray(new Float32Array([0, 1])).setBuffer(b);
      const s1 = d.createAnimationSampler().setInput(inp).setOutput(d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0])).setBuffer(b));
      const s2 = d.createAnimationSampler().setInput(inp).setOutput(d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 0, 2, 0])).setBuffer(b));
      const a = d.createAnimation('go').addSampler(s1).addSampler(s2);
      a.addChannel(d.createAnimationChannel().setTargetNode(n1).setTargetPath('translation').setSampler(swap ? s2 : s1));
      a.addChannel(d.createAnimationChannel().setTargetNode(n2).setTargetPath('translation').setSampler(swap ? s1 : s2));
      return d;
    };
    ok(checkPlainValues(anim(false), anim(false)).length === 0 && checkPlainValues(anim(false), anim(true)).some((x) => x.includes('channel')), 'two channels with swapped samplers must be found');
  }
  // vertex colors per attribute: normalized integers stay, an out-of-range float set is held (STR2-07)
  {
    const d = doc(P2, [0, 1, 2], { COLOR_0: ['VEC4', new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255])], COLOR_1: ['VEC3', new Float32Array([2, 0, 0, 0, 1, 0, 0, 0, 1])], COLOR_2: ['VEC3', new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])] });
    const pr = d.getRoot().listMeshes()[0].listPrimitives()[0];
    pr.getAttribute('COLOR_0').setNormalized(true);
    const held = holdOutOfRangeColors(d);
    ok(held.length === 1 && held[0][1] === 'COLOR_1', `vertex colors: only the out-of-range float set is held (${held.map((h) => h[1])})`);
    restoreHeldColors(held);
    ok(pr.getAttribute('COLOR_1') != null && pr.getAttribute('_HELD_COLOR_1') == null, 'held vertex colors must come back under their own name');
  }
  // counts: a strip of 6 indices is 4 triangles; a POSITION accessor shared by two primitives counts once (STR2-09)
  {
    const d = new Document(); const b = d.createBuffer();
    const pos = d.createAccessor().setType('VEC3').setArray(new Float32Array(18)).setBuffer(b);
    const strip = d.createPrimitive().setMode(Primitive.Mode.TRIANGLE_STRIP).setAttribute('POSITION', pos).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2, 3, 4, 5])).setBuffer(b));
    const list = d.createPrimitive().setAttribute('POSITION', pos).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2])).setBuffer(b));
    d.createMesh('m').addPrimitive(strip).addPrimitive(list);
    const sm = structureSummary(snapshot(d), d);
    ok(sm.triangles === 5 && sm.vertices === 6, `structure counts (${sm.triangles} triangles, ${sm.vertices} vertices; want 5 and 6)`);
  }
  // GPU bytes by target: UASTC 1024 x 1024 with mips as ASTC/BC7 (8 bits), BC1 without alpha (4 bits), RGBA8
  const gu = gpuBytes(1024, 1024, { codec: 'uastc', alpha: false }), ga = gpuBytes(1024, 1024, { codec: 'uastc', alpha: true });
  ok(gu.compressed === 1398128 && gu.bc1_bc3 === 699064 && ga.bc1_bc3 === 1398128 && gu.rgba8 === 5592404, `gpuBytes by target: ${JSON.stringify(gu)} ${JSON.stringify(ga)}`);
  // the manifest's extras (STR3-01): a clip with extras shows up under "(clip NAME)" next to the nodes', exactly as
  // the file has them; a node named like such a key can't take its place; manifest_extras narrows the nodes only
  {
    const d = new Document(); const b = d.createBuffer();
    const root = d.createNode('rig').setExtras({ kit: 'gearling' }), arm = d.createNode('arm').setExtras({ moves: true });
    const fake = d.createNode('(clip walk)').setExtras({ fake: 1 });
    root.addChild(arm);
    const prim = d.createPrimitive().setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])).setBuffer(b)).setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array([0, 1, 2])).setBuffer(b));
    arm.setMesh(d.createMesh('arm-mesh').addPrimitive(prim).setExtras({ lod: 0 }));
    d.createScene('s').addChild(root).addChild(fake);
    const smp = d.createAnimationSampler().setInput(d.createAccessor().setType('SCALAR').setArray(new Float32Array([0, 1])).setBuffer(b)).setOutput(d.createAccessor().setType('VEC3').setArray(new Float32Array([0, 0, 0, 0, 1, 0])).setBuffer(b));
    const walk = d.createAnimation('walk').addSampler(smp).setExtras({ loop: true, chalk: 'cross' });
    walk.addChannel(d.createAnimationChannel().setTargetNode(arm).setTargetPath('translation').setSampler(smp));
    const io = await getIO();
    const glb = await io.writeBinary(d);
    const j = gltfJson(glb);
    const all = manifestExtrasOf(j), rootOnly = manifestExtrasOf(j, 'root'), none = manifestExtrasOf(j, 'none');
    ok(deepEqual(all['(clip walk)'], { loop: true, chalk: 'cross' }) && deepEqual(all['(mesh arm-mesh)'], { lod: 0 }) && all.rig?.kit === 'gearling' && all.arm?.moves === true, `manifest extras: a clip's and a mesh's extras next to the nodes' (${JSON.stringify(all)})`);
    const fakeKey = Object.keys(all).find((k) => k.startsWith('(clip walk)#'));
    ok(fakeKey && all[fakeKey].fake === 1 && Object.keys(all).indexOf('rig') < Object.keys(all).indexOf('(clip walk)'), `manifest extras: a node named "(clip walk)" gets its index (${Object.keys(all).join(', ')})`);
    ok(!('arm' in rootOnly) && 'rig' in rootOnly && '(clip walk)' in rootOnly && !Object.keys(none).some((k) => !k.startsWith('(') || k.includes('#')) && '(clip walk)' in none, `manifest_extras narrows the nodes only (root: ${Object.keys(rootOnly)}; none: ${Object.keys(none)})`);
    const twice = manifestExtrasOf({ animations: [{ name: 'go', extras: { a: 1 } }, { name: 'go', extras: { a: 2 } }, { extras: { a: 3 } }, { name: 'x#1', extras: { a: 4 } }] });
    ok(twice['(clip go#0)']?.a === 1 && twice['(clip go#1)']?.a === 2 && twice['(clip #2)']?.a === 3 && twice['(clip x#1#3)']?.a === 4, `manifest extras: repeated and missing clip names get their index (${Object.keys(twice)})`);
    // and through processModel, whose extras the manifest entry repeats as they are
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      await fsp.writeFile(path.join(dir, 'clip.glb'), glb);
      const asset = { id: 'clip-test', source: path.join(dir, 'clip.glb'), textures: DEFAULT_TEXTURE, geometry: DEFAULT_GEOMETRY, expectNodes: [], expectMarkers: [], detailViews: [], manifestExtras: 'all', quality: QUALITY, renderCheck: 'close', seenFromM: DEFAULT_SEEN_FROM_M, sizeM: null };
      const r = await processModel(asset, { jobs: 1, tmpDir: dir, cacheDir: null, evidenceDir: null, crops: false, keepTextures: false, renderSize: 1024, ktx2Float: false, render: DEFAULT_RENDER });
      ok(r.ok && deepEqual(r.extras['(clip walk)'], { loop: true, chalk: 'cross' }) && r.clips.includes('walk'), `processModel: the clip's extras in the result the manifest repeats (${r.errors.slice(0, 2).join('; ')} ${JSON.stringify(r.extras)})`);
      // the source snapshot (X8): a model whose id is source keeps its own reference, the source's bytes, apart from
      // its web copy (source.glb)
      const rs = await processModel({ ...asset, id: 'source' }, { jobs: 1, tmpDir: dir, cacheDir: null, evidenceDir: null, crops: false, keepTextures: false, renderSize: 1024, ktx2Float: false, render: DEFAULT_RENDER });
      const snapSha = rs.sourceCopy ? sha256(await fsp.readFile(rs.sourceCopy)) : null;
      ok(rs.ok && path.basename(rs.files.web) === 'source.glb' && path.resolve(rs.sourceCopy) !== path.resolve(rs.files.web) && snapSha === sha256(glb), `processModel: a model whose id is source keeps the source's bytes as its render reference (${rs.sourceCopy} ${snapSha === sha256(glb) ? 'holds the source' : 'does not hold the source'}; web copy ${rs.files.web})`);
    } catch (e) { fails.push(`processModel on the clip test file: ${e.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // a decoded copy's level against its WAV (Q4a): least-squares gain where the waveform is kept, rms ratio for noise;
  // flagged beyond 0.1 dB either way
  {
    const g = 10 ** (-0.445 / 20), quiet = tone.map((v) => v * g), lv = levelOf([tone], [quiet]);
    ok(Math.abs(lv.db + 0.445) < 0.002 && lv.method.startsWith('least-squares') && levelFlag(lv, QUALITY).length === 1, `levelOf: a tone 0.445 dB down (${JSON.stringify(lv)})`);
    const noisy = tone.map((v, i) => v + 0.02 * Math.sin(i * 2.3)), ln = levelOf([tone], [noisy]);
    ok(Math.abs(ln.db) < 0.01 && levelFlag(ln, QUALITY).length === 0, `levelOf: coding noise 25 dB down doesn't move the level (${JSON.stringify(ln)})`);
    // noise whose waveform the copy doesn't keep: the same spectrum 0.25 dB down, as a codec codes noise
    const other = new Float32Array(n); for (let i = 0; i < n; i++) other[i] = rnd() * 0.5 * 10 ** (-0.25 / 20);
    const lw = levelOf([noise], [other]);
    ok(lw.method.startsWith('rms') && Math.abs(lw.db + 0.25) < 0.05 && levelFlag(lw, QUALITY).length === 1 && levelFlag({ db: 0.1 }, QUALITY).length === 0, `levelOf: noise 0.25 dB down by rms (${JSON.stringify(lw)})`);
    ok(levelOf([tone], [tone.map((v) => v * 1.2)]).peak > 0.59 && levelOf([new Float32Array(8)], [new Float32Array(8)]).db == null, 'levelOf: peak and silence');
  }
  // renders from four sides (Q4d): kinds from names, what render_check full judges, the side the near view uses
  {
    ok(viewKind('front-full') === 'full' && viewKind('back-detail-eye.L') === 'detail' && viewKind('left-near') === 'near' && viewKind('detail-Head') === 'detail' && viewKind('close') === 'close', 'viewKind');
    ok(judgedViews('full', ['front-full', 'front-close', 'left-full', 'right-detail-Head', 'back-near']).join() === 'front-full,left-full', 'judgedViews: full judges the whole model from every side');
    const mv = (ssimY, psnr, judged = true) => ({ sourceVsWeb: { ssimY, psnr }, judged });
    const ms = { 'front-full': mv(0.99, 40), 'front-close': mv(0.98, 37), 'left-full': mv(0.99, 41), 'left-close': mv(0.985, 38), 'back-full': mv(0.99, 42), 'back-close': mv(0.978, 39), 'right-full': mv(0.99, 40), 'right-close': mv(0.978, 38.5), 'back-near': mv(0.9, 30) };
    const w = worstSide(ms);
    ok(w.side === 'right' && w.scores.back.ssimY === 0.978 && w.scores.front.psnr === 37, `worstSide: lowest SSIM, then lowest PSNR, the near view left out (${JSON.stringify(w)})`);
    ok(worstSide({ 'front-full': mv(0.99, 40, false), 'left-full': mv(0.95, 30, false) }).side === 'left' && worstSide({}).side === 'front', 'worstSide: unjudged views when none is judged; front when nothing was measured');
    // a halving is kept only above the margin (0.975 / 36), not just the floor (0.97 / 35)
    const marg = { ssimY: QUALITY.render.halveSsimY, psnr: QUALITY.render.halvePsnr };
    ok(viewsBelow({ a: mv(0.973, 38), b: mv(0.99, 35.5), c: mv(0.99, 40), d: mv(0.5, 10, false) }, marg).map((x) => x.view).join() === 'a,b' && viewsBelow({ a: mv(0.973, 38) }, QUALITY.render).length === 0, 'viewsBelow: the margin, not the floor');
  }
  // the AAC cache (C3-07): its key covers the encoder's input, its arguments and the macOS build, and a cached encode
  // is read back byte for byte without encoding again
  {
    const a = ['-f', 'm4af', '-d', 'aac@48000', '-s', '0', '-q', '127', '-b', '96000'];
    const k = aacCacheKey('0'.repeat(64), a, '25A100');
    ok(/^[0-9a-f]{32}$/.test(k) && k === aacCacheKey('0'.repeat(64), [...a], '25A100'), 'aacCacheKey: the same input, arguments and build give the same key');
    ok(new Set([k, aacCacheKey('1'.repeat(64), a, '25A100'), aacCacheKey('0'.repeat(64), a.map((x) => (x === '96000' ? '128000' : x)), '25A100'), aacCacheKey('0'.repeat(64), a, '25A101')]).size === 4, 'aacCacheKey: another input, bitrate or macOS build gives another key');
    if (TOOLS.afconvert) {
      const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
      try {
        const pcm = Buffer.alloc(9600);
        for (let i = 0; i < 4800; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i * 0.1)), i * 2);
        const wavFile = path.join(dir, 'in.wav'), out = path.join(dir, 'out.m4a');
        await fsp.writeFile(wavFile, writeWav({ format: 1, channels: 1, sampleRate: 48000, blockAlign: 2, bits: 16 }, pcm));
        const c = { cacheDir: path.join(dir, 'cache'), osBuild: 'selftest' };
        const e1 = await afconvertCached(wavFile, a, out, c);
        await fsp.rm(out);
        const e2 = await afconvertCached(wavFile, a, out, c);
        const encodedAgain = fs.existsSync(out);
        const e3 = await afconvertCached(wavFile, a, out, { ...c, osBuild: 'selftest-2' });
        const off = await afconvertCached(wavFile, a, out, { cacheDir: null, osBuild: 'selftest' });
        ok(e1.cache?.reused === false && e2.cache?.reused === true && e2.cache.key === e1.cache.key && e2.buf.equals(e1.buf) && !encodedAgain && e3.cache?.reused === false && e3.cache.key !== e1.cache.key && off.cache === null && off.buf.length > 0, `afconvertCached: kept, then read back byte for byte without encoding; another build encodes again; no cache without --cache (${JSON.stringify([e1.cache, e2.cache, e3.cache, off.cache, encodedAgain])})`);
      } catch (e) { fails.push(`afconvertCached: ${e.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
    }
  }
  // ogg_bitrate goes up to 500 kbps, libvorbis's two-channel top at 48 kHz (C3-04), and no further (lower sample
  // rates keep less: the read-back tested below fails a copy that fell back)
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const conf = async (bps) => { const f = path.join(dir, `ogg-${bps}.yaml`); await fsp.writeFile(f, `schema: aetherwild-web-export/1\nout_dir: out\nsounds:\n  - { id: s, source: s.wav, before_first_play: true, ogg_bitrate: ${bps} }\n`); return f; };
      const c = await loadConfig(await conf(500000), {});
      ok(c.sounds[0].settings.ogg_bitrate === 500000, `loadConfig: ogg_bitrate 500000 is taken (${c.sounds[0].settings.ogg_bitrate})`);
      const f2 = await conf(500001);
      let why = 'taken';
      try { await loadConfig(f2, {}); } catch (e) { why = e instanceof UsageError ? e.message : `not a usage error: ${e.message}`; }
      ok(why.includes('ogg_bitrate') && why.includes('500000') && why.includes('one channel: up to 240000'), `loadConfig: ogg_bitrate 500001 is refused (${why})`);
    } catch (e) { fails.push(`ogg_bitrate in the config: ${e.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // the bitrate libvorbis used is read back from the identification header, and any other than ogg_bitrate (a
  // fallback) fails the copy (C3R2-02): headers built here, two channels at 32 kHz with the 120000 that libvorbis
  // wrote when it fell back from 384000 and up
  {
    const id = Buffer.alloc(30);
    id[0] = 1; id.write('vorbis', 1, 'latin1'); id[11] = 2; id.writeUInt32LE(32000, 12);
    id.writeInt32LE(0, 16); id.writeInt32LE(120000, 20); id.writeInt32LE(0, 24); id[28] = 8 | (11 << 4); id[29] = 1;
    // a setup header holding only a mode table (the count less one in 6 bits, then per mode its block flag, window
    // and transform types and mapping) and the framing bit, packed from the low bit up as Vorbis packs bits
    const bits = [], put = (v, n) => { for (let k = 0; k < n; k++) bits.push((v >> k) & 1); };
    put(1, 6);
    for (const flag of [0, 1]) { put(flag, 1); put(0, 16); put(0, 16); put(0, 8); }
    bits.push(1);
    const setup = Buffer.alloc(7 + Math.ceil(bits.length / 8));
    setup[0] = 5; setup.write('vorbis', 1, 'latin1'); bits.forEach((b, i) => { if (b) setup[7 + (i >> 3)] |= 1 << (i & 7); });
    const v = vorbisInfo(id, setup);
    ok(v.nominal === 120000 && v.channels === 2 && v.rate === 32000 && v.blocksizes.join() === '256,2048' && v.blockflags.join() === '0,1' && v.modeBits === 1, `vorbisInfo: the nominal bitrate, channels, rate and modes (${JSON.stringify(v)})`);
    const e = oggBitrateError(v, 400000) || '';
    ok(oggBitrateError(v, 120000) === null && e.includes('used 120000 bps') && e.includes('not ogg_bitrate 400000') && e.includes('2 channels at 32000 Hz') && oggBitrateError({ ...v, channels: 1, nominal: 78000 }, 192000)?.includes('1 channel at'), `oggBitrateError: none when the bitrate held, the fallback named when not (${e})`);
    // a fallback names its direction (C3R3-02): above the top libvorbis goes lower, below the floor higher
    const low = oggBitrateError({ ...v, rate: 48000, nominal: 128000 }, 40000) || '';
    ok(e.includes('above the highest bitrate it keeps') && e.includes('falls back to a lower setting') && low.includes('below the lowest bitrate it keeps for 2 channels at 48000 Hz it falls back to a higher setting'), `oggBitrateError: the direction of the fallback (${e} | ${low})`);
  }
  // the one-channel top (C3R3-01): 240000 is libvorbis's top at 44.1 and 48 kHz, so 240000 is encoded and 240001
  // refused (the config's usage text, tested above, gives the same number)
  {
    const m1 = oggMonoError(1, 240001) || '';
    ok(oggMonoError(1, 240000) === null && oggMonoError(2, 500000) === null && oggMonoError(1, 96000) === null && m1.includes('ogg_bitrate 240001') && m1.includes("can't keep more than 240000 for one channel at 44.1 and 48 kHz, and 32 kHz and below keep less"), `oggMonoError: 240000 kept for one channel, 240001 refused (${m1})`);
  }
  // the renders decide the texture sizes (G1): near_view in the config, and each slot's cap
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const f = path.join(dir, 'nv.yaml');
      await fsp.writeFile(f, ['schema: aetherwild-web-export/1', 'out_dir: out',
        'model_defaults: { textures: { metallicRoughness: { max_size: 2048 } } }',
        'presets:', '  far: { near_view: false, textures: { baseColor: { max_size: 1024 } } }',
        'models:',
        '  - { id: a, source: a.glb, before_first_play: true }',
        '  - { id: b, source: b.glb, before_first_play: true, preset: far }',
        '  - { id: c, source: c.glb, before_first_play: true, preset: far, near_view: true, textures: { baseColor: { max_size: auto }, normal: { max_size: 512 } } }', ''].join('\n'));
      const [a, b, c] = (await loadConfig(f, {})).models;
      ok(a.nearView === true && b.nearView === false && c.nearView === true, `loadConfig: near_view true when left out, false from the preset, the entry's over the preset's (${[a, b, c].map((x) => x.nearView)})`);
      ok(a.maxSizeCaps.metallicRoughness === 2048 && a.maxSizeCaps.baseColor === null && a.maxSizeCaps.other === null && b.maxSizeCaps.baseColor === 1024 && c.maxSizeCaps.baseColor === null && c.maxSizeCaps.normal === 512 && c.maxSizeCaps.metallicRoughness === 2048, `loadConfig: a numeric max_size the config sets caps the step-up; auto and the built-in 4096 of "other" don't (${JSON.stringify([a.maxSizeCaps, b.maxSizeCaps, c.maxSizeCaps])})`);
      const bad = path.join(dir, 'nv-bad.yaml');
      await fsp.writeFile(bad, 'schema: aetherwild-web-export/1\nout_dir: out\nmodels:\n  - { id: a, source: a.glb, before_first_play: true, near_view: "no" }\n');
      let why = 'taken';
      try { await loadConfig(bad, {}); } catch (x) { why = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      ok(why.includes('near_view: true or false'), `loadConfig: near_view must be true or false (${why})`);
    } catch (x) { fails.push(`near_view in the config: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // how far a decision is from its threshold (C3R3-03): per measure, the judged view with the lowest score
  {
    const mv = (ssimY, psnr, judged = true) => ({ sourceVsWeb: { ssimY, psnr }, judged });
    const marg = { ssimY: 0.975, psnr: 36 };
    const tt = toThreshold({ a: mv(0.98, 37.5), b: mv(0.9762, 40), c: mv(0.99, 36.4), d: mv(0.5, 10, false) }, marg);
    const neg = toThreshold({ x: mv(0.9713, 40.19) }, marg);
    ok(tt.ssimY.view === 'b' && tt.ssimY.by === 0.0012 && tt.ssimY.score === 0.9762 && tt.psnr.view === 'c' && tt.psnr.by === 0.4 && neg.ssimY.by === -0.0037 && neg.psnr.by === 4.19 && toThreshold({ d: mv(0.5, 10, false) }, marg) === null, `toThreshold: the lowest judged view per measure and its distance (${JSON.stringify([tt, neg])})`);
  }
  // the step-up and the halving back, on stand-ins for processModel and renderModel whose scores follow the sizes
  {
    const caps0 = { baseColor: null, normal: null, metallicRoughness: null, occlusion: null, emissive: null, other: null };
    const tex = (index, slot, key, src, start, o = {}) => ({ index, name: `t${index}`, slots: [slot], settingKey: key, sourceSize: [src, src], maxSize: start, settings: { max_size: o.fixed ? start : 'auto' }, auto: o.fixed ? null : { maxSize: start, belowTarget: !!o.below, targetTexelsPerM: 100, sourceTexelsPerM: 50 }, texelsPerScreenPx: 0.5 });
    const standIn = (texs, score, failAt) => {
      const asked = [];
      const make = async (a) => {
        asked.push({ ...(a.sizes || {}) });
        if (failAt && failAt(a.sizes || {})) throw new Error('stand-in failure');
        const textures = texs.map((t) => { const want = a.sizes?.[t.index] ?? t.maxSize, n = Math.min(want, t.sourceSize[0]); return { ...t, maxSize: want, trialSize: a.sizes?.[t.index] ?? null, size: [n, n] }; });
        return { id: a.id, kind: 'model', ok: true, errors: [], warnings: [], flags: [], textures, web: { bytes: textures.reduce((x, t) => x + t.size[0] * t.size[1], 0) } };
      };
      const render = async (r) => {
        const sz = Object.fromEntries(r.textures.map((t) => [t.index, t.size[0]]));
        r.renderMetrics = {};
        for (const [view, f] of Object.entries(score)) {
          const [ssimY, psnr] = f(sz);
          r.renderMetrics[view] = { sourceVsWeb: { ssimY, psnr }, judged: true, pxPerM: 100 };
          if (ssimY < QUALITY.render.ssimY) r.flags.push(`render ${view}: web copy vs source, luma SSIM ${ssimY} < ${QUALITY.render.ssimY}`);
        }
        r.renderCheck = { setting: 'close' };
      };
      return { asked, make, render, first: async (a) => { const m = await make(a); await render(m); asked.length = 0; return m; } };
    };
    const sizesOf = (r) => Object.fromEntries(r.textures.map((t) => [t.index, t.size[0]]));
    const texsA = [tex(0, 'baseColorTexture', 'baseColor', 4096, 1024), tex(1, 'normalTexture', 'normal', 2048, 512), tex(2, 'metallicRoughnessTexture', 'metallicRoughness', 1024, 1024, { fixed: true }), tex(3, 'occlusionTexture', 'occlusion', 1024, 1024, { below: true })];
    // the base color decides both views: at auto's 1024 px both are below the margin, at 2048 both are above it
    const scoreA = { 'front-full': (sz) => [sz[0] >= 2048 ? 0.98 : 0.96, 40], 'front-near': (sz) => [sz[0] >= 2048 ? 0.977 : 0.95, 38] };
    const assetA = { id: 'stand-in', renderCheck: 'close', quality: QUALITY, maxSizeCaps: { ...caps0, metallicRoughness: 1024 } };
    const runA = async (jobs) => { const s = standIn(texsA, scoreA); const m = await s.first(assetA); const r = await sizeByRenders(m, assetA, { jobs, evidenceDir: null }, { make: s.make, render: s.render }); return { r, asked: s.asked }; };
    const { r: A, asked: askedA } = await runA(1);
    const su = A.stepUp, sz = sizesOf(A), dec = Object.fromEntries(A.textures.map((t) => [t.index, t.sizeDecision]));
    ok(su.needed && su.start.below.length === 2 && su.rounds.length === 1 && su.result === 'reached the margin in round 1' && su.rounds[0].doubled.map((d) => `${d.texture}:${d.from}->${d.to}`).join() === '0:1024->2048,1:512->1024', `step-up: auto's sizes miss the margin, so every texture below its cap doubles once and the views reach it (${JSON.stringify(su.rounds.map((x) => [x.doubled, x.result]))}; ${su.result})`);
    ok(su.rounds[0].toMargin?.ssimY.view === 'front-near' && su.rounds[0].toMargin.ssimY.by === 0.002 && su.rounds[0].toMargin.psnr.by === 2 && su.start.toMargin.ssimY.by === -0.025, `step-up: each round's distance from the margin (${JSON.stringify([su.start.toMargin, su.rounds[0].toMargin])})`);
    ok(su.halvingBack.map((h) => `${h.texture}:${h.from}->${h.tried}:${h.result}`).join() === '0:2048->1024:kept,1:1024->512:halved' && su.halvingBack[0].toMargin?.ssimY.by === -0.025, `halving back: the doubled normal map the views don't need is taken back, the base color they need is kept (${JSON.stringify(su.halvingBack.map((h) => [h.texture, h.tried, h.result, h.why]))})`);
    ok(A.belowTarget?.length === 1 && A.belowTarget[0].texture === 3 && A.belowTarget[0].result === 'halved' && A.belowTarget[0].alsoChanged?.[0] === 2048, `below target: the halving trial still runs after the step-up, on its sizes (${JSON.stringify(A.belowTarget)})`);
    ok(sz[0] === 2048 && sz[1] === 512 && sz[2] === 1024 && sz[3] === 512 && dec[0].by === 'step-up' && dec[1].by === 'auto' && dec[1].steps.length === 2 && dec[2].by === 'config' && dec[3].by === 'halving' && A.flags.length === 0, `sizeDecision: what set each size (${JSON.stringify(dec)})`);
    ok(askedA.every((x) => x[2] == null) && askedA.every((x) => !(x[0] > 2048)), `step-up: a texture at its config's max_size is never asked for more (${JSON.stringify(askedA)})`);
    // an explicit max_size caps the step-up: the base color stays at the config's 1024 px, the normal map grows to
    // its source's size, the views stay below the floor, and the render check flags the model
    const texsB = [tex(0, 'baseColorTexture', 'baseColor', 4096, 1024, { fixed: true }), tex(1, 'normalTexture', 'normal', 2048, 512)];
    const assetB = { ...assetA, maxSizeCaps: { ...caps0, baseColor: 1024 } };
    const sB = standIn(texsB, scoreA), mB = await sB.first(assetB);
    const B = await sizeByRenders(mB, assetB, { jobs: 2, evidenceDir: null }, { make: sB.make, render: sB.render });
    ok(sB.asked.every((x) => x[0] == null) && sizesOf(B)[0] === 1024 && sizesOf(B)[1] === 2048 && B.stepUp.rounds.length === 2 && B.stepUp.result.startsWith('every texture is at its largest size') && B.flags.some((x) => x.startsWith('render front-near')) && B.stepUp.halvingBack.length === 1 && B.stepUp.halvingBack[0].result === 'kept', `step-up: never past a numeric max_size, and still below the floor it is flagged (${JSON.stringify(sB.asked)}; ${B.stepUp.result}; ${B.flags.join('; ')})`);
    // the same decisions with --jobs 1 and 2 (the trials of a model run one after another on its own renders)
    const { r: A2 } = await runA(2);
    const plan = (r) => JSON.stringify([r.stepUp.rounds.map((x) => [x.doubled, x.result, x.worst]), r.stepUp.halvingBack.map((h) => [h.texture, h.tried, h.result]), r.belowTarget?.map((b) => [b.texture, b.result]), sizesOf(r)]);
    ok(plan(A) === plan(A2), `step-up: the same decisions with --jobs 1 and 2 (${plan(A)} | ${plan(A2)})`);
    // a doubled copy that fails stops the step-up, and the sizes before it stay
    const sF = standIn(texsA, scoreA, (x) => x[0] === 2048), mF = await sF.first(assetA);
    const F = await sizeByRenders(mF, assetA, { jobs: 1, evidenceDir: null }, { make: sF.make, render: sF.render });
    ok(F.stepUp.result.startsWith('stopped in round 1: the doubled copy failed: stand-in failure') && sizesOf(F)[0] === 1024 && F.flags.some((x) => x.startsWith('render ')), `step-up: a failed doubled copy keeps the start (${F.stepUp.result})`);
    // without renders nothing judges the sizes
    const sN = standIn(texsA, scoreA), mN = await sN.make(assetA);
    const N = await sizeByRenders(mN, assetA, { jobs: 1, evidenceDir: null }, { make: sN.make, render: sN.render });
    ok(N.stepUp.result.startsWith('no renders') && !N.stepUp.needed && N.belowTarget?.[0].result === 'kept' && sN.asked.length === 1 && N.textures.every((t) => t.sizeDecision.by !== 'step-up'), `step-up: --no-renders keeps the start sizes (${N.stepUp.result})`);
    // a half that keeps the margin in every view but fails another check is not kept: here the normal map's
    // halving-back copy (the only copy asked for the base color at 2048 and the normal map at its start) has a
    // texture flag, so the normal map stays at 1024 and the model has no flag
    const sQ = standIn(texsA, scoreA), mQ = await sQ.first(assetA);
    const makeQ = async (a) => { const r = await sQ.make(a); if (a.sizes?.[0] === 2048 && a.sizes[1] == null) r.flags.push('texture 1 (normal): mean normal error 6 deg > 5'); return r; };
    const Q = await sizeByRenders(mQ, assetA, { jobs: 1, evidenceDir: null }, { make: makeQ, render: sQ.render });
    ok(Q.stepUp.halvingBack[1]?.texture === 1 && Q.stepUp.halvingBack[1].result === 'kept' && Q.stepUp.halvingBack[1].why.startsWith('the halved copy has quality flags') && sizesOf(Q)[1] === 1024 && Q.flags.length === 0, `halving back: a half another check flags is not kept (${JSON.stringify(Q.stepUp.halvingBack.map((h) => [h.texture, h.result, h.why]))}; sizes ${JSON.stringify(sizesOf(Q))}; flags ${Q.flags.join('; ')})`);
    // the same in the below-target trial: here the occlusion map's half (the only copy asked for it at 512 px) keeps
    // the margin in every view but has a mip-level flag, so the occlusion map stays at 1024 and the model has no flag
    const sR = standIn(texsA, scoreA), mR = await sR.first(assetA);
    const makeR = async (a) => { const r = await sR.make(a); if (a.sizes?.[3] === 512) r.flags.push('texture 3 (occlusion): mip level 3 (64x64): PSNR 17.2 dB < 18 in the lowest used channel (the codec)'); return r; };
    const R = await sizeByRenders(mR, assetA, { jobs: 1, evidenceDir: null }, { make: makeR, render: sR.render }), r3 = R.belowTarget?.find((b) => b.texture === 3);
    ok(r3?.result === 'kept' && r3.why?.startsWith('the halved copy has quality flags') && sizesOf(R)[3] === 1024 && R.flags.length === 0, `below target: a half another check flags is not kept (${JSON.stringify(R.belowTarget?.map((b) => [b.texture, b.result, b.why]))}; sizes ${JSON.stringify(sizesOf(R))}; flags ${R.flags.join('; ')})`);
  }
  // the same through processModel and renderModel, with a stand-in for Blender that shows the base color flat on
  // screen (the four sides: the whole texture at the render size; the near view: its middle half at that size), on
  // a 1 m quad with 512 px textures seen from 20 m (auto: base color 128 px, normal map 64; the base color without
  // RDO, so that its codec loss is a natural texture's rather than this pattern's): near_view false
  // renders and judges no near view, and the step-up decides the same with --jobs 1 and 2, whose KTX2 encodes
  // use different --threads
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const W = 512, bc = Buffer.alloc(W * W * 3), nm = Buffer.alloc(W * W * 3);
      for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
        const v = 128 + 40 * Math.sin((2 * Math.PI * x) / 10) * Math.sin((2 * Math.PI * y) / 10) + 20 * Math.sin((2 * Math.PI * (x + y)) / 64), i = (y * W + x) * 3;
        bc[i] = Math.round(v); bc[i + 1] = Math.round(v * 0.9 + 12); bc[i + 2] = Math.round(255 - v * 0.6);
        nm[i] = Math.round(128 + 30 * Math.sin((2 * Math.PI * x) / 16)); nm[i + 1] = Math.round(128 + 30 * Math.cos((2 * Math.PI * y) / 16)); nm[i + 2] = 240;
      }
      const d = new Document(); const b = d.createBuffer();
      const acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(b);
      const png = async (raw) => new Uint8Array(await sharp(raw, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer());
      const mat = d.createMaterial('quad').setBaseColorTexture(d.createTexture('bc').setImage(await png(bc)).setMimeType('image/png')).setNormalTexture(d.createTexture('n').setImage(await png(nm)).setMimeType('image/png'));
      const prim = d.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))).setAttribute('NORMAL', acc('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]))).setIndices(acc('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3]))).setMaterial(mat);
      d.createScene('s').addChild(d.createNode('quad').setMesh(d.createMesh('quad').addPrimitive(prim)));
      await fsp.writeFile(path.join(dir, 'quad.glb'), await (await getIO()).writeBinary(d));
      const f = path.join(dir, 'quad.yaml');
      await fsp.writeFile(f, 'schema: aetherwild-web-export/1\nout_dir: out\nmodels:\n  - { id: quad, source: quad.glb, before_first_play: true, seen_from_m: 20, textures: { baseColor: { rdo: false } } }\n');
      const asset = (await loadConfig(f, {})).models[0];
      // the stand-in for Blender: each view of each copy, from its base color as the tool resizes a color texture
      const jobsRun = [], jobDirs = [];
      let blank = null; // a view every copy renders empty (X9)
      const writeRenders = async (jobFile, mark = null) => {
        const job = JSON.parse(await fsp.readFile(jobFile, 'utf8'));
        jobsRun.push(job.near ? 'near' : 'sides');
        jobDirs.push({ dir: job.out_dir, empty: (await fsp.readdir(job.out_dir)).length === 0 });
        const views = job.near ? [`${job.near.side}-near`] : RENDER_SIDES.map(([sd]) => `${sd}-full`);
        for (const [label, file] of job.jobs) {
          const img = Buffer.from((await (await getIO()).read(file)).getRoot().listMaterials()[0].getBaseColorTexture().getImage());
          const { width: w, height: h } = await sharp(img).metadata();
          for (const view of views) {
            if (view === blank) { await sharp({ create: { width: job.size, height: job.size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toFile(path.join(job.out_dir, `${label}-${view}.png`)); continue; }
            let pipe = sharp(img).removeAlpha();
            if (job.near) pipe = pipe.extract({ left: w / 4, top: h / 4, width: w / 2, height: h / 2 });
            const same = (job.near ? w / 2 : w) === job.size;
            const out = same ? pipe : pipe.pipelineColourspace('scrgb').resize({ width: job.size, height: job.size, fit: 'fill', kernel: 'lanczos3' }).toColourspace('srgb');
            await out.ensureAlpha().png().toFile(path.join(job.out_dir, `${label}-${view}.png`));
          }
        }
        await fsp.writeFile(path.join(job.out_dir, job.report), JSON.stringify({ jobs: Object.fromEntries(job.jobs.map(([l]) => [l, { views }])), views: Object.fromEntries(views.map((v) => [v, { px_per_m: 100 }])), details: {}, mark }));
      };
      // what Blender prints when the render script ran to its end
      const renderJob = async (jobFile) => { await writeRenders(jobFile); return { stdout: 'Blender quit\nRENDER-DONE\n', stderr: '' }; };
      const ctxOf = (jobs) => ({ jobs, tmpDir: dir, cacheDir: null, evidenceDir: null, crops: false, keepTextures: false, renderSize: 256, ktx2Float: false, render: DEFAULT_RENDER, renderJob });
      const first = async (a, ctx) => { const m = await processModel(a, ctx); if (!m.ok) throw new Error(m.errors.slice(0, 2).join('; ')); await renderModel(m, a, ctx); m.ok = m.errors.length === 0; return m; };
      // near_view false: one render job, the four sides only, no near view judged
      jobsRun.length = 0;
      const off = await first({ ...asset, nearView: false }, ctxOf(1));
      const offJobs = [...jobsRun];
      jobsRun.length = 0;
      const on = await first(asset, ctxOf(1));
      ok(offJobs.join() === 'sides' && off.renderCheck.nearView === false && off.renderCheck.near.view === null && !Object.keys(off.renderMetrics).some((v) => viewKind(v) === 'near') && off.renderCheck.judged.length === 4 && off.renderCheck.judged.every((v) => viewKind(v) === 'full'), `near_view false: no near view rendered or judged (jobs ${offJobs}; judged ${off.renderCheck.judged})`);
      ok(jobsRun.join() === 'sides,near' && on.renderCheck.near.view === 'front-near' && on.renderCheck.judged.includes('front-near'), `near_view true: the near view is rendered and judged (jobs ${jobsRun}; judged ${on.renderCheck.judged})`);
      const start = Object.fromEntries(on.textures.map((t) => [t.slots[0], t.size[0]]));
      ok(start.baseColorTexture === 128 && start.normalTexture === 64 && viewsBelow(on.renderMetrics, { ssimY: QUALITY.render.halveSsimY, psnr: QUALITY.render.halvePsnr }).length === 5, `the quad at auto's sizes: 128 / 64 px, every view below the margin (${JSON.stringify(start)}; ${JSON.stringify(Object.fromEntries(Object.entries(on.renderMetrics).map(([v, m]) => [v, m.sourceVsWeb])))})`);
      // the step-up: with the near view (which the stand-in shows magnified twice, so only the source's size passes
      // it) the base color doubles twice, to its source's 512 px, and the normal map, doubled with it and not seen,
      // is halved back to 64; with --jobs 1 and 2 the same rounds, trials, sizes, scores and decoded textures
      const decide = async (jobs, a, m0) => {
        const ctx = ctxOf(jobs), m = m0 || await first(a, ctx);
        const r = await sizeByRenders(m, a, ctx);
        const pixels = [];
        for (const di of r.decodedImages) pixels.push(sha256((await sharp(di.file).raw().toBuffer())));
        const fin = Object.fromEntries(r.textures.map((t) => [t.slots[0], `${t.size[0]} ${t.sizeDecision.by}`]));
        const trials = [...r.stepUp.rounds.map((x) => `round ${x.round} ${x.doubled.map((dd) => `${dd.texture}:${dd.from}->${dd.to}`).join(' ')}: ${x.result}`), ...r.stepUp.halvingBack.map((h) => `back ${h.texture}:${h.from}->${h.tried} ${h.result}`)];
        return { r, fin, trials, key: JSON.stringify([trials, r.stepUp.rounds.map((x) => x.views), r.stepUp.halvingBack.map((h) => h.views), fin, r.renderMetrics, pixels]) };
      };
      const j1 = await decide(1, asset, on), j2 = await decide(2, asset);
      ok(j1.r.stepUp.result === 'reached the margin in round 2' && j1.fin.baseColorTexture === '512 step-up' && j1.fin.normalTexture === '64 auto' && j1.trials.slice(2).join() === 'back 0:512->256 kept,back 1:256->128 halved,back 1:128->64 halved' && j1.r.flags.length === 0, `the quad's step-up with the near view: base color 128 -> 512 px in two rounds, the normal map taken back (${j1.r.stepUp.result}; ${JSON.stringify(j1.fin)}; ${j1.trials.join(' | ')})`);
      ok(j1.key === j2.key, `the quad's step-up: the same with --jobs 1 and 2 (${j1.trials.join(' | ')} || ${j2.trials.join(' | ')})`);
      // near_view false: the four sides alone pass at 256 px, so the step-up stops there
      const nf = await decide(1, { ...asset, nearView: false }, off);
      ok(nf.r.stepUp.result === 'reached the margin in round 1' && nf.fin.baseColorTexture === '256 step-up' && nf.fin.normalTexture === '64 auto' && nf.trials.join() === 'round 1 0:128->256 1:64->128: every judged view at or above the margin,back 0:256->128 kept,back 1:128->64 halved' && !Object.keys(nf.r.renderMetrics).some((v) => viewKind(v) === 'near'), `the quad's step-up without the near view: base color 128 -> 256 px (${nf.r.stepUp.result}; ${JSON.stringify(nf.fin)}; ${nf.trials.join(' | ')})`);
      // stale renders (X1): every render job renders into a fresh, empty folder of its own in the run's temporary
      // folder, and its files reach the evidence folder only once it finished; a job that fails fails the renders,
      // however many renders and reports an earlier run left in the evidence folder under the names a job writes
      const evDir = path.join(dir, 'evidence'), keptDir = path.join(evDir, 'quad', 'renders');
      jobDirs.length = 0;
      const good = await first(asset, { ...ctxOf(1), evidenceDir: evDir });
      const freshDirs = jobDirs.length === 2 && jobDirs.every((j) => j.empty && isInside(path.resolve(j.dir), path.resolve(dir)) && !isInside(path.resolve(j.dir), path.resolve(evDir))) && jobDirs[0].dir !== jobDirs[1].dir;
      const keptOf = async () => Object.fromEntries(await Promise.all((await fsp.readdir(keptDir)).map(async (f) => [f, sha256(await fsp.readFile(path.join(keptDir, f)))])));
      const kept0 = await keptOf();
      ok(good.ok && freshDirs && 'render-report-sides.json' in kept0 && 'ktx2-front-full.png' in kept0 && 'source-front-near.png' in kept0, `render jobs: each in a fresh, empty folder inside the run's temporary folder, copied to the evidence folder once it finished (${JSON.stringify(jobDirs)}; evidence: ${Object.keys(kept0).length} files)`);
      const m0 = await processModel(asset, { ...ctxOf(1), evidenceDir: evDir });
      const failing = {
        'writes nothing and says nothing (Blender exited 0 without running the script to its end)': async () => ({ stdout: 'Blender quit\n', stderr: '' }),
        'exits with an error (the script raised, with --python-exit-code 1)': async () => { throw new Error('Blender ... failed (1): RuntimeError: stand-in'); },
        'says RENDER-DONE but writes nothing': async () => ({ stdout: 'RENDER-DONE\n', stderr: '' }),
        'writes every render and its report but never says RENDER-DONE': async (jobFile) => { await writeRenders(jobFile, 'no RENDER-DONE'); return { stdout: 'Blender quit\n', stderr: '' }; },
      };
      for (const [what, job] of Object.entries(failing)) {
        let why = null;
        try { await renderModel(m0, asset, { ...ctxOf(1), evidenceDir: evDir, renderJob: job }); } catch (x) { why = x.message.split('\n')[0]; }
        const kept1 = await keptOf();
        ok(why && m0.renderMetrics === undefined && JSON.stringify(kept1) === JSON.stringify(kept0), `a render job that ${what} fails the renders, and no earlier report or render is read or replaced (${why ?? `passed: scores ${JSON.stringify(m0.renderMetrics)}`}; evidence ${JSON.stringify(kept1) === JSON.stringify(kept0) ? 'unchanged' : 'changed'})`);
      }
      // through main (X1): a render job that fails at the start sizes, without and with --allow-quality-flags (main
      // with renders on needs every tool, Blender included, as the command line does)
      if (Object.values(TOOLS).every(Boolean)) {
        const said = [], put = process.stderr.write, say = console.log;
        const quiet = async (fn) => { said.length = 0; process.stderr.write = (s) => { said.push(String(s)); return true; }; console.log = (...x) => { said.push(`${x.join(' ')}\n`); }; try { return await fn(); } finally { process.stderr.write = put; console.log = say; } };
        const boom = async () => { throw new Error('Blender ... failed (1): RuntimeError: stand-in'); };
        const outQ = path.join(dir, 'out');
        const c4 = await quiet(() => main([f, '--jobs', '1'], { renderJob: boom }));
        const t4 = said.join(''), none4 = !fs.existsSync(outQ);
        const c0 = await quiet(() => main([f, '--jobs', '1', '--allow-quality-flags'], { renderJob: boom }));
        const t0 = said.join('');
        let flags0 = null; try { flags0 = JSON.parse(fs.readFileSync(path.join(outQ, 'manifest.json'), 'utf8')).files.find((e) => e.id === 'quad')?.quality_flags ?? []; } catch { /* not written */ }
        const lines = (t) => t.split('\n').filter((l) => /FAILED|FLAGGED|written anyway|render check not run|render failed/.test(l)).map((l) => l.trim().slice(0, 160)).join(' | ');
        const msg = `main: a render job that fails at the start sizes (exit ${c4}, ${none4 ? 'nothing written' : 'written'}: ${lines(t4)}; with --allow-quality-flags exit ${c0}, manifest flags ${JSON.stringify(flags0)}: ${lines(t0)})`;
        ok(c4 === 1 && none4 && t4.includes('FAILED: quad') && t4.includes('render failed quad: Blender ... failed (1): RuntimeError: stand-in') && c0 === 1 && flags0 === null && t0.includes('FAILED: quad'), msg);
        await fsp.rm(outQ, { recursive: true, force: true });
      }
      // a judged view in which neither the source's render nor the web copy's shows a pixel (X9): flagged; the step-up and
      // the halvings decide as without it, and the model keeps the flag
      blank = 'left-full';
      const e9 = await decide(1, asset);
      blank = null;
      const empty = e9.r.flags.filter((f) => isEmptyViewFlag(f));
      ok(empty.length === 1 && empty[0].startsWith('render left-full: the view shows nothing') && e9.r.flags.length === 1 && JSON.stringify(e9.fin) === JSON.stringify(j1.fin) && e9.r.stepUp.result === j1.r.stepUp.result && e9.r.stepUp.start.judged === 4 && !('left-full' in e9.r.stepUp.start.views), `an empty judged view: flagged, and the trials decide as without it and keep the flag (${e9.r.flags.join(' | ')}; ${e9.r.stepUp.result}; ${JSON.stringify(e9.fin)})`);
      // and the below-target trial (X9): seen from 2 m the quad's 512 px base color is below its texel target, so auto
      // keeps the source's size and one halving is tried; with the near view off, the four sides keep the margin at
      // 256 px, so it is halved, with the empty view as without it, and the model keeps that view's flag
      const below = { ...asset, seenFromM: 2, nearView: false };
      const bt0 = await decide(1, below);
      blank = 'left-full';
      const bt9 = await decide(1, below);
      blank = null;
      const btOf = (x) => x.r.belowTarget?.find((b) => b.slots.includes('baseColorTexture'));
      const [b0, b9] = [btOf(bt0), btOf(bt9)], empty9 = bt9.r.flags.filter((f) => isEmptyViewFlag(f));
      ok(b0?.result === 'halved' && b0.tried === 256 && bt0.fin.baseColorTexture === '256 halving' && !bt0.r.flags.length && b9?.result === 'halved' && JSON.stringify(bt9.fin) === JSON.stringify(bt0.fin) && empty9.length === 1 && empty9[0].startsWith('render left-full: the view shows nothing') && bt9.r.flags.length === 1, `below target with an empty judged view: halved as without it, and the flag kept (without: ${b0 ? `${b0.result}${b0.why ? ` (${b0.why})` : ''}` : 'no trial'}, ${JSON.stringify(bt0.fin)}; with: ${b9 ? `${b9.result}${b9.why ? ` (${b9.why})` : ''}` : 'no trial'}, ${JSON.stringify(bt9.fin)}; flags ${bt9.r.flags.join(' | ') || 'none'})`);
    } catch (x) { fails.push(`the step-up through processModel and renderModel: ${x.stack?.split('\n').slice(0, 3).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // the manifest's own size (OBS-1): stated exactly where its byte count crosses from four digits to five on the
  // way (the text stating zeros is 9,995 bytes), and where a stand-in Brotli size does (9,997, 10,000 and then
  // 10,001 B as the size it states has one, four and five digits), and where it crosses on the very try that the
  // stated Brotli size settles (a stand-in that always gives 1,234 B: 10,002 B, which a single fitting step misses);
  // with a stand-in for Brotli whose two sizes take turns below 100 spaces of padding it settles at 100 (the
  // earlier search stopped at 64); where nothing settles the statement says it is approximate, and its byte count
  // is still exact
  {
    const rows = (n) => Array.from({ length: n }, (_, i) => ({ id: `asset.${i}`, bytes: (i * 2654435761) % 1000003, sha256: sha256(Buffer.from(`row ${i}`)) }));
    const buildOf = (files, fill = '') => (m) => ({
      totals: {
        before_first_play: { bytes: 376712357 + m.bytes, brotli_bytes: 372868587 + m.brotli, served_bytes: 372868587 + Math.min(m.bytes, m.brotli) },
        manifest: { bytes: m.bytes, brotli_bytes: m.brotli, exact: m.exact ? undefined : false, padding: m.pad ? ' '.repeat(m.pad) : undefined },
      },
      files, fill,
    });
    const zeros = (build) => Buffer.byteLength(JSON.stringify(build({ bytes: 0, brotli: 0, pad: 0, exact: true }), null, 2) + '\n');
    const files = rows(60), build = buildOf(files, 'x'.repeat(9995 - zeros(buildOf(files))));
    const r = await manifestBytes(build, 11), t = JSON.parse(r.text).totals;
    const realBrotli = await brotliSize(Buffer.from(r.text), 11);
    ok(zeros(build) === 9995 && r.exact && r.bytes >= 10000 && r.bytes === Buffer.byteLength(r.text) && t.manifest.bytes === r.bytes && t.manifest.brotli_bytes === r.brotli && r.brotli === realBrotli && t.before_first_play.bytes === 376712357 + r.bytes && t.before_first_play.served_bytes === 372868587 + r.brotli, `manifestBytes: the size settles across a digit boundary (from ${zeros(build)} B stating zeros: ${r.bytes} B, Brotli ${r.brotli} B stated, ${realBrotli} B real, padding ${r.pad}, exact ${r.exact})`);
    const once = await manifestBytes(build, 11, async () => 1234), ot = JSON.parse(once.text).totals;
    ok(once.exact && once.pad === 0 && once.bytes === 10002 && once.bytes === Buffer.byteLength(once.text) && ot.manifest.bytes === once.bytes && ot.before_first_play.bytes === 376712357 + once.bytes, `manifestBytes: the byte count crosses from four digits to five on the try the stated Brotli size settles (${once.bytes} B stated, ${Buffer.byteLength(once.text)} B real, padding ${once.pad})`);
    const turns = (from) => async (buf) => { const s = JSON.parse(buf.toString()).totals.manifest; return (s.padding?.length ?? 0) >= from ? 5000 : s.brotli_bytes === 5000 ? 5001 : 5000; };
    const small = buildOf(rows(3));
    const digits = async (buf) => 9996 + String(JSON.parse(buf.toString()).totals.manifest.brotli_bytes).length;
    const cross = await manifestBytes(small, 11, digits), cs = JSON.parse(cross.text).totals;
    ok(cross.exact && cross.pad === 0 && cross.brotli === 10001 && cs.manifest.brotli_bytes === 10001 && cs.manifest.bytes === cross.bytes && cross.bytes === Buffer.byteLength(cross.text) && cs.before_first_play.brotli_bytes === 372868587 + 10001, `manifestBytes: a Brotli size that crosses from four digits to five settles (${JSON.stringify(cs.manifest)}; ${cross.bytes} B, padding ${cross.pad}, exact ${cross.exact})`);
    const late = await manifestBytes(small, 11, turns(100)), never = await manifestBytes(small, 11, turns(Infinity)), ns = JSON.parse(never.text).totals.manifest;
    ok(late.exact && late.pad === 100 && late.brotli === 5000 && late.bytes === Buffer.byteLength(late.text) && JSON.parse(late.text).totals.manifest.brotli_bytes === 5000, `manifestBytes: a size that settles only past 64 spaces of padding is found (padding ${late.pad}, exact ${late.exact})`);
    ok(!never.exact && never.pad === 0 && ns.exact === false && ns.padding === undefined && ns.bytes === Buffer.byteLength(never.text) && never.bytes === ns.bytes, `manifestBytes: no settled size leaves the statement approximate, with its byte count exact (${JSON.stringify(ns)}; ${never.bytes} B)`);
  }
  // the run's own manifest (X20): manifestBuilder, which the run uses, through manifestBytes, with node names that
  // aren't ASCII (rêve, Flügel: more bytes than characters) and with real Brotli, then with a stand-in Brotli that
  // never settles and whose last size, measured once the text says exact: false, has two more digits than the ones
  // before; both times the raw, Brotli and served totals of web and before_first_play are the entries' sums plus the
  // manifest's own stated sizes, and the stated byte count is the text's
  {
    const gpu = (c) => ({ compressed: c, bc1_bc3: c / 2, rgba8: c * 4 });
    const files = [
      { id: 'reve', kind: 'model', path: 'reve.glb', bytes: 81234, brotli_bytes: 80011, served_bytes: 80011, sha256: 'a'.repeat(64), before_first_play: true, plain: { path: 'plain/reve.glb', bytes: 200111, brotli_bytes: 150222, served_bytes: 150222, sha256: 'b'.repeat(64) }, gpu_bytes: gpu(1398128), nodes: ['rêve', 'Flügel', 'Tür'], source: { path: 'art/rêve.glb', sha256: 'c'.repeat(64), bytes: 300000 } },
      { id: 'chime', kind: 'sound', path: 'chime.m4a', bytes: 12000, brotli_bytes: 12100, served_bytes: 12000, sha256: 'd'.repeat(64), before_first_play: false, plain: { path: 'plain/chime.wav', bytes: 96044, brotli_bytes: 80000, served_bytes: 80000, sha256: 'e'.repeat(64) }, mp3: { path: 'plain/chime.mp3', bytes: 9000, brotli_bytes: 8990, served_bytes: 8990, sha256: 'f'.repeat(64) } },
      { id: 'routes', kind: 'file', path: 'routes.json', bytes: 5000, brotli_bytes: 900, served_bytes: 900, sha256: '1'.repeat(64), before_first_play: true },
    ];
    const build = manifestBuilder({ files, missing: [], generated: '2026-11-02T12:00:00.000Z', toolSha: '2'.repeat(64), versions: { node: process.version }, config: { path: 'tools/art/export-example.yaml', sha256: '3'.repeat(64) }, bq: 11, ktx2FloatDir: null });
    const sums = (list) => ({ bytes: list.reduce((s, e) => s + e.bytes, 0), brotli: list.reduce((s, e) => s + e.brotli_bytes, 0), served: list.reduce((s, e) => s + e.served_bytes, 0) });
    const totalsOk = (text) => {
      const j = JSON.parse(text), t = j.totals, m = t.manifest, out = [];
      if (m.bytes !== Buffer.byteLength(text)) out.push(`stated ${m.bytes} B, the text is ${Buffer.byteLength(text)} B`);
      for (const [g, list] of [['web', files], ['before_first_play', files.filter((e) => e.before_first_play)]]) {
        const s = sums(list), x = t[g];
        if (x.bytes !== s.bytes + m.bytes || x.brotli_bytes !== s.brotli + m.brotli_bytes || x.served_bytes !== s.served + Math.min(m.bytes, m.brotli_bytes) || x.files !== list.length + 1) out.push(`${g}: ${JSON.stringify(x)}`);
      }
      return out;
    };
    const r = await manifestBytes(build, 11), realBrotli = await brotliSize(Buffer.from(r.text), 11), rt = JSON.parse(r.text).totals;
    const bad = totalsOk(r.text);
    ok(r.text.length < r.bytes && r.exact && r.bytes === Buffer.byteLength(r.text) && rt.manifest.brotli_bytes === realBrotli && r.brotli === realBrotli && !bad.length && rt.web.gpu_bytes.compressed === 1398128 && rt.before_first_play.files === 3 && rt.sound_copies.mp3.bytes === 9000, `manifestBuilder through manifestBytes: names that aren't ASCII, real Brotli (${r.bytes} B for ${r.text.length} characters, Brotli ${r.brotli} B stated, ${realBrotli} B real; ${bad.join('; ') || 'totals add up'})`);
    const longLast = async (buf) => { const s = JSON.parse(buf.toString()).totals.manifest; return s.exact === false ? 123456 : s.brotli_bytes === 5000 ? 5001 : 5000; };
    const ap = await manifestBytes(build, 11, longLast), at = JSON.parse(ap.text).totals, badAp = totalsOk(ap.text);
    ok(!ap.exact && at.manifest.exact === false && at.manifest.brotli_bytes === 123456 && ap.bytes === Buffer.byteLength(ap.text) && !badAp.length, `manifestBuilder through manifestBytes: a last Brotli size with more digits once exact is false is stated, and the byte count still fits it (${JSON.stringify({ bytes: at.manifest.bytes, brotli_bytes: at.manifest.brotli_bytes, exact: at.manifest.exact })}, text ${Buffer.byteLength(ap.text)} B; ${badAp.join('; ') || 'totals add up'})`);
  }
  // Blender's exit status (X1): with the arguments runRenderJob gives it, a render script that raises makes Blender
  // exit with an error (without --python-exit-code 1 it exits 0)
  if (TOOLS.blender) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const py = path.join(dir, 'raises.py'), job = path.join(dir, 'job.json');
      await fsp.writeFile(py, 'import bpy\nraise RuntimeError("selftest: the render script raised")\n');
      await fsp.writeFile(job, '{}');
      let why = null;
      try { await runRenderJob(py, job, {}); } catch (x) { why = x.message; }
      ok(why && why.includes('failed (1)'), `runRenderJob: a render script that raises makes Blender exit with an error (${why ? why.split('\n').slice(-2).join(' ').slice(0, 160) : 'Blender exited 0'})`);
    } catch (x) { fails.push(`Blender's exit status: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // a close view's aim (X23), in Blender with the render script: a collision shell just above the ground is never in
  // the way (the old aim stepped past it and past the ground with it, landed on the culled back of the rock below, and
  // the view showed nothing), a face the render culls from behind is looked through, and a double-sided one is not
  if (TOOLS.blender) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const io = await getIO();
      // a 60 m square at height y (glTF's up), facing up or down, drawn from one side or both, and mirrored (its node's
      // scale -1 along x, a negative determinant) or not
      const square = (d, b, name, y, faceUp, twoSided, mirrored = false) => {
        const acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(b);
        const prim = d.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array([-30, y, 30, 30, y, 30, 30, y, -30, -30, y, -30]))).setIndices(acc('SCALAR', new Uint16Array(faceUp ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]))).setMaterial(d.createMaterial(name).setBaseColorFactor([0.6, 0.5, 0.4, 1]).setDoubleSided(twoSided));
        return d.createNode(name).setMesh(d.createMesh(name).addPrimitive(prim)).setScale(mirrored ? [-1, 1, 1] : [1, 1, 1]);
      };
      // the left close view of the squares: its aim's height and the share of its pixels the render drew
      const closeView = async (name, parts) => {
        const d = new Document(); const b = d.createBuffer(); const s = d.createScene('s');
        for (const p of parts) s.addChild(square(d, b, ...p));
        const glb = path.join(dir, `${name}.glb`), out = path.join(dir, `out-${name}`), job = path.join(dir, `${name}.json`), py = path.join(dir, 'render.py');
        await fsp.writeFile(glb, await io.writeBinary(d));
        await fsp.writeFile(py, BLENDER_SCRIPT);
        await fsp.writeFile(job, JSON.stringify({ size: 64, hdri: null, sun: 2.0, details: [], px_per_unit: 20, metres_per_unit: 1, sides: [RENDER_SIDES[1]], jobs: [['source', glb]], out_dir: out, report: 'report.json' }));
        const ran = await runRenderJob(py, job, {});
        if (!/^RENDER-DONE$/m.test(String(ran?.stdout ?? ''))) throw new Error(`${name}: the render script did not finish`);
        const v = JSON.parse(await fsp.readFile(path.join(out, 'report.json'), 'utf8')).views?.['left-close'];
        if (!v) throw new Error(`${name}: the report has no left-close view`);
        const { data } = await rgbaOf(path.join(out, 'source-left-close.png'));
        let drawn = 0;
        for (let i = 3; i < data.length; i += 4) if (data[i] > 0) drawn++;
        return { z: v.target[2], drawn: drawn / (data.length / 4) };
      };
      // the ground facing up, its collision shell 1 mm above it, the rock 5 m below facing down
      const a = await closeView('shell', [['ground', 0, true, false], ['ground.collision', 0.001, true, false], ['rock', -5, false, false]]);
      ok(Math.abs(a.z) < 1e-3 && a.drawn > 0.99, `close view's aim: a collision shell just above the ground isn't in the way (aimed at height ${round(a.z, 4)}, the ground is at 0; ${round(a.drawn * 100, 1)}% of the view drawn)`);
      // the same, with two squares above the ground seen from behind: at 3 m one culled from behind, at 2 m one drawn from both sides
      const c = await closeView('backs', [['ground', 0, true, false], ['rock', -5, false, false], ['culled', 3, false, false], ['drawn', 2, false, true]]);
      ok(Math.abs(c.z - 2) < 1e-3, `close view's aim: a face culled from behind is looked through and a double-sided one is not (aimed at height ${round(c.z, 4)}, the double-sided square is at 2)`);
      // mirrored squares (glTF: a negative determinant makes the clockwise faces the front ones): first what the render
      // draws, a mirrored single-sided square facing up seen from above with nothing behind it; then the aim, with a
      // mirrored one facing down at 3 m (culled from above) and a mirrored one facing up at 2 m (drawn)
      const m = await closeView('mirror-draw', [['mirrored', 2, true, false, true]]);
      ok(m.drawn > 0.99, `close view's render: a mirrored single-sided square is drawn from its front (${round(m.drawn * 100, 1)}% of the view drawn)`);
      const n = await closeView('mirror-aim', [['ground', 0, true, false], ['rock', -5, false, false], ['m-culled', 3, false, false, true], ['m-drawn', 2, true, false, true]]);
      ok(Math.abs(n.z - 2) < 1e-3, `close view's aim: under a mirror, the face culled from behind is looked through and the drawn one is not (aimed at height ${round(n.z, 4)}, the drawn mirrored square is at 2)`);
    } catch (x) { fails.push(`a close view's aim: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // the resize cache (X2): two .gltf sources with the same JSON whose separate image differs get different keys, so
  // each gets its own resize
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const io = await getIO(), W = 64;
      const checker = async (rgb) => {
        const raw = Buffer.alloc(W * W * 3);
        for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const on = ((x >> 3) + (y >> 3)) & 1, i = (y * W + x) * 3; for (let c = 0; c < 3; c++) raw[i + c] = on ? rgb[c] : 255; }
        return sharp(raw, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer();
      };
      const gltfWith = async (sub, rgb) => {
        const d = new Document(); const b = d.createBuffer().setURI('quad.bin');
        const acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(b);
        const tex = d.createTexture('cloth').setImage(new Uint8Array(await checker(rgb))).setMimeType('image/png').setURI('cloth.png');
        const prim = d.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]))).setIndices(acc('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3]))).setMaterial(d.createMaterial('m').setBaseColorTexture(tex));
        d.createScene('s').addChild(d.createNode('quad').setMesh(d.createMesh('quad').addPrimitive(prim)));
        const f = path.join(dir, sub, 'hero.gltf');
        await fsp.mkdir(path.dirname(f), { recursive: true });
        await io.write(f, d);
        return f;
      };
      const red = await gltfWith('a', [220, 30, 30]), blue = await gltfWith('b', [30, 30, 220]);
      const sameJson = sha256(await fsp.readFile(red)) === sha256(await fsp.readFile(blue)) && !(await fsp.readFile(path.join(dir, 'a', 'cloth.png'))).equals(await fsp.readFile(path.join(dir, 'b', 'cloth.png')));
      const cacheDir = path.join(dir, 'cache');
      const assetOf = (source) => ({ id: 'hero', source, textures: DEFAULT_TEXTURE, geometry: DEFAULT_GEOMETRY, expectNodes: [], expectMarkers: [], detailViews: [], manifestExtras: 'all', quality: QUALITY, renderCheck: 'close', seenFromM: DEFAULT_SEEN_FROM_M, sizeM: null });
      const ctx = { jobs: 1, tmpDir: dir, cacheDir, evidenceDir: null, crops: false, keepTextures: false, renderSize: 256, ktx2Float: false, render: DEFAULT_RENDER };
      const ra = await processModel(assetOf(red), ctx), rb = await processModel(assetOf(blue), ctx);
      // blue minus red in the plain copy's texture: the resize each copy was made from
      const tint = async (r) => { const st = await sharp(Buffer.from((await io.read(r.files.plain)).getRoot().listTextures()[0].getImage())).stats(); return round(st.channels[2].mean - st.channels[0].mean, 1); };
      const resizes = (await fsp.readdir(cacheDir)).filter((f) => f.endsWith('.png'));
      const [ta, tb] = [await tint(ra), await tint(rb)];
      ok(sameJson && ra.ok && rb.ok && resizes.length === 2 && ta < -50 && tb > 50, `resize cache: two .gltf sources with the same JSON and different image bytes get different keys (same JSON, different images: ${sameJson}; ${resizes.length} resizes cached; blue minus red ${ta} and ${tb}; ${[...ra.errors, ...rb.errors].slice(0, 2).join('; ')})`);
    } catch (x) { fails.push(`the resize cache with .gltf images: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // publishing (X3): every file under a temporary name beside its place, then each renamed, the manifest last
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const out = path.join(dir, 'out'), src = path.join(dir, 'src');
      await fsp.mkdir(path.join(out, 'plain'), { recursive: true }); await fsp.mkdir(src);
      for (const [rel, text] of [['a.glb', 'old a'], ['plain/a.glb', 'old plain a'], ['manifest.json', '{"old":true}\n'], ['notes.txt', 'not the export\'s']]) await fsp.writeFile(path.join(out, rel), text);
      for (const n of ['a', 'pa', 'b']) await fsp.writeFile(path.join(src, n), `new ${n}`);
      // every name in out_dir (dot names included), with its bytes' sha256, a folder as dir, a link as its target
      const listing = async () => {
        const o = {};
        const walk = async (d, rel = '') => {
          for (const e of (await fsp.readdir(d, { withFileTypes: true })).sort((x, y) => (x.name < y.name ? -1 : 1))) {
            const r = rel ? `${rel}/${e.name}` : e.name, p = path.join(d, e.name);
            if (e.isSymbolicLink()) o[r] = `link to ${await fsp.readlink(p)}`;
            else if (e.isDirectory()) { o[`${r}/`] = 'dir'; await walk(p, r); } else o[r] = sha256(await fsp.readFile(p));
          }
        };
        await walk(out);
        return o;
      };
      const items = (manifest = 'manifest.json') => [{ rel: 'a.glb', from: path.join(src, 'a') }, { rel: 'plain/a.glb', from: path.join(src, 'pa') }, { rel: 'sub/b.glb', from: path.join(src, 'b') }, { rel: manifest, text: '{"new":true}\n' }];
      const before = JSON.stringify(await listing());
      // a copy that fails on the third file (the disk is full, say): out_dir as it was, nothing left behind
      let e1 = null;
      try { await publish(out, items(), { copy: async (from, to) => { if (from.endsWith(`${path.sep}b`)) throw new Error('ENOSPC: no space left on device (stand-in)'); await fsp.copyFile(from, to); } }); } catch (x) { e1 = x; }
      const after1 = JSON.stringify(await listing());
      ok(e1?.publishPhase === 'staging' && e1.renamed === 0 && after1 === before, `publish: a copy that fails leaves out_dir byte for byte as it was, with no temporary file or folder left (${e1 ? `${e1.publishPhase}, ${e1.message}` : 'no error'}; ${after1 === before ? 'unchanged' : `${before} -> ${after1}`})`);
      // a stop (Ctrl-C) while the files are written: what onStop runs removes the temporary files at once
      let e2 = null, atStop = null;
      try {
        await publish(out, items(), { copy: async (from, to) => { await fsp.copyFile(from, to); if (from.endsWith(`${path.sep}pa`)) { for (const f of [...onStop].reverse()) f(); atStop = JSON.stringify(await listing()); throw new Error('stopped (stand-in)'); } } });
      } catch (x) { e2 = x; }
      ok(e2?.publishPhase === 'staging' && atStop === before && JSON.stringify(await listing()) === before, `publish: a stop while the files are written leaves out_dir as it was (${atStop === before ? 'unchanged at the stop' : `at the stop: ${atStop}`})`);
      // a stop between the renames (here the second fails): the files renamed so far are new, the manifest, renamed
      // last, is still the old one, and no temporary file is left
      let e3 = null, n = 0;
      try { await publish(out, items(), { rename: async (a, b) => { if (++n === 2) throw new Error('stopped (stand-in)'); await fsp.rename(a, b); } }); } catch (x) { e3 = x; }
      const after3 = await listing();
      ok(e3?.publishPhase === 'renaming' && e3.renamed === 1 && after3['a.glb'] === sha256('new a') && after3['plain/a.glb'] === sha256('old plain a') && after3['manifest.json'] === sha256('{"old":true}\n') && !('sub/' in after3) && !Object.keys(after3).some((k) => k.includes('.export-tmp-')), `publish: a stop between the renames leaves the files renamed so far new under the old manifest, and no temporary file (${JSON.stringify(after3)})`);
      // a manifest in a folder of its own that isn't there yet: made, and everything published
      let done = null, e4 = null;
      try { done = await publish(out, items('metadata/manifest.json')); } catch (x) { e4 = x; }
      const after4 = await listing();
      ok(!e4 && done?.files === 4 && after4['a.glb'] === sha256('new a') && after4['plain/a.glb'] === sha256('new pa') && after4['sub/b.glb'] === sha256('new b') && after4['metadata/manifest.json'] === sha256('{"new":true}\n') && after4['notes.txt'] === sha256('not the export\'s') && !Object.keys(after4).some((k) => k.includes('.export-tmp-')), `publish: a manifest in a new folder is published with the rest, and other files are left alone (${e4 ? `failed: ${e4.message}` : JSON.stringify(after4)})`);
      // a file or link already under a temporary name (Codex's review, 2026-11-06), here a link to a file outside
      // out_dir where the manifest's temporary file goes, and then one where a copied file's goes: nothing is written
      // through it, it is left alone, the temporary files this run made are removed, and out_dir is as it was
      {
        const outside = path.join(dir, 'outside.txt');
        await fsp.writeFile(outside, 'not the export\'s either');
        const results = [];
        for (const name of ['manifest.json', 'a.glb']) {
          const planted = path.join(out, `.${name}.export-tmp-${process.pid}`);
          await fsp.symlink(outside, planted);
          const before6 = JSON.stringify(await listing());
          let e6 = null;
          try { await publish(out, items()); } catch (x) { e6 = x; }
          const after6 = JSON.stringify(await listing());
          results.push(e6?.publishPhase === 'staging' && e6.message.includes('is already there') && (await fsp.readFile(outside, 'utf8')) === 'not the export\'s either' && (await fsp.readlink(planted)) === outside && after6 === before6 ? null : `${name}: ${e6 ? `${e6.publishPhase}, ${e6.message}` : 'published'}; ${after6 === before6 ? 'unchanged' : `${before6} -> ${after6}`}`);
          await fsp.rm(planted, { force: true }); // the link itself (gone if a broken publish renamed it into place)
        }
        ok(results.every((r) => r === null), `publish: a link already under a temporary name is left alone, nothing is written through it, and out_dir is as it was (${results.filter(Boolean).join(' | ') || 'both cases'})`);
      }
      // a folder in out_dir that is a link to a folder elsewhere (X5): nothing is written, there or in out_dir
      const elsewhere = path.join(dir, 'elsewhere');
      await fsp.mkdir(elsewhere);
      await fsp.rm(path.join(out, 'plain'), { recursive: true });
      await fsp.symlink(elsewhere, path.join(out, 'plain'));
      const before5 = JSON.stringify(await listing());
      let e5 = null;
      try { await publish(out, items()); } catch (x) { e5 = x; }
      const de = destinationErrors(out, ['a.glb', 'plain/a.glb', 'plain/deeper/c.glb', 'sub/b.glb']);
      ok(e5?.publishPhase === 'checking' && e5.pathErrors?.length === 1 && e5.pathErrors[0].startsWith('plain/') && e5.pathErrors[0].includes(realPathish(elsewhere)) && (await fsp.readdir(elsewhere)).length === 0 && JSON.stringify(await listing()) === before5 && de.length === 2 && de.every((x) => x.startsWith('plain/')), `publish: a folder that links out of out_dir is refused before anything is written (${e5 ? e5.message : 'published'}; ${de.join(' | ')})`);
      // a folder where a file goes: refused before anything is written, not left to fail among the renames
      await fsp.mkdir(path.join(out, 'sub', 'c.glb'));
      const fe = destinationErrors(out, ['sub/b.glb', 'sub/c.glb']);
      ok(fe.length === 1 && fe[0] === 'sub/c.glb is a folder, where a file goes', `destinationErrors: a folder where a file goes (${fe.join(' | ')})`);
    } catch (x) { fails.push(`publishing: ${x.stack?.split('\n').slice(0, 2).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // out_dir's lock (X3): made exclusively with the run's PID and start time; a second run is refused, naming the lock
  // and the PID; a lock whose process has ended, or that names none, is refused too and left as it was (never taken
  // over: Codex's review, 2026-11-06)
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const lockFile = path.join(dir, LOCK_NAME);
      const l1 = await takeLock(dir, { config: 'selftest.yaml' });
      const held = JSON.parse(await fsp.readFile(lockFile, 'utf8'));
      let why = 'taken';
      try { await takeLock(dir); } catch (x) { why = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      ok(held.pid === process.pid && Date.parse(held.started) > 0 && held.config === 'selftest.yaml' && why.includes(lockFile) && why.includes(`process ${process.pid}`), `takeLock: a second export into the same folder is refused, naming the lock and its PID (${why})`);
      await releaseLock(l1);
      const gone = !fs.existsSync(lockFile);
      // a lock left by a process that has ended
      const ended = await new Promise((res, rej) => { const c = execFile(process.execPath, ['-e', ''], (err) => (err ? rej(err) : res(c.pid))); });
      const stale = `${JSON.stringify({ pid: ended, started: '2026-11-02T08:00:00.000Z', config: 'old.yaml' })}\n`;
      await fsp.writeFile(lockFile, stale);
      let why3 = 'taken';
      try { await takeLock(dir); } catch (x) { why3 = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      const left3 = (await fsp.readdir(dir)).join(', ');
      ok(gone && !pidRunning(ended) && why3.includes(lockFile) && why3.includes(`process ${ended}`) && why3.includes('never taken over') && (await fsp.readFile(lockFile, 'utf8')) === stale && left3 === LOCK_NAME, `takeLock: a lock whose process has ended is refused, naming the lock and its PID, and left as it was (${why3}; ${left3})`);
      // a lock that names no process
      await fsp.writeFile(lockFile, 'not a lock this tool wrote\n');
      let why4 = 'taken';
      try { await takeLock(dir); } catch (x) { why4 = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      const left4 = (await fsp.readdir(dir)).join(', ');
      ok(why4.includes(lockFile) && why4.includes('it names no process') && (await fsp.readFile(lockFile, 'utf8')) === 'not a lock this tool wrote\n' && left4 === LOCK_NAME, `takeLock: a lock that names no process is refused and left as it was (${why4}; ${left4})`);
      await fsp.rm(lockFile, { force: true });
      // the lock's name is the export's own: no output may take it
      const f = path.join(dir, 'lock.yaml');
      await fsp.writeFile(f, `schema: aetherwild-web-export/1\nout_dir: out\nfiles:\n  - { id: l, source: l.json, path: ${LOCK_NAME}, before_first_play: false }\n`);
      let why2 = 'taken';
      try { await loadConfig(f, {}); } catch (x) { why2 = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      ok(!fs.existsSync(lockFile) && why2.includes(LOCK_NAME) && why2.includes('the export lock'), `loadConfig: no output may be written where the lock goes (${why2})`);
    } catch (x) { fails.push(`out_dir's lock: ${x.stack?.split('\n').slice(0, 2).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // the evidence folder and --cache apart from out_dir (X4), and a .gltf's separate files outside it (X5), by real path
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const conf = async (name, extra) => { const f = path.join(dir, `${name}.yaml`); await fsp.writeFile(f, `schema: aetherwild-web-export/1\nout_dir: out\n${extra}`); return f; };
      const tryLoad = async (f, cli = {}) => { try { await loadConfig(f, cli); return 'taken'; } catch (x) { return x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; } };
      await fsp.mkdir(path.join(dir, 'out'), { recursive: true }); await fsp.mkdir(path.join(dir, 'elsewhere'));
      await fsp.symlink(path.join(dir, 'out'), path.join(dir, 'link-to-out'));
      const same = await tryLoad(await conf('same', 'evidence_dir: out\n'));
      const inside = await tryLoad(await conf('inside', 'evidence_dir: out/evidence\n'));
      const contains = await tryLoad(await conf('contains', 'evidence_dir: .\n'));
      const linked = await tryLoad(await conf('linked', 'evidence_dir: link-to-out/evidence\n'));
      const flag = await tryLoad(await conf('flag', ''), { evidence: path.join(dir, 'out', 'ev') });
      const cacheIn = await tryLoad(await conf('cache-in', 'evidence_dir: elsewhere\n'), { cache: path.join(dir, 'out', 'cache') });
      const cacheAbove = await tryLoad(await conf('cache-above', 'evidence_dir: elsewhere\n'), { cache: dir });
      const apart = await tryLoad(await conf('apart', 'evidence_dir: elsewhere\n'), { cache: path.join(dir, 'cache') });
      ok(same.startsWith('evidence_dir') && same.includes(' is out_dir') && inside.includes(' is inside out_dir') && contains.includes(' contains out_dir') && linked.includes(' is inside out_dir') && flag.includes(' is inside out_dir') && cacheIn.startsWith('--cache') && cacheIn.includes(' is inside out_dir') && cacheAbove.startsWith('--cache') && cacheAbove.includes(' contains out_dir') && apart === 'taken', `loadConfig: an evidence folder or --cache that is out_dir, is inside it or contains it is refused, by real path (${[same, inside, contains, linked, flag, cacheIn, cacheAbove, apart].join(' | ')})`);
      // a .gltf whose buffer, or whose image, is inside out_dir
      await fsp.mkdir(path.join(dir, 'src'));
      await fsp.writeFile(path.join(dir, 'out', 'hero.bin'), Buffer.alloc(36));
      await fsp.writeFile(path.join(dir, 'out', 'cloth.png'), await sharp({ create: { width: 4, height: 4, channels: 3, background: '#808080' } }).png().toBuffer());
      const gltf = async (name, j) => { await fsp.writeFile(path.join(dir, 'src', `${name}.gltf`), JSON.stringify({ asset: { version: '2.0' }, ...j })); return `models:\n  - { id: ${name}, source: src/${name}.gltf, before_first_play: true }\n`; };
      const buf = await tryLoad(await conf('gltf-bin', await gltf('hero', { buffers: [{ uri: '../out/hero.bin', byteLength: 36 }] })));
      const img = await tryLoad(await conf('gltf-png', await gltf('cape', { images: [{ uri: '../out/cloth.png' }] })));
      const fine = await tryLoad(await conf('gltf-ok', await gltf('cloak', { images: [{ uri: 'data:image/png;base64,iVBORw0KGgo=' }] })));
      ok(buf.includes('model hero') && buf.includes(`${path.sep}hero.bin is inside out_dir`) && img.includes('model cape') && img.includes(`${path.sep}cloth.png is inside out_dir`) && fine === 'taken', `loadConfig: a .gltf's separate buffer or image inside out_dir is refused (${buf} | ${img} | ${fine})`);
    } catch (x) { fails.push(`folders apart from out_dir: ${x.stack?.split('\n').slice(0, 2).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // --only (X6, X7): a kept .gltf entry whose separate file changed is a merge error, and a kept entry's quality flags
  // count in the publish decision and the summary
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const out = path.join(dir, 'out'), src = path.join(dir, 'src');
      await fsp.mkdir(path.join(out, 'plain'), { recursive: true }); await fsp.mkdir(src);
      const gltfText = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'hero.bin', byteLength: 8 }], images: [{ uri: 'cloth.png' }] });
      await fsp.writeFile(path.join(src, 'hero.gltf'), gltfText);
      await fsp.writeFile(path.join(src, 'hero.bin'), Buffer.from('12345678'));
      await fsp.writeFile(path.join(src, 'cloth.png'), Buffer.from('a png, as far as this test cares'));
      await fsp.writeFile(path.join(out, 'hero.glb'), 'web hero');
      await fsp.writeFile(path.join(out, 'plain', 'hero.glb'), 'plain hero');
      const fileEntry = async (rel) => { const b = await fsp.readFile(path.join(out, rel)); return { path: rel, bytes: b.length, brotli_bytes: b.length, served_bytes: b.length, sha256: sha256(b) }; };
      const resource = async (n) => { const b = await fsp.readFile(path.join(src, n)); return { path: path.join(src, n), bytes: b.length, sha256: sha256(b) }; };
      const entry = async (flags) => ({ id: 'hero', kind: 'model', ...(await fileEntry('hero.glb')), plain: await fileEntry('plain/hero.glb'), before_first_play: true, source: { path: path.join(src, 'hero.gltf'), sha256: sha256(Buffer.from(gltfText)), bytes: gltfText.length, resources: [await resource('hero.bin'), await resource('cloth.png')] }, quality_flags: flags, exported: { settings_sha256: 's1' } });
      const oldOf = async (flags) => ({ schema: 'aetherwild-asset-manifest/1', totals: { brotli_quality: 11 }, files: [await entry(flags)] });
      const cfg = { outDir: out, manifestName: 'manifest.json', allAssets: new Map([['hero', { kind: 'model', source: path.join(src, 'hero.gltf'), beforeFirstPlay: true, settingsSha256: 's1' }], ['bell', { kind: 'sound', source: path.join(src, 'bell.wav'), beforeFirstPlay: false, settingsSha256: 's2' }]]) };
      const fresh = new Set(['bell']);
      const m1 = await mergeKept(await oldOf(undefined), fresh, cfg, 11);
      const old2 = await oldOf(undefined);
      await fsp.writeFile(path.join(src, 'hero.bin'), Buffer.from('87654321'));
      const m2 = await mergeKept(old2, fresh, cfg, 11);
      await fsp.writeFile(path.join(src, 'hero.bin'), Buffer.from('12345678'));
      const old3 = await oldOf(undefined);
      await fsp.rm(path.join(src, 'cloth.png'));
      const m3 = await mergeKept(old3, fresh, cfg, 11);
      await fsp.writeFile(path.join(src, 'cloth.png'), Buffer.from('a png, as far as this test cares'));
      const old4 = await oldOf(undefined);
      delete old4.files[0].source.resources;
      const m4 = await mergeKept(old4, fresh, cfg, 11);
      ok(m1.kept.length === 1 && !m1.errors.length && m2.kept.length === 0 && m2.errors.length === 1 && m2.errors[0].startsWith('hero:') && m2.errors[0].includes('hero.bin changed') && m2.errors[0].includes('add it to --only') && m3.errors[0]?.includes('cloth.png is missing') && m4.errors[0]?.includes('not recorded'), `mergeKept: a kept .gltf entry whose separate file changed, went missing or was never recorded is a merge error (${[...m1.errors, ...m2.errors, ...m3.errors, ...m4.errors].join(' | ') || 'no errors'})`);
      // the kept entry's flags
      const flags = ['render front-near (at 1448 px/m): web copy vs source, luma SSIM 0.9601 < 0.97'];
      const kf = await mergeKept(await oldOf(flags), fresh, cfg, 11);
      const freshBell = { id: 'bell', ok: true, flags: [] };
      const strict = publishGate({ failed: [], mergeErrors: kf.errors, flagged: [], kept: kf.kept, allowQualityFlags: false });
      const waived = publishGate({ failed: [], mergeErrors: kf.errors, flagged: [], kept: kf.kept, allowQualityFlags: true });
      const clean = publishGate({ failed: [], mergeErrors: m1.errors, flagged: [], kept: m1.kept, allowQualityFlags: false });
      const lines = flagLines({ flagged: [freshBell].filter((r) => r.flags.length), gate: strict, failed: [], published: false, outDir: out });
      ok(kf.kept.length === 1 && !strict.publish && strict.blockedByFlags && strict.keptFlagged.map((e) => e.id).join() === 'hero' && waived.publish && !waived.blockedByFlags && clean.publish && lines.some((l) => l.includes('kept from the manifest') && l.includes('hero') && l.includes('0.9601')) && lines.some((l) => l.startsWith('FLAGGED: nothing written') && l.includes('add hero to --only')), `publishGate: a kept entry's quality flags stop a run without --allow-quality-flags, and the summary lists them (${JSON.stringify({ strict: strict.publish, waived: waived.publish, clean: clean.publish })}; ${lines.join(' | ')})`);
    } catch (x) { fails.push(`--only and kept entries: ${x.stack?.split('\n').slice(0, 2).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // the AAC cache (X19): two sounds of one run with the same input both miss the empty cache and get two different
  // encodes (a stand-in for afconvert): the one the cache keeps first is the one both use, and a later run reads it
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const wavFile = path.join(dir, 'in.wav');
      await fsp.writeFile(wavFile, writeWav({ format: 1, channels: 1, sampleRate: 48000, blockAlign: 2, bits: 16 }, Buffer.alloc(960)));
      const a = ['-f', 'm4af', '-d', 'aac@48000', '-b', '96000'];
      const c = { cacheDir: path.join(dir, 'cache'), osBuild: 'selftest' };
      const keyFile = path.join(c.cacheDir, `aac-${aacCacheKey(sha256(await fsp.readFile(wavFile)), a, c.osBuild)}.m4a`);
      // both encodes start only once both calls have missed the cache; the second finishes once the first is cached
      let started = 0, release;
      const both = new Promise((res) => { release = res; });
      const encoder = (bytes, afterFirst) => async (args, input, out) => {
        if (++started === 2) release();
        await both;
        if (afterFirst) for (let k = 0; k < 500 && !fs.existsSync(keyFile); k++) await new Promise((res) => setTimeout(res, 10));
        await fsp.writeFile(out, bytes);
      };
      const [x, y] = await Promise.all([afconvertCached(wavFile, a, path.join(dir, 'x.m4a'), { ...c, aacEncode: encoder('encode one', false) }), afconvertCached(wavFile, a, path.join(dir, 'y.m4a'), { ...c, aacEncode: encoder('encode two', true) })]);
      const later = await afconvertCached(wavFile, a, path.join(dir, 'z.m4a'), { ...c, aacEncode: encoder('encode three', false) });
      const cached = (await fsp.readdir(c.cacheDir)).filter((f) => f.endsWith('.m4a'));
      ok(String(x.buf) === 'encode one' && String(y.buf) === 'encode one' && y.cache?.raced === true && x.cache?.reused === false && String(later.buf) === 'encode one' && later.cache?.reused === true && cached.length === 1 && String(await fsp.readFile(path.join(c.cacheDir, cached[0]))) === 'encode one' && !(await fsp.readdir(c.cacheDir)).some((f) => f.endsWith('.tmp')), `afconvertCached: two encodes of one input in one run: the first kept is used by both and by a later run, and never replaced (${[x, y, later].map((e) => `${e.buf} ${JSON.stringify(e.cache)}`).join(' | ')}; cache ${cached.length})`);
    } catch (x) { fails.push(`the AAC cache with two encodes: ${x.message.split('\n')[0]}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // strips, fans and loops (X12): compared as the triangles and segments they draw, winding included
  {
    const M = Primitive.Mode, els = (mode, idx) => JSON.stringify(primitiveElements(mode, idx));
    ok(els(M.TRIANGLE_STRIP, [0, 1, 2, 3]) === '[[0,1,2],[1,3,2]]' && els(M.TRIANGLE_FAN, [0, 1, 2, 3]) === '[[1,2,0],[2,3,0]]' && els(M.LINE_LOOP, [0, 1, 2]) === '[[0,1],[1,2],[2,0]]' && els(M.LINE_STRIP, [0, 1, 2]) === '[[0,1],[1,2]]' && els(M.TRIANGLES, [0, 1, 2, 3, 4, 5]) === '[[0,1,2],[3,4,5]]' && els(M.LINES, [0, 1, 2, 3]) === '[[0,1],[2,3]]' && els(M.POINTS, [0, 1]) === '[[0],[1]]', `primitiveElements: strip ${els(M.TRIANGLE_STRIP, [0, 1, 2, 3])}, fan ${els(M.TRIANGLE_FAN, [0, 1, 2, 3])}, loop ${els(M.LINE_LOOP, [0, 1, 2])}`);
    const P4 = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0];
    const moded = (mode, idx) => { const d = doc(P4, idx); d.getRoot().listMeshes()[0].listPrimitives()[0].setMode(mode); return d; };
    const cmp = (mode, a, b) => checkWebValues(moded(mode, a), moded(mode, b), steps, g16).diffs;
    const strip = cmp(M.TRIANGLE_STRIP, [0, 1, 2, 3], [0, 2, 1, 3]), fan = cmp(M.TRIANGLE_FAN, [0, 1, 2, 3], [0, 2, 1, 3]);
    const lineStrip = cmp(M.LINE_STRIP, [0, 1, 2, 3], [0, 2, 1, 3]), loop = cmp(M.LINE_LOOP, [0, 1, 2, 3], [0, 2, 1, 3]);
    ok(strip.some((d) => d.includes('triangles differ')) && fan.some((d) => d.includes('triangles differ')) && lineStrip.some((d) => d.includes('triangles differ')) && loop.some((d) => d.includes('triangles differ')), `checkWebValues: the strip [0,1,2,3] against [0,2,1,3], and the same fan, line strip and loop, must fail (${[strip, fan, lineStrip, loop].map((x) => x.join('; ') || 'passed').join(' | ')})`);
    const same = [cmp(M.TRIANGLE_STRIP, [0, 1, 2, 3], [0, 1, 2, 3]), cmp(M.TRIANGLE_FAN, [0, 1, 2, 3], [0, 1, 2, 3]), cmp(M.LINE_LOOP, [0, 1, 2, 3], [1, 2, 3, 0]), cmp(M.LINE_STRIP, [0, 1, 2, 3], [3, 2, 1, 0])];
    ok(same.every((x) => x.length === 0), `checkWebValues: the same strip and fan, a loop started at another vertex and a line strip drawn backwards must pass (${same.map((x) => x.join('; ') || 'passed').join(' | ')})`);
  }
  // one-to-one vertex matching (X13): within a group of vertices that share a key, each source vertex pairs with one
  // copy vertex, the pairing with the smallest total error (every pairing up to 6, greedy above)
  {
    const tbl = { '0/10': 0, '0/11': 1, '1/10': 0, '1/11': 5 };
    const best = matchGroup([0, 1], [10, 11], (a, b) => tbl[`${a}/${b}`]);
    const greedy = matchGroup([0, 1, 2, 3, 4, 5, 6], [16, 15, 14, 13, 12, 11, 10], (a, b) => Math.abs(a - (b - 10)));
    const uneven = matchGroup([0, 1, 2], [10], (a) => Math.abs(a - 1));
    ok(JSON.stringify(best) === '[[0,11],[1,10]]' && greedy.length === 7 && greedy.every(([a, b]) => b - 10 === a) && JSON.stringify(uneven) === '[[1,10]]', `matchGroup: the cheapest whole pairing (${JSON.stringify(best)}), greedy above 6 (${JSON.stringify(greedy)}), the smaller side matched completely (${JSON.stringify(uneven)})`);
    // two split vertices (2 and 3) with the same position and no UV, red and blue
    const P5 = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0], white = [1, 1, 1], red = [1, 0, 0], blue = [0, 0, 1];
    const colored = (cols, idx = [0, 1, 2, 1, 0, 3], pos = P5) => doc(pos, idx, { COLOR_0: ['VEC3', new Float32Array(cols.flat())] });
    const src5 = () => colored([white, white, red, blue]);
    const bothRed = checkWebValues(src5(), colored([white, white, red, red]), steps, g16);
    // the same mesh with its vertices in reverse order, as meshopt's reorder can leave it
    const reversed = checkWebValues(src5(), colored([blue, red, white, white], [3, 2, 1, 2, 3, 0], [3, 2, 1, 0].flatMap((v) => P5.slice(v * 3, v * 3 + 3))), steps, g16);
    ok(bothRed.diffs.some((d) => d.includes('vertex colors off')) && bothRed.stats.maxColorError === 1 && reversed.diffs.length === 0 && reversed.stats.maxColorError === 0, `checkWebValues: split red and blue vertices made both red must fail, and the same vertices reordered must pass (${bothRed.diffs.join('; ') || 'passed'} | ${reversed.diffs.join('; ') || 'passed'})`);
    // seven split vertices at one place (the greedy matching): their colors in another order pass, one color repeated fails
    const P9 = [0, 0, 0, 1, 0, 0, ...Array.from({ length: 7 }, () => [0, 1, 0]).flat()], idx9 = Array.from({ length: 7 }, (_, k) => [0, 1, k + 2]).flat();
    const c7 = Array.from({ length: 7 }, (_, k) => [k / 10, 0.5, 1 - k / 10]);
    const g9 = (cols) => doc(P9, idx9, { COLOR_0: ['VEC3', new Float32Array([white, white, ...cols].flat())] });
    const shuffled = checkWebValues(g9(c7), g9([...c7].reverse()), steps, g16), repeated = checkWebValues(g9(c7), g9([...c7.slice(0, 6), c7[5]]), steps, g16);
    ok(shuffled.diffs.length === 0 && repeated.diffs.some((d) => d.includes('vertex colors off')) && Math.abs(repeated.stats.maxColorError - 0.1) < 1e-6, `checkWebValues: seven split vertices reordered pass, one color repeated fails (${shuffled.diffs.join('; ') || 'passed'} | ${repeated.diffs.join('; ') || 'passed'})`);
  }
  // the web copy's inverse bind matrices (X14): a joint's bind translation moved must fail, as in the plain copy
  {
    const rigged = (tx) => {
      const d = doc(P2, [0, 1, 2]);
      d.createSkin('rig').addJoint(d.createNode('bone')).setInverseBindMatrices(d.createAccessor().setType('MAT4').setArray(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tx, 0, 0, 1])).setBuffer(d.getRoot().listBuffers()[0]));
      return d;
    };
    const same = checkWebValues(rigged(0.25), rigged(0.25), steps, g16).diffs, moved = checkWebValues(rigged(0.25), rigged(0.5), steps, g16).diffs;
    ok(same.length === 0 && moved.some((d) => d === 'skin 0 inverse bind matrices differ'), `checkWebValues: a changed inverse bind matrix must fail the web check (${moved.join('; ') || 'passed'})`);
  }
  // the UV set (X10): KHR_texture_transform's texCoord wins over the slot's own: a 1 m quad whose TEXCOORD_0 covers
  // the whole image and whose TEXCOORD_1 a quarter of each side, at 1024 px: 1024 texels per metre through set 0, 256
  // through set 1
  {
    const d = new Document(); const b = d.createBuffer();
    const acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(b);
    const TT = d.createExtension(ALL_EXTENSIONS.find((E) => E.EXTENSION_NAME === 'KHR_texture_transform'));
    const tex = d.createTexture('bc').setMimeType('image/png').setImage(new Uint8Array(8));
    const mat = d.createMaterial('m').setBaseColorTexture(tex);
    const info = mat.getBaseColorTextureInfo().setTexCoord(0).setExtension('KHR_texture_transform', TT.createTransform().setTexCoord(1));
    const prim = d.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]))).setAttribute('TEXCOORD_1', acc('VEC2', new Float32Array([0, 0, 0.25, 0, 0.25, 0.25, 0, 0.25]))).setIndices(acc('SCALAR', new Uint32Array([0, 1, 2, 0, 2, 3]))).setMaterial(mat);
    d.createScene('s').addChild(d.createNode('q').setMesh(d.createMesh('q').addPrimitive(prim)));
    const density = () => texelsPerM(textureCoverage(d).get(tex), 1024, 1024);
    const viaTransform = density();
    info.getExtension('KHR_texture_transform').setTexCoord(null);
    const transformWithout = density();
    info.setExtension('KHR_texture_transform', null);
    const slotOnly = density();
    info.setTexCoord(1);
    const slotSet1 = density();
    ok(Math.abs(viaTransform - 256) < 1e-6 && Math.abs(transformWithout - 1024) < 1e-6 && Math.abs(slotOnly - 1024) < 1e-6 && Math.abs(slotSet1 - 256) < 1e-6, `textureCoverage: KHR_texture_transform's texCoord over the slot's (${viaTransform}, transform without its own ${transformWithout}, slot set 0 ${slotOnly}, slot set 1 ${slotSet1})`);
  }
  // wrap modes for mips (X22): wrap S and wrap T of every use; where they differ, wrap if any repeats, else reflect if
  // any mirrors, else clamp
  {
    const d = new Document(), img = new Uint8Array(8);
    const t1 = d.createTexture('t1').setMimeType('image/png').setImage(img), t2 = d.createTexture('t2').setMimeType('image/png').setImage(img), t3 = d.createTexture('t3').setMimeType('image/png').setImage(img);
    d.createMaterial('a').setBaseColorTexture(t1).getBaseColorTextureInfo().setWrapS(33071).setWrapT(10497);
    d.createMaterial('b').setEmissiveTexture(t2).getEmissiveTextureInfo().setWrapS(33071).setWrapT(33071);
    d.createMaterial('c').setBaseColorTexture(t2).getBaseColorTextureInfo().setWrapS(33648).setWrapT(33071);
    const m3 = d.createMaterial('e').setBaseColorTexture(t3).setOcclusionTexture(t3);
    m3.getBaseColorTextureInfo().setWrapS(33071).setWrapT(33071); m3.getOcclusionTextureInfo().setWrapS(33071).setWrapT(33071);
    const w1 = wrapOf(d, t1), w2 = wrapOf(d, t2), w3 = wrapOf(d, t3);
    ok(w1.wrap === 'wrap' && w1.mixed && w1.modes.length === 1 && w1.modes[0].s === 'clamp' && w1.modes[0].t === 'wrap' && w2.wrap === 'reflect' && w2.mixed && w2.modes.length === 2 && w3.wrap === 'clamp' && !w3.mixed && w3.modes.length === 2, `wrapOf: clamp S and repeat T -> ${w1.wrap}; clamp and mirror across two materials -> ${w2.wrap}; clamp everywhere -> ${w3.wrap} (${JSON.stringify([w1, w2, w3])})`);
  }
  // views (X9): detail views whose renders would share one file name are refused
  throwsUsage(() => checkViewNames(['left hand', 'left_hand'], 'models[0].detail_views'), 'checkViewNames: "left hand" and "left_hand"');
  throwsUsage(() => checkViewNames(['Head', 'head'], 'models[0].detail_views'), 'checkViewNames: "Head" and "head"');
  ok(checkViewNames(['Head', 'hand.L', 'hand.R', 'hand-L'], 'models[0].detail_views').length === 4, 'checkViewNames: views with their own file names pass');
  // through processModel (X11, X22, X15): a white 512 px base color with a black 4 x 4 mark is kept under drop if_flat;
  // the same white with noise of 2 levels is dropped; a sampler that clamps S and repeats T makes the mips with wrap,
  // with a warning; every mip level down to 1 x 1 is measured. And a 64 x 4 standalone texture: level 0 and its six
  // levels down to 1 x 1, each under 8 px on a side, measured with the whole-image SSIM. And the view-name refusal at
  // config load (X9).
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const io = await getIO(), W = 512;
      const quadWith = async (name, raw, wrapS, wrapT) => {
        const d = new Document(); const b = d.createBuffer();
        const acc = (type, arr) => d.createAccessor().setType(type).setArray(arr).setBuffer(b);
        const png = new Uint8Array(await sharp(raw, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer());
        const mat = d.createMaterial('m').setBaseColorTexture(d.createTexture('bc').setImage(png).setMimeType('image/png'));
        mat.getBaseColorTextureInfo().setWrapS(wrapS).setWrapT(wrapT);
        const prim = d.createPrimitive().setAttribute('POSITION', acc('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]))).setIndices(acc('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3]))).setMaterial(mat);
        d.createScene('s').addChild(d.createNode('quad').setMesh(d.createMesh('quad').addPrimitive(prim)));
        const f = path.join(dir, `${name}.glb`);
        await fsp.writeFile(f, await io.writeBinary(d));
        return f;
      };
      const white = Buffer.alloc(W * W * 3, 255), marked = Buffer.from(white), noisy = Buffer.from(white);
      for (let y = 100; y < 104; y++) marked.fill(0, (y * W + 200) * 3, (y * W + 204) * 3);
      for (let p = 0; p < W * W; p++) for (let c = 0; c < 3; c++) noisy[p * 3 + c] = 255 - ((p * 7 + c * 5) % 3);
      const textures = { ...DEFAULT_TEXTURE, baseColor: { max_size: 64, codec: 'uastc', level: 2, rdo: false, zstd: 20, drop: 'if_flat' } };
      const assetOf = (id, source) => ({ id, source, textures, geometry: DEFAULT_GEOMETRY, expectNodes: [], expectMarkers: [], detailViews: [], manifestExtras: 'all', quality: QUALITY, renderCheck: 'close', seenFromM: DEFAULT_SEEN_FROM_M, sizeM: null });
      const ctx = { jobs: 1, tmpDir: dir, cacheDir: null, evidenceDir: null, crops: false, keepTextures: false, renderSize: 256, ktx2Float: false, render: DEFAULT_RENDER };
      const rm = await processModel(assetOf('marked', await quadWith('marked', marked, 33071, 10497)), ctx);
      const rf = await processModel(assetOf('flat', await quadWith('flat', noisy, 10497, 10497)), ctx);
      const tm = rm.textures[0], tf = rf.textures[0];
      ok(rm.ok && !tm.dropped && tm.flat === false && JSON.stringify(tm.channelRange) === '[[0,255],[0,255],[0,255],null]' && rf.ok && tf.dropped === true && tf.flat === true && JSON.stringify(tf.channelRange) === '[[253,255],[253,255],[253,255],null]', `drop if_flat: a white 512 px map with a black 4 x 4 mark is kept, white with 2 levels of noise is dropped (marked: dropped ${tm.dropped}, ranges ${JSON.stringify(tm.channelRange)}; noisy: dropped ${tf.dropped}, ranges ${JSON.stringify(tf.channelRange)}; ${[...rm.errors, ...rf.errors].slice(0, 2).join('; ')})`);
      const warned = rm.warnings.find((w) => w.includes('wrap differently'));
      ok(warned && warned.includes('"bc"') && warned.includes('S clamp, T wrap') && warned.includes('made with wrap') && / --mipmap-wrap wrap /.test(` ${tm.ktxArgs} `) && rf.warnings.every((w) => !w.includes('wrap differently')), `wrap modes: a sampler that clamps S and repeats T makes the mips with wrap and warns (${warned || 'no warning'}; ${tm.ktxArgs})`);
      const levels = (tm.metrics?.mips || []).map((l) => `${l.size[0]}x${l.size[1]}${l.codec.ssimWindow ? '*' : ''}`).join(',');
      ok(levels === '32x32,16x16,8x8,4x4*,2x2*,1x1*' && metricProblems('color', tm.slots, tm.metrics || {}, { rendersJudge: true, size: tm.size }).length === 0, `mips: every level of a 64 px texture down to 1 x 1, those under 8 px with the whole-image SSIM (${levels})`);
      // a 64 x 4 standalone texture
      const thin = Buffer.alloc(64 * 4 * 3);
      for (let x = 0; x < 64; x++) for (let y = 0; y < 4; y++) { const i = (y * 64 + x) * 3; thin[i] = (x * 4) & 255; thin[i + 1] = Math.round(128 + 60 * Math.sin(x / 3)); thin[i + 2] = y * 60; }
      const thinFile = path.join(dir, 'thin.png');
      await sharp(thin, { raw: { width: 64, height: 4, channels: 3 } }).png().toFile(thinFile);
      const rt = await processTexture({ id: 'thin', source: thinFile, settings: { max_size: 64, codec: 'uastc', level: 2, rdo: false, zstd: 20 }, colorSpace: 'srgb', wrap: 'repeat', alphaBleed: false, quality: QUALITY }, ctx);
      const thinLevels = (rt.metrics.mips || []).map((l) => `${l.size[0]}x${l.size[1]}${l.codec.ssimWindow ? '*' : ''}`).join(',');
      ok(rt.ok && rt.metrics.ssimWindow === 'whole image' && typeof rt.metrics.ssim.y === 'number' && !Number.isNaN(rt.metrics.ssim.y) && thinLevels === '32x2*,16x1*,8x1*,4x1*,2x1*,1x1*' && rt.metrics.mips.every((l) => typeof l.codec.ssimY === 'number' && !Number.isNaN(l.codec.ssimY) && typeof l.chain.psnr === 'number'), `a 64 x 4 texture: level 0 and all six mip levels measured (${thinLevels}; level 0 SSIM ${rt.metrics.ssim.y} ${rt.metrics.ssimWindow}; ${rt.errors.join('; ')}${rt.flags.length ? `; flags: ${rt.flags.join('; ')}` : ''})`);
      // a metric that comes back NaN or missing fails the asset, through processModel and processTexture (X15): a
      // stand-in for the metric step (ctx.imageMetrics) spoils one value the real measurement gave
      const spoil = (f) => async (a, b) => { const m = await imageMetrics(a, b); f(m); return m; };
      const rn = await processModel(assetOf('marked', path.join(dir, 'marked.glb')), { ...ctx, imageMetrics: spoil((m) => { m.psnr.average = NaN; }) });
      const tn = await processTexture({ id: 'thin', source: thinFile, settings: { max_size: 64, codec: 'uastc', level: 2, rdo: false, zstd: 20 }, colorSpace: 'srgb', wrap: 'repeat', alphaBleed: false, quality: QUALITY }, { ...ctx, imageMetrics: spoil((m) => { delete m.ssim.y; }) });
      ok(!rn.ok && rn.errors.some((e) => e.startsWith('texture 0 (baseColor): PSNR came back NaN')) && !tn.ok && tn.errors.some((e) => e.startsWith('luma SSIM came back missing')), `processModel and processTexture: a metric that comes back NaN or missing fails the asset (model: ${rn.ok ? 'passed' : rn.errors.slice(0, 2).join('; ')}; texture: ${tn.ok ? 'passed' : tn.errors.slice(0, 2).join('; ')})`);
      // the view names at config load
      const f = path.join(dir, 'views.yaml');
      await fsp.writeFile(f, 'schema: aetherwild-web-export/1\nout_dir: out\nmodels:\n  - { id: v, source: marked.glb, before_first_play: true, detail_views: ["left hand", "left_hand"] }\n');
      let why = 'taken';
      try { await loadConfig(f, {}); } catch (x) { why = x instanceof UsageError ? x.message : `not a usage error: ${x.message}`; }
      ok(why.includes('"left hand" and "left_hand"') && why.includes('same file name'), `loadConfig: two detail views whose renders share a file name are refused (${why})`);
    } catch (x) { fails.push(`drop if_flat, wrap modes and mips through processModel: ${x.stack?.split('\n').slice(0, 3).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
  }
  // small images (X15): under 8 px on a side, SSIM in one window over the whole image; at 8 x 8 that window is
  // ffmpeg's own; one texel is the luminance term alone; a missing or NaN metric never counts as a pass
  {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    try {
      const img = async (name, w, h, fn) => {
        const raw = Buffer.alloc(w * h * 3);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) raw[(y * w + x) * 3 + c] = fn(x, y, c) & 255;
        const p = path.join(dir, `${name}.png`);
        await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).png().toFile(p);
        return p;
      };
      const pat = (x, y, c) => x * 29 + y * 17 + c * 50, near = (x, y, c) => pat(x, y, c) + ((x ^ y) % 4) * 3;
      const a8 = await img('a8', 8, 8, pat), b8 = await img('b8', 8, 8, near), a4 = await img('a4', 4, 16, pat), b4 = await img('b4', 4, 16, near);
      const m8 = await imageMetrics(a8, b8), [A, B] = await Promise.all([ffmpegPlanes(a8), ffmpegPlanes(b8)]);
      const own8 = windowSsim(A.y, B.y), m4 = await imageMetrics(a4, b4), same4 = await imageMetrics(a4, a4);
      ok(!m8.ssimWindow && Math.abs(m8.ssim.y - own8) <= 1e-4 && m4.ssimWindow === 'whole image' && [m4.ssim.y, m4.ssim.all, m4.ssim.r, m4.psnr.average].every((v) => typeof v === 'number' && Number.isFinite(v)) && m4.ssim.y < 1 && same4.ssim.y === 1 && same4.psnr.average === Infinity, `imageMetrics: 8 x 8 by ffmpeg ${m8.ssim.y} and by the whole-image window ${round(own8, 6)}; 4 x 16 ${JSON.stringify(m4.ssim)} (${m4.ssimWindow}); identical ${same4.ssim.y} / ${same4.psnr.average} dB`);
      ok(windowSsim([100], [100]) === 1 && Math.abs(windowSsim([100], [110]) - 22007 / 22107) < 1e-12, `windowSsim: one texel, the luminance term (${windowSsim([100], [110])})`);
    } catch (x) { fails.push(`small images: ${x.stack?.split('\n').slice(0, 2).join(' ') || x.message}`); } finally { await fsp.rm(dir, { recursive: true, force: true }); }
    const lv = (l, w, h, codec, chain) => ({ level: l, size: [w, h], codec, chain });
    const full = [lv(1, 2, 2, { psnr: 40, ssimY: 0.99 }, { psnr: 40, ssimY: 0.99 }), lv(2, 1, 1, { psnr: Infinity, ssimY: 1 }, { psnr: 40, ssimY: 1 })];
    const color = (extra) => ({ psnr: { average: 40 }, ssim: { y: 0.99 }, ...extra });
    const probs = {
      nan: metricProblems('color', [], { psnr: { average: NaN }, ssim: { y: 0.99 } }, { mipmaps: false }),
      missing: metricProblems('color', [], { psnr: { average: 40 }, ssim: {} }, { mipmaps: false }),
      inf: metricProblems('color', [], { psnr: { average: Infinity }, ssim: { y: 1 } }, { mipmaps: false }),
      whole: metricProblems('color', [], color({ mips: full }), { size: [4, 4] }),
      short: metricProblems('color', [], color({ mips: full.slice(0, 1) }), { size: [4, 4] }),
      nanLevel: metricProblems('color', [], color({ mips: [full[0], lv(2, 1, 1, { psnr: 40, ssimY: NaN }, { psnr: 40 })] }), { size: [4, 4] }),
      noMips: metricProblems('color', [], color({}), { size: [4, 4] }),
      notJudged: metricProblems('color', [], color({ mips: [full[0], lv(2, 1, 1, { psnr: 40, ssimY: 1 }, { psnr: NaN })] }), { size: [4, 4], filter: 'box' }),
      data: metricProblems('data', ['metallicRoughnessTexture'], { psnr: { g: 40, b: undefined }, texels: { roughnessOffPct: 0, metalFlipPct: 0 } }, { mipmaps: false }),
      normal: metricProblems('normal', ['normalTexture'], { normal: { meanDeg: 1 } }, { mipmaps: false }),
      alpha: metricProblems('color', [], color({ mips: full }), { size: [4, 4], hasAlpha: true }),
    };
    ok(probs.nan.length === 1 && probs.nan[0].startsWith('PSNR came back NaN') && probs.missing.length === 1 && probs.missing[0].includes('missing') && !probs.inf.length && !probs.whole.length && probs.short.some((p) => p.includes('the full chain of a 4x4 texture has 2')) && probs.nanLevel.length === 1 && probs.nanLevel[0].includes('mip level 2 (1x1) codec luma SSIM') && probs.noMips.length === 1 && !probs.notJudged.length && probs.data.length === 1 && probs.data[0].startsWith('PSNR B') && probs.normal.length === 1 && probs.normal[0].startsWith('p99') && probs.alpha.length === 5, `metricProblems: a missing or NaN metric is an error, Infinity is not, mips short of the full chain are (${JSON.stringify(probs)})`);
    // the chain's reference: wrap reads across the edge, clamp and reflect don't; sRGB is filtered in linear light; a flat
    // image stays flat at every level
    const edge = Buffer.from([255, 255, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const [ew1, ew2] = mipReference(edge, 4, 1, 3, 3, { wrap: 'wrap' }), [ec1, ec2] = mipReference(edge, 4, 1, 3, 3, { wrap: 'clamp' }), [er1] = mipReference(edge, 4, 1, 3, 3, { wrap: 'reflect' });
    const checker = Buffer.from([0, 0, 0, 255, 255, 255, 255, 255, 255, 0, 0, 0]);
    const flatRgba = Buffer.alloc(16 * 8 * 4, 77);
    const flatOk = ['wrap', 'clamp', 'reflect'].every((wrap) => mipReference(flatRgba, 16, 8, 4, 5, { wrap, srgb: true }).every((buf, l) => buf.length === Math.max(1, 16 >> (l + 1)) * Math.max(1, 8 >> (l + 1)) * 4 && buf.every((v) => v === 77)));
    ok(ew1[3] === 19 && ec1[3] === 0 && er1[3] === 0 && ew2[0] === 64 && ec2[0] === 53 && mipReference(checker, 2, 2, 3, 2, { srgb: true })[0][0] === 188 && mipReference(checker, 2, 2, 3, 2, {})[0][0] === 128 && flatOk, `mipReference: across the edge only with wrap (${ew1[3]} / ${ec1[3]} / ${er1[3]}; 1 x 1: ${ew2[0]} / ${ec2[0]}), sRGB in linear light (188), flat stays flat (${flatOk})`);
  }
  // short sounds (X16): a 480-sample click against silence fails, and gets the spectral comparison (one zero-padded
  // frame); a copy more than 20 dB under its source is silent too
  {
    const sr = 48000, click = Float32Array.from({ length: 480 }, (_, i) => 0.5 * Math.exp(-i / 80) * Math.sin((2 * Math.PI * 3000 * i) / sr)), quiet = new Float32Array(480);
    const vsSilence = silentCopyErrors([click], [quiet]), q0 = audioQuality([click], [quiet], sr), q1 = audioQuality([click], [click], sr);
    const down26 = silentCopyErrors([click], [click.map((v) => v * 0.05)]), down14 = silentCopyErrors([click], [click.map((v) => v * 0.2)]);
    ok(vsSilence.length === 1 && vsSilence[0].includes('every sample decodes to 0') && down26.length === 1 && down26[0].includes('-26 dB') && !down14.length && !silentCopyErrors([quiet], [quiet]).length && q0.frames === 1 && q0.lsdFrameBands > 0 && q0.lsdMeanDb > 100 && q1.frames === 1 && q1.lsdMeanDb === 0 && q1.lsdP95Db === 0, `a 480-sample click: silence fails (${vsSilence.join('; ')}), 26 dB down fails (${down26.join('; ')}), 14 dB down passes; one zero-padded frame (${q0.frames} frame, LSD ${q0.lsdMeanDb} dB against silence, ${q1.lsdMeanDb} against itself)`);
    // silent bands (X17): a stereo tone, left, with a silent right channel against itself passes; energy decoded where
    // the right channel is silent is measured apart
    const tone = Float32Array.from({ length: sr }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / sr)), right = new Float32Array(sr);
    const hiss = Float32Array.from({ length: sr }, (_, i) => 0.003 * Math.sin(i * 1.7));
    const st = audioQuality([tone, right], [tone, right], sr), leak = audioQuality([tone, right], [tone, hiss], sr);
    ok(st.lsdMeanDb === 0 && st.lsdP95Db === 0 && st.silentBands > 0 && st.silentBandDb === -Infinity && !silentCopyErrors([tone, right], [tone, right]).length && Number.isFinite(leak.lsdMeanDb) && leak.silentBandDb > QUALITY.sound.silentBandDb, `a stereo tone with a silent right channel against itself: LSD ${st.lsdMeanDb} / ${st.lsdP95Db} dB, ${st.silentBands} silent frame-bands, decoded there ${st.silentBandDb}; with hiss there ${leak.silentBandDb} dB (limit ${QUALITY.sound.silentBandDb})`);
    // both through decodedChecks, which every .m4a, MP3 and Ogg copy goes through (X16, X17): a silent copy of the click
    // and one 26 dB down are errors, the click itself passes; hiss decoded where the WAV's right channel is silent is
    // flagged, the clean stereo tone is not
    const decOf = (chans) => ({ sr, ch: chans.length, n: chans[0].length, chans }), one = { loop: false };
    const dSilent = decodedChecks(decOf([quiet]), { frames: 480, sampleRate: sr, channels: 1 }, [click], one, QUALITY);
    const dDown = decodedChecks(decOf([click.map((v) => v * 0.05)]), { frames: 480, sampleRate: sr, channels: 1 }, [click], one, QUALITY);
    const dSame = decodedChecks(decOf([click]), { frames: 480, sampleRate: sr, channels: 1 }, [click], one, QUALITY);
    ok(dSilent.errors.some((e) => e.startsWith('the copy is silent: every sample decodes to 0')) && dDown.errors.some((e) => e.startsWith('the copy is silent') && e.includes('-26 dB')) && !dSame.errors.length, `decodedChecks: a silent copy and one 26 dB down fail, the click itself passes (silent: ${dSilent.errors.join('; ') || 'passed'} | 26 dB down: ${dDown.errors.join('; ') || 'passed'} | itself: ${dSame.errors.join('; ') || 'passed'})`);
    const band = (r) => r.flags.filter((f) => f.startsWith('decoded energy where the WAV is silent'));
    const dLeak = decodedChecks(decOf([tone, hiss]), { frames: sr, sampleRate: sr, channels: 2 }, [tone, right], one, QUALITY);
    const dClean = decodedChecks(decOf([tone, right]), { frames: sr, sampleRate: sr, channels: 2 }, [tone, right], one, QUALITY);
    ok(band(dLeak).length === 1 && !band(dClean).length && !dClean.errors.length && !dClean.flags.length, `decodedChecks: hiss where the WAV is silent is flagged, the clean stereo tone is not (hiss: ${dLeak.flags.join('; ') || 'no flag'} | clean: ${[...dClean.errors, ...dClean.flags].join('; ') || 'nothing'})`);
  }
  // --browser-check (X18): each engine must give a completed result for every sound: Chromium (Chrome, or Chromium
  // where Chrome isn't installed), Firefox and WebKit. A stand-in for Playwright: Chrome not installed, Chromium and
  // Firefox decode, WebKit doesn't launch
  {
    const done = (engine, n = 2) => ({ engine, version: '1', results: Array.from({ length: n }, (_, i) => ({ i, forms: {} })) });
    const all = { chrome: done('Chromium'), firefox: done('Firefox'), webkit: done('WebKit') };
    const noChrome = { chrome: { engine: 'Chromium', error: "browserType.launch: Chromium distribution 'chrome' is not found at /x" }, chromium: done('Chromium'), firefox: done('Firefox'), webkit: done('WebKit') };
    const noWebkit = { ...all, webkit: { engine: 'WebKit', error: "browserType.launch: Executable doesn't exist" } };
    const shortFox = { ...all, firefox: done('Firefox', 1) };
    const e1 = browserEngineErrors(noWebkit, 0), e2 = browserEngineErrors(shortFox, 1), e3 = browserEngineErrors({}, 0);
    ok(!browserEngineErrors(all, 1).length && !browserEngineErrors(noChrome, 0).length && e1.length === 1 && e1[0].includes('WebKit gave no completed result') && e1[0].includes("Executable doesn't exist") && !browserEngineErrors(shortFox, 0).length && e2.length === 1 && e2[0].includes('Firefox') && e2[0].includes('no result for this sound') && e3.length === 3, `browserEngineErrors: ${[...e1, ...e2, ...e3].join(' | ')}`);
    const N = 4800, launched = [];
    const page = (label) => ({
      goto: async () => {}, addScriptTag: async () => {},
      evaluate: async (fn, { list }) => list.map(({ i, forms }) => ({ i, wavLength: N, forms: Object.fromEntries(forms.map((f) => [f, { length: N, channels: 1, lag: 0, snrDb: 40, seams: {}, sampleRate: 48000, msWav: [0.01], msCopy: [i === 1 && f === 'm4a' && label === 'firefox' ? 0 : 0.01] }])) })),
    });
    const type = (label) => ({
      launch: async (opts) => {
        const name = opts.channel === 'chrome' ? 'chrome' : label;
        launched.push(name);
        if (name === 'chrome') throw new Error("browserType.launch: Chromium distribution 'chrome' is not found at /Applications/Google Chrome.app\nRun npx playwright install chrome");
        if (name === 'webkit') throw new Error("browserType.launch: Executable doesn't exist at /x/webkit");
        return { version: () => `${name} stand-in`, newPage: async () => page(name), close: async () => {} };
      },
    });
    const soundOf = (id) => ({ id, ok: true, errors: [], warnings: [], flags: [], frames: N, channels: 1, sampleRate: 48000, loop: false, files: { web: `/nowhere/${id}.m4a`, plain: `/nowhere/${id}.wav` }, checks: { quality: { snrDb: 40 } } });
    const sounds = [soundOf('a'), soundOf('b')];
    const res = await browserCheck(sounds, { chromium: type('chromium'), firefox: type('firefox'), webkit: type('webkit') });
    const [a, b] = sounds;
    ok(launched.join() === 'chrome,chromium,firefox,webkit' && res.chrome.error && res.chromium.version === 'chromium stand-in' && res.webkit.error && !a.ok && !b.ok && a.errors.length === 1 && a.errors[0].includes('WebKit gave no completed result') && b.errors.some((e) => e.includes('firefox: the .m4a copy decodes to silence')) && b.errors.some((e) => e.includes('WebKit')) && a.warnings.some((w) => w.includes('Chrome is not installed')), `browserCheck: Chromium stands in where Chrome isn't installed, an engine that doesn't launch fails every sound, a copy a browser decodes to silence fails (launched ${launched}; a: ${a.errors.join(' | ')}; b: ${b.errors.join(' | ')}; ${a.warnings.join(' | ')})`);
  }
  // the run itself (X3, X7, X18), through main on small configs with --no-renders: out_dir's lock is held while the
  // files are renamed into place and let go at the end, and the manifest is renamed last; an export into a folder
  // whose lock a running process holds exits 64 on the command line, naming the lock and the PID, and leaves the
  // folder as it was; with --only, an entry kept from the manifest with quality flags stops the run (exit 4, nothing
  // written); and a browser check that can't run at all fails every checked sound (exit 1, nothing written)
  if (Object.entries(TOOLS).every(([k, v]) => v || k === 'blender')) {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-selftest-'));
    // what a run prints goes to said, not into the self-test's own output
    const said = [], put = process.stderr.write, say = console.log;
    const hush = async (fn) => {
      said.length = 0;
      process.stderr.write = (s) => { said.push(String(s)); return true; };
      console.log = (...x) => { said.push(`${x.join(' ')}\n`); };
      try { return await fn(); } finally { process.stderr.write = put; console.log = say; }
    };
    // every name in a folder (dot names included) with its bytes' sha256, a folder as dir
    const listing = (d) => {
      const o = {};
      const walk = (p, rel) => { for (const e of fs.readdirSync(p, { withFileTypes: true }).sort((x, y) => (x.name < y.name ? -1 : 1))) { const r = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) { o[`${r}/`] = 'dir'; walk(path.join(p, e.name), r); } else o[r] = sha256(fs.readFileSync(path.join(p, e.name))); } };
      if (fs.existsSync(d)) walk(d, '');
      return JSON.stringify(o);
    };
    try {
      await fsp.mkdir(path.join(dir, 'src'));
      await fsp.writeFile(path.join(dir, 'src', 'a.json'), '{"a":1}\n');
      await fsp.writeFile(path.join(dir, 'src', 'b.json'), '{"b":2}\n');
      const conf = async (name, outDir, body) => { const f = path.join(dir, `${name}.yaml`); await fsp.writeFile(f, `schema: aetherwild-web-export/1\nout_dir: ${outDir}\n${body}`); return f; };
      const filesBody = 'files:\n  - { id: a, source: src/a.json, path: a.json, before_first_play: true }\n  - { id: b, source: src/b.json, path: data/b.json, before_first_play: false }\n';
      const cfgA = await conf('files', 'out', filesBody), out = path.join(dir, 'out');
      // a whole run: the renames in their order, and which process holds out_dir's lock while they happen
      const renamed = [];
      let holder = null;
      const rename = async (from, to) => {
        if (holder === null) { try { holder = JSON.parse(fs.readFileSync(path.join(out, LOCK_NAME), 'utf8')).pid; } catch { holder = 'nobody'; } }
        renamed.push(path.relative(out, to));
        await fsp.rename(from, to);
      };
      const c1 = await hush(() => main([cfgA, '--no-renders'], { publish: { rename } }));
      const left = fs.readdirSync(out).filter((f) => f.startsWith(LOCK_NAME));
      ok(c1 === 0 && renamed.join() === 'a.json,data/b.json,manifest.json' && holder === process.pid && !left.length, `main: out_dir's lock held through the renames and let go at the end, the manifest renamed last (exit ${c1}; renamed ${renamed.join(', ')}; lock held by ${holder}; left behind: ${left.join(', ') || 'nothing'})`);
      // the command line, into a folder whose lock a running process (this one) holds
      const held = path.join(dir, 'held');
      await fsp.mkdir(held);
      await fsp.writeFile(path.join(held, LOCK_NAME), `${JSON.stringify({ pid: process.pid, started: '2026-11-03T00:00:00.000Z', config: 'another.yaml' })}\n`);
      const heldBefore = listing(held), cfgHeld = await conf('held', 'held', filesBody);
      const child = await new Promise((res) => { execFile(process.execPath, [TOOL_FILE, cfgHeld, '--no-renders'], { cwd: dir }, (err, stdout, stderr) => res({ code: err ? err.code : 0, stdout, stderr })); });
      ok(child.code === 64 && child.stderr.includes(path.join(held, LOCK_NAME)) && child.stderr.includes(`process ${process.pid}`) && listing(held) === heldBefore, `the command line: an export into a folder whose lock a running process holds exits 64, naming the lock and its PID, and leaves the folder as it was (exit ${child.code}; ${child.stderr.trim().split('\n').pop()}; ${listing(held) === heldBefore ? 'unchanged' : 'changed'})`);
      // --only b, while the manifest's entry a has quality flags: a is kept, its flags stop the run (exit 4), nothing is
      // written, and the summary names a
      const manFile = path.join(out, 'manifest.json'), man = JSON.parse(await fsp.readFile(manFile, 'utf8'));
      man.files.find((e) => e.id === 'a').quality_flags = ['render front-near (at 1448 px/m): web copy vs source, luma SSIM 0.9601 < 0.97 (a stand-in flag)'];
      await fsp.writeFile(manFile, `${JSON.stringify(man, null, 2)}\n`);
      const outBefore = listing(out);
      const c2 = await hush(() => main([cfgA, '--only', 'b', '--no-renders']));
      const text2 = said.join(''), same2 = listing(out) === outBefore;
      ok(c2 === 4 && same2 && text2.includes('quality flags of entries kept from the manifest (--only): a [render front-near') && text2.includes('add a to --only'), `main: with --only, an entry kept from the manifest with quality flags stops the run (exit ${c2}; out_dir ${same2 ? 'unchanged' : 'changed'}; ${text2.split('\n').filter((l) => l.includes('quality flags') || l.startsWith('FLAGGED')).join(' | ') || 'no flag lines'})`);
      // two sounds, and a browser check that can't run at all: every checked sound fails (exit 1), nothing is written
      if (TOOLS.afconvert) {
        for (const [n, f] of [['s1', 0.1], ['s2', 0.13]]) {
          const pcm = Buffer.alloc(9600);
          for (let i = 0; i < 4800; i++) pcm.writeInt16LE(Math.round(8000 * Math.sin(i * f)), i * 2);
          await fsp.writeFile(path.join(dir, 'src', `${n}.wav`), writeWav({ format: 1, channels: 1, sampleRate: 48000, blockAlign: 2, bits: 16 }, pcm));
        }
        // .m4a copies only (mp3_bitrate and ogg_bitrate false): the browser check's stand-in throws before reading any
        const cfgS = await conf('sounds', 'out-sounds', 'sounds:\n  - { id: s1, source: src/s1.wav, before_first_play: true, mp3_bitrate: false, ogg_bitrate: false }\n  - { id: s2, source: src/s2.wav, before_first_play: false, mp3_bitrate: false, ogg_bitrate: false }\n');
        const c3 = await hush(() => main([cfgS, '--no-renders', '--browser-check'], { browserCheck: async () => { throw new Error('stand-in: no browser could start'); } }));
        const text3 = said.join('');
        ok(c3 === 1 && !fs.existsSync(path.join(dir, 'out-sounds')) && text3.includes('browser check failed: stand-in: no browser could start') && text3.includes('FAILED: s1, s2'), `main: a browser check that can't run fails every checked sound (exit ${c3}; ${text3.split('\n').filter((l) => l.startsWith('FAILED') || l.includes('browser check')).join(' | ') || 'no such lines'})`);
      }
    } catch (x) { fails.push(`the run through main: ${x.stack?.split('\n').slice(0, 3).join(' ') || x.message}`); } finally { process.stderr.write = put; console.log = say; await fsp.rm(dir, { recursive: true, force: true }); }
  }
  return fails;
}

// The manifest's own size is part of its totals: written, measured and written again until the numbers it
// states are the numbers it has. Its byte count settles without compressing, since only the count of digits in
// the numbers it states moves its length. Its Brotli size is another matter: a different stated number changes
// Brotli's choices through the whole file, by up to 160 bytes either way on the example config's manifests (seven
// of about 496 KB from 2026-11-02; one measured from 43,931 to 44,163 B), so a stated size may never come back, or
// two may take turns forever. So each padding, from none to MANIFEST_PAD_MAX spaces in a field of their own, gets
// up to 8 tries, each stating the Brotli size the one before measured, until one states its own; a padding
// changes the whole file's compression, so each is a fresh draw. On those seven manifests this settled at 2 to 16
// spaces, after 20 to 126 compressions, where the earlier search, to 64 spaces, once found none in 269. If none
// settles, the manifest states its exact byte count and a Brotli size measured just before (exact: false:
// approximate), and the run warns. sizeOf stands in for brotliSize in the self-test.
const MANIFEST_PAD_MAX = 1024;
async function manifestBytes(build, quality, sizeOf = (buf) => brotliSize(buf, quality)) {
  const textOf = (m) => JSON.stringify(build(m), null, 2) + '\n';
  // the byte count the text has when it states it, its other numbers kept (null if it hasn't settled in 32 rounds,
  // which a length that grows only with the count of its own digits never needs)
  const fit = (m) => { let n = m.bytes; for (let k = 0; k < 32; k++) { const len = Buffer.byteLength(textOf({ ...m, bytes: n })); if (len === n) return n; n = len; } return null; };
  let bytes = 0, brotli = 0;
  for (let pad = 0; pad <= MANIFEST_PAD_MAX; pad++) {
    const tried = new Set();
    for (let k = 0; k < 8 && !tried.has(brotli); k++) {
      tried.add(brotli);
      const n = fit({ bytes, brotli, pad, exact: true });
      if (n == null) break;
      bytes = n;
      const text = textOf({ bytes, brotli, pad, exact: true }), got = await sizeOf(Buffer.from(text));
      if (got === brotli) return { text, bytes, brotli, pad, exact: true };
      brotli = got;
    }
  }
  const m = { bytes, brotli, pad: 0, exact: false };
  m.bytes = fit(m) ?? m.bytes;
  m.brotli = await sizeOf(Buffer.from(textOf(m)));
  m.bytes = fit(m) ?? m.bytes;
  const text = textOf(m), b = Buffer.from(text);
  return { text, bytes: b.length, brotli: await sizeOf(b), pad: 0, exact: false };
}

// The manifest as a function of what it states about its own size (m: bytes, brotli, pad, exact), for
// manifestBytes: the totals of before_first_play and web count the manifest itself once. The run and the self-test
// both build it here.
export function manifestBuilder({ files, missing, generated, toolSha, versions, config, bq, ktx2FloatDir }) {
  const sum = (list, f) => list.reduce((s, e) => s + (f(e) || 0), 0);
  const totalsFor = (list, m) => ({
    files: list.length + 1,
    bytes: sum(list, (e) => e.bytes) + m.bytes,
    brotli_bytes: sum(list, (e) => e.brotli_bytes) + m.brotli,
    served_bytes: sum(list, (e) => e.served_bytes) + Math.min(m.bytes, m.brotli),
    gpu_bytes: { compressed: sum(list, (e) => e.gpu_bytes?.compressed), bc1_bc3: sum(list, (e) => e.gpu_bytes?.bc1_bc3), rgba8: sum(list, (e) => e.gpu_bytes?.rgba8) },
  });
  const bfpList = files.filter((e) => e.before_first_play);
  return (m) => ({
    schema: 'aetherwild-asset-manifest/1',
    generated,
    generated_by: { tool: relRepo(TOOL_FILE), tool_sha256: toolSha, versions, what: 'this run; each entry\'s exported block says which run, tool and config made its files (--only keeps entries from earlier runs)' },
    config,
    complete: missing.length === 0,
    missing_ids: missing.length ? missing : undefined,
    totals: {
      what: 'Sizes of the files in this folder, reported for load time; there is no size limit (the user dropped every download limit on 2026-10-27). bytes: on disk; brotli_bytes: Brotli at the quality below; served_bytes: what the server sends (Brotli where it is smaller); gpu_bytes: GPU memory of the textures once uploaded, by what the browser offers (compressed: UASTC as ASTC 4x4 or BC7, 8 bits per texel, which Chrome and Safari offer and which is the quality the export checks scored, ETC1S 4 bits without alpha; bc1_bc3: where only S3TC is offered, as in Firefox on macOS, BC1 at 4 bits or BC3 at 8 with alpha, lower quality, not scored; rgba8: expanded to plain RGBA). Full texture quality needs ASTC or BC7. manifest.json itself is counted in before_first_play and web. MB = 1,000,000 bytes.',
      brotli_quality: bq,
      before_first_play: totalsFor(bfpList, m),
      web: totalsFor(files, m),
      plain: { files: files.filter((e) => e.plain || e.kind === 'file').length, bytes: sum(files, (e) => e.plain?.bytes ?? (e.kind === 'file' ? e.bytes : 0)), brotli_bytes: sum(files, (e) => e.plain?.brotli_bytes ?? (e.kind === 'file' ? e.brotli_bytes : 0)), served_bytes: sum(files, (e) => e.plain?.served_bytes ?? (e.kind === 'file' ? e.served_bytes : 0)), what: 'the plain copies (glTF with PNG textures, PNG, WAV) plus the data files, which have one form' },
      sound_copies: files.some((e) => e.kind === 'sound') ? Object.fromEntries([['m4a', (e) => e], ['wav', (e) => e.plain], ['mp3', (e) => e.mp3], ['ogg', (e) => e.ogg]].map(([k, g]) => { const l = files.filter((e) => e.kind === 'sound' && g(e)).map(g); return [k, { files: l.length, bytes: sum(l, (x) => x.bytes), brotli_bytes: sum(l, (x) => x.brotli_bytes), served_bytes: sum(l, (x) => x.served_bytes) }]; })) : undefined,
      ktx2_float: ktx2FloatDir ? { files: files.filter((e) => e.ktx2_float).length, models_bytes: sum(files, (e) => e.ktx2_float?.bytes), models_brotli_bytes: sum(files, (e) => e.ktx2_float?.brotli_bytes), models_served_bytes: sum(files, (e) => e.ktx2_float?.served_bytes), what: 'the KTX2 + float copies of the models only; with them an engine also loads the web copies of the textures, sounds and data files' } : undefined,
      manifest: { bytes: m.bytes, brotli_bytes: m.brotli, exact: m.exact ? undefined : false, padding: m.pad ? ' '.repeat(m.pad) : undefined, what: m.pad ? 'padding: spaces that let this file state its own Brotli size exactly' : m.exact ? undefined : 'approximate: the Brotli size this file states did not settle (its byte count is exact)' },
    },
    files,
  });
}

/* ----------------------------------------------------------------------------------------------------- */
/* Publishing: out_dir's lock, the --only merge, the publish decision and the renames                      */
/* ----------------------------------------------------------------------------------------------------- */

// One export at a time per out folder: <out_dir>/.export-lock, holding the run's PID and start time. It is made
// exclusively: written whole under a name of this run's own and linked to .export-lock, which fails when a lock is
// there, so a lock never appears half-written. A lock that is there always stops the run with a usage error naming
// it: a lock whose PID runs belongs to another export, and a lock whose PID no longer runs (or that names none) was
// left by an export that ended without letting go of it. That one is never taken over, because two runs that each
// found it stale could both go ahead (Codex's review, 2026-11-06): the message says to check that no export into the
// folder runs and delete it.
const LOCK_NAME = '.export-lock';
function pidRunning(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}
async function takeLock(outDir, info = {}) {
  const file = path.join(outDir, LOCK_NAME);
  const body = `${JSON.stringify({ pid: process.pid, started: new Date().toISOString(), ...info })}\n`;
  const mine = path.join(outDir, `${LOCK_NAME}.new-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
  await fsp.writeFile(mine, body, { flag: 'wx' });
  try {
    // a lock that goes between the link and the read (its export just let go of it) is tried again
    for (let k = 0; k < 8; k++) {
      try { await fsp.link(mine, file); return { file, body, released: false }; } catch (e) { if (e.code !== 'EEXIST') throw e; }
      let text;
      try { text = await fsp.readFile(file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') continue; throw e; }
      let held = null;
      try { held = JSON.parse(text); } catch { /* not a lock this tool wrote: nothing runs it */ }
      if (pidRunning(held?.pid)) throw new UsageError(`out_dir is in use: ${file} is held by process ${held.pid}${held.started ? ` (started ${held.started})` : ''}, another export into ${outDir}; wait for it to finish (if process ${held.pid} is not an export, delete the lock)`);
      throw new UsageError(`out_dir: ${file} was left by an export that is no longer running (${Number.isInteger(held?.pid) ? `process ${held.pid}` : 'it names no process'}${held?.started ? `, started ${held.started}` : ''}); a lock is never taken over, so check that no export into ${outDir} is running, then delete the lock and run again`);
    }
    throw new UsageError(`out_dir: ${file} could not be taken (it came and went each time)`);
  } finally { await fsp.rm(mine, { force: true }); }
}
// Lets go of a lock takeLock gave: the file is deleted only while it is still this run's.
async function releaseLock(lock) {
  if (!lock || lock.released) return;
  lock.released = true;
  try { if ((await fsp.readFile(lock.file, 'utf8')) === lock.body) await fsp.unlink(lock.file); } catch { /* gone already */ }
}
function releaseLockSync(lock) {
  if (!lock || lock.released) return;
  lock.released = true;
  try { if (fs.readFileSync(lock.file, 'utf8') === lock.body) fs.unlinkSync(lock.file); } catch { /* gone already */ }
}

// A run stopped by Ctrl-C, SIGTERM or SIGHUP runs what onStop holds, newest first (the publishing's cleanup, then
// main's: the lock, the temporary folder and an out_dir made for the lock), and exits with 128 plus the signal's
// number.
const onStop = new Set();
let stopArmed = false;
function armStopHandlers() {
  if (stopArmed) return;
  stopArmed = true;
  for (const [sig, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) {
    process.on(sig, () => {
      for (const f of [...onStop].reverse()) { try { f(); } catch { /* the next one still runs */ } }
      log(`export_web: stopped by ${sig}`);
      process.exit(code);
    });
  }
}

// What stops files from being published into out_dir, one line each: a folder they go into that is not inside
// out_dir once links are followed (by real path, case ignored as macOS folders do), where a link would make the run
// write elsewhere, and a destination that is a folder.
function destinationErrors(outDir, rels) {
  const outReal = realPathish(outDir).toLowerCase(), errors = [], seen = new Set();
  for (const rel of rels) {
    const dest = path.join(outDir, rel), dir = path.dirname(dest);
    if (!seen.has(dir)) {
      seen.add(dir);
      const real = realPathish(dir);
      if (!isInside(real.toLowerCase(), outReal)) errors.push(`${path.relative(outDir, dir) || '.'}/ (for ${rel}) leads out of out_dir, to ${real}`);
    }
    try { if (fs.lstatSync(dest).isDirectory()) errors.push(`${rel} is a folder, where a file goes`); } catch { /* not there yet */ }
  }
  return errors;
}

// Publishing. Every file, the manifest last, is first written under a temporary name beside its place
// (.NAME.export-tmp-PID, which the list of files not in the manifest skips), and only once all of them are there is
// each renamed over its place, in order, so the manifest is renamed last. Each temporary file is made exclusively
// (never written through a link): a file or link already under its name (left by an earlier run that had this PID,
// or put there by something else) stops the publishing before anything is written, and is left alone (Codex's
// review, 2026-11-06). A failure or a stop before the renames removes the temporary files this run made and any
// folder made for them, and leaves out_dir as it was. The renames take a
// moment, and a stop during them can leave some files new under the old manifest (the temporary files not renamed
// yet are still removed). items: { rel, from } (a file to copy) or { rel, text }, the manifest last. copy and
// rename stand in for the file system in the self-test. A failure is thrown with publishPhase (checking, staging or
// renaming), renamed (how many files were renamed into place) and, from the check, pathErrors.
async function publish(outDir, items, { copy = (from, to) => fsp.copyFile(from, to, fs.constants.COPYFILE_FICLONE | fs.constants.COPYFILE_EXCL), rename = fsp.rename } = {}) {
  const staged = [], made = [];
  let renamed = 0, phase = 'checking';
  // the temporary files this run made that aren't renamed yet, then the folders made for them that are empty again
  const cleanup = () => {
    for (const s of staged) if (s.mine && !s.done) { try { fs.unlinkSync(s.tmp); } catch { /* not made yet, or gone */ } }
    for (const [dir, first] of [...made].reverse()) removeMadeDirsSync(dir, first);
  };
  const leftover = (tmp) => new Error(`not published: ${path.relative(outDir, tmp)} is already there (a file or link left by an earlier run, or put there by something else); it was left alone: delete it and run again`);
  onStop.add(cleanup);
  try {
    const away = destinationErrors(outDir, items.map((it) => it.rel));
    if (away.length) throw Object.assign(new Error(`not published: ${away.join('; ')}`), { pathErrors: away });
    phase = 'staging';
    for (const it of items) {
      const dest = path.join(outDir, it.rel), dir = path.dirname(dest);
      const first = await fsp.mkdir(dir, { recursive: true });
      if (first) made.push([dir, first]);
      const s = { tmp: path.join(dir, `.${path.basename(dest)}.export-tmp-${process.pid}`), dest, mine: false, done: false };
      staged.push(s);
      if (await fsp.lstat(s.tmp).then(() => true, () => false)) throw leftover(s.tmp);
      // the run's own from here, so a stop while it is written removes it, unless something else made it first
      s.mine = true;
      try {
        if (it.text != null) await fsp.writeFile(s.tmp, it.text, { flag: 'wx' });
        else await copy(it.from, s.tmp);
      } catch (e) { if (e.code === 'EEXIST') { s.mine = false; throw leftover(s.tmp); } throw e; }
    }
    phase = 'renaming';
    for (const s of staged) { await rename(s.tmp, s.dest); s.done = true; renamed++; }
    return { files: staged.length };
  } catch (e) {
    cleanup();
    throw Object.assign(e, { publishPhase: phase, renamed, total: items.length });
  } finally { onStop.delete(cleanup); }
}

// --only: the entries of out_dir's manifest that this run doesn't export (freshIds) are kept only while each is
// still what the config makes (listed, the same kind and settings, the same source bytes and, for a .gltf, the same
// bytes in every separate file it loads, as its entry recorded them) and its files in out_dir still match it.
// before_first_play, which changes no file, is taken from the config. Returns { kept, errors, bfpChanged }.
async function mergeKept(old, freshIds, cfg, bq) {
  const kept = [], errors = [], bfpChanged = [];
  if (old?.schema !== 'aetherwild-asset-manifest/1' || !Array.isArray(old.files)) return { kept, errors: [`out_dir's ${cfg.manifestName} is not an aetherwild-asset-manifest/1 file; run the whole config`], bfpChanged };
  const abs = (p) => (path.isAbsolute(p) ? p : path.join(REPO_ROOT, p));
  const shaOf = async (p) => { try { return await sha256File(p); } catch { return null; } };
  for (const e of old.files) {
    if (freshIds.has(e.id)) continue;
    const now = cfg.allAssets.get(e.id);
    if (!now) { errors.push(`${e.id}: in ${cfg.manifestName} but no longer in the config (a whole run writes a manifest without it)`); continue; }
    if (now.kind !== e.kind) { errors.push(`${e.id}: a ${e.kind} in ${cfg.manifestName}, a ${now.kind} in the config: add it to --only`); continue; }
    if (!e.exported) e.exported = { at: old.generated, tool_sha256: old.generated_by?.tool_sha256, config: old.config, settings_sha256: null };
    if (e.exported.settings_sha256 !== now.settingsSha256) { errors.push(`${e.id}: its settings in the config are not the ones it was exported with${e.exported.settings_sha256 ? '' : ' (its entry records none)'}: add it to --only`); continue; }
    const srcSha = await shaOf(now.source);
    if (srcSha !== e.source?.sha256) { errors.push(`${e.id}: its source ${relRepo(now.source)} ${srcSha ? 'changed' : 'is missing'} since it was exported: add it to --only`); continue; }
    // a .gltf's separate files: every one its entry recorded must have the same bytes, and the source may load no
    // other (an entry from before they were recorded records none)
    const changed = [];
    const recorded = new Map((e.source?.resources || []).map((x) => [path.resolve(abs(x.path)), x]));
    for (const [p, x] of recorded) { const s = await shaOf(p); if (s !== x.sha256) changed.push(`${x.path} ${s ? 'changed' : 'is missing'}`); }
    if (now.kind === 'model') {
      let files = [];
      try { files = await gltfResourceFiles(now.source); } catch (x) { changed.push(`its separate files can't be read (${x.message.split('\n')[0]})`); }
      for (const f of files) if (!recorded.has(path.resolve(f))) changed.push(`${relRepo(f)} is not recorded in its entry`);
    }
    if (changed.length) { errors.push(`${e.id}: its source's separate files differ from the ones it was exported from (${changed.join('; ')}): add it to --only`); continue; }
    if (e.before_first_play !== now.beforeFirstPlay) { bfpChanged.push(`${e.id}: before_first_play ${e.before_first_play} -> ${now.beforeFirstPlay}`); e.before_first_play = now.beforeFirstPlay; }
    for (const f of [e, e.plain, e.ktx2_float, e.mp3, e.ogg].filter(Boolean)) {
      const p = path.join(cfg.outDir, f.path);
      let b = null; try { b = await fsp.readFile(p); } catch { /* missing */ }
      if (!b) errors.push(`${e.id}: ${f.path} is listed in ${cfg.manifestName} but missing from out_dir`);
      else if (b.length !== f.bytes || sha256(b) !== f.sha256) errors.push(`${e.id}: ${f.path} no longer matches ${cfg.manifestName} (${b.length} B on disk, ${f.bytes} B listed)`);
      else if (f.brotli_bytes == null || old.totals?.brotli_quality !== bq) { f.brotli_bytes = await brotliSize(b, bq); f.served_bytes = Math.min(f.bytes, f.brotli_bytes); }
    }
    kept.push(e);
  }
  return { kept, errors, bfpChanged };
}

// The publish decision: nothing is published while an asset failed or the --only merge has errors, nor, without
// --allow-quality-flags, while any entry the manifest would hold has quality flags: a fresh asset's (flagged) or an
// entry --only keeps from the manifest (kept), whose flags came from the run that exported it.
function publishGate({ failed, mergeErrors, flagged, kept, allowQualityFlags }) {
  const keptFlagged = kept.filter((e) => e.quality_flags?.length);
  const blockedByFlags = flagged.length + keptFlagged.length > 0 && !allowQualityFlags;
  return { keptFlagged, blockedByFlags, publish: !failed.length && !mergeErrors.length && !blockedByFlags };
}
// The summary's lines about quality flags: the fresh assets', the kept entries', and what became of the run.
function flagLines({ flagged, gate, failed, published, outDir }) {
  const lines = [];
  if (flagged.length) lines.push(`quality flags: ${flagged.map((r) => `${r.id} [${r.flags.join('; ')}]`).join(' | ')}`);
  if (gate.keptFlagged.length) lines.push(`quality flags of entries kept from the manifest (--only): ${gate.keptFlagged.map((e) => `${e.id} [${e.quality_flags.join('; ')}]`).join(' | ')}`);
  if ((flagged.length || gate.keptFlagged.length) && !failed.length) {
    if (gate.blockedByFlags) lines.push(`FLAGGED: nothing written to ${outDir} (fix the settings, waive per asset with render_check or quality_thresholds in the config, or try settings with --allow-quality-flags${gate.keptFlagged.length ? `; a kept entry's flags are its last export's: add ${gate.keptFlagged.map((e) => e.id).join(', ')} to --only to export it again` : ''})`);
    else if (published) lines.push('written anyway (--allow-quality-flags): the manifest lists the flags');
  }
  return lines;
}

// argv: the command line's arguments; hooks: stand-ins for parts of the run in the self-test (runExport)
async function main(argv = process.argv.slice(2), hooks = {}) {
  const cli = parseArgs(argv);
  if (cli.help || (!cli.config && !cli.compare && !cli.selftest)) {
    const lines = fs.readFileSync(TOOL_FILE, 'utf8').split('\n').slice(1);
    const head = lines.slice(0, lines.findIndex((l) => !l.startsWith('//')));
    process.stdout.write(head.map((l) => l.slice(3)).join('\n') + '\n');
    return cli.help ? 0 : 64;
  }
  if (cli.selftest) {
    const fails = await selftest();
    console.log(fails.length ? `selftest: ${fails.length} FAILED\n  ${fails.join('\n  ')}` : 'selftest: all passed');
    return fails.length ? 1 : 0;
  }
  if (cli.compare) return compareFiles(...cli.compare, { structureOnly: cli.structureOnly, tolerance: cli.tolerance });
  const cfg = await loadConfig(cli.config, cli);
  for (const [k, v] of Object.entries(TOOLS)) if (!v && !(k === 'blender' && !cli.renders)) throw new UsageError(`required tool not found: ${k}`);
  // The out folder's lock (takeLock) is taken here, before anything in the folder is read, and held to the end of the
  // run. The folder is made for it if it isn't there, and removed again at the end if nothing was written into it.
  // A stopped run (armStopHandlers) lets go of its lock, its temporary folder and the folder it made.
  const madeOut = await fsp.mkdir(cfg.outDir, { recursive: true });
  const state = { lock: null, tmpDir: null, published: false };
  const stop = () => {
    if (state.lock) releaseLockSync(state.lock);
    if (state.tmpDir && !cli.keepTemp) fs.rmSync(state.tmpDir, { recursive: true, force: true });
    if (madeOut && !state.published) removeMadeDirsSync(cfg.outDir, madeOut);
  };
  armStopHandlers();
  onStop.add(stop);
  try {
    state.lock = await takeLock(cfg.outDir, { config: relRepo(cfg.path) });
    // every folder in out_dir that the config's files go into must stay inside it once links are followed: checked
    // here, so a run that could never publish stops at once, and again just before publishing
    const away = destinationErrors(cfg.outDir, cfg.outputRels);
    if (away.length) throw new UsageError(`out_dir: ${away.join('; ')}; files written there would land outside out_dir`);
    return await runExport(cfg, cli, state, hooks);
  } finally {
    onStop.delete(stop);
    await releaseLock(state.lock);
    if (state.tmpDir) { if (!cli.keepTemp) await fsp.rm(state.tmpDir, { recursive: true, force: true }); else log(`  temporary files kept in ${state.tmpDir}`); }
    if (madeOut && !state.published) removeMadeDirsSync(cfg.outDir, madeOut);
  }
}

// One export run, between taking out_dir's lock and letting it go (main): returns the exit code. state.tmpDir: its
// temporary folder, which main removes; state.published: whether it wrote out_dir. hooks.browserCheck stands in for
// browserCheck, hooks.publish for publish's file system calls (copy, rename) and hooks.renderJob for Blender's render
// jobs (runRenderJob), in the self-test.
async function runExport(cfg, cli, state, hooks = {}) {
  const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'export-web-'));
  state.tmpDir = tmpDir;
  const ctx = { jobs: cli.jobs, tmpDir, cacheDir: cli.cache, evidenceDir: cfg.evidenceDir, crops: cli.crops && !!cfg.evidenceDir, keepTextures: cli.keepTextures, renderSize: cli.renderSize, ktx2Float: !!cfg.ktx2FloatDir, render: cfg.render, renderJob: hooks.renderJob };
  // the macOS build: part of every cached AAC encode's key (afconvertCached)
  if (ctx.cacheDir) { try { ctx.osBuild = (await run('/usr/bin/sw_vers', ['-buildVersion'])).stdout.trim() || null; } catch { ctx.osBuild = null; } }
  if (ctx.evidenceDir) await fsp.mkdir(ctx.evidenceDir, { recursive: true });
  const versions = await toolVersions();
  const started = Date.now();
  log(`export_web: ${cfg.models.length} models, ${cfg.textures.length} textures, ${cfg.sounds.length} sounds, ${cfg.files.length} files -> ${cfg.outDir}`);
  const guard = (kind, fn) => async (asset) => {
    try {
      const r = await fn(asset, ctx);
      log(`  ${r.ok ? 'ok  ' : 'FAIL'} ${kind} ${asset.id}: ${fmtBytes(r.web?.bytes || 0)} web, ${fmtBytes(r.plain?.bytes || 0)} plain${r.flags.length ? `, ${r.flags.length} quality flags` : ''} (${r.seconds}s)`);
      for (const e of r.errors) log(`       error: ${e}`);
      return r;
    } catch (e) {
      log(`  FAIL ${kind} ${asset.id}: ${e.message}`);
      return { id: asset.id, kind, ok: false, errors: [e instanceof AssetError ? e.message : e.stack || e.message], warnings: [], flags: [] };
    }
  };
  const models = await pool(cfg.models, cli.jobs, guard('model', processModel));
  const textures = await pool(cfg.textures, cli.jobs, guard('texture', processTexture));
  if (cfg.sounds.length) {
    log(`  sounds: copying ${cfg.sounds.length} sources, encoding the Ogg Vorbis copies in Blender`);
    if (ctx.cacheDir && !ctx.osBuild) log('  sounds: the macOS build can\'t be read, so Apple\'s AAC encodes are not cached (an .m4a can differ from run to run)');
    ctx.soundPrep = await prepareSounds(cfg.sounds, ctx);
  }
  const sounds = await pool(cfg.sounds, Math.max(cli.jobs, 4), guard('sound', encodeSound));
  let browsers = null;
  if (cli.browserCheck && sounds.some((s) => s.files)) {
    log('  browser check: decoding every .m4a, MP3 and Ogg copy in Chrome, Firefox and WebKit');
    const checked = sounds.filter((s) => s.files);
    try { browsers = await (hooks.browserCheck || browserCheck)(checked); } catch (e) {
      // no engine could run at all (Playwright missing, the page server failing): every sound's check fails
      browsers = { error: e.message.split('\n')[0] };
      for (const s of checked) { s.errors.push(`browser check: ${browsers.error}`); s.ok = false; }
    }
    if (browsers.error) log(`  browser check failed: ${browsers.error}`);
    else log(`  browser check: ${Object.entries(browsers).map(([label, r]) => (r.error ? `${label} failed (${r.error})` : `${label} ${r.version} (${r.results.length} sounds)`)).join(', ')}`);
  }
  // the render check: every model with files, judged by its render_check (none: rendered only if renders are on)
  const assetOf = (id) => cfg.models.find((a) => a.id === id);
  // a model whose result is replaced (a step-up or a halving kept) keeps its place in models
  const replace = (m, r) => { if (r !== m) { for (const k of Object.keys(m)) delete m[k]; Object.assign(m, r); } };
  // every step-up round and halving trial on the console, with its scores and how far the views nearest the margin
  // are from it
  const signed = (v, d) => `${v >= 0 ? '+' : ''}${v.toFixed(d)}`;
  const nearest = (tm) => (tm ? `nearest the margin: ${tm.ssimY.view} SSIM ${signed(tm.ssimY.by, 4)}, ${tm.psnr.view} PSNR ${signed(tm.psnr.by, 2)} dB` : 'no view judged');
  const slotsOf = (x) => x.slots.join('+') || 'other';
  const logTrials = (m) => {
    const s = m.stepUp;
    if (s?.needed) {
      log(`  step-up: ${m.id}: ${s.start.below.length} of ${s.start.judged} views below the margin at the start sizes (${s.start.below.slice(0, 4).map((x) => `${x.view} ${x.ssimY} / ${x.psnr} dB`).join(', ')}${s.start.below.length > 4 ? ', ...' : ''}; ${nearest(s.start.toMargin)})`);
      for (const r of s.rounds) log(`  step-up: ${m.id} round ${r.round}: ${r.doubled.map((d) => `texture ${d.texture} (${slotsOf(d)}) ${d.from} -> ${d.to}`).join(', ')}: ${r.result === 'failed' ? `failed (${r.why})` : `${r.result} (worst view ${r.worst.ssimY} / ${r.worst.psnr} dB; ${nearest(r.toMargin)})`}`);
      log(`  step-up: ${m.id}: ${s.result}`);
      for (const h of s.halvingBack) log(`  halving back: ${m.id} texture ${h.texture} (${slotsOf(h)}) ${h.from} px: tried ${h.tried}, ${h.result === 'halved' ? `halved (worst view ${h.worst.ssimY} / ${h.worst.psnr} dB; ${nearest(h.toMargin)})` : `kept at ${h.from} (${h.why}${h.toMargin ? `; ${nearest(h.toMargin)}` : ''})`}`);
    }
    for (const b of m.belowTarget || []) log(`  below target: ${m.id} texture ${b.texture} (${slotsOf(b)}) ${Math.max(...b.size)} px, ${b.texelsPerScreenPx} texels per screen px: tried ${b.tried}, ${b.result === 'halved' ? `halved (worst view ${b.worst.ssimY} / ${b.worst.psnr} dB; ${nearest(b.toMargin)})` : `kept at ${Math.max(...b.size)} (${b.why}${b.toMargin ? `; ${nearest(b.toMargin)}` : ''})`}`);
  };
  if (cli.renders) {
    await pool(models.filter((m) => m.files), Math.min(3, cli.jobs + 1), async (m) => {
      const asset = assetOf(m.id);
      try { await renderModel(m, asset, ctx); log(`  rendered ${m.id}${m.flags.some((f) => f.startsWith('render ')) ? ' (render check flagged at the start sizes)' : ''}`); }
      catch (e) { if (asset.renderCheck !== 'none') m.errors.push(`render check not run: Blender failed (${e.message.split('\n').slice(0, 2).join(' ')})`); else m.warnings.push(`render failed: ${e.message.split('\n')[0]}`); log(`  render failed ${m.id}: ${e.message.split('\n').slice(0, 3).join(' ')}`); }
      m.ok = m.errors.length === 0;
      if (m.ok) { replace(m, await sizeByRenders(m, asset, ctx)); logTrials(m); }
    });
  } else {
    for (const m of models) if (m.files && assetOf(m.id).renderCheck !== 'none') m.flags.push('render check not run (--no-renders): nothing compared this model\'s renders with the source\'s');
    for (const m of models) if (m.files && m.ok) { replace(m, await sizeByRenders(m, assetOf(m.id), ctx)); logTrials(m); }
  }
  const dataFiles = await pool(cfg.files, 4, guard('file', processFile));
  const all = [...models, ...textures, ...sounds, ...dataFiles];
  // Every source is read (or copied) once and everything of its asset is made from those bytes, but a .gltf's
  // separate files are rendered from disk, and a manifest naming a source that has since changed would describe
  // files no longer made from what is on disk: a source that changed during the run fails its asset.
  await pool(all.filter((r) => r.ok && r.source), 4, async (r) => {
    const now = await sha256File(r.source.path).catch(() => null);
    const res = [];
    for (const x of r.source.resources || []) if ((await sha256File(path.isAbsolute(x.path) ? x.path : path.join(REPO_ROOT, x.path)).catch(() => null)) !== x.sha256) res.push(x.path);
    if (now !== r.source.sha256 || res.length) { r.errors.push(`the source ${now ? 'changed' : 'disappeared'} during the run${res.length ? ` (${res.join(', ')})` : ''}: run it again`); r.ok = false; log(`  FAIL ${r.kind} ${r.id}: its source changed during the run`); }
  });
  const failed = all.filter((r) => !r.ok);
  const flagged = all.filter((r) => r.ok && r.flags.length);
  const assetsById = new Map([...cfg.models, ...cfg.textures, ...cfg.sounds, ...cfg.files].map((a) => [a.id, a]));
  const ext = { model: ['glb', 'glb'], texture: ['ktx2', 'png'], sound: ['m4a', 'wav'] };
  const bq = cli.brotliQuality;
  // Brotli sizes, at the one fixed quality the lead's server would use (11 unless --brotli-quality says otherwise)
  const sizeJobs = [];
  for (const r of all) {
    if (!r.ok || !r.files) continue;
    for (const [k, f] of Object.entries(r.files)) if (f) sizeJobs.push([r, k, f]);
  }
  const brotliOf = new Map();
  await pool(sizeJobs, 6, async ([r, k, f]) => { brotliOf.set(`${r.id}/${k}`, await brotliSize(await fsp.readFile(f), bq)); });
  const served = (bytes, br) => Math.min(bytes, br);
  const toolBytes = await fsp.readFile(TOOL_FILE), toolSha = sha256(toolBytes);
  const entries = [];
  for (const r of all) {
    if (!r.ok || !r.files) continue;
    const asset = assetsById.get(r.id);
    const br = (k) => brotliOf.get(`${r.id}/${k}`);
    const exported = { at: new Date(started).toISOString(), tool_sha256: toolSha, config: { path: relRepo(cfg.path), sha256: cfg.sha256 }, settings_sha256: cfg.allAssets.get(r.id).settingsSha256 };
    if (r.kind === 'file') {
      entries.push({ id: r.id, kind: 'file', path: asset.path, bytes: r.web.bytes, brotli_bytes: br('web'), served_bytes: served(r.web.bytes, br('web')), sha256: r.web.sha256, before_first_play: asset.beforeFirstPlay, source: { path: relRepo(r.source.path), sha256: r.source.sha256, bytes: r.source.bytes }, settings: { copied: true }, exported });
      if (asset.note !== undefined) entries[entries.length - 1].note = asset.note;
      continue;
    }
    const [we, pe] = ext[r.kind];
    const webRel = `${r.id}.${we}`, plainRel = path.posix.join(cfg.plainDir, `${r.id}.${pe}`);
    const e = {
      id: r.id, kind: r.kind, path: webRel, bytes: r.web.bytes, brotli_bytes: br('web'), served_bytes: served(r.web.bytes, br('web')), sha256: r.web.sha256,
      plain: { path: plainRel, bytes: r.plain.bytes, brotli_bytes: br('plain'), served_bytes: served(r.plain.bytes, br('plain')), sha256: r.plain.sha256 },
      before_first_play: asset.beforeFirstPlay,
    };
    if (r.kind === 'model' && r.ktx2Float) {
      e.ktx2_float = { path: path.posix.join(cfg.ktx2FloatDir, `${r.id}.glb`), bytes: r.ktx2Float.bytes, brotli_bytes: br('ktx2Float'), served_bytes: served(r.ktx2Float.bytes, br('ktx2Float')), sha256: r.ktx2Float.sha256, what: 'the web copy\'s KTX2 textures, byte for byte, with the plain copy\'s float geometry (no meshopt, no quantization)' };
    }
    if (r.kind === 'model') {
      Object.assign(e, {
        gpu_bytes: { compressed: r.gpu.compressed, bc1_bc3: r.gpu.bc1_bc3, rgba8: r.gpu.rgba8 },
        clips: r.clips,
        clip_details: r.clipDetails,
        nodes: r.structure.nodes,
        empty_nodes: r.rawStructure.web.emptyNodes,
        collision_nodes: r.rawStructure.web.collisionNodes,
        skins: r.rawStructure.web.skins,
        morph_targets: r.rawStructure.web.morphTargets,
        triangles: r.structure.triangles,
        vertices: r.structure.vertices,
        extras: Object.keys(r.extras || {}).length ? r.extras : undefined,
        bytes_by_part: { textures: r.web.textureBytes, geometry_animation_and_json: r.web.otherBytes },
        textures: r.textures.map((t) => (t.dropped ? { slots: t.slots, dropped: true, replaced_by: r.drops.filter((d) => d.slot && t.slots.includes(d.slot)) } : { slots: t.slots, size: t.size, source_size: t.sourceSize, codec: t.settings.codec, alpha: t.alpha, alpha_bleed_texels: t.alphaBleedTexels, bytes: t.ktx2Bytes, gpu_bytes: t.gpuBytes, texels_per_m: t.texelsPerM, texels_per_screen_px: t.texelsPerScreenPx })),
        seen_from: { seen_from_m: r.view.seenFromM, screen_px_per_m: r.view.screenPxPerM, capture_height_px: r.view.render.capture_height_px, fov_deg: r.view.render.fov_deg, size_m: r.view.sizeM, what: 'the closest distance the export settings assume the game\'s camera comes to this model, and what that is in screen pixels per metre for a capture capture_height_px tall with a vertical field of view of fov_deg; size_m is the model\'s largest dimension in metres. Each texture lists its average texels per metre of surface at its size, and per screen pixel at that distance.' },
        render_check: r.renderCheck ? { setting: r.renderCheck.setting, judged: r.renderCheck.judged, source_vs_web: Object.fromEntries(Object.entries(r.renderMetrics || {}).map(([v, m]) => [v, { ssim_y: m.sourceVsWeb.ssimY, psnr: m.sourceVsWeb.psnr, px_per_m: m.pxPerM }])) } : undefined,
      });
    }
    if (r.kind === 'texture') Object.assign(e, { size: r.size, color_space: r.settings.color_space, wrap: r.settings.wrap, alpha: r.alpha, alpha_bleed_texels: r.alphaBleedTexels, gpu_bytes: r.gpu });
    if (r.kind === 'sound') {
      Object.assign(e, { duration_s: r.durationS, frames: r.frames, sample_rate: r.sampleRate, channels: r.channels, loop: r.loop, gapless: r.gapless });
      for (const [k, x] of [['mp3', 'MP3 (LAME, CBR)'], ['ogg', 'Ogg Vorbis (libvorbis)']]) {
        if (!r[k]) continue;
        const c = r.checks[k];
        e[k] = { path: path.posix.join(cfg.plainDir, `${r.id}.${k}`), bytes: r[k].bytes, brotli_bytes: br(k), served_bytes: served(r[k].bytes, br(k)), sha256: r[k].sha256, format: x, bitrate: r[k].settings.bitrate, decodes_to_frames: c.ffmpegFrames, level_db: c.level.db, lsd_mean_db: c.quality.lsdMeanDb, lsd_p95_db: c.quality.lsdP95Db, hf_loss_db: c.quality.hfLossDb, browser_notes: r.formNotes?.[k]?.length ? r.formNotes[k] : undefined };
      }
    }
    e.source = { path: relRepo(r.source.path), sha256: r.source.sha256, bytes: r.source.bytes };
    if (r.source.resources) e.source.resources = r.source.resources;
    e.settings = r.settings;
    if (r.flags.length) e.quality_flags = r.flags;
    if (asset.note !== undefined) e.note = asset.note;
    e.exported = exported;
    entries.push(e);
  }
  // --only: the other entries come from out_dir's manifest.json (mergeKept), after checking that each is still what
  // the config makes and that its files on disk still match it, so the merged manifest describes exactly the files
  // in out_dir.
  const manifestPath = path.join(cfg.outDir, cfg.manifestName);
  let mergeErrors = [], bfpChanged = [], kept = [];
  if (cfg.partial && !failed.length) {
    let old = null;
    try { old = JSON.parse(await fsp.readFile(manifestPath, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') mergeErrors.push(`out_dir's ${cfg.manifestName} can't be read (${e.message}); run the whole config`); }
    if (old) ({ kept, errors: mergeErrors, bfpChanged } = await mergeKept(old, new Set(entries.map((e) => e.id)), cfg, bq));
    if (mergeErrors.length) mergeErrors.push('--only merges into the manifest only when every other file still matches it: run the whole config (or use --out for a separate folder)');
  }
  // A kept entry's note is the config's now (notes are not part of what an entry's files depend on).
  for (const k of kept) { const n = cfg.allAssets.get(k.id)?.note; if (n === undefined) delete k.note; else k.note = n; }
  const order = new Map(cfg.allIds.map((id, i) => [id, i]));
  const files = [...entries, ...kept].sort((a, b) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9) || (a.id < b.id ? -1 : 1));
  const missing = cfg.allIds.filter((id) => !files.some((e) => e.id === id));
  const build = manifestBuilder({ files, missing, generated: new Date(started).toISOString(), toolSha, versions, config: { path: relRepo(cfg.path), sha256: cfg.sha256 }, bq, ktx2FloatDir: cfg.ktx2FloatDir });
  const man = await manifestBytes(build, bq);
  const manifest = JSON.parse(man.text);
  if (!man.exact) log(`  warning: ${cfg.manifestName} states its own Brotli size only approximately (it is ${man.brotli} B; its ${man.bytes} B are stated exactly): no padding up to ${MANIFEST_PAD_MAX} spaces settled it`);
  // Files go into place only when every asset passed, the --only merge had no errors and no entry the manifest
  // holds has quality flags, a kept entry's included (publishGate; --allow-quality-flags lets flagged entries
  // through), and every folder they go into is inside out_dir once links are followed (publish checks it). Every
  // file, the manifest last, is first written under a temporary name beside its place, and only when all of them
  // are there are they renamed over their places, the manifest last (publish): a run that stops before the renames
  // removes its temporary files and leaves the out folder as it was; the renames take a moment, and a stop during
  // them can leave some files new under the old manifest.
  const gate = publishGate({ failed, mergeErrors, flagged, kept, allowQualityFlags: cli.allowQualityFlags });
  let stray = [], pathErrors = [], publishError = null;
  if (gate.publish) {
    const items = [];
    for (const r of all) {
      const e = r.files && entries.find((x) => x.id === r.id);
      if (!e) continue;
      items.push({ rel: e.path, from: r.files.web });
      if (e.plain) items.push({ rel: e.plain.path, from: r.files.plain });
      if (e.ktx2_float) items.push({ rel: e.ktx2_float.path, from: r.files.ktx2Float });
      if (e.mp3) items.push({ rel: e.mp3.path, from: r.files.mp3 });
      if (e.ogg) items.push({ rel: e.ogg.path, from: r.files.ogg });
    }
    items.push({ rel: cfg.manifestName, text: man.text });
    try { await publish(cfg.outDir, items, hooks.publish); state.published = true; } catch (e) { if (e.pathErrors) pathErrors = e.pathErrors; else publishError = e; }
  }
  if (state.published) {
    // anything else in the out folder: listed, never deleted
    const known = new Set([cfg.manifestName, ...files.flatMap((e) => [e.path, e.plain?.path, e.ktx2_float?.path, e.mp3?.path, e.ogg?.path].filter(Boolean))]);
    const walk = async (dir, rel = '') => {
      for (const d of await fsp.readdir(dir, { withFileTypes: true })) {
        const r2 = rel ? `${rel}/${d.name}` : d.name;
        if (d.isDirectory()) await walk(path.join(dir, d.name), r2);
        else if (!known.has(r2) && !d.name.startsWith('.')) stray.push(r2);
      }
    };
    await walk(cfg.outDir);
  }
  // report
  const report = {
    finished: new Date().toISOString(), seconds: round((Date.now() - started) / 1000, 1), config: cfg.path, config_sha256: cfg.sha256, outDir: cfg.outDir,
    written: state.published, partial: !!cfg.partial, tool_sha256: toolSha, tools: versions, quality_thresholds: cfg.quality, quality_why: QUALITY_WHY, totals: manifest.totals, browsers,
    merge_errors: mergeErrors, kept_quality_flags: gate.keptFlagged.length ? gate.keptFlagged.map((e) => ({ id: e.id, quality_flags: e.quality_flags })) : undefined,
    path_errors: pathErrors.length ? pathErrors : undefined,
    publish_error: publishError ? { message: publishError.message, phase: publishError.publishPhase, renamed: publishError.renamed, files: publishError.total } : undefined,
    files_not_in_manifest: stray,
    assets: all.map((r) => { const { work, decodedImages, files: _f, sourceCopy: _s, ...rest } = r; return rest; }),
  };
  // JSON has no infinity: a PSNR of identical images (a 1 x 1 mip level, say) is written as the string "Infinity",
  // so that null in the report always means a value that was not there
  if (cfg.evidenceDir) await fsp.writeFile(path.join(cfg.evidenceDir, 'report.json'), JSON.stringify(report, (k, v) => (v === Infinity ? 'Infinity' : v === -Infinity ? '-Infinity' : v), 1));
  // summary
  const lines = [''];
  const num = (v) => (v == null ? '-' : v.toLocaleString('en-US'));
  lines.push(`${'id'.padEnd(26)} ${'kind'.padEnd(8)} ${'web'.padStart(11)} ${'brotli'.padStart(11)} ${'plain'.padStart(11)}  bfp  status`);
  for (const r of all) {
    const asset = assetsById.get(r.id), e = entries.find((x) => x.id === r.id);
    lines.push(`${r.id.padEnd(26)} ${r.kind.padEnd(8)} ${num(r.web?.bytes).padStart(11)} ${num(e?.brotli_bytes).padStart(11)} ${num(r.plain?.bytes).padStart(11)}  ${asset?.beforeFirstPlay ? 'yes' : 'no '}  ${r.ok ? (r.flags.length ? `FLAGGED (${r.flags.length})` : 'ok') : 'FAILED'}`);
  }
  const t = manifest.totals;
  lines.push(`before first play: ${num(t.before_first_play.bytes)} bytes on disk, ${num(t.before_first_play.served_bytes)} served (Brotli ${bq} where smaller), ${t.before_first_play.files} files incl. ${cfg.manifestName}; GPU ${num(t.before_first_play.gpu_bytes.compressed)} bytes as ASTC/BC7 (${num(t.before_first_play.gpu_bytes.bc1_bc3)} as BC1/BC3, ${num(t.before_first_play.gpu_bytes.rgba8)} as RGBA)`);
  lines.push(`all web files: ${num(t.web.bytes)} bytes on disk, ${num(t.web.served_bytes)} served; plain copies ${num(t.plain.bytes)} bytes${t.ktx2_float ? `; KTX2 + float models ${num(t.ktx2_float.models_bytes)} bytes` : ''}. No size limit: reported, not judged.`);
  if (cfg.partial) lines.push(`--only: ${entries.length} exported, ${kept.length} kept from the existing manifest${missing.length ? `; not in the manifest yet: ${missing.join(', ')}` : ''}`);
  for (const b of bfpChanged) lines.push(`--only: kept entry's ${b} (from the config; its files are unchanged)`);
  for (const m of mergeErrors) lines.push(`MERGE: ${m}`);
  for (const p of pathErrors) lines.push(`PATH: ${p} (nothing written to ${cfg.outDir})`);
  if (publishError) lines.push(`PUBLISH FAILED while ${publishError.publishPhase}: ${publishError.message.split('\n')[0]}; ${publishError.renamed ? `${publishError.renamed} of ${publishError.total} files had been renamed into place, so some files in ${cfg.outDir} are new while its manifest is the old one: run it again` : `${cfg.outDir} is as it was (the temporary files were removed)`}`);
  if (failed.length) lines.push(`FAILED: ${failed.map((r) => r.id).join(', ')} (nothing written to ${cfg.outDir}; see ${cfg.evidenceDir ? path.join(cfg.evidenceDir, 'report.json') : 'the errors above'})`);
  lines.push(...flagLines({ flagged, gate, failed, published: state.published, outDir: cfg.outDir }));
  if (stray.length) lines.push(`not in the manifest (left alone): ${stray.slice(0, 12).join(', ')}${stray.length > 12 ? ` and ${stray.length - 12} more` : ''}`);
  console.log(lines.join('\n'));
  if (failed.length || mergeErrors.length || pathErrors.length || publishError) return 1;
  if (gate.blockedByFlags) return 4;
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === TOOL_FILE) {
  main().then((code) => { process.exitCode = code; }).catch((e) => {
    if (e instanceof UsageError) { log(`export_web: ${e.message}`); process.exitCode = 64; }
    else { log(e.stack || String(e)); process.exitCode = 1; }
  });
}

export { loadConfig, processModel, encodeSound, mp4Gapless, mp4KeepSamples, targetSize, mergeTextureSettings, normTextureSetting, checkPlainValues, compareFiles, compareValues, selftest };
