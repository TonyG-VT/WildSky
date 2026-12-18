import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {cast} from '../test/checks/support/motion/reader.mjs';

// Adapted from lab/scenes/camera/visibility. Count pixels in one matched
// asynchronous ID/depth pass. A widened player-only pass at the same pitch
// includes even the missing part of a body cut by the edge of the frame.
// camera/READY.md:103,196 and the 1920×1080 viewport in test/checks/play.mjs.
const width=320,height=180;
const areaAt1080=pixels=>pixels*(1920/width)*(1080/height);

// Match aim and visible pixels on the same limb. A hand pointing behind
// a wall must not borrow the other hand's visible samples.
function pointers(pc,lens,nodes,flags,names,targets) {
    const pointers=new Map();
    function add(m,kind,origin,axis,tip) {
        const ray=new pc.Ray(origin,axis);
        const aimed=axis.lengthSq()>0 && targets.some(t=>t.aabb.intersectsRay(ray));
        pointers.set(m.id,{kind,aimed,pixels:0,tip});
    }
    for (const actor of nodes) {
        const parts=actor.findComponents('render').flatMap(r=>r.meshInstances);
        // Morning props.ts:76–79 creates one sleeve followed by its hand
        // on each side. The round hand alone has no pointing direction.
        const sleeves=parts.filter(m=>m.node.name==='sleeve');
        let side=0;
        for (const m of parts) {
            const n=m.node;
            if (n.name==='Point') add(m,'finger',n.getPosition(),n.up); // actors-gale.ts:68–72
            if (n.name==='hand') {
                const sleeve=sleeves[side++]?.node;
                if (sleeve) add(m,'hand',n.getPosition(),n.getPosition().clone().sub(sleeve.getPosition()).normalize());
            }
        }
        if (actor.name!=='tassel') continue;
        // tassel.ts:142–155,164–188. Yarn is a separate root. Identify its
        // skin by the actual joint, then count only samples at the last
        // segment. motion.ts:335–347 defines aim relative to body centre.
        const last=actor.findByName('tail.20'), body=actor.findByName('body');
        if (!last || !body) continue;
        for (const m of flags.keys()) if (m.skinInstance?.bones?.includes(last)) {
            names.set(m.id,'tassel');
            const start=last.getPosition(), length=start.distance(last.parent.getPosition());
            const end=start.clone().addScaled(last.up,length);
            const grid=p=>lens.camera.worldToScreen(p,width,height);
            const a=grid(start),b=grid(end);
            const tip=(x,y)=>x>=Math.floor(Math.min(a.x,b.x)) && x<=Math.floor(Math.max(a.x,b.x)) &&
                y>=Math.floor(Math.min(a.y,b.y)) && y<=Math.floor(Math.max(a.y,b.y));
            add(m,'tail',body.getPosition(),last.up,tip);
        }
    }
    return pointers;
}

// Capture the DOM rectangle before waiting for GPU readback. As in
// lab/scenes/camera/visibility/index.ts:151–161, sample at pixel centres.
function cardBounds(app,f) {
    const canvas=app.graphicsDevice.canvas?.getBoundingClientRect?.();
    const w=canvas?.width??globalThis.innerWidth??1920,h=canvas?.height??globalThis.innerHeight??1080;
    let box;
    if (globalThis.document) {
        const card=document.querySelector('.aw-caption[data-shown="true"]');
        if (!card || !card.checkVisibility({opacityProperty:true,visibilityProperty:true})) return;
        box=card.getBoundingClientRect();
    } else if (f.cardTop!=null) {
        // Older DOM-free captures only stored the top. Bound their possible
        // cover by the centred maximum in src/captions/card.css:8,12.
        const size=Math.min(.92*w,1180,w-24);
        box={left:(w-size)/2,right:(w+size)/2,top:f.cardTop,bottom:h};
    } else return;
    const x=canvas?.left??0,y=canvas?.top??0;
    return {left:(box.left-x)*width/w,right:(box.right-x)*width/w,
        top:(box.top-y)*height/h,bottom:(box.bottom-y)*height/h};
}

// CAM-1 needs the entire outline at the same pitch as the visible pass.
// Project the current posed bounds before the town restores its camera.
// Start with the lab's doubled view. Reserve one empty edge cell to prove
// completeness. Bound the texture by the 1920×1080 capture size. If even
// that clips, the reading still fails closed.
function outlineScale(pc,lens,meshes,names) {
    const max=1920/width;
    let scale=2;
    for (const m of meshes) {
        if (names.get(m.id)!=='boy' || m.visible===false) continue;
        const lo=m.aabb.getMin(),hi=m.aabb.getMax();
        for (const x of [lo.x,hi.x]) for (const y of [lo.y,hi.y]) for (const z of [lo.z,hi.z]) {
            const point=lens.camera.worldToScreen(new pc.Vec3(x,y,z),width,height);
            const sx=(Math.abs(point.x-width/2)+1)/(width/2);
            const sy=(Math.abs(point.y-height/2)+1)/(height/2);
            scale=Math.max(scale,Math.ceil(sx),Math.ceil(sy));
            if (!Number.isFinite(scale) || scale>=max) return max;
        }
    }
    return scale;
}

export function viewReader(app,pc,fullBoy=false) {
    const scene=new pc.Picker(app,width,height,true);
    const solo=fullBoy && new pc.Picker(app,2*width,2*height);
    const pixels=rt=>rt.colorBuffer.read(0,0,rt.width,rt.height,{immediate:true,renderTarget:rt});
    const idAt=(b,i)=>((b[i+3]<<24)|(b[i]<<16)|(b[i+1]<<8)|b[i+2])>>>0;
    return async function read(f,subject) {
        const lens=app.root.findComponents('camera').find(c=>c.enabled && c.entity.enabled);
        if (!lens) throw Error('No camera');
        const {nearClip:near,farClip:far,fov}=lens, nodes=cast(app.root);
        const names=new Map(), flags=new Map(), actors={}, heads=new Set();
        for (const n of nodes) {
            const name=n.name==='Skywright'?'boy':n.name.toLowerCase();
            const p=n.getPosition(), d=n.forward;
            actors[name]={position:[p.x,p.y,p.z],forward:[-d.x,-d.y,-d.z]};
            for (const r of n.findComponents('render')) for (const m of r.meshInstances) {
                names.set(m.id,name);
                if (/head|face|eye\.|lid/i.test(m.node.name)) heads.add(m.id);
            }
        }
        // Town has two Maras. The scaffold actor is enabled while the
        // lower one is disabled (src/parts/town/stage.ts:610–627).
        const target=subject ? nodes.find(n=>n.name===subject)??app.root.findByName(subject) : null;
        const targetMeshes=target?.findComponents('render').flatMap(r=>r.meshInstances)??[];
        for (const m of targetMeshes) names.set(m.id,subject);
        const stats={},pointing={};
        for (const layer of new Set(app.scene.layers.layerList)) for (const m of layer.meshInstances)
            flags.set(m,m.pick);
        const fingers=subject?pointers(pc,lens,nodes,flags,names,targetMeshes):new Map();
        for (const name of new Set(names.values())) stats[name]={pixels:0,covered:0,depthM:null,face:0};
        const card=cardBounds(app,f);
        const scale=solo && outlineScale(pc,lens,flags.keys(),names);
        let ids,z,mask;
        try {
            for (const m of flags.keys()) {
                m.pick=names.has(m.id) || (m.material?.blendType===pc.BLEND_NONE && !m.material.shaderDesc);
            }
            scene.prepare(lens,app.scene);
            ids=pixels(scene.renderTarget);
            z=pixels(scene.renderTargetDepth);
            if (solo) {
                for (const m of flags.keys()) m.pick=names.get(m.id)==='boy';
                solo.resize(scale*width,scale*height);
                lens.fov=Math.atan(scale*Math.tan(fov*Math.PI/360))*360/Math.PI;
                lens.camera.updateFrustum();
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
            const x=(i/4)%width;
            if (card && x+.5>=card.left && x+.5<card.right && y+.5>=card.top && y+.5<card.bottom) {
                s.covered++;
                continue;
            }
            const d=dv.getFloat32(i);
            if (!(d>=0 && d<=1)) throw Error('Invalid pick depth');
            s.pixels++;
            if (heads.has(id)) s.face++;
            const finger=fingers.get(id);
            if (finger && (!finger.tip || finger.tip(x,y))) finger.pixels++;
            s.depthM=Math.min(s.depthM??Infinity,near+(far-near)*d);
        }
        for (const [id,{kind,aimed,pixels}] of fingers) {
            const actor=names.get(id),other=pointing[actor];
            if (!other || pixels && (!other.pixels || aimed)) pointing[actor]={kind,aimed,pixels};
        }
        if (alone && stats.boy) {
            const w=scale*width,h=scale*height;
            if (alone.length!==w*h*4) throw Error('Incomplete isolated pass');
            let full=0,clipped=false;
            for (let i=0;i<alone.length;i+=4) if (names.get(idAt(alone,i))==='boy') {
                full++;
                const x=(i/4)%w,y=Math.floor(i/4/w);
                if (!x || !y || x===w-1 || y===h-1) clipped=true;
            }
            Object.assign(stats.boy,{full,clipped,outlineScale:scale,fraction:full?Math.min(1,stats.boy.pixels/full):0});
        }
        return {...f,stats,actors,pointing};
    };
}

// Check 1's town references in the stretch (content/story/beats/town.json). 3.01 plays on the
// town walk; 3.04 and 3.05 play in town.mara, at the foot of the windmill's scaffold. The old
// town part's hill map (town.3.01, town.3.04 and town.3.05 from src/parts/town/lines.ts) is
// retired: the stretch never plays those lines on the hill (the Game Director, 17 Dec 2026,
// 5:33 PM; runs in ~/ai-runs/aetherwild-demo/phase2-2026-12-16/hill-check1). Each line names
// the visit it must be measured in. Supply the line, target node, named word, visit and
// optional pointing actor on other routes.
const places={
    '3.01':{target:'windmill_sails',word:'windmill',visit:'town.walk'},
    '3.04':{target:'Mara',word:'mara',visit:'town.mara'},
    '3.05':{target:'windmill_sails',word:'windmill',visit:'town.mara'}
};

// A call is a line whose named target is that line's own listener (the Game Director, 17 Dec 2026,
// for 3.04: signed sheet 21, Tell, "Rafi puts her hands round her mouth and calls up"). Speaker and
// listener come from the line's beat sheet, content/story/beats/<part>.json, the visit's lines[ID].
// The sheets name the boy child and Gale gale; the stretch finds them as Skywright and Captain Gale
// and everyone else under their own name (src/game/stretch-stage.ts:250–253, stretch-island.ts:64–69),
// and viewReader reads each node's name in lower case, Skywright as boy.
const actorOf=id=>({child:'boy',gale:'captain gale'})[id]??id;
const nodeActor=name=>name==='Skywright'?'boy':name.toLowerCase();
export function roles(mentions,sheets) {
    return Object.fromEntries(Object.entries(mentions).map(([id,m])=>{
        const [part,name]=m.visit?.split('.')??[];
        const line=sheets?.[part]?.visits?.find(v=>v.visit===name)?.lines?.[id];
        if (!line?.speaker || !line.listener) return [id,m];
        const speaker=actorOf(line.speaker),listener=actorOf(line.listener);
        return [id,{...m,speaker,listener,call:listener===nodeActor(m.target)}];
    }));
}
// Node reads the sheets; the page gets the roles inside the mentions play.mjs sends it.
const sheets=globalThis.process?.versions?.node ? Object.fromEntries(await Promise.all(
    [...new Set(Object.values(places).map(m=>m.visit.split('.')[0]))].map(async part=>
        [part,(await import('../content/story/beats/'+part+'.json',{with:{type:'json'}})).default]))) : {};
export const hill=roles(places,sheets);

// checks/speaker.mjs sight(): the speaker turned toward the listener, from head positions and
// forward vectors. Check 2's facing tolerance is a dot above 0.
const head=n=>n?.findByName('eye.L.ball')??n?.findByName('Plain head')??n?.findByName('head')??n?.findByName('Head');
function facing(nodes,speaker,listener) {
    const find=name=>nodes.find(n=>nodeActor(n.name)===name);
    const from=find(speaker),to=find(listener);
    const a=head(from)?.getPosition().clone(),b=head(to)?.getPosition().clone();
    if (!a || !b) return {};
    const direction=b.clone().sub(a),distanceM=direction.length();
    direction.normalize();
    return {speakerDot:-from.forward.dot(direction),listenerDot:to.forward.dot(direction),distanceM};
}

// The visit a draw belongs to, from its event (part/visit/epoch/index), such as town.mara.
export const visitOf=event=>typeof event==='string' && event.split('/').length>=2 ?
    event.split('/').slice(0,2).join('.') : null;

export async function capture(ctx,mentions=hill) {
    const view=viewReader(ctx.app,globalThis.pc);
    const frames=[],expected=Object.keys(mentions),seen=new Set();
    let named=false,complete=false;
    for (let i=0;i<settings.namedDraws;i++) {
        const f=await ctx.step(draw=>{
            const speaking=draw.playing && Object.hasOwn(mentions,draw.line);
            const id=speaking?draw.line:expected[seen.size];
            if (!id) return null;
            const {target,word,pointer,visit,speaker,listener}=mentions[id];
            const {words,lit}=ctx.game.captions();
            const litWord=words?.[lit]?.toLowerCase().match(/\p{L}+/gu);
            if (!speaking || frames.at(-1)?.line!==id) named=false;
            if (speaking) {
                seen.add(id);
                named ||= !!litWord?.includes(word.toLowerCase());
            }
            // A line with its beat sheet's roles also reads the speaker's facing (check 1's call rule).
            const roles=speaker && listener ? {speaker,listener} : null;
            const turn=roles ? facing(cast(ctx.app.root),speaker,listener) : {};
            return view({...draw,target,speaking,named,pointer:pointer??draw.speaker,visit,roles,...turn},target);
        });
        if (!f) {complete=true;break;}
        const {frame,ms,event,line,camera,target,speaking,pointer,visit,roles,speakerDot}=f;
        const hand=f.pointing[pointer];
        // The listener's own samples: the target's when the line names its own listener.
        const heard=roles && (nodeActor(target)===roles.listener ? f.stats[target] : f.stats[roles.listener]);
        frames.push({frame,ms,event,line,camera,target,speaking,named,pointer,hand,visit,
            pointingHand:hand?hand.aimed&&hand.pixels>0:null,
            ...roles && {speaker:roles.speaker,listener:roles.listener,speakerDot:speakerDot??null,
                listenerPixels:heard?.pixels??null,listenerFace:heard?.face??null},
            ...f.stats[target]});
    }
    return {frames,expected,complete};
}

export default function check(run,spec) {
    const frames=run.frames??[],issues=[],mentions=[];
    const seen=f=>Number.isFinite(f?.pixels) && areaAt1080(f.pixels)>=settings.targetPixels1080 &&
        Number.isFinite(f.depthM) && f.depthM>0;
    const checkTarget=f=>{
        // An empty mask is evidence of absence. Only drawn samples have depth.
        if (!f?.target || !Number.isFinite(f.pixels) || (f.pixels!==0 && !Number.isFinite(f.depthM)))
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
            // A call (hill, from the line's beat sheet) is judged by the call rule instead of the hand rule.
            const call=!!hill[f.line]?.call && hill[f.line].target===f.target;
            mentions.push({line:f.line,target:f.target,leadMs:f.ms-frames[start].ms,
                nameMs:null,draws:0,missingTarget:0,undersized:0,missingHand:0,
                visit:f.visit??null,wrongVisit:0,call,...call && {noFace:0,speakerAway:0}});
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
        const named=mention.nameMs!=null, needsHand=named && !mention.call;
        if (needsHand && typeof f.pointingHand!=='boolean') issues.push('no reading: pointing hand for '+f.line);
        if (needsHand && f.pointingHand!==true) mention.missingHand++;
        // The call rule (the Game Director, 17 Dec 2026): from the lit name to the end of the line,
        // (a) the listener's whole figure meets the floor (seen above), (b) her face shows: face pixels
        // above 0 in check 2's face mask, and (c) the speaker faces her: check 2's dot above 0.
        let unheard=false;
        if (named && mention.call) {
            if (!Number.isFinite(f.listenerFace)) issues.push('no reading: listener face for '+f.line);
            if (!Number.isFinite(f.speakerDot)) issues.push('no reading: speaker facing for '+f.line);
            const face=f.listenerFace>0, toward=f.speakerDot>0;
            if (!face) mention.noFace++;
            if (!toward) mention.speakerAway++;
            unheard=!face || !toward;
        }
        // A line measured outside the visit it belongs to is no reading of that line.
        const outside=!!f.visit && visitOf(f.event)!==f.visit;
        if (outside) mention.wrongVisit++;
        if (!seen(f) || (needsHand && f.pointingHand!==true) || unheard || outside) missing++;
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
        if (m.noFace) issues.push(m.noFace+' named draws show none of the listener\'s face for '+m.line);
        if (m.speakerAway) issues.push(m.speakerAway+' named draws have the speaker turned away from the listener for '+m.line);
        if (m.wrongVisit) issues.push(m.wrongVisit+' named draws measured outside '+m.visit+' for '+m.line);
    }
    // The Game Director, 17 Dec 2026: (b) reads face pixels above 0, which a face hidden behind scenery can pass
    // (the real 3.04: 2 samples behind the scaffold's top rail). Until a hidden-face reading lands, a call says
    // plainly that its face visibility is judged by eye, so it can't read as a silent green.
    for (const m of mentions) if (m.call) m.faceVisibility='judged by eye (todo: hidden-face reading)';
    const out=result(spec,run,{draws,missing,mentions,grid:[width,height],targetPixels1080:settings.targetPixels1080},issues,frames);
    const byEye=[...new Set(mentions.filter(m=>m.call).map(m=>m.line+': face visibility judged by eye (todo: hidden-face reading)'))];
    if (byEye.length) out.result.why+='; '+byEye.join('; ');
    return out;
}
