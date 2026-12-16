import {result} from '../adapter.mjs';
import {cast} from '../motion/reader.mjs';

// Adapted from lab/scenes/camera/visibility. Count pixels in one matched
// asynchronous ID/depth pass. A widened player-only pass at the same pitch
// includes even the missing part of a body cut by the edge of the frame.
export function viewReader(app,pc,fullBoy=false) {
    const width=320,height=180;
    const scene=new pc.Picker(app,width,height,true);
    const solo=fullBoy && new pc.Picker(app,2*width,2*height);
    const pixels=rt=>rt.colorBuffer.read(0,0,rt.width,rt.height,{immediate:true,renderTarget:rt});
    const idAt=(b,i)=>((b[i+3]<<24)|(b[i]<<16)|(b[i+1]<<8)|b[i+2])>>>0;
    return async function read(f) {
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
                if (m.node.name==='Point') fingers.set(m.id,m.node);
            }
        }
        const target=app.root.findByName('windmill_sails');
        for (const r of target?.findComponents('render')??[]) for (const m of r.meshInstances)
            names.set(m.id,'windmill_sails');
        const stats={},pointing={};
        const targetMeshes=target?.findComponents('render').flatMap(r=>r.meshInstances)??[];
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

export async function capture(ctx) {
    const view=viewReader(ctx.app,globalThis.pc);
    const frames=[];
    const line='town.3.01',target='windmill_sails';
    let entered=false,named=false;
    for (let i=0;i<360;i++) {
        const f=await ctx.step(draw=>{
            const {words,lit}=ctx.game.captions();
            return view({...draw,word:words[lit]});
        });
        if (entered && f.line!==line) break;
        entered ||= f.line===line;
        named ||= f.line===line && /^windmill\b/i.test(f.word);
        const hand=f.pointing[f.speaker];
        frames.push({frame:f.frame,ms:f.ms,event:f.event,line:f.line,camera:f.camera,target,
            speaking:f.line===line,named,hand,pointingHand:hand?hand.aimed&&hand.pixels>0:null,...f.stats[target]});
    }
    return {frames};
}

export default function check(run,spec) {
    const frames=run.frames, issues=[];
    const lines=frames.filter(f=>f.speaking);
    const seen=f=>Number.isFinite(f?.pixels) && f.pixels>0 && Number.isFinite(f.depthM) && f.depthM>0;
    const checkTarget=f=>{
        if (!f?.target || !Number.isFinite(f.pixels) || !Number.isFinite(f.depthM))
            issues.push('no reading: target pixels or depth');
    };
    const starts=lines.filter(f=>!frames[frames.indexOf(f)-1]?.speaking ||
        frames[frames.indexOf(f)-1].line!==f.line);
    if (!starts.length) issues.push('no reading: named line');
    for (const f of starts) {
        const before=frames[frames.indexOf(f)-1];
        checkTarget(before);
        if (before?.target!==f.target || !seen(before)) issues.push('Target absent before '+f.line);
    }
    for (const f of lines) {
        checkTarget(f);
        if (f.named!==false && typeof f.pointingHand!=='boolean') issues.push('no reading: pointing hand for '+f.line);
    }
    if (lines.length && lines.every(f=>f.named===false)) issues.push('no reading: name timing');
    const missed=lines.filter(f=>!seen(f) || (f.named!==false && f.pointingHand!==true));
    if (missed.length) issues.push(missed.length+' named draws lack visible pixels, depth or the pointing hand');
    const visible=frames.filter(seen);
    return result(spec,run,{draws:lines.length,missing:missed.length,firstVisibleMs:visible[0]?.ms??null,
        leadMs:visible.length && lines.length ? lines[0].ms-visible[0].ms:null,
        grid:[320,180],target:lines[0]?.target},issues,frames);
}
