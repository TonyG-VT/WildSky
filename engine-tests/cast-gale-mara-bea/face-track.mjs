// A stand-in face driver for the cast test films (cast-gale-mara-bea), until Rafi's face runtime lands
// (src/actors/face in lane rafi-face; it reads the same face set). From a line's Rhubarb cues and the person's face set
// (faces.json: mouth shapes A-H and X, expressions, the blink control) it makes one face frame per film frame:
// morph weights by name, the Jaw's turn in degrees and the eyes' look. The mouth leads the sound by 0.05 s, shapes
// ease into each other over 0.07 s, closures (A: M, B, P) shut fully; blinks come seeded every 2.5 to 5 s (0.05 s to
// close, 0.08 s to open, the half-way keys keeping the lids on the ball); a gentle smile underneath gives way to the
// mouth while she talks; the brows lift a little as each phrase starts; the eyes hold on the camera with small moves.

function rng(seed) {
    let h = 2166136261 >>> 0;
    for (const ch of String(seed)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ease = (x) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

function curve(v, w) {               // a key's value: a number, or a curve [[x, y], ...] of the control's amount
    if (typeof v === 'number') return v * w;
    for (let i = 1; i < v.length; i++) {
        if (w <= v[i][0]) { const [x0, y0] = v[i - 1], [x1, y1] = v[i]; return y0 + (y1 - y0) * (w - x0) / Math.max(1e-6, x1 - x0); }
    }
    return v[v.length - 1][1];
}

function add(out, dial, w) {
    if (!dial || w <= 0) return 0;
    for (const [k, v] of Object.entries(dial.key || {})) out.morphs[k] = (out.morphs[k] || 0) + curve(v, w);
    let jaw = 0;
    const t = dial.turn && dial.turn.Jaw;
    if (t) jaw = t[1] * w;
    return jaw;
}

const MOUTH_KEYS = /^(smile|frown|lips|pucker|compress|upperLip|lowerLip|chin)/;

export function faceTrack({ cues, faces, frames, fps = 30, start = 0, seed = 'cast', smile = 0.32 }) {
    const R = rng(seed);
    const mc = (cues.mouthCues || cues).map((c) => ({ s: c.start + start, e: c.end + start, v: c.value }));
    const lineEnd = mc.length ? mc[mc.length - 1].e : start;
    const shape = (letter) => faces.mouth_shapes['shape_' + letter] || faces.mouth_shapes.shape_X;
    // blinks
    const blinks = [];
    for (let t = 0.7 + R() * 0.6; t < frames / fps; t += 2.5 + R() * 2.5) blinks.push(t);
    // eye moves
    const looks = [];
    for (let t = 0; t < frames / fps; t += 1.1 + R() * 1.6) looks.push({ t, h: (R() - 0.5) * 3.0, v: (R() - 0.5) * 2.0 });
    // phrase starts: a cue after a rest of more than 0.2 s
    const phrase = mc.filter((c, i) => c.v !== 'X' && (i === 0 || (mc[i - 1].v === 'X' && mc[i - 1].e - mc[i - 1].s > 0.2))).map((c) => c.s);
    const out = [];
    for (let f = 0; f < frames; f++) {
        const t = f / fps;
        const fr = { morphs: {}, jaw: 0, look: { h: 0, v: 0 } };
        // the mouth: current and previous cue, eased over 0.07 s, leading the sound by 0.05 s
        const tm = t + 0.05;
        let i = mc.findIndex((c) => tm >= c.s && tm < c.e);
        const speaking = i >= 0 && tm < lineEnd;
        let jaw = 0;
        if (speaking) {
            const cur = mc[i], prev = i > 0 ? mc[i - 1] : { v: 'X' };
            const w = cur.v === 'A' ? ease((tm - cur.s) / 0.035) : ease((tm - cur.s) / 0.07);
            const tmp = { morphs: {} };
            jaw += add(tmp, shape(prev.v), 1 - w);
            jaw += add(tmp, shape(cur.v), w);
            for (const [k, v] of Object.entries(tmp.morphs)) fr.morphs[k] = v;
        }
        // the smile underneath: gives way to the mouth while she talks
        const ex = faces.expressions.expr_smile;
        if (ex) {
            for (const [k, v] of Object.entries(ex.key || {})) {
                const give = speaking && MOUTH_KEYS.test(k) ? 0.45 : 1.0;
                fr.morphs[k] = (fr.morphs[k] || 0) + curve(v, smile * give);
            }
        }
        // the brows lift a little as each phrase starts
        for (const p of phrase) {
            const a = t - p + 0.08;
            if (a > 0 && a < 0.7) { const w = Math.sin(Math.PI * a / 0.7) * 0.35; fr.morphs['browUp.L'] = (fr.morphs['browUp.L'] || 0) + w; fr.morphs['browUp.R'] = (fr.morphs['browUp.R'] || 0) + w; }
        }
        // blinks
        let b = 0;
        for (const bt of blinks) {
            const a = t - bt;
            if (a >= 0 && a < 0.05) b = Math.max(b, ease(a / 0.05));
            else if (a >= 0.05 && a < 0.08) b = 1;
            else if (a >= 0.08 && a < 0.16) b = Math.max(b, 1 - ease((a - 0.08) / 0.08));
        }
        if (b > 0) add(fr, faces.controls.blink, b);
        // the eyes: hold, then small quick moves
        let L = looks[0];
        for (const l of looks) if (l.t <= t) L = l;
        fr.look = { h: L.h, v: L.v };
        fr.jaw = jaw;
        for (const k of Object.keys(fr.morphs)) fr.morphs[k] = Math.max(-0.5, Math.min(1.6, fr.morphs[k]));
        out.push(fr);
    }
    return out;
}
