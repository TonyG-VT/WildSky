// Recover narrow, rigid supports as connected components of the displayed mesh.
// Weld coincident seam duplicates only for grouping. Keep original face indices.
export function supports({positions:p,indices:ix}) {
    const n=p.length/3, parent=Int32Array.from({length:n},(_,i)=>i), seam=new Map();
    function root(i) {
        while (i!==parent[i]) { parent[i]=parent[parent[i]]; i=parent[i]; }
        return i;
    }
    for (let i=0;i<n;i++) {
        const k=3*i;
        const hash=Math.round(p[k]*10000)+','+Math.round(p[k+1]*10000)+','+Math.round(p[k+2]*10000);
        const same=seam.get(hash);
        if (same===undefined) seam.set(hash,i);
        else parent[i]=same;
    }
    for (let i=0;i<ix.length;i+=3) {
        const a=root(ix[i]);
        parent[root(ix[i+1])]=a;
        parent[root(ix[i+2])]=a;
    }
    const boxes=new Map();
    for (let i=0;i<n;i++) {
        const r=root(i);
        let b=boxes.get(r);
        if (!b) { b=[Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity]; boxes.set(r,b); }
        for (let a=0;a<3;a++) {
            const f=p[i*3+a];
            if (f<b[a]) b[a]=f;
            if (f>b[a+3]) b[a+3]=f;
        }
    }
    const found=new Map();
    for (const [r,b] of boxes) {
        const w=b[3]-b[0],d=b[5]-b[2],h=b[4]-b[1];
        if (h>=.6 && h>3*Math.max(w,d) && Math.max(w,d)<=.30 && Math.min(w,d)>.01)
            found.set(r,{box:b,indices:[]});
    }
    for (let i=0;i<ix.length;i+=3) {
        const part=found.get(root(ix[i]));
        if (part) part.indices.push(ix[i],ix[i+1],ix[i+2]);
    }
    return [...found.values()].filter(p=>p.indices.length);
}

// Test cross sections of the matching authored solid. A nearby counter,
// roof or crossbeam does not establish that the shaft continues between them.
export function patchPosts(proxy,drawing) {
    const p=proxy.positions, ix=proxy.indices, keep=[];
    for (const {box:b,indices} of supports(drawing)) {
        let gaps=0;
        for (const f of [.18,.35,.50,.65,.82]) {
            const y=b[1]+f*(b[4]-b[1]);
            let sides=0;
            const x0=(b[0]+b[3])/2,z0=(b[2]+b[5])/2;
            const w=(b[3]-b[0])/2+.025,dz=(b[5]-b[2])/2+.025;
            for (let i=0;i<ix.length&&sides!==15;i+=3) {
                const a=ix[i]*3,c=ix[i+1]*3,d=ix[i+2]*3;
                if (Math.min(p[a+1],p[c+1],p[d+1])>y || Math.max(p[a+1],p[c+1],p[d+1])<y) continue;
                if (Math.min(p[a],p[c],p[d])>x0+w || Math.max(p[a],p[c],p[d])<x0-w ||
                    Math.min(p[a+2],p[c+2],p[d+2])>z0+dz || Math.max(p[a+2],p[c+2],p[d+2])<z0-dz) continue;
                let X,Z;
                for (const [j,k] of [[a,c],[c,d],[d,a]]) {
                    if ((p[j+1]>y)===(p[k+1]>y)) continue;
                    const t=(y-p[j+1])/(p[k+1]-p[j+1]);
                    const x=p[j]+(p[k]-p[j])*t,z=p[j+2]+(p[k+2]-p[j+2])*t;
                    if (X===undefined) { X=x; Z=z; continue; }
                    if ((x>x0)!==(X>x0)) {
                        const gap=z+(Z-z)*(x0-x)/(X-x)-z0;
                        if (Math.abs(gap)<=dz) sides |= gap>=0 ? 1 : 2;
                    }
                    if ((z>z0)!==(Z>z0)) {
                        const gap=x+(X-x)*(z0-z)/(Z-z)-x0;
                        if (Math.abs(gap)<=w) sides |= gap>=0 ? 4 : 8;
                    }
                }
            }
            if (sides!==15) gaps++;
        }
        if (gaps>=3) keep.push(...indices);
    }
    if (!keep.length) return proxy;
    const positions=new Float32Array(p.length+drawing.positions.length);
    positions.set(p);
    positions.set(drawing.positions,p.length);
    const indices=new Uint32Array(ix.length+keep.length);
    indices.set(ix);
    indices.set(keep.map(k=>k+p.length/3),ix.length);
    return {positions,indices};
}

// The two-sided hanging strip and its cord sit above the eastern stall.
// Keep just its local overhead triangles in the dressing body. Nothing is
// extruded down to head height and no face spans two separate pennants.
export function overhead(proxy,sources) {
    const v=Array.from(proxy.positions),ii=Array.from(proxy.indices);
    for(const {positions:p,indices:t} of sources) {
        const first=ii.length;
        for(let i=0;i<t.length;i+=3) {
            const corners=[t[i]*3,t[i+1]*3,t[i+2]*3];
            if (!corners.every(k=>p[k+1]>2.82)) continue;
            if (!corners.some(k=>Math.abs(p[k]+52.65)<.85 && Math.abs(p[k+2]-2.15)<.85)) continue;
            for(const k of corners) {
                ii.push(v.length/3);
                v.push(p[k],p[k+1],p[k+2]);
            }
        }
        if (ii.length===first) throw new Error('Review market overhead dressing');
    }
    return {positions:Float32Array.from(v),indices:Uint32Array.from(ii)};
}
