// Capture: the no-permission in-browser video method (kit/harness/DESIGN.md §7.6; capture_routes.recording).
//
// For each probe `frame` message (§5.8) the driver takes Page.captureScreenshot { format: 'png',
// optimizeForSpeed: true, clip: the kit's window at scale video.w / window.w } (1600 x 900 CSS px at 1.2 is
// 1920 x 1080, gap 32) and pipes it to ffmpeg, which encodes H.264 at capture_fps with CRF crf (kit data),
// yuv420p, no sound, +faststart. A frame with a still also gets the same call at the window's own pixel ratio
// (2: 3200 x 1800), saved losslessly as capture/stills/<route>-<nn>-<name>.png, and ffmpeg cuts that still's
// crops (CSS px rects × the ratio, so 1:1) into capture/crops/<route>-<nn>-<name>-<crop>.png.
// capture/frames.ndjson holds { route, n, piece_ms, video_frame, still } for every frame message.
//
// Clip scales: with deviceScaleFactor 2, a clipped screenshot comes out at CSS size × scale, the ratio left
// out (measured 2026-11-02: scale 1.2 gave 1920 x 1080 and scale 2 gave 3200 x 1800).
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TOOLS, GAPS, VIDEO } from './defaults.mjs';
import { num, win } from './kit.mjs';
import { run } from './proc.mjs';
import { ndjsonSink, cut } from '../lib/util.mjs';

// The PNG's own size, from its IHDR chunk.
export function pngSize(buf) {
  if (!buf || buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47) return null;
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

export function videoArgs({ fps, crf, out }) {
  return ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', VIDEO.preset, '-crf', String(crf), '-pix_fmt', VIDEO.pix_fmt, '-an', '-movflags', '+faststart', out];
}

// An ffmpeg encoder fed PNG frames through its stdin, with backpressure.
export function encoder({ out, fps, crf }) {
  const child = spawn(TOOLS.ffmpeg, videoArgs({ fps, crf, out }), { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  child.stderr.on('data', (d) => { if (err.length < 8000) err += d; });
  const exited = new Promise((resolve) => child.on('close', (code, signal) => resolve({ code, signal })));
  let broken = null;
  child.stdin.on('error', (e) => { broken = e; });
  let frames = 0;
  return {
    out,
    get frames() { return frames; },
    async write(buf) {
      if (broken) throw new Error(`ffmpeg stopped taking frames: ${broken.message}; ${cut(err, 500)}`);
      frames++;
      if (!child.stdin.write(buf)) await new Promise((r) => child.stdin.once('drain', r));
    },
    async close() {
      child.stdin.end();
      const r = await exited;
      return { ...r, frames, stderr: cut(err, 2000) };
    },
    kill() { try { child.kill('SIGKILL'); } catch { /* gone */ } },
  };
}

// One screenshot of the kit's window at a scale, as a PNG buffer.
export async function shot(cdp, kit, scale) {
  const w = win(kit);
  const r = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, captureBeyondViewport: false, clip: { x: 0, y: 0, width: w.w, height: w.h, scale } });
  return Buffer.from(r.data, 'base64');
}

const safeName = (s) => String(s ?? '').replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'still';

// Cuts a crop out of a still with ffmpeg. rect is [x, y, w, h] in CSS px; ratio is the still's pixels per CSS px.
export async function cutCrop(stillPath, rect, ratio, out, size) {
  const [W, H] = size;
  let [x, y, w, h] = rect.map((v) => Math.round(v * ratio));
  x = Math.max(0, Math.min(x, W - 1));
  y = Math.max(0, Math.min(y, H - 1));
  w = Math.max(1, Math.min(w, W - x));
  h = Math.max(1, Math.min(h, H - y));
  const r = await run(TOOLS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', stillPath, '-vf', `crop=${w}:${h}:${x}:${y}`, out], { timeout_ms: 120_000 });
  if (r.code !== 0) throw new Error(`ffmpeg crop failed: ${cut(r.stderr, 300)}`);
  return [x, y, w, h];
}

// The capture of one run. video: false for stepped check runs, which keep only their stills.
// Returns { onFrame(msg), close() } for the job; onFrame resolves once the frame is taken, since the probe
// waits for it before it steps the next frame.
export async function startCapture({ r, route, video = true }) {
  const { kit, dir } = r;
  const w = win(kit);
  // folders and the frame log are made when something goes in them: a stepped check run whose probe sends no
  // frame (g10-jump) leaves no empty capture folder behind
  const capDir = join(dir, 'capture');
  const ensure = (sub = null) => mkdirSync(sub ? join(capDir, sub) : capDir, { recursive: true });
  if (video) ensure();
  const cdp = await r.handle.context.newCDPSession(r.page);
  const videoScale = GAPS.video.w / w.w;
  const stillScale = w.dpr;
  const fps = num(kit, 'capture_fps');
  const crf = num(kit, 'crf');
  const mp4 = join(capDir, `${safeName(route)}.mp4`);
  const enc = video ? encoder({ out: mp4, fps, crf }) : null;
  let frameSink = null;
  const frames = (row) => {
    if (!frameSink) { ensure(); frameSink = ndjsonSink(join(capDir, 'frames.ndjson')); }
    frameSink(row);
  };
  const crops = [];
  let stillCount = 0, videoFrame = 0, firstSize = null, stillSize = null, timeMs = 0, failed = null;
  const onFrame = async (m) => {
    const t0 = Date.now();
    try {
      let vf = null;
      if (enc) {
        const png = await shot(cdp, kit, videoScale);
        if (!firstSize) firstSize = pngSize(png);
        await enc.write(png);
        vf = videoFrame++;
      }
      let still = null;
      if (m.still) {
        stillCount++;
        const nn = String(stillCount).padStart(2, '0');
        const file = `${safeName(route)}-${nn}-${safeName(m.still.name)}.png`;
        const png = await shot(cdp, kit, stillScale);
        stillSize = pngSize(png);
        ensure('stills');
        writeFileSync(join(capDir, 'stills', file), png);
        still = { name: m.still.name, file: `stills/${file}`, size: stillSize, crops: [] };
        for (const c of m.still.crops || []) {
          const cf = `${safeName(route)}-${nn}-${safeName(m.still.name)}-${safeName(c.name)}.png`;
          still.crops.push({ name: c.name, rect: c.rect, file: c.rect ? `crops/${cf}` : null });
          if (c.rect) crops.push({ still: join(capDir, 'stills', file), rect: c.rect, out: join(capDir, 'crops', cf), size: stillSize });
        }
      }
      frames({ route, n: m.n, piece_ms: m.piece_ms, video_frame: vf, still });
      timeMs += Date.now() - t0;
      return { ok: true };
    } catch (err) {
      failed = failed || String(err && err.message || err).slice(0, 300);
      return { ok: false, why: failed };
    }
  };
  return {
    onFrame,
    mp4: enc ? mp4 : null,
    async close() {
      const out = { route, video: null, stills: stillCount, crops: 0, still_size: stillSize, frame_size: firstSize, ms_per_frame: null, failed };
      if (enc) {
        const res = await enc.close();
        out.video = { file: `capture/${safeName(route)}.mp4`, frames: res.frames, code: res.code, stderr: res.stderr || null, fps, crf };
        out.ms_per_frame = res.frames ? Math.round(timeMs / res.frames) : null;
      }
      if (crops.length) ensure('crops');
      for (const c of crops) {
        try {
          await cutCrop(c.still, c.rect, stillScale, c.out, c.size);
          out.crops++;
        } catch (err) {
          out.failed = out.failed || String(err.message || err).slice(0, 300);
        }
      }
      if (frameSink) await frameSink.close();
      await cdp.detach().catch(() => {});
      return out;
    },
    abort() { if (enc) enc.kill(); },
  };
}

// The video's stream facts from ffprobe: { width, height, frames, fps, codec, pix_fmt, audio }.
export async function probeVideo(path) {
  const r = await run(TOOLS.ffprobe, ['-v', 'error', '-count_frames', '-show_entries', 'stream=codec_type,codec_name,width,height,nb_read_frames,r_frame_rate,pix_fmt,sample_rate,channels', '-of', 'json', path], { timeout_ms: 300_000 });
  if (r.code !== 0) throw new Error(`ffprobe failed: ${cut(r.stderr, 300)}`);
  const j = JSON.parse(r.stdout);
  const v = (j.streams || []).find((s) => s.codec_type === 'video') || {};
  const a = (j.streams || []).find((s) => s.codec_type === 'audio') || null;
  return {
    width: v.width ?? null, height: v.height ?? null, frames: v.nb_read_frames != null ? Number(v.nb_read_frames) : null,
    fps: v.r_frame_rate ?? null, codec: v.codec_name ?? null, pix_fmt: v.pix_fmt ?? null,
    audio: a ? { codec: a.codec_name, sample_rate: Number(a.sample_rate), channels: a.channels } : null,
  };
}
