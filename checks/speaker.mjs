import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {cast} from '../test/checks/support/motion/reader.mjs';
import {viewReader} from './named.mjs';

// src/parts/town/{lines,shared}.ts, runHillExchange. The last three lines
// cross the hill to the scaffold. A declared reply still has to be observed.
// Mara's greeting addresses the boy. Rafi's following line calls Mara
// about the Gearlings, so it cannot count as the boy's answer.
export const hill={
    'town.3.01':{speaker:'tassel',listener:'rafi'},
    'town.3.02':{speaker:'rafi',listener:'tassel'},
    'town.3.03':{speaker:'mara',listener:'boy',reason:'scaffold'},
    'town.3.04':{speaker:'rafi',listener:'mara',reason:'scaffold',reply:'town.3.05'},
    'town.3.05':{speaker:'mara',listener:'boy',reason:'scaffold'}
};

// Take one sample between the two heads. The pick shader applies skinning
// and opacity maps, unlike a ray cast against undeformed leaf triangles.
// Use the same camera/layers as the visible pass. The temporary view matrix
// never moves the game's camera node. Restore all state before awaiting.
async function sight(app,pc,picker,from,to) {
    const head=n=>n?.findByName('eye.L.ball')??n?.findByName('Plain head')??
        n?.findByName('head')??n?.findByName('Head');
    const a=head(from)?.getPosition().clone(),b=head(to)?.getPosition().clone();
    if (!a || !b) return {};
    const direction=b.clone().sub(a),distanceM=direction.length();
    direction.normalize();
    const info={distanceM,speakerDot:-from.forward.dot(direction),listenerDot:to.forward.dot(direction)};
    const lens=app.root.findComponents('camera').find(c=>c.enabled && c.entity.enabled);
    if (!lens || !(distanceM>lens.nearClip)) return info;
    const {camera,farClip,fov}=lens,{calculateTransform}=camera,flags=new Map();
    let read;
    try {
        for (const layer of new Set(app.scene.layers.layerList)) for (const m of layer.meshInstances) {
            if (flags.has(m)) continue;
            flags.set(m,m.pick);
            m.pick=m.material?.blendType===pc.BLEND_NONE && !m.material.shaderDesc &&
                ![from,to].some(n=>m.node===n || m.node.isDescendantOf(n));
        }
        camera.calculateTransform=matrix=>matrix.setLookAt(a,b,pc.Vec3.UP);
        lens.farClip=distanceM;
        // One centre sample with the same vertical pitch as the face pass.
        lens.fov=Math.atan(Math.tan(fov*Math.PI/360)/180)*360/Math.PI;
        camera.updateFrustum();
        picker.prepare(lens,app.scene);
        const rt=picker.renderTarget;
        read=rt.colorBuffer.read(0,0,1,1,{immediate:true,renderTarget:rt});
    } finally {
        camera.calculateTransform=calculateTransform;
        lens.farClip=farClip;
        lens.fov=fov;
        camera.updateFrustum();
        for (const [m,pick] of flags) m.pick=pick;
    }
    const pixel=await read;
    if (pixel?.length!==4) return info;
    const [r,g,b0,alpha]=pixel, id=((alpha<<24)|(r<<16)|(g<<8)|b0)>>>0;
    if (id===0xffffffff) return {...info,clear:true};
    const hit=picker.mapping.get(id);
    return hit?{...info,clear:false,blockedBy:hit.node.name}:info;
}

// Pass the ordered line map for each route. Read the actual caption speaker
// separately so a wrong performer cannot be hidden by a correct declaration.
export async function capture(ctx,pairs=hill) {
    const pc=globalThis.pc,view=viewReader(ctx.app,pc),picker=new pc.Picker(ctx.app,1,1);
    const frames=[],expected=Object.keys(pairs),before=[],seen=new Set();
    let previous,complete=false;
    for (let i=0;i<settings.speakerDraws;i++) {
        const row=await ctx.step(async f=>{
            // Question cards can stay up after their voice has finished.
            const speaking=f.playing && Object.hasOwn(pairs,f.line);
            const id=speaking?f.line:expected[seen.size];
            if (!id) return null;
            const {speaker,listener,reason}=pairs[id];
            const nodes=cast(ctx.app.root);
            const find=name=>nodes.find(n=>(n.name==='Skywright'?'boy':n.name.toLowerCase())===name);
            const [{stats,actors},direct]=await Promise.all([
                view(f),sight(ctx.app,pc,picker,find(speaker),find(listener))]);
            const inEarshot=Number.isFinite(direct.distanceM)?direct.distanceM<=settings.earshotM:null;
            // Town captions use child for the Skywright (lines.ts:42).
            const observedSpeaker=f.speaker==='child'?'boy':f.speaker??null;
            return {...f,speaking,observedSpeaker,speaker,listener,source:actors[speaker],to:actors[listener],
                ...direct,inEarshot,farCall:inEarshot===false,reason,
                speakerFace:stats[speaker]?.face,listenerFace:stats[listener]?.face};
        });
        if (!row) {complete=true;break;}
        if (row.speaking) {
            if (!seen.has(row.line) && previous?.speaker===row.speaker && previous.listener===row.listener)
                before.push({...previous,forLine:row.line});
            seen.add(row.line);
            frames.push(row);
        }
        previous=row;
    }
    for (const f of frames) if (f.farCall) {
        const id=pairs[f.line].reply;
        const next=frames.find(r=>r.frame>f.frame && r.line!==f.line);
        f.reply=next && next.line===id && next.observedSpeaker===f.listener ? id:null;
    }
    return {frames,expected,before,complete};
}

export default function check(run,spec) {
    const issues=[],frames=run.frames??[];
    if (!frames.length) issues.push('no reading: spoken line');
    if (run.complete===false) issues.push('no reading: end of exchange');
    for (const id of run.expected??[]) {
        if (!frames.some(f=>f.line===id)) issues.push('no reading: start '+id);
        if (run.before && !run.before.some(f=>f.forLine===id)) issues.push('no reading: before '+id);
    }
    function judge(f,prior=false) {
        const add=s=>issues.push((prior?'before '+f.forLine:f.line)+' '+s);
        if (!Number.isFinite(f.speakerFace) || !Number.isFinite(f.listenerFace)) add('no reading: face pixels');
        if (!Number.isFinite(f.listenerDot) || !Number.isFinite(f.speakerDot)) add('no reading: facing');
        if (typeof f.clear!=='boolean') add('no reading: line of sight');
        if (!Number.isFinite(f.distanceM)) add('no reading: separation');
        if (!(f.speakerFace>0 && f.listenerFace>0)) add('missing speaker or listener face');
        if (!f.clear) add('blocked or unknown line of sight');
        if (!(f.listenerDot>0)) add('listener turned away');
        if (!(f.distanceM>0)) add('no measurable separation');
        if (prior) return;
        if ('observedSpeaker' in f && !f.observedSpeaker) add('no reading: speaker identity');
        else if (f.observedSpeaker && f.observedSpeaker!==f.speaker) add('wrong speaker');
        if (f.distanceM>settings.earshotM || f.inEarshot===false || f.farCall) {
            if (typeof f.farCall!=='boolean' || f.reply===undefined) add('no reading: distant call or reply');
            else if (!f.farCall || !f.reason || !f.reply) add('unanswered or unexplained distant call');
        }
    }
    for (const f of run.before??[]) judge(f,true);
    for (const f of frames) judge(f);
    return result(spec,run,{starts:new Set(frames.map(f=>f.line)).size,draws:frames.length,
        unseen:frames.filter(f=>!f.speakerFace||!f.listenerFace).length,
        turnedAway:frames.filter(f=>f.listenerDot<=0).length,earshotM:settings.earshotM,
        farDraws:frames.filter(f=>f.farCall).length},issues,[...run.before??[],...frames].sort((a,b)=>a.frame-b.frame));
}
