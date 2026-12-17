// The foam on the mill wheel, painted stroke by stroke once at load (no file): one repeating picture that the wheel's water reads.
// Nothing here knows the engine, so Node can paint it too. Each channel keeps the square root of a quarter of the foam's
// thickness, so thin wisps stay smooth. The shader turns thickness into cover: thin places fall apart into single hairs,
// thick ones turn white, and no edge is ever cut.
//   red: strands, each a bundle of overlapping hairs      green: loose hairs
//   blue: froth thrown up off a ledge, 16 moments of a 0.64 second loop, 64 rows each      alpha: the soft sheet between
// One picture is two pours wide (253 texels a metre) and 5.12 seconds long (200 rows a second); froth has 178 rows a metre.
export const FOAM_WIDE = 512, FOAM_TALL = 1024;

export function paintFoam(): Uint8Array {
    const W = FOAM_WIDE, H = FOAM_TALL, TURN = 2 * Math.PI, REACH = 2.1;
    let seed = 20261216;
    const rnd = (): number => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const bell = (): number => 2 * (rnd() + rnd() + rnd() - 1.5);
    const layer = (): Float32Array => new Float32Array(W * H);
    const strands = layer(), hairs = layer(), froth = layer(), sheet = layer();
    // one soft stroke down the picture: thin at both ends, its middle where line() says
    const hair = (to: Float32Array, line: (row: number, part: number) => number, from: number, rows: number, wide: number, strong: number, skip = 1): void => {
        const r = REACH * wide, n = Math.round(rows), start = skip * Math.floor(from / skip);
        for (let i = 0; i <= n; i += skip) {
            const row = (start + i) % H, x = line(row, i / n), a = strong * Math.max(0, Math.sin(Math.PI * i / n)) ** 0.8;
            for (let c = skip * Math.ceil((x - r) / skip); c <= x + r; c += skip) {
                const d = (c - x) / r, q = 1 - d * d, at = row * W + (((c % W) + W) % W);
                to[at] = to[at]! + a * q * q * q;
            }
        }
    };
    // a slow wander that meets itself at the picture's end
    const wave = (waves: number[], size: number): Float32Array => {
        const parts = waves.map((k) => [k, size * rnd(), TURN * rnd()] as const);
        return Float32Array.from({ length: H }, (_, row) => parts.reduce((s, [k, a, p]) => s + a * Math.sin(TURN * k * row / H + p), 0));
    };
    for (let b = 0; b < 10; b++) {
        const home = (b + 0.5 + 0.30 * bell()) * W / 10, weight = 0.50 + 0.65 * rnd(), sway = wave([1, 2, 3, 5], 5), swell = wave([2, 3, 5, 7], 0.34);
        for (let h = Math.round(26 + 40 * weight); h > 0; h--) {
            const off = (3.2 + 6.5 * weight) * bell(), from = H * rnd(), rows = 45 + 95 * rnd(), mid = Math.floor(from + rows / 2) % H;
            hair(strands, (row) => home + sway[row]! + off, from, rows, 3.0 + 5.6 * rnd() ** 1.4, (0.16 + 0.26 * rnd()) * Math.min(1.6, Math.max(0.08, 1 + swell[mid]!)));
        }
        // short flecks fray its edges and break its run, so it reads as froth and not as glass
        for (let h = Math.round(50 + 60 * weight); h > 0; h--) {
            const off = (6 + 10 * weight) * bell(), lean = 5 * bell(), from = H * rnd();
            hair(strands, (row, part) => home + sway[row]! + off + lean * (part - 0.5), from, 16 + 30 * rnd(), 2.4 + 3.4 * rnd(), 0.14 + 0.34 * rnd());
        }
    }
    for (let h = 0; h < 380; h++) {
        const x = W * rnd(), lean = 5 * bell();
        hair(hairs, (_row, part) => x + lean * part, H * rnd(), 50 + 100 * rnd(), 1.8 + 2.4 * rnd(), 0.12 + 0.30 * rnd());
    }
    for (let h = 0; h < 130; h++) {
        const x = W * rnd(), lean = 14 * bell();
        hair(sheet, (_row, part) => x + lean * part, H * rnd(), 140 + 280 * rnd(), 8 + 18 * rnd(), 0.16 + 0.26 * rnd(), 2);
    }
    // the sheet is broad and soft, so only every second row and column is painted: fill in the rest from their neighbours
    for (let row = 0; row < H; row += 2) for (let c = 1; c < W; c += 2) sheet[row * W + c] = 0.5 * (sheet[row * W + c - 1]! + sheet[row * W + (c + 1) % W]!);
    for (let row = 1; row < H; row += 2) for (let c = 0; c < W; c++) sheet[row * W + c] = 0.5 * (sheet[(row - 1) * W + c]! + sheet[((row + 1) % H) * W + c]!);
    // one soft dab in a moment of the froth's loop: a round spot drawn out along (dx, dy), in metres
    const dab = (moment: number, x: number, y: number, dx: number, dy: number, wide: number, strong: number): void => {
        const r = REACH * wide, rr = 1 / (r * r), long = 1 / Math.max(dx * dx + dy * dy, 1e-9);
        const x0 = Math.ceil((x - Math.abs(dx) - r) * 253), x1 = Math.floor((x + Math.abs(dx) + r) * 253);
        const y0 = Math.max(0, Math.ceil(7.5 + (y - Math.abs(dy) - r) * 178)), y1 = Math.min(63, Math.floor(7.5 + (y + Math.abs(dy) + r) * 178));
        for (let row = y0; row <= y1; row++) for (let c = x0; c <= x1; c++) {
            const mx = c / 253 - x, my = (row - 7.5) / 178 - y, t = Math.min(1, Math.max(-1, (mx * dx + my * dy) * long));
            const ex = mx - t * dx, ey = my - t * dy, q = 1 - (ex * ex + ey * ey) * rr;
            if (q <= 0) continue;
            const at = (moment * 64 + row) * W + (((c % W) + W) % W);
            froth[at] = froth[at]! + strong * (1 - 0.55 * t * t) * q * q * q;
        }
    };
    const LOOP = 0.64, SPAN = W / 253;
    const hubs = Array.from({ length: 15 }, (_, h) => [(h + 0.5 + 0.35 * bell()) * SPAN / 15, 0.58 + 0.50 * rnd()] as const);
    const hub = (): readonly [number, number] => hubs[Math.floor(15 * rnd())]!;
    const drops = Array.from({ length: 420 }, () => {
        const [x, big] = hub();
        return { x: x + 0.045 * bell(), up: big * (0.55 + 1.45 * rnd() ** 1.6), out: 0.30 * bell(), born: LOOP * rnd(), wide: 0.0055 + 0.0075 * rnd(), strong: 0.25 + 0.45 * rnd() };
    });
    const puffs = Array.from({ length: 420 }, () => {
        const [x, big] = hub();
        return { x: x + 0.08 * bell(), y: 0.10 * rnd() ** 1.7, out: 0.06 * bell(), up: 0.02 + 0.09 * rnd(), born: LOOP * rnd(), life: 0.34 + 0.28 * rnd(), wide: 0.016 + 0.028 * rnd(), strong: big * (0.18 + 0.28 * rnd()) };
    });
    const wisps = Array.from({ length: 200 }, () => {
        const [x, big] = hub();
        return { x: x + 0.06 * bell(), lean: 0.42 * bell(), long: 0.06 + 0.14 * big * rnd(), born: LOOP * rnd(), life: 0.36 + 0.26 * rnd(), wide: 0.011 + 0.012 * rnd(), strong: 0.20 + 0.30 * rnd() };
    });
    for (let m = 0; m < 16; m++) {
        const now = LOOP * m / 16;
        for (const p of drops) {
            const age = (now - p.born + LOOP) % LOOP, life = p.up / 4.9;
            if (age < life) dab(m, p.x + p.out * age, p.up * age - 4.9 * age * age, 0.026 * p.out, 0.026 * (p.up - 9.8 * age), p.wide * (1 + 2 * age), p.strong * (1 - 0.55 * age / life));
        }
        for (const p of puffs) {
            const age = (now - p.born + LOOP) % LOOP;
            if (age < p.life) dab(m, p.x + p.out * age, p.y + p.up * age, 0.3 * p.wide, 0, p.wide * (0.7 + 0.6 * age / p.life), p.strong * Math.sin(Math.PI * age / p.life));
        }
        for (const p of wisps) {
            const age = (now - p.born + LOOP) % LOOP;
            if (age >= p.life) continue;
            const a = Math.sin(Math.PI * age / p.life) * p.strong, tall = p.long * (0.5 + 0.6 * age / p.life);
            dab(m, p.x + 0.15 * p.lean * tall, 0.3 * tall, 0.15 * p.lean * tall, 0.3 * tall, p.wide, a);
            dab(m, p.x + 0.65 * p.lean * tall, 0.78 * tall, 0.38 * p.lean * tall, 0.2 * tall, 0.8 * p.wide, 0.7 * a);
        }
    }
    const bytes = new Uint8Array(W * H * 4);
    [strands, hairs, froth, sheet].forEach((from, c) => {
        for (let i = 0; i < W * H; i++) bytes[i * 4 + c] = Math.round(255 * Math.min(1, Math.sqrt(from[i]! / 4)));
    });
    return bytes;
}
