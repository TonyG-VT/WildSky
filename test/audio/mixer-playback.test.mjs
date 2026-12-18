import assert from 'node:assert/strict';
import test from 'node:test';
import { createMixer } from '../../src/audio/mixer.ts';

test('playback reports the decoded file, source, live mix changes and real ends without exposing live state', async t => {
    const param = () => ({
        value: 1, cancelScheduledValues() {},
        setValueAtTime(n) { this.value = n; }, linearRampToValueAtTime(n) { this.value = n; }
    });
    const node = () => ({ connect() {}, disconnect() {} });
    const ends = [];
    let time = 1;
    class Context {
        state = 'running';
        get currentTime() { return time; }
        addEventListener() {}
        createGain() { return { ...node(), gain: param() }; }
        createDynamicsCompressor() {
            return { ...node(), threshold: param(), knee: param(), ratio: param(), attack: param(), release: param(), reduction: 0 };
        }
        createAnalyser() { return { ...node(), getFloatTimeDomainData(data) { data.fill(.25); } }; }
        createBufferSource() {
            return { ...node(), playbackRate: param(), start() {}, stop() {},
                addEventListener(name, callback) { assert.equal(name, 'ended'); ends.push(callback); } };
        }
        async decodeAudioData() { return { duration: 5 }; }
    }
    const old = globalThis.AudioContext;
    t.after(() => { if (old) globalThis.AudioContext = old; else Reflect.deleteProperty(globalThis, 'AudioContext'); });
    globalThis.AudioContext = Context;
    t.mock.method(globalThis, 'fetch', async () => new Response(new Uint8Array([1])));
    const mixer = createMixer();
    mixer.wake();
    const audio = await mixer.load('/ship.ogg?url');
    const { playback } = mixer.taps();
    const route = Object.assign(() => () => {}, { origin: 'ferry' });
    const bed = mixer.play(audio, { route, what: 'deck', bus: 'outdoors', loop: true });
    const start = mixer.report().started[0];
    const source = playback().active[0];
    assert.equal(source.start, 1);
    assert.equal(source.recording, '/ship.ogg');
    assert.equal(source.origin, 'ferry');
    assert.ok(source.level > 0);
    source.origin = 'changed';
    assert.equal(playback().active[0].origin, 'ferry');
    mixer.speaking(true);
    assert.ok(playback().active[0].level < source.level);
    mixer.setMuted(true);
    assert.equal(playback().active[0].level, 0);
    assert.equal(mixer.report().started[0], start);
    time = 4;
    bed.stop(.5);
    time = 4.52;
    ends[0]();
    const done = playback();
    assert.equal(done.active.length, 0);
    assert.equal(done.ended[0].stop, 4.5);
    assert.equal(done.ended[0].maxLevel, source.level);
    assert.deepEqual(playback(done.cursor).ended, []);
    mixer.play(audio, { at: 5, offset: 3, rate: 2, bus: 'voice' });
    assert.deepEqual(playback().active, []);
    time = 6.1;
    ends[1]();
    assert.equal(playback(done.cursor).ended[0].stop, 6);
    mixer.play(audio, { what: 'steps.grass.walk:steps.grass.walk/single-01.ogg', bus: 'effects' });
    assert.equal(playback().active[0].origin, 'grass');
});
