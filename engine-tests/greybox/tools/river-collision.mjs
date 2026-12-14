// Cross-sections from the island's released riverbed. The water pack follows this
// bed from the spring and wheel pit to the fall. Open the bank only at its two crossings.
const KERB_WIDTH = 0.18, KERB_RISE = 0.35, GUARD_HEIGHT = 6;

function geometry() {
    const positions = [], indices = [];
    function face(vertices) {
        const start = positions.length / 3;
        for (const p of vertices) positions.push(...p);
        for (let i = 1; i < vertices.length - 1; i++) indices.push(start, start + i, start + i + 1);
    }
    return { face, packed: () => ({ positions: Float32Array.from(positions), indices: Uint32Array.from(indices) }) };
}

// Clip in the horizontal plane; keep the interpolated water level at each new vertex.
function clip(poly, distance) {
    const result = [];
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length];
        const da = distance(a), db = distance(b);
        if (da >= 0) result.push(a);
        if ((da < 0) !== (db < 0)) result.push(a.map((n,k) => n + (b[k]-n)*da/(da-db)));
    }
    return result;
}

// Both sides of the ford follow the individual stones. Cutting a straight slot
// as wide as the most offset stone lets an angled approach fall in beside the next.
function crossing(stations) {
    const a = stations[0].point, b = stations.at(-1).point;
    const dx = b[0]-a[0], dz = b[2]-a[2], len = Math.hypot(dx,dz);
    const along = p => ((p[0]-a[0])*dx + (p[2]-a[2])*dz)/len;
    const across = p => (-(p[0]-a[0])*dz + (p[2]-a[2])*dx)/len;
    const knots = stations.map(({point,half}) => ({s:along(point), left:across(point)-half, right:across(point)+half}));
    const bounds = s => {
        const next = knots.findIndex(k => k.s > s);
        if (next < 0) return knots.at(-1);
        if (next === 0) return knots[0];
        const lo = knots[next-1], hi = knots[next], t = (s-lo.s)/(hi.s-lo.s);
        return {left: lo.left + t*(hi.left-lo.left), right:lo.right + t*(hi.right-lo.right)};
    };
    function distance(p, side) {
        const band = bounds(along(p));
        return side < 0 ? band.left-across(p) : across(p)-band.right;
    }
    return {
        isEdge: p => Math.min(Math.abs(distance(p,-1)), Math.abs(distance(p,1))) < 1e-6,
        outside(poly) {
            let rest = poly;
            const bands = [];
            for (const {s} of knots) {
                const before = clip(rest, p => s-along(p));
                if (before.length >= 3) bands.push(before);
                rest = clip(rest, p => along(p)-s);
            }
            if (rest.length >= 3) bands.push(rest);
            return bands.flatMap(band => [-1,1].map(side => clip(band, p => distance(p,side))))
                .filter(p => p.length >= 3);
        }
    };
}

function extrude(mesh, poly, bottom, top) {
    const lower = poly.map(([x,y,z]) => [x,y+bottom,z]);
    const upper = poly.map(([x,y,z]) => [x,y+top,z]);
    for (let k = 0; k < poly.length; k++) {
        const j = (k+1) % poly.length;
        mesh.face([lower[k],lower[j],upper[j],upper[k]]);
    }
    mesh.face(upper);
    mesh.face(lower.reverse());
}

// Remove bank edges inside another reach. An end face between the hill and the meadow
// would form an invisible partition across their shared pool. Split at intersections
// first: often only one part of an edge is submerged in the adjacent reach.
function exposedEdges(polygons, visit) {
    const cross = (ax,az,bx,bz) => ax*bz - az*bx;
    function contains(poly, x, z) {
        let inside = false;
        for (let i=0,j=poly.length-1;i<poly.length;j=i++) {
            const a=poly[i], b=poly[j];
            if ((a[2]>z) !== (b[2]>z) && x < (b[0]-a[0])*(z-a[2])/(b[2]-a[2])+a[0]) inside=!inside;
        }
        return inside;
    }
    for (const { reach, poly, opening } of polygons) {
        const area = poly.reduce((sum,p,i) => {
            const q=poly[(i+1)%poly.length];
            return sum + cross(p[0],p[2],q[0],q[2]);
        },0);
        for (let i=0;i<poly.length;i++) {
            const a=poly[i], b=poly[(i+1)%poly.length];
            const dx=b[0]-a[0], dz=b[2]-a[2], len=Math.hypot(dx,dz);
            if (len<1e-6) continue;
            const nx=dz/len*Math.sign(area), nz=-dx/len*Math.sign(area);
            const at=t => a.map((v,k) => v+t*(b[k]-v));
            const cuts=[0,1];
            for (const other of polygons) for (let j=0;j<other.poly.length;j++) {
                const c=other.poly[j], d=other.poly[(j+1)%other.poly.length];
                const ex=d[0]-c[0], ez=d[2]-c[2], cx=c[0]-a[0], cz=c[2]-a[2];
                const det=cross(dx,dz,ex,ez);
                if (Math.abs(det)<1e-8) {
                    if (Math.abs(cross(cx,cz,dx,dz))<1e-7) {
                        for (const p of [c,d]) {
                            const t=((p[0]-a[0])*dx+(p[2]-a[2])*dz)/(len*len);
                            if (t>0 && t<1) cuts.push(t);
                        }
                    }
                    continue;
                }
                const t=cross(cx,cz,ex,ez)/det, u=cross(cx,cz,dx,dz)/det;
                if (t>0 && t<1 && u>=0 && u<=1) cuts.push(t);
            }
            cuts.sort((a,b)=>a-b);
            for (let j=1;j<cuts.length;j++) {
                if ((cuts[j]-cuts[j-1])*len<0.0001) continue;
                const mid=at((cuts[j]+cuts[j-1])/2);
                if (polygons.some(o=>contains(o.poly,mid[0]+nx*0.00001,mid[2]+nz*0.00001))) continue;
                const atOpening = opening?.isEdge(mid);
                visit(reach, at(cuts[j-1]), at(cuts[j]), nx, nz, atOpening);
            }
        }
    }
}

export function riverCollisions(banks, stones, clapper) {
    const steps = stones.filter(s => s.node.startsWith('crossing.step.'));
    if (steps.length !== 10 || !clapper) throw new Error('Both authored water crossings are required');
    // Place the guard a little outside each stone. A 28 cm radius capsule stays
    // supported on the worn top, including at the narrower or staggered stones.
    const ford = crossing(steps.map(s => ({point:s.centre, half:Math.max(0.36,s.radius+0.10)})));
    const bridge = crossing(clapper.ends.map(point => ({point,half:clapper.width/2+0.14})));
    const polygons=[], result=[];
    // Seat the jump guard inside the curb. The round 28 cm foot still stops on the
    // dry side, with enough headroom between the child and the hillside rock.
    const inset=0.14;
    for (const reach of ['hill','meadow','tail','leat']) {
        const rows=banks[reach], opening=reach==='meadow'?ford:reach==='tail'?bridge:null;
        const sections=rows.map(([x,z,y,half],i) => {
            const before=rows[Math.max(0,i-1)], after=rows[Math.min(rows.length-1,i+1)];
            const dx=after[0]-before[0], dz=after[1]-before[1], len=Math.hypot(dx,dz);
            return [-1,1].map(side => [x-dz/len*side*(half-inset),y,z+dx/len*side*(half-inset)]);
        });
        for (let i=1;i<sections.length;i++) {
            const [a,b]=sections[i-1], [d,c]=sections[i];
            const quad = [a,b,c,d];
            for (const poly of opening ? opening.outside(quad) : [quad]) polygons.push({reach,poly,opening});
        }
    }
    // The spring's irregular earth rim follows the released pool. Inset towards
    // the inside of the winding, including around its two spill notches.
    const pool=banks.spring;
    const area=pool.reduce((sum,[x,z],i) => {
        const [u,v]=pool[(i+1)%pool.length];
        return sum+x*v-z*u;
    },0);
    const spring=pool.map(([x,z,y],i)=>{
        const prev=pool[(i+pool.length-1)%pool.length], next=pool[(i+1)%pool.length];
        const dx=next[0]-prev[0], dz=next[1]-prev[1], len=Math.hypot(dx,dz);
        return [x-Math.sign(area)*dz/len*inset,y,z+Math.sign(area)*dx/len*inset];
    });
    polygons.push({reach:'spring',poly:spring});
    const banksByReach=new Map();
    exposedEdges(polygons,(reach,a,b,nx,nz,opening)=>{
        if (!banksByReach.has(reach)) banksByReach.set(reach,{wet:geometry(),kerb:geometry()});
        const {wet,kerb}=banksByReach.get(reach);
        const at=(p,up,out=0)=>[p[0]+nx*out,p[1]+up,p[2]+nz*out];
        // Closing a descending wet volume on top creates a walkable roof in empty air.
        // Only the outer, upright surface is needed to keep the child on the bank.
        wet.face([at(a,-2),at(b,-2),at(b,GUARD_HEIGHT),at(a,GUARD_HEIGHT)]);
        if (!opening) extrude(kerb,[a,b,at(b,0,KERB_WIDTH),at(a,0,KERB_WIDTH)],-.75,KERB_RISE);
    });
    for (const [reach,{wet,kerb}] of banksByReach) {
        for (const [suffix,geometry,tag] of [['keep-out',wet,'keep-out'],[reach==='spring'?'rim':'kerb',kerb,'wall']]) {
            result.push({name:'water.'+reach+'.'+suffix, ...geometry.packed(),extras:{tag,collision_shape:'mesh'}});
        }
    }
    return result;
}
