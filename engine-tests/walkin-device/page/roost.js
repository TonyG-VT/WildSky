// The roost on the proof page: aw-roost-frame 1.0.0 with ten aw-perch 1.0.0 at its perch spots, a Gearling on
// each perch that is home, each home perch glowing, and a board beside it with the tally in fives and the number
// under it (drawn on a 2D canvas, so the engine keeps the picture and puts it back after a lost device). The
// count runs on the game clock from the number home: every 1.5 s one more Gearling lands, its perch lights, its
// chime plays (aw-sounds-chimes 1.0.1) and the perch is saved; after the tenth, the low bell. A stand-in for the
// lesson's count (design part 7), with only what the lost-device proof needs: a count that must never skip,
// repeat or disagree with what is drawn.
import * as pc from 'playcanvas';
import { findNode, LIB, walk } from './scene.js';

export const CHIME_GAP = 1.5;

export class Roost {
    constructor(app, frame, perchContainer, gearlingContainers, board) {
        this.app = app;
        this.frame = frame;
        this.perches = [];
        this.birds = [];
        for (let k = 1; k <= 10; k++) {
            const spot = findNode(frame, `perch-spot.${String(k).padStart(2, '0')}`);
            const perch = perchContainer.resource.instantiateRenderEntity();
            perch.name = `perch.${k}`;
            spot.addChild(perch);
            // each perch its own glow
            const glows = [];
            walk(perch, (e) => {
                for (const mi of e.render?.meshInstances ?? []) {
                    const m = mi.material.clone();
                    m.emissive = new pc.Color(0, 0, 0);
                    m.update();
                    mi.material = m;
                    glows.push(m);
                }
            });
            this.perches.push({ perch, glows });
            const g = gearlingContainers[(k - 1) % gearlingContainers.length].resource.instantiateRenderEntity();
            g.name = `perched.${k}`;
            g.setLocalPosition(0, 0.06, 0);
            spot.addChild(g);
            g.enabled = false;
            this.birds.push(g);
        }
        this.board = board;
        this.home = 0;
    }

    /** Draws `n` home: perches 1..n lit with a Gearling on each, the board's tally and number. */
    show(n) {
        this.home = n;
        this.perches.forEach((p, i) => {
            const lit = i < n;
            for (const m of p.glows) {
                m.emissive = lit ? new pc.Color(1.0, 0.72, 0.30) : new pc.Color(0, 0, 0);
                m.emissiveIntensity = lit ? 0.55 : 0;
                m.update();
            }
            this.birds[i].enabled = lit;
        });
        this.board.draw(n);
    }

    /** Every material the roost can show, lit and unlit: for the warm-up. */
    rehearsal(camera, name) {
        let saved = null;
        return {
            name,
            enter: () => {
                saved = { n: this.home, pos: camera.getPosition().clone(), rot: camera.getRotation().clone(), culling: camera.camera.frustumCulling };
                this.show(10);
                camera.camera.frustumCulling = false;
                const at = this.frame.getPosition();
                camera.setPosition(at.x, at.y + 2.2, at.z + 4.5);
                camera.lookAt(at.x, at.y + 0.9, at.z);
            },
            leave: () => {
                camera.camera.frustumCulling = saved.culling;
                camera.setPosition(saved.pos);
                camera.setRotation(saved.rot);
                this.show(saved.n);
            }
        };
    }
}

/** The board: a dark slate with the tally in fives (four upright marks, the fifth across) and the number under it. */
export class Board {
    constructor(app, device, at) {
        this.canvas = document.createElement('canvas');
        this.canvas.width = 512;
        this.canvas.height = 384;
        this.texture = new pc.Texture(device, { width: 512, height: 384, format: pc.PIXELFORMAT_SRGBA8, mipmaps: true, name: 'board' });
        const m = new pc.StandardMaterial();
        m.diffuse = new pc.Color(0, 0, 0);
        m.emissiveMap = this.texture;
        m.emissive = new pc.Color(1, 1, 1);
        m.emissiveIntensity = 0.9;
        m.useLighting = false;
        m.cull = pc.CULLFACE_NONE;
        m.update();
        this.entity = new pc.Entity('board');
        this.entity.addComponent('render', { type: 'plane', material: m, castShadows: false });
        this.entity.setLocalScale(1.2, 1, 0.9);
        this.entity.setPosition(at.x, at.y + 1.25, at.z);
        this.entity.setEulerAngles(90, 0, 0);
        app.root.addChild(this.entity);
        this.drawn = -1;
    }

    draw(n) {
        const g = this.canvas.getContext('2d');
        g.fillStyle = '#243328';
        g.fillRect(0, 0, 512, 384);
        g.strokeStyle = '#f4f1e6';
        g.lineWidth = 9;
        g.lineCap = 'round';
        for (let i = 0; i < n; i++) {
            const group = Math.floor(i / 5), inGroup = i % 5;
            const x0 = 70 + group * 200;
            g.beginPath();
            if (inGroup < 4) { g.moveTo(x0 + inGroup * 30, 60); g.lineTo(x0 + inGroup * 30, 190); }
            else { g.moveTo(x0 - 20, 175); g.lineTo(x0 + 110, 75); }
            g.stroke();
        }
        g.fillStyle = '#f4f1e6';
        g.font = 'bold 120px Helvetica, Arial, sans-serif';
        g.textAlign = 'center';
        g.fillText(String(n), 256, 340);
        this.texture.setSource(this.canvas);
        this.drawn = n;
    }
}

/** The chimes on Web Audio, started only by the game clock. */
export class Chimes {
    constructor() {
        this.ctx = typeof AudioContext !== 'undefined' ? new AudioContext() : null;
        this.buffers = {};
        this.played = [];
    }

    async load() {
        if (!this.ctx) return;
        const names = [...Array.from({ length: 10 }, (_, i) => `chime-${String(i + 1).padStart(2, '0')}`), 'bell-ten'];
        await Promise.all(names.map(async (n) => {
            const bytes = await (await fetch(`${LIB}/aw-sounds-chimes/${n}.wav`)).arrayBuffer();
            this.buffers[n] = await this.ctx.decodeAudioData(bytes);
        }));
    }

    play(name, gameMs) {
        this.played.push({ name, game: Math.round(gameMs), at: Math.round(performance.now()), audio: this.ctx?.state ?? 'none' });
        if (!this.ctx || !this.buffers[name]) return;
        if (this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
        const src = this.ctx.createBufferSource();
        src.buffer = this.buffers[name];
        src.connect(this.ctx.destination);
        src.start();
    }
}
