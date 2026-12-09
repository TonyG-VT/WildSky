// Store the curved path of the held object between authored frames. glTF linearly
// interpolates translations, while a grip on a rotating hand follows an arc.
import fs from 'node:fs';
import { Mat4, Quat } from 'playcanvas';
import { parseGlb, Reference } from '../../../engine-tests/characters/page/lib/gltf.js';
const file=process.argv[2], manifest=JSON.parse(fs.readFileSync(process.argv[3]));
const raw=fs.readFileSync(file), jsonSize=raw.readUInt32LE(12);
const json=JSON.parse(raw.subarray(20,20+jsonSize));
const ref=new Reference(parseGlb(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength)));
const bytes=[raw.subarray(28+jsonSize)]; let length=bytes[0].length;
function append(data, type, bounds={}) {
    const buffer=Buffer.from(Float32Array.from(data).buffer);
    const view=json.bufferViews.length;
    json.bufferViews.push({buffer:0,byteOffset:length,byteLength:buffer.length});
    bytes.push(buffer);length+=buffer.length;
    return json.accessors.push({bufferView:view,componentType:5126,count:data.length/({SCALAR:1,VEC3:3,VEC4:4}[type]),type,...bounds})-1;
}
const matrix=v=>new Mat4().set(v);
for(const row of manifest.clips){
    if(!['CM_Spool','CM_Crate','CM_Pole'].includes(row.groups[0])) continue;
    const {first,last,side}=row.contact;
    const socket=ref.graph.byName.get(side+'_PalmSocket').index, prop=ref.graph.byName.get('MoveProp');
    const anchor=ref.worlds(row.id,first/30);
    const offset=new Mat4().mul2(matrix(anchor[socket]).invert(),matrix(anchor[prop.index]));
    const times=[], translations=[], rotations=[];
    for(let i=0;i<=(row.frames-1)*4;i++){
        const f=i/4,t=f/30; const w=ref.worlds(row.id,t);
        const held=first<=f&&f<=last;
        const world=held?new Mat4().mul2(matrix(w[socket]),offset):matrix(w[prop.index]);
        const local=prop.parent<0?world:new Mat4().mul2(matrix(w[prop.parent]).invert(),world);
        const pos=local.getTranslation(), q=new Quat().setFromMat4(local).normalize();
        const sign=i&&q.x*rotations.at(-4)+q.y*rotations.at(-3)+q.z*rotations.at(-2)+q.w*rotations.at(-1)<0?-1:1;
        times.push(t);translations.push(pos.x,pos.y,pos.z);rotations.push(sign*q.x,sign*q.y,sign*q.z,sign*q.w);
    }
    const input=append(times,'SCALAR',{min:[0],max:[times.at(-1)]});
    const action=json.animations.find(a=>a.name===row.id);
    for(const [path,values,type] of [['translation',translations,'VEC3'],['rotation',rotations,'VEC4']]){
        const sampler=action.samplers.push({input,output:append(values,type),interpolation:'LINEAR'})-1;
        const ch=action.channels.find(c=>c.target.node===prop.index&&c.target.path===path);
        if(ch) ch.sampler=sampler;
        else action.channels.push({target:{node:prop.index,path},sampler});
    }
}
json.buffers[0].byteLength=length;
const j=Buffer.from(JSON.stringify(json)), jlen=(j.length+3)&~3, head=Buffer.alloc(20), bh=Buffer.alloc(8);
head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+jlen+length,8);
head.writeUInt32LE(jlen,12);head.write('JSON',16);bh.writeUInt32LE(length);bh.write('BIN\0',4);
fs.writeFileSync(file,Buffer.concat([head,j,Buffer.alloc(jlen-j.length,32),bh,...bytes]));
