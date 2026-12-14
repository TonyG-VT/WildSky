// fit.mjs: a Gearling's working box and block box from its file, and two measures the digger's build kept.
//   node tools/art/gearling-crew/run/fit.mjs BODY.clips.glb OUT.json --rig RIG-MAP.json        (from the lane's root)
// A measure, not a gate: it writes numbers and fails on nothing. `work` and `block` are the boxes at rest and at the
// fold's end (metres, glTF axes). `obstacles` is the smallest gap to the roost frame's posts and beam through the
// fold, filled only when engine-tests/gearlings/out/roost/roost-frame-nodes.txt is there; `lowestBucketAtDig` is the
// lowest point of the joint `bucket` through the clip `dig`, when the body has both (the digger's own).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {pathToFileURL} from 'node:url';
const lib = path.resolve('engine-tests/gearlings/page/lib');
const {parseGlb} = await import(pathToFileURL(path.join(lib,'glb.js')));
const {skinnedParts,skinFile,boxOf} = await import(pathToFileURL(path.join(lib,'skin.js')));
const argv = process.argv.slice(2), ri = argv.indexOf('--rig');
const rig = ri>=0 ? JSON.parse(fs.readFileSync(argv.splice(ri,2)[1],'utf8')) : null;
const [input,output] = argv;
const bytes = fs.readFileSync(input);
const glb = await parseGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const roost = 'engine-tests/gearlings/out/roost/roost-frame-nodes.txt';       // tools/measure-roost.mjs writes it
const nodes = fs.existsSync(roost) ? Object.fromEntries(JSON.parse(fs.readFileSync(roost,'utf8')).list.map(n=>[n.name,n])) : null;
const foldName = Object.entries(rig?.clips??{}).find(([,c])=>c.ends_in==='block'&&!c.starts_in)?.[0] ?? 'fold';
const parts = skinnedParts(glb);
const root = glb.byName.get(rig?.root??'gearling.02').index;
const samplesAt = (clip,t)=>skinFile(glb,parts,glb.pose(clip,t),root);
const work = boxOf(samplesAt(null,0));
const duration = glb.animations.get(foldName).duration;
const block = boxOf(samplesAt(foldName,duration));
const obstacles = [];
for (const [name,pad,axis,positive] of nodes ? [['left post','06',0,false],['right post','10',0,true],['overhead beam','06',1,true]] : []) {
    const pos = nodes['perch-spot.'+pad].pos;
    const gb = nodes[axis===1?'roost-frame.beam.high.collision':'roost-frame.post.'+(positive?'R':'L')+'.collision'].bounds;
    const bounds = [0,1,2].map(d=>[gb.min[d]-pos[d],gb.max[d]-pos[d]]);
    obstacles.push({name,bounds,axis,positive,gap:Infinity,time:0});
}
// Clip to the two axes defining a collider's cross-section. The remaining axis gives a signed clearance.
function within(tri,axis,lo,hi){
    let p=tri;
    for(const [cut,sign] of [[lo,1],[hi,-1]]){
        const out=[];
        for(let i=0;i<p.length;i++){
            const a=p[i],b=p[(i+1)%p.length],da=sign*(a[axis]-cut),db=sign*(b[axis]-cut);
            if(da>=0)out.push(a);
            if((da>=0)!==(db>=0))out.push(a.map((v,k)=>v+(b[k]-v)*da/(da-db)));
        }
        p=out;
    }
    return p;
}
for(let f=0;f<=Math.ceil(duration*30);f++){
    const t=Math.min(duration,f/30);
    const list=samplesAt(foldName,t);
    for(const entry of list){
        const prim=parts.find(p=>p.name===entry.part).prims[entry.prim];
        for(const obs of obstacles){
            const {axis,bounds,positive}=obs;
            const face=bounds[axis][positive?0:1];
            const sign=positive?1:-1;
            const xyz=entry.pos,ind=prim.index;
            for(let k=0;k<(ind?.length??entry.count);k+=3){
                const a=3*(ind?.[k]??k),b=3*(ind?.[k+1]??(k+1)),c=3*(ind?.[k+2]??(k+2));
                const a0=sign*(face-xyz[a+axis]),b0=sign*(face-xyz[b+axis]),c0=sign*(face-xyz[c+axis]);
                if(Math.min(a0,b0,c0)>=obs.gap)continue;
                let outside=false;
                for(let d=0;d<3;d++)if(d!==axis && (Math.max(xyz[a+d],xyz[b+d],xyz[c+d])<bounds[d][0] || Math.min(xyz[a+d],xyz[b+d],xyz[c+d])>bounds[d][1]))outside=true;
                if(outside)continue;
                let tri=[a,b,c].map(i=>[xyz[i],xyz[i+1],xyz[i+2]]);
                for(let d=0;d<3;d++)if(d!==axis)tri=within(tri,d,...bounds[d]);
                for(const pt of tri){
                    const gap=sign*(face-pt[axis]);
                    if(gap<obs.gap){obs.gap=gap;obs.time=t;}
                }
            }
        }
    }
}
const dig=glb.animations.get('dig');
let lowest={y:Infinity,t:0};
for(let f=0;dig&&f<=Math.ceil(dig.duration*30);f++){
    const t=Math.min(dig.duration,f/30);
    for(const e of samplesAt('dig',t))for(let v=0;v<e.count;v++){
        if(e.jointNames[e.joints[v*4]]==='bucket' && e.pos[3*v+1]<lowest.y)lowest={y:e.pos[3*v+1],t};
    }
}
const result={model:input,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),sampleHz:30,work,block,obstacles,lowestBucketAtDig:lowest};
fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n');
console.log('Work and block metres',work.size,block.size,'Parked fold metres',obstacles.map(o=>[o.name,o.gap]),'Dig floor metres',lowest.y);
