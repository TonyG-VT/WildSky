// Measure the wheel contacts, moving joints and the occupied 20 cm cube from the delivered GLB.
import fs from 'node:fs';
import { parseGlb } from './page/lib/glb.js';
import { boxOf, pokes, skinFile, skinnedParts } from './page/lib/skin.js';

const mm = n => Math.round(n * 10000)/10;
const angle = (a,b) => 2*Math.acos(Math.min(1,Math.abs(a.reduce((s,x,i)=>s+x*b[i],0))))*180/Math.PI;
export async function mechanics(file,rig,padReport) {
    const bytes=fs.readFileSync(file);
    const model=await parseGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
    const parts=skinnedParts(model), root=model.byName.get(rig.root).index;
    const skin=(clip,t)=>skinFile(model,parts,model.pose(clip,t),root);
    const folded=skin('fold',model.animations.get('fold').duration);
    const cube={min:[-.1,0,-.1],max:[.1,.2,.1]};
    const body=skin(null,0), lowest=boxOf(body).min[1];
    const contacts={};
    for(const p of body) for(let i=0;i<p.count;i++) {
        const name=p.jointNames[p.joints[4*i]];
        if(!name.startsWith('wheel.')||p.pos[3*i+1]>lowest+.004) continue;
        const v=[p.pos[3*i],p.pos[3*i+2]];
        const b=contacts[name]??={min:[Infinity,Infinity],max:[-Infinity,-Infinity]};
        v.forEach((x,c)=>{b.min[c]=Math.min(x,b.min[c]); b.max[c]=Math.max(x,b.max[c]);});
    }
    const pads=JSON.parse(fs.readFileSync(padReport)).web.pads;
    const edges=Object.entries(pads).map(([name,p])=>({name,min:[p.min[0]-p.marker[0],p.min[2]-p.marker[2]],max:[p.max[0]-p.marker[0],p.max[2]-p.marker[2]]}));
    for(const b of Object.values(contacts)) {
        b.centre=b.min.map((x,i)=>(x+b.max[i])/2);
        b.minimumCentreMarginMm=mm(Math.min(...edges.flatMap(p=>b.centre.flatMap((x,c)=>[x-p.min[c],p.max[c]-x]))));
        b.minimumTreadMarginMm=mm(Math.min(...edges.flatMap(p=>b.min.flatMap((x,c)=>[x-p.min[c],p.max[c]-b.max[c]]))));
    }
    const motion={};
    for(const [name,anim] of model.animations) {
        const start=model.pose(name,0),max={};
        const samples=Math.max(2,Math.ceil(anim.duration*30));
        for(let i=0;i<=samples;i++) {
            const current=model.pose(name,anim.duration*i/samples);
            for(const c of anim.channels) {
                const joint=model.nodes[c.node].name,a=start.local[c.node],b=current.local[c.node];
                const r=angle(a.r,b.r),t=mm(Math.hypot(...a.t.map((x,i)=>x-b.t[i])));
                const u=max[joint]??={maxTurnDegrees:0,maxMoveMm:0};
                u.maxTurnDegrees=Math.max(u.maxTurnDegrees,Math.round(r*10)/10);
                u.maxMoveMm=Math.max(u.maxMoveMm,t);
            }
        }
        motion[name]=Object.fromEntries(Object.entries(max).filter(([,v])=>v.maxTurnDegrees>.1||v.maxMoveMm>.1));
    }
    let floorMm=Infinity, allSupportsInsideFrom=null;
    const supportSamples=[];
    const fold=model.animations.get('fold').duration;
    for(let i=0;i<=30;i++) {
        const meshes=skin('fold',fold*i/30);
        const low=boxOf(meshes).min[1];
        floorMm=Math.min(floorMm,mm(low));
        const band=[];
        for (const mesh of meshes) for(let n=0;n<mesh.count;n++) {
            if (mesh.pos[3*n+1]<=low+.002) band.push([mesh.pos[3*n],mesh.pos[3*n+2]]);
        }
        const min=[Infinity,Infinity],max=[-Infinity,-Infinity];
        for(const v of band) v.forEach((x,k)=>{min[k]=Math.min(x,min[k]); max[k]=Math.max(x,max[k]);});
        const margin=Math.min(...edges.flatMap(p=>min.flatMap((x,c)=>[x-p.min[c],p.max[c]-max[c]])));
        supportSamples.push({fraction:i/30,marginMm:mm(margin),lowestMm:mm(low)});
    }
    for(let i=0;i<=30;i++) if(supportSamples.slice(i).every(s=>s.marginMm>=0)) {allSupportsInsideFrom=supportSamples[i];break;}
    return {folded:boxOf(folded),beyondCube:pokes(folded,cube,.002),minimumFoldFloorMm:floorMm,allSupportsInsideFrom,foldSupportSamples:supportSamples,workingWheelContacts:contacts,clipJointExcursions:motion,
        padSource:'Bounds from the ten drawn, centred pads of way-in-v9, compressed web copy. Negative margins show overhang. Rail and frame collisions require a world playtest.'};
}
