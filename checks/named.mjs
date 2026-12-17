import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {cast} from '../test/checks/support/motion/reader.mjs';

// Adapted from lab/scenes/camera/visibility. Count pixels in one matched
// asynchronous ID/depth pass. A widened player-only pass at the same pitch
// includes even the missing part of a body cut by the edge of the frame.
const width=320,height=180;
const areaAt1080=pixels=>pixels*(1920/width)*(1080/height);
export function viewReader(app,pc,fullBoy=false) {
    const scene=new pc.Picker(app,width,height,true);
    const solo=fullBoy && new pc.Picker(app,2*width,2*height);
    const pixels=rt=>rt.colorBuffer.read(0,0,rt.width,rt.height,{immediate:true,renderTarget:rt});
    const idAt=(b,i)=>((b[i+3]<<24)|(b[i]<<16)|(b[i+1]<<8)|b[i+2])>>>0;
    return async function read(f,subject) {
        const lens=app.root.findComponents('camera').find(c=>c.enabled && c.entity.enabled);
        if (!lens) throw Error('No camera');
        const {nearClip:near,farClip:far,fov}=lens, nodes=cast(app.root);
        const names=new Map(), flags=new Map(), actors={}, heads=new Set(), fingers=new Map();
        for (const n of nodes) {
            const name=n.name==='Skywright'?'boy':n.name.toLowerCase();
            const p=n.getPosition(), d=n.forward;
            actors[name]={position:[p.x,p.y,p.z],forward:[-d.x,-d.y,-d.z]};
            for (const r of n.findComponents('render')) for (const m of r.meshInstances) {
                names.set(m.id,name);
                if (/head|face|eye\.|lid/i.test(m.node.name)) heads.add(m.id);
                // The rig's Point mesh is a finger extended along local up.
                // Counting a generic hand would also count an idle pose.
                if (subject && m.node.name==='Point') fingers.set(m.id,m.node);
            }
        }
        const target=subject ? app.root.findByName(subject) : null;
        const targetMeshes=target?.findComponents('render').flatMap(r=>r.meshInstances)??[];
        for (const m of targetMeshes) names.set(m.id,subject);
        const stats={},pointing={};
        for (const [id,finger] of fingers) {
            const ray=new pc.Ray(finger.getPosition(),finger.up);
            pointing[names.get(id)]={pixels:0,aimed:targetMeshes.some(m=>m.aabb.intersectsRay(ray))};
        }
        for (const name of new Set(names.values())) stats[name]={pixels:0,covered:0,depthM:null,face:0};
        let ids,z,mask;
        try {
            for (const layer of new Set(app.scene.layers.layerList)) for (const m of layer.meshInstances) {
                if (flags.has(m)) continue;
                flags.set(m,m.pick);
                m.pick=names.has(m.id) || (m.material?.blendType===pc.BLEND_NONE && !m.material.shaderDesc);
            }
            scene.prepare(lens,app.scene);
            ids=pixels(scene.renderTarget);
            z=pixels(scene.renderTargetDepth);
            if (solo) {
                for (const m of flags.keys()) m.pick=names.get(m.id)==='boy';
                lens.fov=Math.atan(2*Math.tan(fov*Math.PI/360))*360/Math.PI;
                solo.prepare(lens,app.scene);
                mask=pixels(solo.renderTarget);
            }
        } finally {
            lens.fov=fov;
            lens.camera.updateFrustum();
            for (const [m,pick] of flags) m.pick=pick;
        }
        const [surface,depth,alone]=await Promise.all([ids,z,mask]);
        if (surface.length!==width*height*4 || depth.length!==surface.length) throw Error('Incomplete depth pass');
        const dv=new DataView(depth.buffer,depth.byteOffset,depth.byteLength);
        for (let i=0;i<surface.length;i+=4) {
            const id=idAt(surface,i), s=stats[names.get(id)];
            if (!s) continue;
            const row=Math.floor(i/4/width), y=app.graphicsDevice.isWebGL2?height-1-row:row;
            if (f.cardTop!=null && (y+.5)*innerHeight/height>=f.cardTop) { s.covered++; continue; }
            const d=dv.getFloat32(i);
            if (!(d>=0 && d<=1)) throw Error('Invalid pick depth');
            s.pixels++;
            if (heads.has(id)) s.face++;
            if (fingers.has(id)) pointing[names.get(id)].pixels++;
            s.depthM=Math.min(s.depthM??Infinity,near+(far-near)*d);
        }
        if (alone && stats.boy) {
            let full=0,clipped=false;
            for (let i=0;i<alone.length;i+=4) if (names.get(idAt(alone,i))==='boy') {
                full++;
                const x=(i/4)%(2*width),y=Math.floor(i/4/(2*width));
                if (!x || !y || x===2*width-1 || y===2*height-1) clipped=true;
            }
            Object.assign(stats.boy,{full,clipped,fraction:full?Math.min(1,stats.boy.pixels/full):0});
        }
        return {...f,stats,actors,pointing};
    };
}

// Explicit references on the town hill route (town/lines.ts). Supply the
// line, target node, named word and optional pointing actor on other routes.
const hill={
    'town.3.01':{target:'windmill_sails',word:'windmill'},
    'town.3.04':{target:'Mara',word:'mara'},
    'town.3.05':{target:'windmill_sails',word:'windmill'}
};

export async function capture(ctx,mentions=hill) {
    const view=viewReader(ctx.app,globalThis.pc);
    const frames=[],expected=Object.keys(mentions),seen=new Set();
    let named=false,complete=false;
    for (let i=0;i<settings.namedDraws;i++) {
        const f=await ctx.step(draw=>{
            const speaking=draw.playing && Object.hasOwn(mentions,draw.line);
            const id=speaking?draw.line:expected[seen.size];
            if (!id) return null;
            const {target,word,pointer}=mentions[id];
            const {words,lit}=ctx.game.captions();
            const litWord=words?.[lit]?.toLowerCase().match(/\p{L}+/gu);
            if (!speaking || frames.at(-1)?.line!==id) named=false;
            if (speaking) {
                seen.add(id);
                named ||= !!litWord?.includes(word.toLowerCase());
            }
            return view({...draw,target,speaking,named,pointer:pointer??draw.speaker},target);
        });
        if (!f) {complete=true;break;}
        const {frame,ms,event,line,camera,target,speaking,pointer}=f;
        const hand=f.pointing[pointer];
        frames.push({frame,ms,event,line,camera,target,speaking,named,pointer,hand,
            pointingHand:hand?hand.aimed&&hand.pixels>0:null,...f.stats[target]});
    }
    return {frames,expected,complete};
}

export default function check(run,spec) {
    const frames=run.frames??[],issues=[],mentions=[];
    const seen=f=>Number.isFinite(f?.pixels) && areaAt1080(f.pixels)>=settings.targetPixels1080 &&
        Number.isFinite(f.depthM) && f.depthM>0;
    const checkTarget=f=>{
        if (!f?.target || !Number.isFinite(f.pixels) || !Number.isFinite(f.depthM))
            issues.push('no reading: target pixels or depth');
    };
    if (run.complete===false) issues.push('no reading: end of named speech');
    let draws=0,missing=0;
    for (const [i,f] of frames.entries()) {
        if (!f.speaking) continue;
        const before=frames[i-1];
        if (!before?.speaking || before.line!==f.line) {
            checkTarget(before);
            let start=i;
            while (start>0 && frames[start-1].target===f.target && seen(frames[start-1])) start--;
            if (start===i) issues.push('Target absent before '+f.line);
            mentions.push({line:f.line,target:f.target,leadMs:f.ms-frames[start].ms,
                nameMs:null,draws:0,missingTarget:0,undersized:0,missingHand:0});
        }
        const mention=mentions.at(-1);
        if (!f.line || f.target!==mention.target) issues.push('no reading: line or consistent target');
        checkTarget(f);
        draws++;
        mention.draws++;
        if (!seen(f)) {
            if (f.pixels>0 && f.depthM>0) mention.undersized++;
            else mention.missingTarget++;
        }
        if (f.named!==false) mention.nameMs??=f.ms;
        const needsHand=mention.nameMs!=null;
        if (needsHand && typeof f.pointingHand!=='boolean') issues.push('no reading: pointing hand for '+f.line);
        if (needsHand && f.pointingHand!==true) mention.missingHand++;
        if (!seen(f) || (needsHand && f.pointingHand!==true)) missing++;
    }
    if (!mentions.length) issues.push('no reading: named line');
    for (const id of run.expected??[]) {
        if (!mentions.some(m=>m.line===id)) issues.push('no reading: named line '+id);
    }
    for (const m of mentions) {
        if (m.nameMs==null) issues.push('no reading: name timing for '+m.line);
        if (m.missingTarget) issues.push(m.missingTarget+' named draws lack visible pixels or depth for '+m.line);
        if (m.undersized) issues.push(m.undersized+' draws below the 1080p area floor for '+m.line);
        if (m.missingHand) issues.push(m.missingHand+' named draws lack a visible pointing hand for '+m.line);
    }
    return result(spec,run,{draws,missing,mentions,grid:[width,height],targetPixels1080:settings.targetPixels1080},issues,frames);
}
