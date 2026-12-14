// Builds clean, centimetre-accurate stand-in props in PlayCanvas 2.24.
// Never emits survey marks, arrows, coordinate text, or debug rings.
// Numerals/tallies are drawn ONLY on task props explicitly permitted by CHECK-FINAL.md / PICTURES.md.
import * as pc from 'playcanvas';

const matCache = new Map();
const texMatCache = new Map();

export function makeMaterial(hex, opts = {}) {
    const key = `${hex}|${opts.gloss ?? 0.25}|${opts.metalness ?? 0}|${opts.emissive ?? ''}|${opts.opacity ?? 1}`;
    if (matCache.has(key)) return matCache.get(key);
    const m = new pc.StandardMaterial();
    m.diffuse = new pc.Color().fromString(hex);
    m.gloss = opts.gloss ?? 0.25;
    if (opts.metalness) { m.useMetalness = true; m.metalness = opts.metalness; }
    if (opts.emissive) {
        m.emissive = new pc.Color().fromString(opts.emissive);
        m.emissiveIntensity = opts.emissiveIntensity ?? 1.0;
    }
    if (opts.opacity !== undefined && opts.opacity < 1) {
        m.opacity = opts.opacity;
        m.blendType = pc.BLEND_NORMAL;
        m.depthWrite = false;
    }
    m.cull = opts.doubleSided ? pc.CULLFACE_NONE : pc.CULLFACE_BACK;
    m.update();
    matCache.set(key, m);
    return m;
}

export function makeTextMaterial(app, { text = '', tally = 0, bg = '#272a2e', fg = '#f2efe6', border = '#8b663f', size = 256, circle = false }) {
    const key = JSON.stringify({ text, tally, bg, fg, border, size, circle });
    if (texMatCache.has(key)) return texMatCache.get(key);
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);
    if (circle) {
        ctx.strokeStyle = border;
        ctx.lineWidth = size * 0.07;
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size * 0.44, 0, Math.PI * 2);
        ctx.stroke();
    } else if (border) {
        ctx.strokeStyle = border;
        ctx.lineWidth = size * 0.06;
        ctx.strokeRect(size * 0.03, size * 0.03, size * 0.94, size * 0.94);
    }
    ctx.fillStyle = fg;
    ctx.strokeStyle = fg;
    ctx.lineCap = 'round';
    if (tally > 0) {
        const y0 = size * 0.16, y1 = size * 0.40;
        ctx.lineWidth = size * 0.032;
        const groups = Math.floor(tally / 5);
        const rem = tally % 5;
        const totalWidth = groups * size * 0.34 + (rem > 0 ? rem * size * 0.065 : 0);
        let x = (size - totalWidth) / 2 + size * 0.02;
        for (let g = 0; g < groups; g++) {
            for (let i = 0; i < 4; i++) {
                ctx.beginPath(); ctx.moveTo(x + i * size * 0.06, y0); ctx.lineTo(x + i * size * 0.06, y1); ctx.stroke();
            }
            ctx.beginPath(); ctx.moveTo(x - size * 0.02, y1 - size * 0.03); ctx.lineTo(x + size * 0.21, y0 + size * 0.03); ctx.stroke();
            x += size * 0.34;
        }
        for (let i = 0; i < rem; i++) {
            ctx.beginPath(); ctx.moveTo(x + i * size * 0.065, y0); ctx.lineTo(x + i * size * 0.065, y1); ctx.stroke();
        }
    }
    if (text !== '') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const fontSize = tally > 0 ? Math.round(size * 0.36) : Math.round(size * (text.length > 2 ? 0.34 : 0.56));
        ctx.font = `700 ${fontSize}px -apple-system, Helvetica, Arial, sans-serif`;
        ctx.fillText(String(text), size / 2, tally > 0 ? size * 0.70 : size * 0.52);
    }
    const tex = new pc.Texture(app.graphicsDevice, {
        width: size, height: size, format: pc.PIXELFORMAT_RGBA8, mipmaps: true,
        minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR, magFilter: pc.FILTER_LINEAR,
    });
    tex.setSource(canvas);
    const m = new pc.StandardMaterial();
    m.diffuseMap = tex;
    m.gloss = 0.18;
    m.update();
    texMatCache.set(key, m);
    return m;
}

export function addPrim(parent, name, type, pos, scale, hex, opts = {}) {
    const e = new pc.Entity(name);
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    if (opts.rot) e.setLocalEulerAngles(opts.rot[0], opts.rot[1], opts.rot[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    const mat = opts.material || makeMaterial(hex, opts);
    e.addComponent('render', { type, material: mat, castShadows: opts.castShadows !== false, receiveShadows: opts.receiveShadows !== false });
    parent.addChild(e);
    return e;
}

/**
 * Stand-in for the shorter cream lift (PLAN.md §1 & CHECK-FINAL.md §7):
 * Two short stacked scissor arm pairs, extended clear deck 84 x 50 cm, working height 59.73 cm,
 * four support feet down on deck, head facing away from joint. NOT the old single-X crane.
 */
export function buildShorterLift(parent, name, { pos = [0, 0, 0], yaw = 0, deckY = 0.5973, folded = false } = {}) {
    const root = new pc.Entity(name);
    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, yaw, 0);
    parent.addChild(root);

    if (folded) {
        return buildFoldedBlock(root, `${name}.folded`, { pos: [0, 0, 0], colour: '#efe3c6', eyesProud: 0.0118 });
    }

    const cream = '#efe3c6', brass = '#c99b49', iron = '#464d56', deckWood = '#e7ddc6';
    // Base frame (length along local Z = 0.96 m, width along X = 0.52 m)
    addPrim(root, 'base', 'box', [0, 0.14, 0.0], [0.46, 0.07, 0.94], cream);
    // Front cream head (at +Z = +0.36, facing away from the joint at -Z)
    addPrim(root, 'head', 'box', [0, 0.28, 0.36], [0.36, 0.22, 0.28], cream);
    // Eyes on +Z front face of head
    for (const sx of [-0.075, 0.075]) {
        addPrim(root, `eye.bezel.${sx > 0 ? 'l' : 'r'}`, 'cylinder', [sx, 0.29, 0.502], [0.068, 0.018, 0.068], brass, { rot: [90, 0, 0], metalness: 0.55 });
        addPrim(root, `eye.white.${sx > 0 ? 'l' : 'r'}`, 'sphere', [sx, 0.29, 0.506], [0.052, 0.052, 0.02], '#f8f8f5');
        addPrim(root, `eye.iris.${sx > 0 ? 'l' : 'r'}`, 'sphere', [sx, 0.29, 0.515], [0.026, 0.026, 0.012], '#2c5a52');
    }
    // Four wheels (diameter 0.18 m, resting on y = 0)
    for (const sx of [-0.24, 0.24]) for (const sz of [-0.36, 0.36]) {
        addPrim(root, 'wheel', 'cylinder', [sx, 0.09, sz], [0.18, 0.055, 0.18], iron, { rot: [0, 0, 90], metalness: 0.35 });
    }
    // Four support feet deployed down onto deck
    for (const sx of [-0.26, 0.26]) for (const sz of [-0.24, 0.16]) {
        addPrim(root, 'foot.strut', 'box', [sx, 0.075, sz], [0.04, 0.13, 0.04], iron, { rot: [0, 0, sx > 0 ? -16 : 16] });
        addPrim(root, 'foot.pad', 'box', [sx + (sx > 0 ? 0.025 : -0.025), 0.012, sz], [0.09, 0.024, 0.09], brass, { metalness: 0.5 });
    }
    // Two short stacked scissor arm pairs between y = 0.175 and deckY - 0.04
    const yBot = 0.175, yTop = deckY - 0.04;
    const midY = (yBot + yTop) / 2;
    const segH = (yTop - yBot) / 2;
    const armLen = Math.hypot(0.56, segH);
    const angle = Math.atan2(segH, 0.56) * (180 / Math.PI);
    for (const sx of [-0.19, 0.19]) {
        for (const [yc] of [[(yBot + midY) / 2], [(midY + yTop) / 2]]) {
            addPrim(root, 'arm.a', 'box', [sx, yc, -0.06], [0.026, 0.032, armLen], cream, { rot: [angle, 0, 0] });
            addPrim(root, 'arm.b', 'box', [sx, yc, -0.06], [0.026, 0.032, armLen], cream, { rot: [-angle, 0, 0] });
        }
    }
    // Level extended deck: 84 cm long (along Z) x 50 cm wide (along X), top flush at deckY
    addPrim(root, 'deck', 'box', [0, deckY - 0.02, -0.06], [0.50, 0.04, 0.84], deckWood);
    addPrim(root, 'deck.trim', 'box', [0, deckY - 0.02, -0.06], [0.515, 0.02, 0.855], brass, { metalness: 0.45 });
    return root;
}

/** Upright 20 cm folded block stand-in: clasps down, eyes proud on +Z front, X in [-0.10, +0.10]. */
export function buildFoldedBlock(parent, name, { pos = [0, 0, 0], yaw = 0, colour = '#efe3c6', eyesProud = 0.0118 } = {}) {
    const root = new pc.Entity(name);
    root.setLocalPosition(pos[0], pos[1], pos[2]);
    root.setLocalEulerAngles(0, yaw, 0);
    parent.addChild(root);
    const brass = '#c99b49';
    addPrim(root, 'cube', 'box', [0, 0.10, 0], [0.20, 0.20, 0.20], colour);
    // Subtle corner rivets / clasps tucked flush within [-0.10, +0.10]
    for (const sx of [-0.095, 0.095]) for (const sy of [0.02, 0.18]) {
        addPrim(root, 'trim', 'box', [sx, sy, 0], [0.01, 0.025, 0.18], brass, { metalness: 0.5 });
    }
    // Bezel eyes proud on +Z front face only
    for (const sx of [-0.046, 0.046]) {
        addPrim(root, 'bezel', 'cylinder', [sx, 0.105, 0.10 + eyesProud / 2], [0.052, eyesProud, 0.052], brass, { rot: [90, 0, 0], metalness: 0.55 });
        addPrim(root, 'eye', 'sphere', [sx, 0.105, 0.10 + eyesProud * 0.72], [0.038, 0.038, 0.012], '#f8f8f5');
        addPrim(root, 'pupil', 'sphere', [sx, 0.105, 0.10 + eyesProud * 0.92], [0.018, 0.018, 0.008], '#1f2328');
    }
    return root;
}

/**
 * Stand-in flat-belt station at the check's target envelope (120 x 60 cm, roller centres 80 cm,
 * 10 cm radii, 56 cm belt width, seam + pointer + chain-linked bead wheel). NOT a drum.
 */
export function buildFlatBeltStation(parent, name, { pos = [0, 0, 0], yaw = 0 } = {}) {
    const root = new pc.Entity(name);
    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, yaw, 0);
    parent.addChild(root);
    const frameCol = '#5b432c', brass = '#c99b49', beltCol = '#2f2d2a', seamCol = '#f2c14e', iron = '#3b424c';
    // Outer housing rails: 1.20 m along Z (travel), 0.60 m along X (width), top surface at y = 0.22 m
    for (const sx of [-0.29, 0.29]) {
        addPrim(root, 'rail', 'box', [sx, 0.11, 0], [0.02, 0.22, 1.20], frameCol);
        addPrim(root, 'cap', 'box', [sx, 0.225, 0], [0.026, 0.014, 1.20], brass, { metalness: 0.5 });
    }
    // End guards / feet
    for (const sz of [-0.58, 0.58]) {
        addPrim(root, 'end', 'box', [0, 0.10, sz], [0.60, 0.20, 0.04], frameCol);
    }
    // Two rollers at z = -0.40 and +0.40 (80 cm centres), radius 10 cm (diameter 0.20 m), width 0.56 m
    for (const sz of [-0.40, 0.40]) {
        addPrim(root, 'roller', 'cylinder', [0, 0.12, sz], [0.20, 0.56, 0.20], brass, { rot: [0, 0, 90], metalness: 0.5 });
    }
    // Flat belt top run (width 0.56 m, length 0.80 m flat + rollers = 1.00 m envelope)
    addPrim(root, 'belt.top', 'box', [0, 0.222, 0], [0.56, 0.012, 0.84], beltCol);
    // Visible brass seam bar on belt + fixed pointer beside it
    addPrim(root, 'belt.seam', 'box', [0, 0.230, 0.12], [0.56, 0.008, 0.025], seamCol, { metalness: 0.5 });
    addPrim(root, 'pointer', 'cone', [-0.30, 0.255, 0.12], [0.04, 0.09, 0.04], brass, { rot: [0, 0, -90], metalness: 0.6 });
    // Separate linked bead wheel beside the rear roller
    addPrim(root, 'wheel.post', 'box', [-0.38, 0.30, -0.40], [0.06, 0.60, 0.10], frameCol);
    addPrim(root, 'wheel.rim', 'cylinder', [-0.42, 0.56, -0.40], [0.46, 0.05, 0.46], brass, { rot: [0, 0, 90], metalness: 0.55 });
    addPrim(root, 'wheel.hub', 'cylinder', [-0.42, 0.56, -0.40], [0.12, 0.09, 0.12], iron, { rot: [0, 0, 90], metalness: 0.4 });
    return root;
}

/** Bare 2.00 m wooden measuring stick blank (optionally with 10 clean unnumbered end notches every 20 cm). */
export function buildStickBlank(parent, name, { pos = [0, 0, 0], yaw = 0, notched = false, length = 2.00 } = {}) {
    const root = new pc.Entity(name);
    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, yaw, 0);
    parent.addChild(root);
    // Runs along local +X from x = 0 (bare zero end) to x = length
    addPrim(root, 'blank', 'box', [length / 2, 0.015, 0], [length, 0.03, 0.065], '#d9b17c');
    if (notched) {
        // Ten end marks at x = 0.20, 0.40, ..., 2.00 (bare start at 0 has NO notch, NO numerals)
        for (let i = 1; i <= 10; i++) {
            const x = i * 0.20;
            addPrim(root, `notch.${i}`, 'box', [x - (i === 10 ? 0.008 : 0), 0.031, 0], [0.012, 0.006, 0.068], '#4a2d14');
        }
    }
    return root;
}

/** Sealed or open bead scoop fitting slung under flyer skis (clear of 77.2 cm rotors). */
export function buildFlyerScoop(parent, name, { pos = [0, 0, 0], yaw = 0, open = true, beads = 3 } = {}) {
    const root = new pc.Entity(name);
    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, yaw, 0);
    parent.addChild(root);
    const wood = '#a56e3e', brass = '#c99b49', beadCol = '#58c9e8';
    // Scoop tray: 32 cm wide x 11 cm deep x 10 cm tall (well within 77.2 cm rotor span)
    addPrim(root, 'scoop.bottom', 'box', [0, 0.01, 0], [0.32, 0.016, 0.12], wood);
    addPrim(root, 'scoop.back', 'box', [0, 0.055, -0.055], [0.32, 0.09, 0.014], wood);
    for (const sx of [-0.155, 0.155]) {
        addPrim(root, 'scoop.side', 'box', [sx, 0.055, 0], [0.014, 0.09, 0.12], wood);
        addPrim(root, 'scoop.strut', 'cylinder', [sx * 0.85, 0.15, 0], [0.01, 0.16, 0.01], brass, { metalness: 0.55 });
    }
    if (!open) {
        addPrim(root, 'scoop.lid', 'box', [0, 0.10, 0], [0.325, 0.016, 0.125], brass, { metalness: 0.45 });
        addPrim(root, 'scoop.front', 'box', [0, 0.055, 0.055], [0.32, 0.09, 0.014], wood);
    } else {
        // Low front lip so beads inside are clearly countable
        addPrim(root, 'scoop.front', 'box', [0, 0.032, 0.055], [0.32, 0.044, 0.014], wood);
        for (let i = 0; i < beads; i++) {
            const bx = -((beads - 1) * 0.078) / 2 + i * 0.078;
            addPrim(root, `scoop.bead.${i + 1}`, 'sphere', [bx, 0.058, 0], [0.070, 0.070, 0.070], beadCol, { gloss: 0.65, emissive: '#1a4c5c', emissiveIntensity: 0.35 });
        }
    }
    return root;
}

/** Stiff brass hoop holding an open burlap sack on Bea's 40 cm scale pan insert (morning scene). */
export function buildStiffHoopSack(parent, name, { pos = [0, 0, 0], yaw = 0 } = {}) {
    const root = new pc.Entity(name);
    root.setPosition(pos[0], pos[1], pos[2]);
    root.setEulerAngles(0, yaw, 0);
    parent.addChild(root);
    // Outer hoop 23 x 18.5 cm, open sack 22 x 17.5 cm inside, height 18 cm
    const burlap = '#b39567', darkIn = '#4f3e27', brass = '#c99b49';
    addPrim(root, 'sack.body', 'box', [0, 0.09, 0], [0.22, 0.18, 0.175], burlap);
    addPrim(root, 'sack.opening', 'box', [0, 0.175, 0], [0.195, 0.015, 0.15], darkIn);
    // Four rim segments for the 23 x 18.5 cm stiff brass hoop
    addPrim(root, 'hoop.n', 'box', [0, 0.185, -0.09], [0.23, 0.014, 0.010], brass, { metalness: 0.6 });
    addPrim(root, 'hoop.s', 'box', [0, 0.185, 0.09], [0.23, 0.014, 0.010], brass, { metalness: 0.6 });
    addPrim(root, 'hoop.w', 'box', [-0.112, 0.185, 0], [0.010, 0.014, 0.185], brass, { metalness: 0.6 });
    addPrim(root, 'hoop.e', 'box', [0.112, 0.185, 0], [0.010, 0.014, 0.185], brass, { metalness: 0.6 });
    for (const sx of [-0.11, 0.11]) for (const sz of [-0.088, 0.088]) {
        addPrim(root, 'hoop.leg', 'cylinder', [sx, 0.09, sz], [0.012, 0.185, 0.012], brass, { metalness: 0.55 });
    }
    return root;
}
