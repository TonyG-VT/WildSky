// The roost's machinery, as Copy A's code-made stand-ins (the lesson design's new pieces have no built files yet:
// pieces.md `code.lesson` lists them): a brass plate with its numeral under each perch (dark, lit, or the grey stutter
// of a ring that called nobody), the empty perches' glow, the canvas cover over the top row with the 5 Rafi chalks on
// it, the brass bell bar over the roost (ten bells, each with its numeral and that many dots, so a child who doesn't
// know every numeral can still read it; the direction's "numbers live on the machines") and its pull, the faint
// wind-up-key outline on empty perches (a help step), the fence the two watchers sit on, and the number Rafi writes
// under his tally. Rafi's tally marks themselves are drawn where his chalk goes (rafi.ts).
//
// Their look is placeholder until the look checkpoints: plain lit colours, chalk white, brass yellow.
import { BLEND_ADDITIVE, BLEND_NORMAL, Color, Entity, StandardMaterial, Texture, PIXELFORMAT_RGBA8, FILTER_LINEAR_MIPMAP_LINEAR, FILTER_LINEAR, type AppBase, type GraphicsDevice, type Material } from 'playcanvas';
import type { V3 } from './moves.ts';
import { BELLS, PERCHES, plainMaterial } from './scene.ts';

/** Where the pull hangs (beside the right post, in reach of a child's tap). */
export const PULL: V3 = [2.12, 1.05, -0.22];
/** The cover over the top row, and the 5 chalked on it. */
const COVER = { x0: -1.62, x1: 1.62, y0: 0.98, y1: 1.62, z: -0.02 };

export type PlateState = 'dark' | 'lit' | 'grey';

export interface RoostMachine {
    readonly root: Entity;
    readonly materials: Material[];
    setPlate(perch: number, state: PlateState): void;
    setGlow(perches: readonly number[]): void;
    setKeyOutlines(perches: readonly number[]): void;
    setCover(down: boolean, chalk5: boolean): void;
    setBar(open: boolean, said: number | null, set: number | null, hidden?: boolean): void;
    /** A bell rung (it swings and flashes for a moment). */
    ringBell(n: number, now: number): void;
    /** The pull pulled (it dips). */
    pull(now: number): void;
    setNumber(n: number | null, glow: boolean): void;
    /** Points a tap can hit: the bells, the pull, the cover and its 5, the board's number, the perches. */
    tapPoint(id: string): V3 | null;
    update(now: number): void;
}

function canvasTexture(device: GraphicsDevice, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d')!;
    draw(g);
    const t = new Texture(device, { width: w, height: h, format: PIXELFORMAT_RGBA8, mipmaps: true, minFilter: FILTER_LINEAR_MIPMAP_LINEAR, magFilter: FILTER_LINEAR });
    t.setSource(c);
    return t;
}

function textMaterial(tex: Texture, emissive: readonly [number, number, number], intensity = 1, additive = false): StandardMaterial {
    const m = new StandardMaterial();
    m.diffuse = new Color(0, 0, 0);
    m.emissive = new Color(emissive[0], emissive[1], emissive[2]);
    m.emissiveMap = tex;
    m.emissiveIntensity = intensity;
    m.opacityMap = tex;
    m.opacityMapChannel = 'a';
    m.blendType = additive ? BLEND_ADDITIVE : BLEND_NORMAL;
    m.depthWrite = false;
    m.useLighting = false;
    m.useSkybox = false;
    m.cull = 0;
    m.update();
    return m;
}

function quad(name: string, material: Material, w: number, h: number, parent: Entity): Entity {
    const e = new Entity(name);
    e.addComponent('render', { type: 'plane', material, castShadows: false, receiveShadows: false });
    e.setLocalScale(w, 1, h);
    parent.addChild(e);
    return e;
}

/** A numeral with its dots under it, in chalk or brass. */
function numeralTexture(device: GraphicsDevice, n: number, colour: string, dots = true): Texture {
    return canvasTexture(device, 128, 160, (g) => {
        g.clearRect(0, 0, 128, 160);
        g.fillStyle = colour;
        g.font = 'bold 92px "Trebuchet MS", "Avenir Next", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n), 64, 58);
        if (dots) {
            // the dots: up to five in a row, then a second row
            const r = 7;
            for (let i = 0; i < n; i++) {
                const row = i < 5 ? 0 : 1;
                const col = i % 5;
                const inRow = row === 0 ? Math.min(5, n) : n - 5;
                const x = 64 + (col - (inRow - 1) / 2) * 20;
                g.beginPath();
                g.arc(x, 122 + row * 20, r, 0, Math.PI * 2);
                g.fill();
            }
        }
    });
}

export function makeRoostMachine(app: AppBase, parent: Entity, board: { entity: Entity; numberArea: { pos: V3; normal: V3 } }): RoostMachine {
    const device = app.graphicsDevice;
    const root = new Entity('roost-machine');
    parent.addChild(root);
    const materials: Material[] = [];

    // ---------- the plates: a numeral under each perch
    const plates: { e: Entity; dark: StandardMaterial; lit: StandardMaterial; grey: StandardMaterial; state: PlateState }[] = [];
    for (let i = 0; i < 10; i++) {
        const p = PERCHES[i]!;
        const tex = numeralTexture(device, i + 1, '#ffffff', false);
        const dark = textMaterial(tex, [0.32, 0.25, 0.12], 1);
        const lit = textMaterial(tex, [1.0, 0.78, 0.34], 2.2);
        const grey = textMaterial(tex, [0.4, 0.4, 0.42], 1);
        materials.push(dark, lit, grey);
        const e = quad(`plate.${i + 1}`, dark, 0.11, 0.14, root);
        e.setLocalPosition(p[0], p[1] - 0.1, p[2] + 0.245);
        e.setLocalEulerAngles(90, 0, 0);
        plates.push({ e, dark, lit, grey, state: 'dark' });
    }

    // ---------- the empty perches' glow (a soft warm light on the pad), and the key outlines (a help step)
    // additive light: the picture's brightness is the glow (black adds nothing), so its edge fades softly
    const glowTex = canvasTexture(device, 128, 128, (g) => {
        g.fillStyle = '#000';
        g.fillRect(0, 0, 128, 128);
        const r = g.createRadialGradient(64, 64, 4, 64, 64, 62);
        r.addColorStop(0, 'rgb(150,150,150)');
        r.addColorStop(0.5, 'rgb(70,70,70)');
        r.addColorStop(1, 'rgb(0,0,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, 128, 128);
    });
    const glowMat = textMaterial(glowTex, [1.0, 0.74, 0.32], 1.0, true);
    glowMat.opacityMap = null;
    glowMat.update();
    materials.push(glowMat);
    const glows = PERCHES.map((p, i) => {
        const e = quad(`glow.${i + 1}`, glowMat, 0.56, 0.56, root);
        e.setLocalPosition(p[0], p[1] + 0.012, p[2]);
        e.enabled = false;
        return e;
    });
    const keyTex = canvasTexture(device, 128, 128, (g) => {
        g.clearRect(0, 0, 128, 128);
        g.strokeStyle = '#fff3d6';
        g.lineWidth = 6;
        g.beginPath();
        g.ellipse(40, 64, 26, 30, 0, 0, Math.PI * 2);
        g.ellipse(88, 64, 26, 30, 0, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.moveTo(64, 64); g.lineTo(64, 120);
        g.stroke();
    });
    const keyMat = textMaterial(keyTex, [1.0, 0.92, 0.7], 1.2, true);
    materials.push(keyMat);
    const keys = PERCHES.map((p, i) => {
        const e = quad(`key-outline.${i + 1}`, keyMat, 0.2, 0.2, root);
        e.setLocalPosition(p[0], p[1] + 0.16, p[2] + 0.02);
        e.setLocalEulerAngles(90, 0, 0);
        e.enabled = false;
        return e;
    });

    // ---------- the cover over the top row, with its chalked 5
    const coverTex = canvasTexture(device, 512, 128, (g) => {
        g.fillStyle = '#c8b48a';
        g.fillRect(0, 0, 512, 128);
        g.strokeStyle = 'rgba(90,70,40,0.35)';
        g.lineWidth = 2;
        for (let x = 0; x < 512; x += 9) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 4, 128); g.stroke(); }
    });
    const coverMat = new StandardMaterial();
    coverMat.diffuseMap = coverTex;
    coverMat.useMetalness = true;
    coverMat.metalness = 0;
    coverMat.gloss = 0.15;
    coverMat.cull = 0;
    coverMat.update();
    materials.push(coverMat);
    const cover = quad('cover', coverMat, COVER.x1 - COVER.x0, COVER.y1 - COVER.y0, root);
    cover.setLocalPosition((COVER.x0 + COVER.x1) / 2, (COVER.y0 + COVER.y1) / 2, COVER.z);
    cover.setLocalEulerAngles(90, 0, 0);
    cover.enabled = false;
    const fiveTex = numeralTexture(device, 5, '#f4f1e6', true);
    const fiveMat = textMaterial(fiveTex, [0.95, 0.94, 0.88], 1.1);
    materials.push(fiveMat);
    const five = quad('cover.5', fiveMat, 0.26, 0.32, root);
    five.setLocalPosition(0, (COVER.y0 + COVER.y1) / 2, COVER.z + 0.006);
    five.setLocalEulerAngles(90, 0, 0);
    five.enabled = false;
    const roller = new Entity('cover.roller');
    roller.addComponent('render', { type: 'cylinder', material: coverMat, castShadows: true });
    roller.setLocalScale(0.1, 3.6, 0.1);
    roller.setLocalEulerAngles(0, 0, 90);
    roller.setLocalPosition(0, 1.56, -0.22);
    root.addChild(roller);

    // ---------- the bell bar: ten bells with numerals and dots, and the pull
    const brass = plainMaterial([0.78, 0.6, 0.27]);
    brass.metalness = 0.85; brass.gloss = 0.55; brass.update();
    const brassLit = plainMaterial([0.95, 0.8, 0.4], { emissive: [0.6, 0.42, 0.12] });
    const brassSet = plainMaterial([0.95, 0.82, 0.45], { emissive: [0.9, 0.62, 0.2] });
    materials.push(brass, brassLit, brassSet);
    const bells = BELLS.map((b, i) => {
        const e = new Entity(`bell.${i + 1}`);
        e.addComponent('render', { type: 'cone', material: brass, castShadows: true });
        e.setLocalScale(0.17, 0.13, 0.17);
        e.setLocalPosition(b[0], b[1], b[2]);
        root.addChild(e);
        const tex = numeralTexture(device, i + 1, '#f4f1e6', true);
        const m = textMaterial(tex, [0.96, 0.95, 0.9], 1.1);
        materials.push(m);
        const tag = quad(`bell.${i + 1}.numeral`, m, 0.15, 0.19, root);
        tag.setLocalPosition(b[0], b[1] + 0.2, b[2] + 0.02);
        tag.setLocalEulerAngles(90, 0, 0);
        return { e, tag, swingAt: -10 };
    });
    const bar = new Entity('bell-bar');
    bar.addComponent('render', { type: 'box', material: brass, castShadows: true });
    bar.setLocalScale(3.6, 0.035, 0.035);
    bar.setLocalPosition(0, 1.955, -0.16);
    root.addChild(bar);
    const beam = new Entity('bell-bar.beam');
    beam.addComponent('render', { type: 'box', material: plainMaterial([0.42, 0.29, 0.18]), castShadows: true });
    beam.setLocalScale(3.9, 0.14, 0.16);
    beam.setLocalPosition(0, 1.69, -0.34);
    // the bar's two brackets on the beam
    for (const x of [-1.85, 1.85]) {
        const br = new Entity('bell-bar.bracket');
        br.addComponent('render', { type: 'box', material: brass, castShadows: true });
        br.setLocalScale(0.04, 0.24, 0.2);
        br.setLocalPosition(x, 1.86, -0.24);
        root.addChild(br);
    }
    root.addChild(beam);
    const cord = new Entity('pull.cord');
    cord.addComponent('render', { type: 'cylinder', material: plainMaterial([0.86, 0.8, 0.66]), castShadows: false });
    cord.setLocalScale(0.012, 0.85, 0.012);
    cord.setLocalPosition(PULL[0], PULL[1] + 0.48, PULL[2]);
    root.addChild(cord);
    const handle = new Entity('pull');
    handle.addComponent('render', { type: 'capsule', material: brass, castShadows: true });
    handle.setLocalScale(0.07, 0.16, 0.07);
    handle.setLocalPosition(PULL[0], PULL[1], PULL[2]);
    root.addChild(handle);
    let pulledAt = -10;

    // ---------- the fence the two watchers sit on (a stand-in rail beside the roost)
    const wood = plainMaterial([0.45, 0.33, 0.21]);
    materials.push(wood);
    const rail = new Entity('fence.rail');
    rail.addComponent('render', { type: 'box', material: wood, castShadows: true });
    rail.setLocalScale(0.1, 0.06, 1.5);
    rail.setLocalPosition(-3.35, 0.59, 0.4);
    root.addChild(rail);
    for (const z of [-0.25, 1.05]) {
        const post = new Entity('fence.post');
        post.addComponent('render', { type: 'box', material: wood, castShadows: true });
        post.setLocalScale(0.08, 0.62, 0.08);
        post.setLocalPosition(-3.35, 0.31, z);
        root.addChild(post);
    }

    // ---------- the number under Rafi's tally (drawn by code; his marks are drawn where his chalk goes)
    const numberTex: Texture[] = [];
    for (let n = 0; n <= 11; n++) numberTex.push(canvasTexture(device, 128, 128, (g) => {
        g.clearRect(0, 0, 128, 128);
        if (n === 0) return;
        g.fillStyle = '#f6f4ec';
        g.font = 'bold 96px "Chalkboard", "Chalkboard SE", "Comic Sans MS", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(n), 64, 68);
    }));
    const numberMat = textMaterial(numberTex[0]!, [0.97, 0.96, 0.92], 1.0);
    const numberGlowMat = textMaterial(numberTex[0]!, [1.0, 0.82, 0.4], 2.2);
    materials.push(numberMat, numberGlowMat);
    const at = board.numberArea;
    const numberQuad = quad('board.number', numberMat, 0.1, 0.1, root);
    numberQuad.setPosition(at.pos[0] + at.normal[0] * 0.004, at.pos[1] + at.normal[1] * 0.004 - 0.005, at.pos[2] + at.normal[2] * 0.004);
    numberQuad.setRotation(board.entity.getRotation());
    numberQuad.rotateLocal(90, 0, 0);

    let coverDown = false;
    return {
        root, materials,
        setPlate(perch, state) {
            const p = plates[perch - 1];
            if (!p || p.state === state) return;
            p.state = state;
            p.e.render!.meshInstances[0]!.material = state === 'lit' ? p.lit : state === 'grey' ? p.grey : p.dark;
        },
        setGlow(list) { glows.forEach((g, i) => { g.enabled = list.includes(i + 1); }); },
        setKeyOutlines(list) { keys.forEach((k, i) => { k.enabled = list.includes(i + 1); }); },
        setCover(down, chalk5) {
            coverDown = down;
            cover.enabled = down;
            five.enabled = down && chalk5;
            roller.setLocalPosition(0, down ? 1.62 : 1.56, -0.22);
        },
        setBar(open, said, set, hidden = false) {
            bells.forEach((b, i) => {
                const n = i + 1;
                b.e.enabled = !hidden;
                b.tag.enabled = !hidden;
                b.e.render!.meshInstances[0]!.material = set === n ? brassSet : said === n ? brassLit : brass;
            });
            handle.enabled = !hidden;
            void open;
        },
        ringBell(n, now) { const b = bells[n - 1]; if (b) b.swingAt = now; },
        pull(now) { pulledAt = now; },
        setNumber(n, glow) {
            const k = n === null ? 0 : Math.max(0, Math.min(11, n));
            const m = glow ? numberGlowMat : numberMat;
            m.emissiveMap = numberTex[k]!;
            m.opacityMap = numberTex[k]!;
            m.update();
            numberQuad.render!.meshInstances[0]!.material = m;
        },
        tapPoint(id) {
            const m = /^bell\.(\d+)$/.exec(id);
            if (m) { const b = BELLS[Number(m[1]) - 1]; return b ? [b[0], b[1] + 0.1, b[2] + 0.05] : null; }
            if (id === 'bar') return [PULL[0], PULL[1], PULL[2]];
            if (id === 'cover.5') return [0, (COVER.y0 + COVER.y1) / 2, COVER.z];
            if (id === 'cover') return coverDown ? [0.9, (COVER.y0 + COVER.y1) / 2, COVER.z] : null;
            return null;
        },
        update(now) {
            bells.forEach((b, i) => {
                const t = now - b.swingAt;
                const swing = t >= 0 && t < 0.9 ? Math.sin(t * 18) * 14 * (1 - t / 0.9) : 0;
                const base = BELLS[i]!;
                b.e.setLocalPosition(base[0], base[1], base[2]);
                b.e.setLocalEulerAngles(swing, 0, 0);
            });
            const tp = now - pulledAt;
            const dip = tp >= 0 && tp < 0.6 ? Math.sin((tp / 0.6) * Math.PI) * 0.12 : 0;
            handle.setLocalPosition(PULL[0], PULL[1] - dip, PULL[2]);
            const k = 0.56 + Math.sin(now * 2.4) * 0.03;
            for (const g of glows) if (g.enabled) g.setLocalScale(k, 1, k);
        }
    };
}
