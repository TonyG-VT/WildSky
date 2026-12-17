// The trough and channel stay put. Between them the water follows each
// measured paddle, including the small differences in spacing.
import { Entity, Mesh, MeshInstance, PRIMITIVE_TRIANGLES, Quat, ShaderChunks, StandardMaterial, type GraphicsDevice } from 'playcanvas';

export interface WheelData {
    node: string;                       // the wheel's node in the mill's model
    pivot: [number, number, number];    // the axle, in the world
    axis: [number, number, number];     // the axle's direction: a positive turn about it takes the wheel's top toward the water side
    boards: number[];                   // each cross board's lip, degrees from the top at rest
    ring: string;                       // the bucket water's node in the water file
    deg_per_s: number;                  // how fast the wheel turns under this much water (see "how" in the side file)
    radius: number;                     // the bucket water's metres from the axle
    lip: number;                        // the curtains' metres from the axle on the way down to nine o'clock when board is left out (it stands outside the boards' lips)
    board?: number;                     // (stage 02b's note 1) just inside the lowest board's lip, metres from the axle: with it the curtains hang from the boards' own lips on the way down to nine o'clock
    tuck: number;                       // and from nine o'clock on (inside the rim)
    half: number;                       // half the gap between the wheel's two rims
    foot: number;                       // the tail water's height
    // edge: degrees from a board's middle to its downstream edge (where its spill leaves it); land: metres a spill goes on under the bay's water
    curtains: { from: [number, number]; tuck: [number, number]; free: number; to: [number, number]; g: number; long: number; fade: number; narrow: [number, number]; widen: number; rows: number; cols: number; edge?: number; land?: number };
    sheets: { dx: number[]; from: number; to: number; feather: number; taper: number; rows: number; cols: number };
    flow: [number, number]; rim: number; drop: number; look?: Record<string, unknown>; layer?: number;
    pour: Record<string, number | number[]>;
}

// Stationary impact lines in degrees from the top. Use one measured
// board pitch and stop at the point where water leaves for the channel.
export const spillAngles = (d: WheelData): number[] => {
    const pitch = 360 / d.boards.length;
    const count = Math.round(d.curtains.free / pitch) + 1;
    return Array.from({length: count}, (_, i) => (i + 1) * pitch - 0.8);
};

const sstep = (a: number, b: number, x: number): number => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;

/** Makes the wheel's water and returns what to call each frame, after the wheel's node has been turned.
 *  dress: gives the new mesh its fall material (the game's Water.add, then applyPour with data.pour) and its draw order. */
export function bindWheelWater(device: GraphicsDevice, root: Entity, wheel: Entity, ring: Entity | null, data: WheelData, dress: (mi: MeshInstance) => void, low = false): () => number {
    const [cx, cy, cz] = data.pivot, [ax, ay, az] = data.axis;
    const C = data.curtains, hits = spillAngles(data);
    // the wheel's angle: its turn now against its turn when this was called (its rest), about the axle
    const restInv = wheel.getRotation().clone().invert(), rel = new Quat();
    const angle = (): number => {
        rel.mul2(wheel.getRotation(), restInv);
        return ((2 * Math.atan2(rel.x * ax + rel.y * ay + rel.z * az, rel.w) / RAD) % 360 + 360) % 360;
    };
    // The former wet ring joined the streams even between boards.
    if (ring) ring.enabled = false;
    // Both mounted v32 displays carry their own rotating fill and
    // curls. They would cover the wet wood between adjacent spills.
    // Only suppress these water renders while the replacement is bound.
    for (const name of ['windmill_millwater_bucket_contents', 'windmill_millwater_bucket_curls']) {
        const overlay = wheel.findByName(name) as Entity | null;
        if (overlay?.render) overlay.render.enabled = false;
    }
    // Replace the mounted mill's fixed churn patch with the rolling foam below.
    // Blend out the old painted hairlines at the trough where the curved
    // water mesh takes over. The separate lower outlet still fades at its foot.
    const churn = wheel.parent?.findByName('windmill_millwater_churn') as Entity | null;
    if (churn?.render) churn.render.enabled = false;
    const course = wheel.parent?.findByName('windmill_millwater_course') as Entity | null;
    const lang = device.isWebGPU ? 'wgsl' : 'glsl';
    const opacity = ShaderChunks.get(device, lang).get('opacityPS');
    if (opacity && course?.render) for (const mi of course.render.meshInstances) {
        const m = (mi.material as StandardMaterial).clone();
        const fade = '    dAlpha *= smoothstep(' + (data.foot+0.04).toFixed(3) + ', ' + (data.foot+0.61).toFixed(3) + ', vPositionW.y) * (1.0 - smoothstep(18.18, 18.60, vPositionW.y));';
        m.getShaderChunks(lang).set('opacityPS', opacity.replace(/}\s*$/, fade + '\n}\n'));
        m.shaderChunksVersion = '2.24';
        m.update();
        mi.material = m;
    }
    // The old side veils were entirely transparent. Only the two
    // short wet ends of the old rim still feed the moving pours.
    const sc = C.cols, cc = 2 * sc - 1, cr = C.rows + 1;
    const lipRows = 6, lipStart = 3*cc*cr;
    const streamBase = lipStart + cc*lipRows;
    // One continuous transparent grid per moving pour, plus its lip.
    // The material cuts the gaps and moves the foam in flight time.
    const slots = 10, falls = 13, edges = 14;
    const joinBase = streamBase + slots*falls*edges;
    const frontCols = edges;
    // Froth standing on each lip, and the broken foam where the last fall lands.
    const crestRows = 3, surfRows = 6, footRows = 4;
    const crestBase = joinBase + slots*3*frontCols;
    const surfBase = crestBase + slots*crestRows*edges;
    const footBase = surfBase + surfRows*edges;
    const n = footBase + footRows*edges;
    const nextSpill = new Int16Array(slots);
    const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), uv0 = new Float32Array(n * 2), uv1 = new Float32Array(n * 2), col = new Uint8Array(n * 4);
    const idx: number[] = [];
    const grid = (base: number, rows: number, cols: number): void => {
        for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = base + r * cols + c, b = a + 1, e = a + cols, f = e + 1; idx.push(a, e, b, b, e, f); }
    };
    const put = (i: number, x: number, y: number, z: number, u: number, v: number, drop: number, across: number, side: number, top: number, strand: number, way: number): void => {
        pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; uv0[i * 2] = u; uv0[i * 2 + 1] = v; uv1[i * 2] = drop; uv1[i * 2 + 1] = across;
        col[i * 4] = Math.round(255 * Math.min(Math.max(side, 0), 1)); col[i * 4 + 1] = Math.round(255 * Math.min(Math.max(top, 0), 1)); col[i * 4 + 2] = Math.round(255 * strand); col[i * 4 + 3] = Math.round(255 * Math.min(Math.max(way, 0), 1));
    };
    for (let i = 0; i < n; i++) nrm[i * 3 + 2] = 1;
    // Top feed, draining end, outlet, and the last turn into the race.
    for (let b=0; b<3; ++b) grid(b*cc*cr, cr, cc);
    grid(lipStart, lipRows, cc);
    const radius = data.board ?? data.lip;
    const end = hits[hits.length-1]! + 2.8;
    const boards = data.boards;
    // The oak lip is 824 mm across. The old 530 mm figure refers to
    // the smaller gap between the cheeks, still used for the chute.
    const halfLip = 0.409;
    for (let s=0; s<slots; s++) {
        grid(streamBase+s*falls*edges,falls,edges);
        grid(joinBase+s*3*frontCols,3,frontCols);
    }
    grid(footBase,footRows,edges);
    grid(surfBase,surfRows,edges);
    for (let s=0; s<slots; s++) grid(crestBase+s*crestRows*edges,crestRows,edges);
    const updateSteps = (rotation: number): void => {
        // Sweep the sorted spokes once. An unwrapped material coordinate
        // avoids interpolation in reverse across the zero-degree boundary.
        let k = -1;
        const count = boards.length;
        const angleAt = (i: number): number => boards[(i % count + count) % count]! + 360*Math.floor(i/count) + rotation;
        while (angleAt(k) > 0) --k;
        let prev = angleAt(k), next = angleAt(k+1);
        const rowAt = (base: number, degrees: number): void => {
            while (degrees > next) { ++k; prev = next; next = angleAt(k+1); }
            const f = (degrees - prev) / (next - prev);
            const lane = k + count + f;
            const seed = ((k % count + count) % count) * 2.399963;
            const theta = degrees * RAD, co = Math.cos(theta), sn = Math.sin(theta);
            const free = sstep(0, 10, degrees) * (1 - sstep(end-7, end, degrees));
            const bow = 4*f*(1-f)*(0.75 + 0.55*(1-f));
            // A wet shoulder over the lip, then a shallow free sheet
            // narrowing to the face of the next board. Vary across its width.
            const reach = -0.036 + 0.013*Math.cos(seed);
            for (let j=0; j<cc; ++j) {
                const u = 2*j/(cc-1)-1;
                const ripple = Math.sin(8*u+seed) + 0.48*Math.sin(13*u-seed);
                const rad = radius + 0.029 + free*bow*(reach + 0.013*ripple - u*(0.021+0.031*sn))
                    + 0.072*(1 - sstep(0, 7, degrees));
                const dx = data.half*u*(0.968 + free*bow*(0.018*Math.sin(seed) + 0.009*ripple));
                const edge = Math.min(1,(1-Math.abs(u))*(9.0+free*bow*2.2*ripple));
                put(base+j, cx+dx, cy+rad*co, cz+rad*sn, degrees*RAD*radius, 31.5+dx,
                    lane, 31.5+dx, edge, 1-free, 0.64, f);
            }
        };
        for (let strip=0; strip<2; ++strip) {
            const b = strip === 0 ? 0 : hits.length-1;
            const from = b ? hits[b-1]! + 2.8 : 0, to = hits[b]!;
            for (let i=0; i<cr; ++i) rowAt((strip*cr+i)*cc, from+(to-from)*i/(cr-1));
        }
        const lastHit = hits[hits.length-1]!;
        for (let i=0; i<lipRows; ++i) rowAt(lipStart+i*cc, lastHit+2.8*i/(lipRows-1));
        // Gravity is world -Y. Advect each lateral ripple downwards.
        // The water spills over the filled lip. Use the next blade
        // height for its frothy landing, including the measured pitch.
        let live=0;
        for (let b=0; b<count; b++) {
            const a=(boards[b]!+rotation)%360;
            if (a>=106) continue;
            const to=a+(boards[(b+1)%count]!-boards[b]!+360)%360;
            // As the last paddle drains, leave its wood clear. Suppress
            // both its weak film and the bridge leading into that film.
            const wet=sstep(1,9,a)*(1-sstep(94,101,a));
            const ca=Math.cos(a*RAD), sa=Math.sin(a*RAD), cb=Math.cos(to*RAD), sb=Math.sin(to*RAD);
            const base=streamBase+live*falls*edges;
            nextSpill[live] = to < 106 ? live+1 : -1;
            // Green marks the compressed first two spills. The material
            // opens the foam between strands as the first board fills.
            const entry=1-sstep(22,40,a);
            const phase=b*2.399963;
            // Top buckets carry a shallow pool. Spill over its far
            // edge as well as over the board. Leave the oak rim clear.
            const high=1-sstep(32,81,a);
            const reach=0.465*high + 0.115*sa;
            // Clear the outer oak at mid height. Across the top the
            // overflowing water retains some forward speed from the tread.
            const outer=Math.min((radius+0.123)*sa+reach*ca,(radius+0.131)*sb)
                +0.192*sstep(82,101,a);
            const push=Math.max(0,(sb-sa)*radius)*0.52;
            const crest=0.055*high;
            // Spread the first spill across the whole tread. Let the
            // outflow draw back to its original width as each board drains.
            const load=1-sstep(89,100,a);
            const width = 1.70 - 0.22*high + load*(0.31 + 0.247*sstep(54,83,a) + 0.18*high - 0.339*entry + 0.055*Math.sin(phase));
            const bankHeight=low ? 0.071*(1-sstep(20,40,a)) : 0;
            // Seat the froth on the rotating oak edge. The free sheet
            // fans out past the paddle, so it cannot set the crest width.
            const rimY = cy + (radius + 0.025)*ca;
            const rimZ = cz + (radius + 0.025)*sa + 0.008;
            for (let j=0; j<edges; ++j) {
                const s=j/(edges-1), u=2*s-1;
                const irregular=0.021*Math.sin(phase+u*6.2)+0.011*Math.cos(phase*2-u*11);
                const start=radius*ca+crest-0.058*sa-0.037*ca*(1-s)+irregular-0.023*Math.sin(phase+5.2*u)*sa;
                const endY=radius*cb+0.079*sb+0.042*Math.sin(phase+u*4.4);
                const fall=Math.max(0.012,start-endY);
                const flight=2*fall/(0.85+Math.sqrt(0.85*0.85+2*C.g*fall));
                const position=0.5+width*(s-0.5);
                const along=-halfLip+(halfLip+0.497)*position;
                const lane=31.5+s;
                for (let r=0;r<falls;r++) {
                    const t=r/(falls-1), dt=flight*t;
                    const y=start-dt*(0.85+0.5*C.g*dt)+bankHeight*(0.5-s);
                    const spread=outer+push*(t-0.38)-0.025*position;
                    put(base+r*edges+j,cx+along,cy+y,cz+spread,t,lane,b+dt,
                        lane,wet,entry,0.706,t);
                }
                // The bead has its own 780 mm footprint, but the paint keeps
                // the sheet's lateral scale. Invert 'along' at the oak edge.
                const foamX = 0.39*u;
                const foamLane = 32 + (foamX - 0.5*(0.497-halfLip))/((halfLip+0.497)*width);
                for (let r=0; r<crestRows; ++r) {
                    const up = r/(crestRows-1), height = 0.52*up-0.135;
                    put(crestBase+(live*crestRows+r)*edges+j, cx+foamX,
                        rimY+height, rimZ-0.12*height, 0,lane,
                        b+0.5*sa*sa,foamLane,wet,entry,0.78,up);
                }
            }
            ++live;
        }
        // Each full spill ends at its own impact. Carry that same
        // cross-section over the outside of the wood to the next outlet.
        // The live boards can straddle the array wrap at zero degrees.
        for (let s=0; s<live; ++s) {
            const next=nextSpill[s]! % live;
            const tail=streamBase+((s+1)*falls-1)*edges;
            const head=next<0 ? tail : streamBase+next*falls*edges;
            // Wet wood stays under the last shallow layer. Keep the
            // transition continuous when a new, partly filled board enters.
            for (let j=0; j<frontCols; ++j) {
                const a=tail+j, b=head+j, k=joinBase+s*3*frontCols+j;
                const x=pos[3*a]!, y=pos[3*a+1]!, z=pos[3*a+2]!;
                const X=pos[3*b]!, Y=pos[3*b+1]!, Z=pos[3*b+2]!;
                const lane=uv1[2*a+1]!, key=uv1[2*b]!;
                // Keep the arrival time in the fractional part, just as the
                // fall does. The integer is still the receiving blade.
                const landingKey=key+uv1[2*a]!-Math.floor(uv1[2*a]!);
                const width=Math.min(col[4*a]!,col[4*b]!)/255;
                const entry=col[4*a+1]!/255, exit=col[4*b+1]!/255;
                const roundLip=1-sstep(0.10,0.39,Z-z);
                const lift=0.012+0.006*Math.cos(0.8*j+key);
                // Round only the part supported by oak. Beyond it the water
                // keeps falling instead of levelling off on a raised ledge.
                const midX = (x+X)*0.5;
                // As the lower boards tip away, drain the far corner first.
                // Thin just the middle row, leaving both stream contacts intact.
                const drain = (1-sstep(0.72,1.54,Y-cy))*sstep(0.06,0.32,cx-midX);
                const onOak = (1-sstep(0.29,0.41,Math.abs(midX-cx)))*(1-drain);
                const midY = (y+Y)*0.5 + onOak*(0.15*(y-Y)+lift);
                put(k,x,y,z,0,lane,landingKey,lane,width,entry,0.86,0);
                put(k+frontCols,midX,midY,0.48*z+0.52*Z+0.026*roundLip*onOak,
                    0.5,lane,landingKey,lane,width*(1-0.60*drain),(entry+exit)*0.5,0.86,0.5);
                put(k+2*frontCols,X,Y,Z,1,lane,landingKey,lane,width,exit,0.86,1);
            }
        }
        // Unused strips are degenerate. Their triangles cannot span
        // the wrap between the bottom and the top paddle on rewind.
        pos.fill(0,3*(streamBase+live*falls*edges),3*joinBase);
        pos.fill(0,3*(joinBase+live*3*frontCols),3*crestBase);
        uv1.fill(0,2*(streamBase+live*falls*edges),2*joinBase);
        uv1.fill(0,2*(joinBase+live*3*frontCols),2*crestBase);
        col.fill(0,4*(streamBase+live*falls*edges),4*joinBase);
        col.fill(0,4*(joinBase+live*3*frontCols),4*crestBase);
        // (a pour whose next paddle is already dry thins out as it falls, into the last fall)
        for (let slot = 0; slot < live; slot++) {
            const next = nextSpill[slot]! % live, under = next < 0 ? 0 : col[4*(streamBase+next*falls*edges)]!/255;
            if (under < 0.99) for (let r = 0; r < falls; r++) for (let j = 0; j < edges; j++)
                col[4*(streamBase+(slot*falls+r)*edges+j)]! *= 1-(1-under)*sstep(0.38, 1, r/(falls-1));
            if (next < 0) for (let j = 0; j < 3*frontCols; j++) col[4*(joinBase+slot*3*frontCols+j)] = 0;
        }
        pos.fill(0, 3*(crestBase+live*crestRows*edges), 3*surfBase); uv1.fill(0, 2*(crestBase+live*crestRows*edges), 2*surfBase); col.fill(0, 4*(crestBase+live*crestRows*edges), 4*surfBase);
    };
    updateSteps(0);
    // The last fall leaves as one wide sheet and turns, as it drops, from the axle's line to the race's.
    const from = 89.5*Math.PI/180, y0 = cy+(radius+0.04)*Math.cos(from), z0 = cz+(radius+0.04)*Math.sin(from);
    const drop = y0-data.foot, flight = 2*drop/(0.88+Math.sqrt(0.88*0.88+2*C.g*drop));
    for (let i = 0; i < cr; i++) {
        const t = i/(cr-1), dt = flight*t, dr = dt*(0.88+0.5*C.g*dt);
        for (let j = 0; j < cc; j++) {
            const s = j/(cc-1), u = 2*s-1;
            // Clear the draining boards before turning towards the channel.
            // Keep the projected span through the turn, including the soft margins.
            const arc = dr/drop, spread = 0.25+0.21*arc;
            const x = cx+0.19+0.01*arc+u*(0.58-0.22*arc);
            const z = z0+0.27+(cz+3.05-z0-0.27)*arc-spread*u+0.055*(1-u*u);
            put((2*cr+i)*cc+j, x, y0-dr, z, dr, 31.5+s, dr, 31.5+s, 1, 1, 0.92, t);
        }
    }
    // broken foam rolling away down the race from where the last fall lands
    for (let i = 0; i < surfRows; i++) for (let j = 0; j < edges; j++) {
        const r = i/(surfRows-1), s = j/(edges-1), along = -0.70+2.96*s, over = -0.95+1.34*r;
        put(surfBase+i*edges+j, cx+0.20+0.59*along+0.81*over, data.foot+0.03+0.20*Math.exp(-2.2*(along-0.1)**2-5*(over+0.26)**2), cz+3.05-0.807*along+0.59*over,
            r, 31.5+s, r, 31.5+s, 1, 1, 0.98, r);
    }
    // froth thrown up along the line where the last fall lands
    for (let i = 0; i < footRows; i++) for (let j = 0; j < edges; j++) {
        const up = i/(footRows-1), s = j/(edges-1), along = -0.94+2.51*s, over = -0.20-0.15*up;
        put(footBase+i*edges+j, cx+0.20+0.59*along+0.81*over, data.foot+0.035+0.54*up, cz+3.05-0.807*along+0.59*over,
            up, 31.5+s, up, 31.5+s, 1, 0, 0.98, up);
    }
    const mesh = new Mesh(device);
    mesh.clear(true, false);
    mesh.setPositions(pos); mesh.setNormals(nrm); mesh.setUvs(0, uv0); mesh.setUvs(1, uv1); mesh.setColors32(col); mesh.setIndices(new Uint32Array(idx)); mesh.update(PRIMITIVE_TRIANGLES);
    const mi = new MeshInstance(mesh, new StandardMaterial()); mi.castShadow = false; mi.cull = false;
    const e = new Entity('water.mill.wheel-curtains'); e.addComponent('render', { meshInstances: [mi], castShadows: false, receiveShadows: false });
    root.addChild(e); e.setPosition(0, 0, 0); e.setRotation(Quat.IDENTITY);
    dress(mi);
    let last = 0;
    return () => {
        const turn = angle();
        if (turn !== last) {
            updateSteps(turn);
            mesh.setPositions(pos);
            mesh.setUvs(1, uv1);
            mesh.setColors32(col);
            mesh.update(PRIMITIVE_TRIANGLES, false);
            last = turn;
        }
        return turn;
    };
}

// The mill model's wheel carries a baked occlusion picture (the shade of the pose it was baked in: dark where the wheel dips into its pit, under its trough).
// On a turning wheel that shade travels round the rim as a near-black smear (stage 02's note 2: measured at the wheel's face, 76.9% of the upper right rim
// under 10% brightness; without the picture the same place reads as the rest of the rim). So a wheel that turns is drawn without it. Call once, after the
// mill is loaded. (Better still, for the mill's maker: bake the wheel's occlusion with the wheel alone, so it is the same all the way round.)
export function evenWheelShade(wheel: Entity): void {
    for (const r of wheel.findComponents('render') as unknown as { meshInstances: MeshInstance[] }[]) for (const mi of r.meshInstances) {
        const m = (mi.material as StandardMaterial).clone();
        m.aoMap = null; m.update(); mi.material = m;
    }
}
