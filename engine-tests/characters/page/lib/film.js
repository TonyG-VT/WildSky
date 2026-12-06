// The proof's films, set up and stepped from the runner one picture at a time (30 a second of game time per
// picture, the camera moved smoothly), so every film is frame-exact and steady. Each film is a list of shots;
// a shot builds its scene, poses frame i and points the camera.
import * as pc from 'playcanvas';
import * as M from './m.js';
import { Ground } from './shapes.js';
import { SlopeScene } from './p2.js';
import { ClimbScene } from './p3.js';
import { PushScene } from './p4.js';
import { mantleFor } from './p5.js';
import { shareClip } from './p6.js';

const FPS = 30;
let state = null;

function smoothCam(cam, want, look, k = 0.12) {
    if (!cam.pos) { cam.pos = want.slice(); cam.look = look.slice(); }
    cam.pos = M.lerp3(cam.pos, want, k);
    cam.look = M.lerp3(cam.look, look, k);
    return cam;
}

/** Each film's shots: { label, note, frames, build(ctx) -> scene, frame(ctx, scene, i) -> camera {pos, look, fov} } */
function shots(ctx, name) {
    const st = ctx.stage;
    const lean = (ch) => { ch.lean(); return ch; };
    if (name === 'rigs') {
        const sky = ['walk', 'run', 'jump', 'turn', 'push', 'idle'];
        const rafi = ['walk', 'run', 'cheer', 'clap', 'chalk_write', 'greet_01'];
        return [{
            label: 'Engine proof 1 · PlayCanvas 2.24.0 on WebGPU', note: 'The built Skywright (left) and Rafi (right), 82-joint rigs, each clip as authored', frames: 6 * 75,
            build() { st.clear(); st.ground(new Ground(), 20); const a = lean(ctx.make('skywright', 'film-sky')), b = lean(ctx.make('rafi', 'film-rafi')); a.root.setPosition(-0.7, 0, 0); b.root.setPosition(0.7, 0, 0); a.root.setEulerAngles(0, -70, 0); b.root.setEulerAngles(0, -110, 0); return { a, b }; },
            frame(s, i) {
                const k = Math.floor(i / 75), t = (i % 75) / FPS;
                const ca = sky[k % sky.length], cb = rafi[k % rafi.length];
                s.a.pose([{ clip: ca, time: t % s.a.tracks.get(ca).duration }]);
                s.b.pose([{ clip: cb, time: t % s.b.tracks.get(cb).duration }]);
                st.label('Engine proof 1 · PlayCanvas 2.24.0 on WebGPU', `The built Skywright (${ca}) and Rafi (${cb}): 82-joint rigs, each clip as authored`);
                return { pos: [0, 1.15, 4.3], look: [0, 0.7, 0], fov: 38 };
            }
        }];
    }
    if (name === 'slopes') {
        const make = (id, slope, dir, secs, view) => ({
            label: `Feet on slopes · ${id === 'skywright' ? 'the Skywright' : 'Rafi'}`, note: `Walking ${dir} a ${slope}° slope: the feet follow the ground, planted feet held, the boots on it`, frames: Math.round(secs * FPS),
            build() { st.clear(); const ch = lean(ctx.make(id, `film-${id}`)); const sc = new SlopeScene(ctx, ch, { slope, dir, clip: 'walk' }); st.ground(sc.ground, 30, sc.rootAt(secs / 2)); return { ch, sc, cam: {} }; },
            frame(s, i) {
                const t = i / FPS;
                s.sc.step(t, 1 / FPS);
                const side = dir === 'across' ? [-1, 0, 0] : [0, 0, 1];
                if (view === 'feet') {
                    // the feet close: a fixed camera the character walks past, so a planted foot is seen against
                    // the still grid (a camera following the feet reads their swing as shake)
                    const r = s.sc.rootAt(secs / 2);
                    return { pos: M.add(r, M.add(M.scale(side, 1.7), [0, 0.42, 0])), look: M.add(r, [0, 0.14, 0]), fov: 38 };
                }
                const r = s.sc.rootAt(t);
                const want = M.add(r, M.add(M.scale(side, 3.0), [0, 0.95, 0]));
                const look = M.add(r, [0, 0.55, 0]);
                const c = smoothCam(s.cam, want, look, i === 0 ? 1 : 0.15);
                return { pos: c.pos, look: c.look, fov: 40 };
            }
        });
        return [make('skywright', 20, 'up', 7, 'body'), make('skywright', 20, 'up', 4, 'feet'), make('skywright', 20, 'across', 5, 'body'), make('skywright', 30, 'down', 5, 'body'), make('rafi', 20, 'up', 6, 'body')];
    }
    if (name === 'climb') {
        const make = (view, from, secs) => ({
            label: 'Hands on the trellis rungs · the Skywright', note: view === 'side' ? 'The game\'s climb chain on the game\'s trellis: on, up five loops, off at the top, then back down' : 'Three-quarter view at the top: stepping off onto the roof and back on', frames: Math.round(secs * FPS),
            build() { st.clear(); st.ground(new Ground(), 20); const tr = st.prop('trellis'); const ch = lean(ctx.make('skywright', 'film-climb')); const sc = new ClimbScene(ctx, ch); const T = sc.shapes; st.box(T.wall, st.stoneMat); st.box(T.roof, st.stoneMat); return { ch, sc, cam: {}, tr }; },
            frame(s, i) {
                const t = Math.min(from + i / FPS, s.sc.total - 1e-6);
                s.sc.step(t);
                const hip = s.ch.pos('Hip');
                const want = view === 'side' ? [2.6, hip[1] + 0.3, 1.5] : [1.3, hip[1] + 0.9, 1.9];
                const look = [0, hip[1] + 0.1, -0.05];
                const c = smoothCam(s.cam, want, look, i === 0 ? 1 : 0.1);
                return { pos: c.pos, look: c.look, fov: 40 };
            }
        });
        return [make('side', 0, 33.3), make('three', 15.5, 12)];
    }
    if (name === 'barrel') {
        const make = (id, shareFrom) => ({
            label: `Hands on the barrel · ${id === 'skywright' ? 'the Skywright' : 'Rafi'}`, note: shareFrom ? 'Rafi pushing with the Skywright\'s push shared to him: palms settled on the barrel\'s face each frame' : 'The Skywright\'s own push: palms settled on the barrel\'s curved face each frame', frames: 8 * FPS,
            async build() { st.clear(); st.ground(new Ground(), 30); const ch = lean(ctx.make(id, `film-push-${id}`)); const clip = shareFrom ? await shareClip(ctx, shareFrom, ch, 'push') : 'push'; const sc = new PushScene(ctx, ch, { clip, metres: 3 }); return { ch, sc, cam: {} }; },
            frame(s, i) {
                const t = i / FPS;
                s.sc.step(t);
                const r = s.ch.root.getPosition();
                const want = [r.x + 0.9, 1.2, 2.3], look = [r.x + 0.45, 0.75, 0];
                const c = smoothCam(s.cam, want, look, i === 0 ? 1 : 0.15);
                return { pos: c.pos, look: c.look, fov: 40 };
            }
        });
        return [make('skywright', null), make('rafi', 'skywright')];
    }
    if (name === 'mantle') {
        const make = (id, shareFrom) => ({
            label: `The mantle's root motion · ${id === 'skywright' ? 'the Skywright' : 'Rafi'}`, note: (shareFrom ? 'Rafi with the Skywright\'s mantle shared to him, onto a ledge scaled to his size, then his idle on top' : 'The Skywright\'s mantle onto its 1.335 m ledge, the root following the hips, then the idle on top') + '\nThe stand-in clip (Tripo\'s ledge climb) runs up on the spot first: its feet slide there (the clip\'s, to be replaced)', frames: Math.round(4.6 * FPS),
            async build() { st.clear(); st.ground(new Ground(), 30); const ch = lean(ctx.make(id, `film-mantle-${id}`)); const { sc } = await mantleFor(ctx, ch, shareFrom); st.box(sc.box, st.stoneMat); return { ch, sc, cam: {} }; },
            frame(s, i) {
                const t = Math.min(i / FPS, s.sc.total);
                s.sc.step(t);
                // one fixed view that holds the whole climb, from the ground to standing on the top (2.6 m for the
                // Skywright, the ledge and body scaled for Rafi)
                const k = s.sc.k;
                const want = [0.55 * k, 1.45 * k, 4.6 * k], look = [0.5 * k, 1.22 * k, 0];
                return { pos: want, look, fov: 40 };
            }
        });
        return [make('skywright', null), make('rafi', 'skywright')];
    }
    if (name === 'shared') {
        const listA = ['walk', 'run', 'jump', 'push'], listB = ['cheer', 'clap', 'greet_01'];
        return [{
            label: 'Clips shared by both rigs', note: '', frames: (listA.length + listB.length) * 75,
            async build() {
                st.clear(); st.ground(new Ground(), 20);
                const a = lean(ctx.make('skywright', 'film-sh-sky')), b = lean(ctx.make('rafi', 'film-sh-rafi'));
                a.root.setPosition(-0.7, 0, 0); b.root.setPosition(0.7, 0, 0); a.root.setEulerAngles(0, -70, 0); b.root.setEulerAngles(0, -110, 0);
                for (const c of listA) await shareClip(ctx, 'skywright', b, c);
                for (const c of listB) await shareClip(ctx, 'rafi', a, c);
                return { a, b };
            },
            frame(s, i) {
                const k = Math.floor(i / 75), t = (i % 75) / FPS;
                let ca, cb, note;
                if (k < listA.length) { ca = listA[k]; cb = `${listA[k]}~skywright`; note = `The Skywright's own ${listA[k]} (left) and the same clip shared to Rafi (right)`; }
                else { const c = listB[k - listA.length]; ca = `${c}~rafi`; cb = c; note = `Rafi's own ${c} (right) and the same clip shared to the Skywright (left)`; }
                s.a.pose([{ clip: ca, time: t % s.a.tracks.get(ca).duration }]);
                s.b.pose([{ clip: cb, time: t % s.b.tracks.get(cb).duration }]);
                st.label('Clips shared by both rigs', note);
                return { pos: [0, 1.15, 4.3], look: [0, 0.7, 0], fov: 38 };
            }
        }];
    }
    throw new Error(`no film ${name}`);
}

export async function film(ctx, { name, phase, i = 0 }) {
    const st = ctx.stage;
    if (phase === 'setup') {
        const list = shots(ctx, name);
        state = { name, list, shot: -1, scene: null, total: list.reduce((s, x) => s + x.frames, 0) };
        return { frames: state.total, shots: list.map((x) => ({ label: x.label, frames: x.frames })) };
    }
    if (phase === 'frame') {
        // which shot frame i is in
        let acc = 0, k = 0;
        while (k < state.list.length - 1 && i >= acc + state.list[k].frames) { acc += state.list[k].frames; k++; }
        const shot = state.list[k];
        if (state.shot !== k) {
            if (state.scene) for (const e of [...ctx.app.root.children]) if (/^film-/.test(e.name) || /-p\d|source/.test(e.name)) e.destroy();
            state.scene = await shot.build();
            state.shot = k;
            st.label(shot.label, shot.note);
        }
        const cam = shot.frame(state.scene, i - acc);
        st.view(cam.pos, cam.look, cam.fov);
        return { shot: k };
    }
    if (phase === 'done') {
        for (const e of [...ctx.app.root.children]) if (/^film-/.test(e.name)) e.destroy();
        st.clear(); st.label('', '');
        state = null;
        return { done: true };
    }
    return { todo: true };
}
