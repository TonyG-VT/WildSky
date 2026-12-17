// Browser module. Inspect actual poses, including the three players that
// don't use AnimComponent. All positions in metres, time in game ms.
import {settings} from '../settings.mjs';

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

export function soles(root,names=['L_Foot','R_Foot']) {
    const feet = names.map(name => root.findByName(name));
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
    return boots.map((boot,i) => (toSupport,support) => {
        const p = root.getPosition().clone(), q = p.clone();
        let low = Infinity, nearest = Infinity, supported = 0;
        for (const links of boot) {
            p.set(0,0,0);
            for (const {bone,point,weight} of links)
                p.addScaled(bone.getWorldTransform().transformPoint(point,q),weight);
            // Compare each deformed vertex to the surface under that vertex.
            // An open patch contributes no hit (movement/boots.mjs).
            const point = toSupport ? toSupport.transformPoint(p,q) : p;
            const height = toSupport ? 0 : support(point.x,point.z);
            low = Math.min(low,point.y);
            if (Number.isFinite(height)) {
                nearest = Math.min(nearest,point.y-height);
                supported++;
            }
        }
        const ankle = feet[i].getPosition();
        return {vertices:boot.length,ankle:xyz(toSupport ? toSupport.transformPoint(ankle,q) : ankle),
            low:boot.length ? low : null,supported,gapMm:supported ? 1000*nearest : null};
    });
}

// Look through the same query world as movement-world.ts:174–221. This
// includes tier-seated plant solids and roots, the lamp without tuft/moss,
// the structural roof pack, all island collisions and moving fixtures.
// Use separate scratch objects. Never touch the controller's last hit.
export function collisionHeight(A,world) {
    // engine-tests/movement/src/ammo-world.mjs:16–17,40–43,170–190
    const from=new A.btVector3(0,0,0),to=new A.btVector3(0,0,0);
    const hit=new A.ClosestRayResultCallback(from,to);
    hit.set_m_flags(8);
    hit.set_m_collisionFilterGroup(0xffff);
    hit.set_m_collisionFilterMask(0xffff & ~32); // omit CAMERA_ONLY
    return (x,z,y)=>{
        // foot-placement.ts:15–36, including the rim test. Look below
        // overhead faces before accepting them as the nearest support.
        let top=y+settings.supportAboveM, nearest=null;
        const bottom=y-settings.supportBelowM;
        for(let i=0;i<settings.supportLayers && top>bottom;i++){
            from.setValue(x,top,z);
            to.setValue(x,bottom,z);
            hit.set_m_rayFromWorld(from);
            hit.set_m_rayToWorld(to);
            hit.set_m_closestHitFraction(1);
            hit.set_m_collisionObject(null);
            world.rayTest(from,to,hit);
            if (!hit.hasHit()) break;
            const h=hit.get_m_hitPointWorld().y();
            const up=hit.get_m_hitNormalWorld().y();
            if (up>=settings.supportUp) {
                // AmmoWorld.hull expands the authored points outward along
                // the normal (ammo-world.mjs:58–63). At fixed X,Z the
                // vertical offset is margin / normal.y. Boxes already
                // include their margin in their requested dimensions.
                const shape=hit.get_m_collisionObject?.()?.getCollisionShape();
                const hull=shape && A.getCache(A.btConvexHullShape)[A.getPointer(shape)];
                const surface=h-(hull?hull.getMargin()/up:0);
                if (nearest===null || Math.abs(surface-y)<Math.abs(nearest-y)) nearest=surface;
                if (surface<=y) break;
            }
            top=h-settings.supportStepM;
        }
        return nearest;
    };
}

const staged=/^pad\.\d+$|^deck\.plank\.\d+$|^Deck board$|^Landing$|roof/i;
const surface=n=>n.enabled!==false && (staged.test(n.name) || n.name.endsWith('.collision') ||
    ['island.beds.soil','AWST_Trunk','south-lane-path-lantern'].includes(n.name));

// In a live world query the actual collision shapes. Also read the drawn
// supports used for staging (e.g. the pads), which need not be colliders.
export function supportHeight(root,cast, nodes=root.find(surface)) {
    const cells=new Map();
    for (const node of nodes) {
        if (cast && !staged.test(node.name)) continue;
        for (const mi of node.render?.meshInstances??[]) {
            if (!mi.mesh || node.name==='south-lane-path-lantern' &&
                /^AWD_(GrassTuft|Moss)/.test(mi.material?.name)) continue;
            const points=positions(mi.mesh), indices=[], m=mi.node.getWorldTransform().data;
            mi.mesh.getIndices(indices);
            if (!indices.length) for(let j=0;j<points.length/3;j++) indices.push(j);
            for (let i=0;i<points.length;i+=3) {
                const x=points[i],y=points[i+1],z=points[i+2];
                for (let j=0;j<3;j++) points[i+j]=x*m[j]+y*m[j+4]+z*m[j+8]+m[j+12];
            }
            for (let i=0;i<indices.length;i+=3) {
                const a=3*indices[i],b=3*indices[i+1],c=3*indices[i+2];
                const x=points[a],y=points[a+1],z=points[a+2];
                const dx=points[b]-x,dz=points[b+2]-z,ex=points[c]-x,ez=points[c+2]-z;
                const det=dx*ez-dz*ex;
                if (det>=0) continue; // Only top faces support an actor.
                const tri={x,y,z,dx,dz,ex,ez,det,dy:points[b+1]-y,ey:points[c+1]-y};
                const minX=Math.floor(Math.min(x,x+dx,x+ex)), maxX=Math.floor(Math.max(x,x+dx,x+ex));
                const minZ=Math.floor(Math.min(z,z+dz,z+ez)), maxZ=Math.floor(Math.max(z,z+dz,z+ez));
                for (let u=minX;u<=maxX;u++) for (let v=minZ;v<=maxZ;v++) {
                    const key=u+','+v;
                    if (!cells.has(key)) cells.set(key,[]);
                    cells.get(key).push(tri);
                }
            }
        }
    }
    return (x,z,expected)=>{
        let nearest=cast?.(x,z,expected)??null;
        for (const t of cells.get(Math.floor(x)+','+Math.floor(z))??[]) {
            const u=((x-t.x)*t.ez-(z-t.z)*t.ex)/t.det;
            const v=(t.dx*(z-t.z)-t.dz*(x-t.x))/t.det;
            if (u<0 || v<0 || u+v>1) continue;
            const y=t.y+u*t.dy+v*t.ey;
            if (y<=expected+settings.supportAboveM && (nearest===null || Math.abs(y-expected)<Math.abs(nearest-expected))) nearest=y;
        }
        return nearest;
    };
}

export function motionReader(app,game,inspector) {
    const cache = new WeakMap();
    let serial = 0, geometry=[], world, heightAt, query, decks=[];
    const deckTop=(x,z,y)=>{
        for (const d of decks) if (d && x>=d.x0 && x<=d.x1 && z>=d.z0 && z<=d.z1 &&
            Math.abs(d.top-y)<=settings.supportAboveM) return d.top;
        return null;
    };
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
        const chassis = /flyer/.test(n.name) && n.findByName('chassis');
        const skids = chassis ? soles(n,['skid.L','skid.R']) : [];
        const eyes = nodes.filter(b=>/^eye\..*\.(ball|lid)$/.test(b.name));
        const tail = n.findByName('tail.20'), body = n.findByName('body');
        const id = n.name+'#'+(++serial);
        return () => {
            const position = xyz(n.getPosition()), at = xyz(n.getLocalPosition());
            const deck = kind==='boy' && game.ferry?.read() ? n.parent.getWorldTransform().clone().invert() : null;
            // Inside the deck footprint the top still constrains a foot or
            // wheel entering a gap. Do not excuse a dip between two boards.
            const floor=(x,z)=>deckTop(x,z,position[1])??heightAt(x,z,position[1]);
            const ground = deck ? 0 : floor(position[0],position[2]);
            const boots = feet.map(read=>read(deck,floor));
            const gap = boots.map(b=>b.gapMm).filter(Number.isFinite);
            const hub = wheels.map(w => ({name:w.name,at:xyz(w.getPosition()),
                deckTop:deckTop(w.getPosition().x,w.getPosition().z,position[1]),q:quat(w.getLocalRotation()),
                // library/aw-gearling-*/rig-map.json, wheels.radius_m
                radius:/rover/.test(n.name) ? .079 : /grabber/.test(n.name) ? .084 :
                    /tractor/.test(n.name) ? (/front/.test(w.name) ? .083875 : .122) :
                    w.findByName('tyre')?.render?.meshInstances[0]?.aabb.halfExtents.y}));
            const support = Number.isFinite(ground) ? position[1]-ground : null;
            const clip = anim?.baseLayer?.activeState;
            return {id,kind,standIn,position,at,clip,clipTime:anim?.baseLayer?.activeStateCurrentTime,
                pose:pose.flatMap(local),supportSource:query?'Ammo + staged meshes':'meshes',ground:deck ? 'deck' : ground,boots,
                gapMm:kind==='boy' ? (gap.length ? Math.min(...gap) : null)
                    : kind==='gearling' && Number.isFinite(support) ? 1000*support : null,
                wheels:hub,rotors:rotors.map(b=>quat(b.getLocalRotation())),up:xyz(chassis ? chassis.up : n.up),
                ...(chassis && {chassis:xyz(chassis.getPosition()),
                    skiGaps:skids.map(read=>read(null,floor).gapMm)}),
                ...(kind==='tassel' && {bob:body?.getLocalPosition().y,eyes:eyes.map(b=>quat(b.getLocalRotation())),
                    tailLocal:tail && body && xyz(body.getWorldTransform().clone().invert().transformPoint(tail.getPosition()))})};
        };
    }
    return (nodes=cast(app.root)) => {
        const ammo=inspector?.ammo;
        const active=ammo && Object.values(ammo.getCache(ammo.btDiscreteDynamicsWorld)).at(-1);
        if (inspector?.expectCollision && !active) throw Error('no reading: loaded Ammo collision world');
        if (active!==world) {
            world=active;
            query=active && collisionHeight(ammo,world);
            heightAt=null;
        }
        // Pads and planks can move or appear after the ground is loaded.
        const surfaces=app.root.find(n=>surface(n) && (!query || staged.test(n.name)));
        const signature=surfaces.flatMap(n=>(n.render?.meshInstances??[]).flatMap(mi=>
            [mi.mesh,...mi.node.getWorldTransform().data]));
        if (!heightAt || signature.length!==geometry.length || signature.some((v,i)=>v!==geometry[i])) {
            geometry=signature;
            const boards=boxes(app.root,boardName);
            decks=['Deck board','deck.plank.'].map(prefix=>{
                const group=boards.filter(b=>b.name.startsWith(prefix)).map(b=>b.box);
                if (!group.length) return null;
                const edge=(axis,sign)=>sign*Math.max(...group.map(b=>sign*b.center[axis]+b.halfExtents[axis]));
                return {x0:edge('x',-1),x1:edge('x',1),z0:edge('z',-1),z1:edge('z',1),top:edge('y',1)};
            });
            heightAt=supportHeight(app.root,query,surfaces);
        }
        return nodes.map(n=>{
            if (!cache.has(n)) cache.set(n,bind(n));
            return cache.get(n)();
        });
    };
}

const angle = (a,b) => 2*Math.acos(Math.min(1,Math.abs(a.reduce((s,v,i)=>s+v*b[i],0))));
const peak = (previous,value,f) => !previous || value>previous.value ? {frame:f.frame,ms:f.ms,value} : previous;

const vector=(a,n)=>a?.length===n && a.every(Number.isFinite);
const tip=f=>f.tailLocal??(f.tail && [f.tail[0],f.tail[1]-f.bob,f.tail[2]]);
const tasselPose=f=>Number.isFinite(f.bob) && vector(tip(f),3) &&
    f.eyes?.length && f.eyes.every(q=>vector(q,4));

// A sampled sine obeys y[i+1] + y[i-1] = 2*cos(step)*y[i] + constant.
// Fit this relation across the trace to discover the period and centre,
// then verify the whole waveform in clock time, at the observed phase.
function repeatingFloat(track) {
    const n=track.length, y=track.map(t=>t.bob);
    const amplitude=(Math.max(...y)-Math.min(...y))/2;
    if (!amplitude || n<5) return;
    const periodAt=i=>track[i].ms-track[0].ms;
    const span=periodAt(n-1);
    const repeated=(period,error)=>({amplitudeMm:amplitude*1000,residualMm:error*1000,periodMs:period});
    const tolerance=amplitude*settings.sineResidual;
    // Match a repeat even when the second cycle is incomplete. Require
    // at least a half-cycle of overlap so a returning endpoint alone
    // cannot prove a loop. Solve for the fractional lag by least squares
    // between adjacent samples, then check every overlapping sample.
    for (let lag=2;lag+(lag/2)<=n-1;lag++) {
        let dot=0,norm=0;
        for (let j=lag;j<n-1;j++) {
            const d=y[j+1]-y[j];
            dot+=d*(y[j-lag]-y[j]);
            norm+=d*d;
        }
        const fraction=norm ? Math.min(1,Math.max(0,dot/norm)) : 0;
        let residual=0;
        for (let j=lag;j<n-1 && residual<=tolerance;j++)
            residual=Math.max(residual,Math.abs(y[j]+fraction*(y[j+1]-y[j])-y[j-lag]));
        if (residual<=tolerance) {
            const period=periodAt(lag)+fraction*(periodAt(lag+1)-periodAt(lag));
            return repeated(period,residual);
        }
    }
    const mean=y.slice(1,-1).reduce((s,v)=>s+v,0)/(n-2);
    let xy=0, xx=0, sum=0;
    for (let i=1;i<n-1;i++) {
        const neighbours=y[i+1]+y[i-1];
        xy+=(y[i]-mean)*neighbours;
        xx+=(y[i]-mean)**2;
        sum+=neighbours;
    }
    if (!xx) return;
    const slope=xy/xx, omega=Math.acos(slope/2)*(n-1)/span;
    if (!(omega*span>=2*Math.PI)) return;
    const mid=(sum/(n-2)-slope*mean)/(2-slope), c=y[0]-mid;
    let s=0, weight=0;
    for (let i=1;i<n;i++) {
        const phase=omega*periodAt(i);
        s+=Math.sin(phase)*(y[i]-mid-c*Math.cos(phase));
        weight+=Math.sin(phase)**2;
    }
    s/=weight;
    const error=Math.max(...y.map((v,i)=>Math.abs(v-mid-c*Math.cos(omega*periodAt(i))-s*Math.sin(omega*periodAt(i)))));
    if (error<=tolerance) return repeated(2*Math.PI/omega,error);
}

// A motion pose is xyz + quaternion per joint. Measure against the
// start of the hold, so many small intentional changes can add up.
// q and −q describe the same rotation.
function moved(a,b) {
    if (!a || a.length!==b.length) return true;
    const mm=settings.posePrecision/1000;
    if (a.length%7) return distance(a,b)>mm; // scalar lab traces
    for (let i=0;i<a.length;i+=7) {
        for (let j=i;j<i+3;j++) if (Math.abs(a[j]-b[j])>mm) return true;
        const u=a.slice(i+3,i+7),v=b.slice(i+3,i+7);
        const sign=u.reduce((sum,x,k)=>sum+x*v[k],0)<0?-1:1;
        const chord=Math.hypot(...u.map((x,k)=>x-sign*v[k]));
        if (chord>2*Math.sin(settings.posePrecision*Math.PI/720)+Number.EPSILON) return true;
    }
    return false;
}

// Work on the loaded interval, not a succession of small one-frame deltas.
// A running clip clock with identical joint transforms still fails.
export function motionReadings(frames=[]) {
    const tracks = new Map();
    for (const f of frames) for (const b of f.bodies ?? []) {
        if (!tracks.has(b.id)) tracks.set(b.id,[]);
        tracks.get(b.id).push({...b,frame:f.frame,ms:f.ms});
    }
    return [...tracks.values()].map(track => {
        const first = track[0], last = track.at(-1), anchors = [], faults = {};
        const report = {id:first.id,kind:first.kind,frame:first.frame,ms:first.ms,samples:track.length,
            spanMs:last.ms-first.ms,joints:(first.pose?.length??0)/7,firstPosition:first.position,lastPosition:last.position,
            supportSource:first.supportSource,firstGround:first.ground,clip:first.clip,clipAdvance:last.clipTime-first.clipTime,firstBoots:first.boots,faults};
        const flag = (key,value,f) => { faults[key] = peak(faults[key],value,f); };
        const missing = field => { (report.missing??=new Set()).add(field); };
        let still=first, unchanged=first, stationary=first;
        const flyer=/flyer/.test(first.id);
        for (let i=0; i<track.length; i++) {
            const f=track[i], p=track[i-1], dt=p && f.ms-p.ms;
            if (f.standIn) flag('standIn',1,f);
            const grounded=!/jump|mantle|climb/.test(f.clip);
            const boy=f.kind==='boy', gearling=f.kind==='gearling';
            if (!f.pose?.length || !f.pose.every(Number.isFinite) ||
                p && p.pose?.length!==f.pose.length) {
                missing('joints');
                continue;
            }
            if (f.position?.length!==3 || !f.position.every(Number.isFinite) || i && !p.position) {
                missing('position');
                continue;
            }
            if (boy && (f.boots?.length!==2 || f.boots.some(b=>!(b.vertices>0)))) missing('boots');
            const gaps=(f.boots??[]).map(b=>b.gapMm).filter(Number.isFinite);
            const gap=boy && gaps.length ? Math.min(...gaps) : f.gapMm;
            if ((boy && grounded && !gaps.length) || (gearling && !Number.isFinite(gap))) missing('support');
            if (Number.isFinite(gap) && grounded && (boy || gearling)) {
                report.gapMm=peak(report.gapMm,gap,f);
                if (gap>settings.hoverMm && !/flyer|hopper/.test(f.id)) flag('hoverMm',gap,f);
                if (gap < -settings.sinkNoiseMm) flag('sinkMm',-gap,f);
            }
            // movement/contacts.mjs counts a loaded sole up to 10 mm.
            // Check both soles, not just the nearer of the two (MOV-4).
            for (const [j,b] of (f.boots??[]).entries()) {
                if (!(Number.isFinite(b.gapMm) && b.gapMm<=10)) { anchors[j]=null; continue; }
                if (grounded && b.gapMm>settings.hoverMm) flag('hoverMm',b.gapMm,f);
                if (b.ankle?.length!==3 || !b.ankle.every(Number.isFinite)) { missing('ankle'); continue; }
                const drift=horizontal(b.ankle,anchors[j]??=b.ankle);
                report.driftMm=peak(report.driftMm,drift,f);
                if (drift>=.01) flag('slideMm',drift,f);
            }
            for (const w of f.wheels??[]) if (Number.isFinite(w.deckTop)) {
                if (!w.radius || !vector(w.at,3)) missing('wheel');
                else {
                    const sink=1000*(w.deckTop+w.radius-w.at[1]);
                    if (sink>settings.sinkNoiseMm) flag('wheelSinkMm',sink,f);
                }
            }
            if (f.kind==='tassel' && !tasselPose(f)) missing('Tassel eyes, tail or bob');
            if (!p) continue;
            if (!(dt>0)) { missing('clock'); continue; }
            const travel=horizontal(f.position,p.position);
            report.stepMm=peak(report.stepMm,travel,f);
            // mm/ms == m/s. MOV-2 (movement/READY.md:73,130) and CMP-2.
            const limit=boy && grounded ? 3.5 : gearling ? 5.25 : null;
            if (limit && travel>dt*limit+settings.sinkNoiseMm) flag('discontinuityMm',travel,f);
            const delta=distance(f.pose,p.pose);
            if (moved(unchanged.pose,f.pose)) unchanged=f;
            const frozen=f.ms-unchanged.ms;
            report.frozenMs=peak(report.frozenMs,frozen,f);
            if (frozen>=settings.freezeMs) flag('freezeMs',frozen,f);
            if (!delta && travel>0 && !/flyer|tassel/.test(f.id)) flag('slideMm',travel,f);
            for (const [j,w] of (f.wheels??[]).entries()) {
                const prev=p.wheels?.[j];
                if (Math.abs(gap)>settings.hoverMm) continue;
                if (!prev || !w.radius || !w.q || !prev.q || !w.at || !prev.at) { missing('wheel'); continue; }
                const slip=Math.abs(horizontal(w.at,prev.at)-1000*w.radius*angle(w.q,prev.q))*1000/(60*dt);
                report.wheelSlipMmPerTick=peak(report.wheelSlipMmPerTick,slip,f);
                if (slip>.0001) flag('wheelSlideMmPerTick',slip,f);
            }
            if (flyer) {
                if (f.skiGaps && !vector(f.skiGaps,2)) missing('skid contact');
                // gearling/flight.ts:160 and measure.py:216-219. The lab
                // reads the minimum skid gap in metres, above 0.0001 m.
                const air=(f.skiGaps ? Math.min(...f.skiGaps) : gap)>.1;
                const from=p.chassis??p.position, to=f.chassis??f.position;
                if (!air || distance(from,to)>0) stationary=f;
                if (!air) continue;
                const hold=f.ms-stationary.ms;
                if (hold>=settings.freezeMs) flag('stillHoverMs',hold,f);
                if (!vector(f.up,3) || ![p,f].every(t=>t.rotors?.length===2 && t.rotors.every(q=>vector(q,4)))) {
                    missing('flight pose and rotor spin');
                    continue;
                }
                const powered=f.rotors.filter((q,j)=>angle(q,p.rotors[j])*1000/(2*Math.PI*dt)>settings.poweredRps).length;
                if (powered<2) flag('unpoweredRotors',2-powered,f);
                report.airTicks=(report.airTicks??0)+1;
                // Project chassis lean along the path and bank into the bend.
                // Centred direction avoids counting forward lean as bank.
                const next=track[i+1]?.chassis??track[i+1]?.position??to;
                const dx=next[0]-from[0], dz=next[2]-from[2], length=Math.hypot(dx,dz);
                if (!length) continue;
                const lean=(dx*f.up[0]+dz*f.up[2])/length;
                report.lean=peak(report.lean,lean,f);
                const turn=(to[0]-from[0])*(next[2]-to[2])-(to[2]-from[2])*(next[0]-to[0]);
                if (turn) {
                    const bank=Math.sign(turn)*(dx*f.up[2]-dz*f.up[0])/length;
                    report.bank=peak(report.bank,bank,f);
                }
            }
            if (f.kind==='tassel' && tasselPose(f)) {
                // tassel/READY.md:51. Old traces stored the tip in the
                // root frame. Remove the body's Y motion from those too.
                if (!tasselPose(still) || f.eyes.length!==still.eyes.length ||
                    f.eyes.some((q,j)=>angle(q,still.eyes[j])>settings.stillDegrees*Math.PI/180) ||
                    tip(f).some((v,j)=>Math.abs(v-tip(still)[j])>settings.stillMm/1000)) still=f;
                if (f.ms-still.ms>=settings.freezeMs) flag('stillEyesAndTailMs',f.ms-still.ms,f);
            }
        }
        for (const axis of ['lean','bank']) {
            const measured=report[axis];
            // Discard numerical cancellation at zero for a centred chord.
            if (measured && measured.value<=Number.EPSILON*track.length)
                flag(axis==='lean'?'noLean':'noBank',measured.value,measured);
        }
        if (first.kind==='tassel' && track.every(t=>Number.isFinite(t.bob))) {
            report.float=repeatingFloat(track);
            if (report.float) flag('lifelessFloatMm',report.float.amplitudeMm,last);
        }
        if (report.missing) report.missing=[...report.missing];
        return report;
    });
}

// Axis-aligned deck boxes in workshop.ts:119–136 and
// roost/stage-furniture.ts:77–83. Only neighbours across X are spaced.
// Z joins and structural contacts keep the strict seam rule.
const edgeGap=(a,b,k)=>Math.abs(a.center[k]-b.center[k])-a.halfExtents[k]-b.halfExtents[k];
const separation=(a,b)=>Math.max(0,...['x','y','z'].map(k=>edgeGap(a,b,k)));
const boardName=name=>name==='Deck board' || /^deck\.plank\.\d+$/.test(name);
function boxes(root,accept) {
    return root.find(n=>n.enabled && accept(n.name)).flatMap(n=>
        (n.render?.meshInstances??[]).map(m=>({name:n.name,box:m.aabb})));
}

export function deckSeams(root,declaredMm,deck='brake') {
    const brake=deck==='brake',name=brake?'Deck board':'Roost plank';
    const boards=boxes(root,n=>brake?n==='Deck board':/^deck\.plank\.\d+$/.test(n))
        .map(m=>m.box).sort((a,b)=>a.center.x-b.center.x || a.center.z-b.center.z);
    const seams=[];
    // Remove arithmetic roundoff at exactly 1 mm, keeping the measured
    // precision of the source transforms (settings.perchToleranceM).
    const mm=v=>1000*Math.round(v/settings.perchToleranceM)*settings.perchToleranceM;
    for (const [i,a] of boards.entries()) {
        for (const axis of ['x','z']) {
            const across=axis==='x'?'z':'x';
            const candidates=boards.filter(b=>b.center[axis]>a.center[axis] && edgeGap(a,b,across)<0);
            const b=candidates.sort((u,v)=>u.center[axis]-v.center[axis])[0];
            if (!b) continue;
            const part=name+' '+(i+1)+' to '+(boards.indexOf(b)+1);
            const long=axis==='x' && a.halfExtents.z>a.halfExtents.x && b.halfExtents.z>b.halfExtents.x;
            seams.push({part,edge:long?'long':'end',mm:mm(separation(a,b)),
                declaredMm:long?declaredMm??null:null});
        }
    }
    if (boards.length) for (const fixture of boxes(root,n=>brake?
        /^Deck (joist|rail|post|upright)$/i.test(n):/^(deck\.(base|joist|post|rail)|frame\.shoe)$/.test(n))) {
        const joins=boards.filter(b=>edgeGap(fixture.box,b,'x')<=0 && edgeGap(fixture.box,b,'z')<=0);
        const contacts=joins.length?joins:[boards.reduce((a,b)=>
            separation(a,fixture.box)<=separation(b,fixture.box)?a:b)];
        for (const b of contacts) seams.push({part:name+' '+(boards.indexOf(b)+1)+' to '+fixture.name,
            edge:'joint',mm:mm(separation(b,fixture.box))});
    }
    return seams;
}
