// Browser module. Inspect actual poses, including the three players that
// don't use AnimComponent. All positions in metres, time in game ms.
const xyz = p => [p.x,p.y,p.z];
const quat = q => [...xyz(q),q.w];
const local = n => [...xyz(n.getLocalPosition()),...quat(n.getLocalRotation())];
const distance = (a,b) => Math.hypot(...a.map((v,i) => v-b[i]));
const horizontal = (a,b) => 1000*Math.hypot(a[0]-b[0],a[2]-b[2]);
const gear = /^(?:Gearling$|(?:Gearling |roost\.|waiting\.|Story )(?:lift|rover|lamp|crawler|flyer|hopper|digger|tractor|grabber|paddleboat)$)/i;
const people = /^(?:Rafi|Mara|Bea|Orin|Captain Gale|Plum)$/i;

export function cast(root) {
    return root.find(n => n.enabled && (people.test(n.name) || gear.test(n.name) ||
        n.name === 'Skywright' || n.name === 'Skywright at a work spot' || n.name === 'tassel' && n.findByName('tail.20')));
}

// Same dominant joint assignment and weighted inverse bind poses as
// src/game/morning/sole-contact.ts and lab/scenes/tassel/boots.ts.
export function positions(mesh) {
    const p = [], count = mesh.getPositions(p), stride = p.length/count;
    const attr = mesh.vertexBuffer.format.elements.find(e => e.name === 'POSITION');
    const scale = attr?.normalize && [127,255,32767,65535][attr.dataType];
    for (let i=0; i<count; i++) for (let j=0; j<3; j++) {
        const v = p[i*stride+j];
        p[3*i+j] = scale ? Math.max(-1,v/scale) : v;
    }
    p.length = count*3;
    return p;
}

function soles(root) {
    const feet = ['L_Foot','R_Foot'].map(name => root.findByName(name));
    if (feet.some(f => !f)) return [];
    const boots = feet.map(() => []);
    for (const r of root.findComponents('render')) for (const {mesh,skinInstance:s} of r.meshInstances) {
        if (!s || !mesh) continue;
        const owner = s.bones.map(b => feet.findIndex(f => b===f || b.isDescendantOf(f)));
        const p = positions(mesh), indices = [], weights = [];
        const count = mesh.getVertexStream('BLENDINDICES',indices);
        mesh.getVertexStream('BLENDWEIGHT',weights);
        const stride = indices.length/count;
        for (let i=0; i<count; i++) {
            const start = stride*i, w = weights.slice(start,start+stride);
            const total = w.reduce((a,b)=>a+b,0);
            const boot = boots[owner[indices[start+w.indexOf(Math.max(...w))]]];
            if (!boot || !total) continue;
            const v = root.getPosition().clone().set(p[3*i],p[3*i+1],p[3*i+2]);
            const links = [];
            w.forEach((weight,k) => {
                if (!weight) return;
                const j = indices[start+k];
                links.push({bone:s.bones[j],point:s.skin.inverseBindPose[j].transformPoint(v),weight:weight/total});
            });
            boot.push(links);
        }
    }
    return boots.map((boot,i) => toSupport => {
        const p = root.getPosition().clone(), q = p.clone();
        let low = Infinity;
        for (const links of boot) {
            p.set(0,0,0);
            for (const {bone,point,weight} of links)
                p.addScaled(bone.getWorldTransform().transformPoint(point,q),weight);
            low = Math.min(low,toSupport ? toSupport.transformPoint(p,q).y : p.y);
        }
        const ankle = feet[i].getPosition();
        return {vertices:boot.length,ankle:xyz(toSupport ? toSupport.transformPoint(ankle,q) : ankle),
            low:boot.length ? low : null};
    });
}

export function motionReader(app,game) {
    const cache = new WeakMap();
    let serial = 0;
    function bind(n) {
        const kind = n.name.startsWith('Skywright') ? 'boy' : gear.test(n.name) ? 'gearling' :
            n.name === 'tassel' ? 'tassel' : 'person';
        const nodes = n.find(b => b !== n);
        const feet = kind === 'boy' ? soles(n) : [];
        const anim = n.findComponents('anim')[0];
        const standIn = kind === 'person' && !anim && !n.findByName('BoneRoot') ||
            n.name==='Skywright at a work spot' || !!n.findByName('Plain head') || /^(Gearling|waiting\..+)$/.test(n.name);
        const pose = nodes.filter(b => kind !== 'boy' || /Foot|Hip|Head|Arm|Hand|Spine|Leg/.test(b.name));
        const wheels = nodes.filter(b=>/^wheel($|[-.])/i.test(b.name));
        const rotors = nodes.filter(b=>/^rotor\.[LR]$/.test(b.name));
        const eyes = nodes.filter(b=>/^eye\..*\.(ball|lid)$/.test(b.name));
        const tail = n.findByName('tail.20'), body = n.findByName('body');
        const id = n.name+'#'+(++serial);
        return () => {
            const position = xyz(n.getPosition()), at = xyz(n.getLocalPosition());
            const deck = kind==='boy' && game.ferry?.read() ? n.parent.getWorldTransform().clone().invert() : null;
            const ground = deck ? 0 : game.morning?.ground(position[0],position[2])?.y;
            const boots = feet.map(read=>read(deck));
            const gap = boots.filter(b=>b.low!==null).map(b=>(b.low-ground)*1000);
            const hub = wheels.map(w => ({name:w.name,at:xyz(w.getPosition()),q:quat(w.getLocalRotation()),
                radius:w.name.startsWith('wheel-') && /rover/.test(n.name) ? .079 :
                    w.findByName('tyre')?.render?.meshInstances[0]?.aabb.halfExtents.y}));
            const height = kind==='gearling' && /^(waiting|roost)\./.test(n.name) && Math.abs(at[2]+.274)<.001
                ? (at[1]>.8 ? 1.2 : .4) : null;
            const support = height!==null ? at[1]-height : position[1]-ground;
            const clip = anim?.baseLayer?.activeState;
            return {id,kind,standIn,position,at,clip,clipTime:anim?.baseLayer?.activeStateCurrentTime,
                pose:pose.flatMap(local),ground:deck ? 'deck' : ground,boots:boots.map((b,i)=>({...b,gapMm:gap[i]})),
                gapMm:kind==='boy' ? (gap.length && Number.isFinite(ground) ? Math.min(...gap) : null)
                    : kind==='gearling' && Number.isFinite(support) ? 1000*support : null,
                wheels:hub,rotors:rotors.map(b=>quat(b.getLocalRotation())),up:xyz(n.up),
                ...(kind==='tassel' && {bob:body?.getLocalPosition().y,eyes:eyes.map(b=>quat(b.getLocalRotation())),
                    tail:tail && xyz(n.getWorldTransform().clone().invert().transformPoint(tail.getPosition()))})};
        };
    }
    return (nodes=cast(app.root)) => nodes.map(n=>{
        if (!cache.has(n)) cache.set(n,bind(n));
        return cache.get(n)();
    });
}

const angle = (a,b) => 2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))));
const peak = (previous,value,f) => !previous || value>previous.value ? {frame:f.frame,ms:f.ms,value} : previous;

// Work on the loaded interval, not a succession of small one-frame deltas.
// A running clip clock with identical joint transforms still fails.
export function motionReadings(frames) {
    const tracks = new Map();
    for (const f of frames) for (const b of f.bodies ?? []) {
        if (!tracks.has(b.id)) tracks.set(b.id,[]);
        tracks.get(b.id).push({...b,frame:f.frame,ms:f.ms});
    }
    return [...tracks.values()].map(track => {
        const first = track[0], last = track.at(-1), anchors = [], faults = {};
        const report = {id:first.id,kind:first.kind,frame:first.frame,ms:first.ms,samples:track.length,
            spanMs:last.ms-first.ms,joints:first.pose.length/7,firstPosition:first.position,lastPosition:last.position,
            clip:first.clip,clipAdvance:last.clipTime-first.clipTime,firstBoots:first.boots,faults};
        const flag = (key,value,f) => { faults[key] = peak(faults[key],value,f); };
        let still = first, unchanged = first, moved = false;
        for (let i=0; i<track.length; i++) {
            const f=track[i], p=track[i-1], dt=p && f.ms-p.ms;
            if (f.standIn) flag('standIn',1,f);
            if (f.gapMm!=null && !/jump|mantle|climb/.test(f.clip) && !/flyer|hopper/.test(f.id)) {
                report.gapMm = peak(report.gapMm,f.gapMm,f);
                if (f.gapMm>.0001) flag('hoverMm',f.gapMm,f);
                if (f.gapMm<-.0001) flag('sinkMm',-f.gapMm,f);
            }
            for (const [j,b] of (f.boots??[]).entries()) {
                if (!(Number.isFinite(b.gapMm) && b.gapMm<=10)) { anchors[j]=null; continue; }
                const drift=horizontal(b.ankle,anchors[j]??=b.ankle);
                report.driftMm=peak(report.driftMm,drift,f);
                if (drift>=.01) flag('slideMm',drift,f);
            }
            if (!p || dt<=0) continue;
            const travel=horizontal(f.position,p.position);
            report.stepMm=peak(report.stepMm,travel,f);
            const delta=distance(f.pose,p.pose);
            if (delta>0) { unchanged=f; moved=true; }
            report.frozenMs=peak(report.frozenMs,f.ms-unchanged.ms,f);
            if (!delta && travel>0 && !/flyer|tassel/.test(f.id)) flag('slideMm',travel,f);
            for (const [j,w] of (f.wheels??[]).entries()) {
                const prev=p.wheels[j];
                if (!prev || !w.radius || Math.abs(f.gapMm)>.0001) continue;
                const slip=Math.abs(horizontal(w.at,prev.at)-1000*w.radius*angle(w.q,prev.q))*1000/(60*dt);
                report.wheelSlipMmPerTick=peak(report.wheelSlipMmPerTick,slip,f);
                if (slip>.0001) flag('wheelSlideMmPerTick',slip,f);
            }
            if (/flyer/.test(f.id) && f.gapMm>0) {
                const rps=f.rotors.map((q,j)=>angle(q,p.rotors[j])*1000/(2*Math.PI*dt));
                const powered=rps.filter(r=>r>.01).length;
                if (powered<2) flag('unpoweredRotors',2-powered,f);
                if (travel>0 && f.up[0]*(f.position[0]-p.position[0])+f.up[2]*(f.position[2]-p.position[2])<=0)
                    flag('noLeanAtStepMm',travel,f);
            }
            if (f.kind==='tassel') {
                if (f.eyes?.some((q,j)=>angle(q,still.eyes[j])>Math.PI/180) ||
                    f.tail && distance(f.tail,still.tail)>.001) still=f;
                if (f.ms-still.ms>=500) flag('stillEyesAndTailMs',f.ms-still.ms,f);
            }
        }
        if (!moved && report.spanMs>0) flag('freezeMs',report.spanMs,last);
        if (first.kind==='tassel' && report.spanMs>=4000 && track.every(t=>Number.isFinite(t.bob))) {
            // Fit the kit's exact two-second sine, any phase. Require two full
            // cycles and a nonzero excursion, not just two equal samples.
            const y=track.map(t=>t.bob), mid=(Math.max(...y)+Math.min(...y))/2;
            const a=track[0], b=track.find(t=>Math.abs(Math.sin((t.ms-a.ms)*Math.PI/1000))>.9);
            if (b) {
                const phase=t=>(t.ms-a.ms)*Math.PI/1000, c=a.bob-mid;
                const s=(b.bob-mid-c*Math.cos(phase(b)))/Math.sin(phase(b));
                const error=Math.max(...track.map(t=>Math.abs(t.bob-mid-c*Math.cos(phase(t))-s*Math.sin(phase(t)))));
                const amplitude=Math.hypot(c,s);
                report.float={amplitudeMm:amplitude*1000,residualMm:error*1000,periodMs:2000};
                if (amplitude>0 && error<amplitude*.001) flag('lifelessFloatMm',amplitude*1000,last);
            }
        }
        return report;
    });
}
