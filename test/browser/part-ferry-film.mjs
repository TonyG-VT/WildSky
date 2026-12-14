// Headless, game-clock film (studio build-checks, films and frames §4).
// Use the exact buffers the page starts. Keep the time of the first sample
// on the game clock, even when encoding a picture takes longer than a frame.
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { builtPage } from './built-page.ts';
import { ceilingCurve } from '../../src/audio/mixer.ts';
import { DOCK_TIME } from '../../src/parts/ferry/story.ts';

function record() {
    const sources = [];
    const targets = new WeakMap(), gains = new WeakMap();
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (node, ...args) {
        targets.set(this, node);
        return connect.call(this, node, ...args);
    };
    const ramp = AudioParam.prototype.linearRampToValueAtTime;
    AudioParam.prototype.linearRampToValueAtTime = function (value, time) {
        gains.set(this, value);
        return ramp.call(this, value, time);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (at, offset, ...args) {
        const t = window.__game.now() / 1000 + Math.max(0, (at ?? 0) - this.context.currentTime);
        let node = targets.get(this), volume = 1, pan = 0, voice = false;
        let effects = false;
        const filters = [];
        let first = true;
        while (node && !(node instanceof DynamicsCompressorNode)) {
            if (node instanceof GainNode) {
                // The bus gains are 32-bit floats. Apply the ducking envelope on
                // game time below instead of freezing it at a wall-clock sample.
                const level = first ? gains.get(node.gain) ?? node.gain.value : node.gain.value;
                const bus = !first && !gains.has(node.gain);
                if (first || bus) volume *= level;
                if (bus && level === Math.fround(1.6)) voice = true;
                if (bus && level === Math.fround(0.9)) effects = true;
                first = false;
            }
            if (node instanceof BiquadFilterNode) filters.push([node.type, node.frequency.value, node.Q.value]);
            if (node instanceof StereoPannerNode) pan = node.pan.value;
            node = targets.get(node);
        }
        sources.push({ buffer: this.buffer, rate: this.playbackRate.value, at: t, offset: offset ?? 0,
            loop: this.loop, volume, pan, voice, effects, filters });
        return start.call(this, at, offset, ...args);
    };
    window.finishFerrySound = async ({ seconds, curve }) => {
        AudioBufferSourceNode.prototype.start = start;
        AudioNode.prototype.connect = connect;
        AudioParam.prototype.linearRampToValueAtTime = ramp;
        const rate = 48000;
        const ctx = new OfflineAudioContext(2, Math.round(seconds * rate), rate);
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -3;
        limiter.knee.value = 3;
        limiter.ratio.value = 16;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.2;
        const master = ctx.createGain();
        master.gain.value = 10 ** (-2 / 20);
        const guard = ctx.createWaveShaper();
        guard.curve = new Float32Array(curve);
        guard.oversample = 'none';
        limiter.connect(master).connect(guard).connect(ctx.destination);
        const duck = (depth, down, up) => {
            const bus = ctx.createGain();
            bus.connect(limiter);
            for (const v of sources.filter(a => a.voice)) {
                const end = v.at + (v.buffer.duration - v.offset) / v.rate;
                bus.gain.cancelScheduledValues(v.at);
                bus.gain.setValueAtTime(1, v.at);
                bus.gain.linearRampToValueAtTime(depth, v.at + down);
                bus.gain.setValueAtTime(depth, end);
                bus.gain.linearRampToValueAtTime(1, end + up);
            }
            return bus;
        };
        const beds = duck(0.4, 0.18, 0.7), effects = duck(0.6, 0.08, 0.5);
        for (const take of sources) {
            const src = ctx.createBufferSource();
            src.buffer = take.buffer;
            src.loop = take.loop;
            src.playbackRate.value = take.rate;
            const gain = ctx.createGain(), pan = ctx.createStereoPanner();
            pan.pan.value = take.pan;
            gain.gain.setValueAtTime(0, take.at);
            gain.gain.linearRampToValueAtTime(take.volume, take.at + 0.012);
            if (take.loop) {
                gain.gain.setValueAtTime(take.volume, seconds - 1);
                gain.gain.linearRampToValueAtTime(0, seconds);
            }
            let head = src;
            for (const [type, hz, q] of take.filters) {
                const filter = ctx.createBiquadFilter();
                filter.type = type;
                filter.frequency.value = hz;
                filter.Q.value = q;
                head = head.connect(filter);
            }
            head.connect(gain).connect(pan).connect(take.voice ? limiter : take.effects ? effects : beds);
            src.start(take.at, take.offset);
        }
        const mix = await ctx.startRendering();
        const pcm = new Int16Array(mix.length * 2);
        for (let c = 0; c < 2; c++) {
            const samples = mix.getChannelData(c);
            for (let i = 0; i < samples.length; i++) pcm[i*2+c] = Math.max(-32767, Math.min(32767, samples[i] * 32767));
        }
        const bytes = new Uint8Array(pcm.buffer);
        for (let i = 0; i < bytes.length; i += 32768 * 12) {
            let chunk = '';
            for (let j = i; j < Math.min(i + 32768 * 12, bytes.length); j += 32768)
                chunk += String.fromCharCode(...bytes.subarray(j, j + 32768));
            await window.ferryAudio(btoa(chunk));
        }
        return sources.map(({buffer, ...data}) => ({ ...data, seconds: buffer.duration }));
    };
}

const out = process.argv[2];
if (!out) throw Error('Pass a fresh output directory');
mkdirSync(out, { recursive: true });
const file = key => join(out, key);
const fps = 24;
const site = await builtPage({ viewport: { width: 1280, height: 720 } });
const frames = [], clips = [], warnings = [];
const headTrack = [];
let ff;
try {
    const page = await site.open('?still=1&fresh=1&seed=41&tier=high&graphics=webgpu', { init: '(' + record + ')()' });
    assert.ok(await page.evaluate(() => window.__game.device().isWebGPU), 'film needs WebGPU high');
    await page.exposeFunction('ferryAudio', data => clips.push(Buffer.from(data, 'base64')));
    page.on('console', msg => { if (['warning','error'].includes(msg.type()) && warnings.length < 6) warnings.push(msg.text().slice(0,240)); });
    await page.getByRole('button', {name:'Start', exact:true}).click();
    const pick = page.locator('.aw-standin[data-part="pick"] button');
    await page.waitForFunction(() => !!window.__game.ferry.read() || !!document.querySelector('.aw-standin[data-part="pick"]:not([hidden])'));
    if (await pick.isVisible()) await pick.click();
    await page.waitForFunction(() => !!window.__game.ferry.read(), null, { timeout: 90000 });
    await page.evaluate(() => window.__game.waitFrames(6));
    ff = spawn('ffmpeg', ['-v','error','-n','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','-',
        '-threads','3','-c:v','libx264','-crf','15','-preset','veryfast','-pix_fmt','yuv420p',file('picture.mp4')], { stdio:['pipe','ignore','inherit'] });
    let phase = '', last = '', since = 0;
    let explore = -1, back = -1;
    const click = async sel => page.locator(sel).click({timeout:5000});
    // Start the turn on the wide deck. Turning against the bow sends the
    // walking camera outside the rail, briefly hiding the child behind it.
    // Same route for both visits. Retrace it after the early reaction.
    async function walk(frame, returning = false) {
        const legs = returning
            ? [['s', 21], ['a', 36], ['w', 42], ['d', 4]]
            : [['a', 4], ['s', 42], ['d', 36], ['w', 21]];
        for (const [key, length] of legs) {
            if (frame === 0) await page.keyboard.down(key);
            if (frame === length) await page.keyboard.up(key);
            frame -= length + 10;
        }
    }
    for (let i = 0; i < fps*300; i++) {
        const state = await page.evaluate(async step => {
            const g = window.__game;
            if (step) g.advance(step);
            // Frame end means the GPU submission has been made. Give the
            // compositor a second render at exactly this game time before
            // sampling, including while a dissolve or a turn is in progress.
            await g.waitFrames(2);
            if (g.errors.length) throw Error(g.errors.join(', '));
            const s = g.ferry.read();
            if (!s) return null;
            if (s.shot !== 'follow' && (s.ui.prompts.length || s.line?.startsWith('0.')))
                throw Error('Device prompt during ' + s.shot);
            const caption = g.captions();
            return [s.task, s.shot, caption.playing && caption.showing ? caption.line : null,
                s.near, s.dock, s.time, s.framing.head, s.framing.feet];
        }, i ? 1000/fps : 0);
        if (!state) break;
        const [task, shot, line, near, dock, time, head, feet] = state;
        headTrack.push({ frame: i, shot, head, feet });
        const desc = [task, shot, line].join(' ');
        if (desc !== last) {
            console.log(i, time.toFixed(2), desc);
            frames.push({ frame:i, time, task, shot, line });
            last = desc;
        }
        if (task !== phase) { phase = task; since = i; }
        const n = i - since;
        if ((task === 'sleep' || task === 'bump') && (n === 68 || n === 151))
            await click('[data-ferry-reply="' + (task === 'sleep' ? '1.04' : '1.18') + '"]');
        // Look around while Gale talks, try the brass horn once before the
        // invitation, then retrace the walk to the bow for the gust.
        if (line === '1.08' && explore < 0) explore = i;
        if (explore >= 0) await walk(i - explore - 72);
        if (task === 'bow' && n === 25) {
            assert.ok(near, 'the first walk reached the horn');
            await page.keyboard.press('e');
        }
        if (line === '1.10a' && back < 0) back = i;
        if (back >= 0) await walk(i - back - 51, true);
        if (task === 'name' && n === 147) await click('[data-ferry-name="sam"]');
        if (task === 'horn') {
            if (n === 54) await click('[data-ferry-help]');
            await walk(n - 86);
            if (n === 249) { assert.ok(near); await page.keyboard.press('e'); }
        }
        const image = await page.screenshot({ type:'jpeg', quality:93 });
        if (!ff.stdin.write(image)) await once(ff.stdin,'drain');
        if (dock >= DOCK_TIME - 1 / fps - 1e-6) {
            const seconds = (i + 1) / fps;
            ff.stdin.end();
            const closed = once(ff,'close');
            const audio = await page.evaluate(options => window.finishFerrySound(options), {
                seconds, curve: [...ceilingCurve()]
            });
            const played = await page.evaluate(() => window.__game.sound().mixer?.started);
            writeFileSync(file('sound.pcm'), Buffer.concat(clips));
            writeFileSync(file('events.json'), JSON.stringify({ seconds, fps, frames, audio, played, warnings }, null, 2));
            writeFileSync(file('head-track.json'), JSON.stringify(headTrack));
            assert.equal((await closed)[0], 0);
            assert.ok(audio.filter(a => a.voice).length >= 20, 'captured story voices');
            execFileSync('ffmpeg', ['-v','error','-n','-i',file('picture.mp4'),'-f','s16le','-ar','48000','-ac','2','-i',file('sound.pcm'),
                '-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',file('ferry.mp4')]);
            console.log('FILM', seconds, audio.length, warnings);
            break;
        }
        if (n > 1000 && task !== 'play') throw Error('Held on ' + task);
    }
    assert.ok(clips.length);
    assert.deepEqual([...site.missing, ...site.outside, ...site.pageErrors], []);
} finally {
    if (ff && !ff.stdin.writableEnded) ff.stdin.end();
    await site.close();
}

// Measure the final encode in the same heavy slot, after releasing the GPU.
const shake = join(homedir(), '.claude/skills/build-checks/scripts/shake.py');
if (existsSync(shake)) {
    const python = join(homedir(), '.local/opt/coacd-1.0.14/bin/python');
    const result = spawnSync(python, ['-I', shake, file('ferry.mp4'), '--json'], { encoding: 'utf8' });
    if (result.error) throw result.error;
    writeFileSync(file('shake.json'), result.stdout);
    console.log(result.stdout);
    assert.equal(result.status, 0, result.stderr || 'The film needs a steadier camera');
}
