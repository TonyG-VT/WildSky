import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {cast} from '../test/checks/support/motion/reader.mjs';

export const route={real:true};
export async function play({page,collect}) {
    await page.keyboard.press('Shift');
    await page.waitForFunction(()=>!!window.__game.soundTaps());
    return collect();
}

// mixer.report and cues.report shallow-copy their rings. Equal starts in
// the same millisecond are distinct objects. Length stops growing at capacity.
export function cursor(initial) {
    let tail=initial.at(-1);
    return rows=>{
        const start=tail?rows.lastIndexOf(tail)+1:0;
        tail=rows.at(-1);
        return rows.slice(start);
    };
}

// follow-sound/READY.md:59 (first 1 ms above -60 dBFS).
const audible=settings.audibleRms;
const stereoMs=300;
const placed='orin-clock-click';

// voices-and-sounds/SKILL.md:142 and scripts/measure.py:60–73.
// Compare the first and last complete 10 ms blocks with the loudest,
// on the recording the mixer actually used, before its short fade.
export function voiceEdges(buffer,offset=0) {
    if (!buffer || !buffer.numberOfChannels) return null;
    const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
    const block=Math.floor(buffer.sampleRate/100);
    if (!(block>0)) return null;
    let first,last,peak=0;
    for (let i=Math.round(offset*buffer.sampleRate);i+block<=buffer.length;i+=block) {
        let energy=0;
        for (let k=i;k<i+block;k++) {
            let sample=0;
            for (const channel of channels) sample+=channel[k];
            energy+=sample**2;
        }
        first??=energy;
        last=energy;
        peak=Math.max(peak,energy);
    }
    return peak?{first:Math.sqrt(first/peak),last:Math.sqrt(last/peak)}:null;
}

export function meters(game) {
    const taps=game.soundTaps();
    if (!taps) throw Error('no reading: live mix');
    const clean=[],context=taps.master.context;
    function attach(node,out=0) {
        const analyser=context.createAnalyser();
        node.connect(analyser,out);
        clean.push(()=>{
            // The mixer disconnects its own individual gain nodes on ended.
            try {node.disconnect(analyser);} catch (e) {if (e.name!=='InvalidAccessError') throw e;}
        });
        const buffer=new Float32Array(analyser.fftSize);
        return (sample=false)=>{
            analyser.getFloatTimeDomainData(buffer);
            if (sample) return buffer;
            let sum=0;
            for (const x of buffer) sum+=x*x;
            return Math.sqrt(sum/buffer.length);
        };
    }
    function stereo(bus) {
        const split=context.createChannelSplitter(2);
        bus.connect(split);
        clean.push(()=>bus.disconnect(split));
        return [attach(split,0),attach(split,1)];
    }
    const master=stereo(taps.master),effects=stereo(taps.effects),voice=attach(taps.voice),beds=attach(taps.ducked);
    // Meter each new voice/effect separately after its own fade, before the
    // shared bus (mixer.ts:368–405). Observe only this context for the duration
    // of the check. No re-routing, new output, changes to gain or duplicate play.
    const create=context.createBufferSource,tracks=[];
    const descriptor=Object.getOwnPropertyDescriptor(context,'createBufferSource');
    context.createBufferSource=function(...args) {
        const source=create.apply(this,args);
        const t={peakRms:0};
        // The mixer can put two high-pass filters before the dedicated gain.
        function follow(node) {
            const connect=node.connect;
            node.connect=function(to,...rest) {
                const result=connect.call(this,to,...rest);
                if (to instanceof GainNode) t.read=attach(to);
                else if (to instanceof BiquadFilterNode) follow(to);
                return result;
            };
        }
        follow(source);
        const start=source.start;
        source.start=function(at,...rest) {
            const result=start.call(this,at,...rest);
            t.at=Math.round(at*1000)/1000;
            t.buffer=source.buffer;
            t.offset=rest[0];
            tracks.push(t);
            return result;
        };
        source.addEventListener('ended',()=>{t.ended=true;});
        return source;
    };
    clean.push(()=>{
        if (descriptor) Object.defineProperty(context,'createBufferSource',descriptor);
        else Reflect.deleteProperty(context,'createBufferSource');
    });
    function read(starts) {
        for (const s of starts) {
            const t=tracks.find(t=>!t.start && t.at===s.at);
            if (t) {
                t.start=s.bus==='voice'?{...s,edges:voiceEdges(t.buffer,t.offset)}:s;
                t.buffer=null;
            }
        }
        const clips=[];
        for (const t of tracks) {
            if (!t.read || !['voice','effects'].includes(t.start?.bus)) continue;
            const audio=context.currentTime,buf=t.read(true);
            const width=Math.round(context.sampleRate/1000);
            let sum=0;
            for (let i=buf.length-width;i>=0;i-=width) {
                let energy=0;
                for (let k=i;k<i+width;k++) energy+=buf[k]**2;
                sum+=energy;
                const ms=(audio+(i-buf.length)/context.sampleRate)*1000;
                const rms=Math.sqrt(energy/width);
                t.peakRms=Math.max(t.peakRms,rms);
                if (rms>audible) t.onset=Math.min(t.onset??Infinity,ms);
            }
            clips.push({...t.start,rms:Math.sqrt(sum/buf.length),peakRms:t.peakRms,onset:t.onset});
        }
        for (let i=tracks.length-1;i>=0;i--) if (tracks[i].ended) tracks.splice(i,1);
        return {master:master.map(fn=>fn()),effects:effects.map(fn=>fn()),voice:voice(),beds:beds(),clips};
    }
    return {read,close:()=>clean.reverse().forEach(fn=>fn())};
}

// A local change of shape is independent of the actor's head motion.
// The greeting rig closes at .011 m (lab/scenes/greeting/face.ts:51,73).
// A fixed smile or a blank head has no speech measurement.
export function speakingShape(actor) {
    if (!actor || actor.enabled===false) return null;
    const mouth=actor.findByName('Mouth');
    if (mouth?.enabled && Number.isFinite(mouth.getLocalScale().y)) return mouth.getLocalScale().y>.011;
    let open=null;
    for (const render of actor.findComponents?.('render')??[]) {
        if (!render.enabled) continue;
        for (const mesh of render.meshInstances) {
            if (!mesh.visible || !mesh.morphInstance) continue;
            const morph=mesh.morphInstance;
            for (const target of morph.morph.targets) {
                if (!/^(jaw|mouth)[_. -]?open$/i.test(target.name)) continue;
                const weight=morph.getWeight(target.name);
                if (Number.isFinite(weight)) open=!!open || weight>0;
            }
        }
    }
    return open;
}

// The drawn card keeps all its tokens, including those in a later part.
// Use the screen and absolute token number (src/captions/card.ts:109–116,201).
export function wordPosition(card) {
    const words=card?.querySelectorAll('.aw-w');
    const lit=card?.querySelector('.aw-w.lit');
    return {wordScreen:Number(words?.[0]?.dataset.s),wordCount:words?.length??0,
        litWord:lit?Number(lit.dataset.i):-1};
}

function speechPicture(actor,line) {
    const card=[...document.querySelectorAll('.aw-caption[data-shown="true"]')].find(c=>c.dataset.line===line);
    const box=card?.getBoundingClientRect(),style=card && getComputedStyle(card);
    const captionShown=!!box && box.width>0 && box.height>0 && box.right>0 && box.left<innerWidth &&
        box.bottom>0 && box.top<innerHeight && style.visibility==='visible' && Number(style.opacity)>0;
    return {...wordPosition(card),captionShown,mouthOpen:speakingShape(actor)};
}

export async function capture(ctx) {
    const {game}=ctx,mix=meters(game),frames=[];
    const startsSince=cursor(game.sound().started),requestsSince=cursor(game.cues.report().played);
    let pose='opening',actor;
    const onDraw=app=>{
        if (app!==ctx.app) return;
        const world=game.morning.read();
        if (!world) return;
        const f=ctx.context(),starts=startsSince(game.sound().started);
        const requests=requestsSince(game.cues.report().played).map(c=>
            c.command===placed && world.clockTower ? {...c,source:[world.clockTower[0],0,world.clockTower[1]]}:c);
        if (f.playing && (!frames.at(-1)?.playing || frames.at(-1)?.line!==f.line))
            actor=cast(app.root).find(n=>n.name.toLowerCase()===f.speaker);
        const speech=f.playing?speechPicture(actor,f.line):{};
        frames.push({...f,...speech,pose,audio:game.audioTime(),...mix.read(starts),starts,requests,listener:world.position});
    };
    ctx.inspector.listeners.add(onDraw);
    try {
        await game.run.jump('town');
        for (let i=0;i<settings.soundDraws;i++) {
            await game.waitFrames(1);
            if (frames.at(-1)?.line==='town.3.02') break;
        }
        // The tower itself supplies the position. The ambient clock clicks at
        // 1.5–3.5 s intervals, full at 6 m, absent at 24 m (ambience.ts).
        const tower=game.morning.read()?.clockTower;
        // Mirrored quarter turns, then the full-volume pose (src/audio/ambience.ts:24–27).
        if (tower) for (const [label,distance,yaw] of [['far',settings.clockFarM,90],['turned',settings.clockFarM,-90],['near',6,-90]]) {
            pose=label;
            game.morning.place([tower[0],0,tower[1]+distance],yaw);
            let request;
            for (let i=0;i<settings.soundDraws;i++) {
                await game.waitFrames(1);
                const f=frames.at(-1);
                if (f?.requests.some(c=>c.command===placed)) request??=f.ms;
                if (request!=null && f.ms-request>=stereoMs) break;
            }
        }
        // The last stereo window may end mid-sentence. Keep reading its words.
        for (let i=0;i<settings.turnDraws && frames.at(-1)?.playing;i++) await game.waitFrames(1);
        return {frames,liveCapture:true,requireClock:true,speechUnfinished:frames.at(-1)?.playing,
            misses:[...game.sound().misses,...game.cues.report().misses]};
    } finally {ctx.inspector.listeners.delete(onDraw);mix.close();}
}

export function hasLevels(f) {
    const level=n=>Number.isFinite(n) && n>=0;
    const pair=a=>Array.isArray(a) && a.length===2 && a.every(level);
    return level(f.voice) && level(f.beds) && pair(f.effects) && pair(f.master);
}

function location(f,c) {
    if (!c.source || !f.listener || !f.camera?.position || !f.camera.forward) return {};
    const [x,,z]=c.source,[cx,,cz]=f.camera.position,[fx,,fz]=f.camera.forward;
    return {expectedSide:Math.sign((z-cz)*fx-(x-cx)*fz),distance:Math.hypot(x-f.listener[0],z-f.listener[2])};
}

// SND-4, standards.md:304–308, greeting/READY.md:522. Compare the RMS
// across each lit word, leaving pauses out. Never pool loud and quiet words.
// Older standalone draw tests have no token indices. There, check each
// sounding draw separately. Real captures always demand the token data.
export function wordLevels(frames,live) {
    const words=new Map();
    const indexed=live || frames.some(f=>'litWord' in f);
    let missing=false;
    for (const f of frames) {
        const voice=f.voiceRms??f.voice,bed=f.background??(f.effects && Math.hypot(f.beds,...f.effects));
        if (![voice,bed].every(v=>Number.isFinite(v) && v>=0)) {missing=true;continue;}
        let key=f.frame;
        if (indexed) {
            const {wordScreen:s,wordCount:n,litWord:i}=f;
            if (f.captionShown===false && !n && voice<=audible) continue;
            if (![s,n,i].every(Number.isInteger) || s<0 || n<=0 || i< -1 || i>=n) {missing=true;continue;}
            for (let j=0;j<n;j++) if (!words.has(s+'.'+j)) words.set(s+'.'+j,{voice:0,bed:0,draws:0});
            if (i<0) continue;
            key=s+'.'+i;
        } else {
            if (voice<=audible) continue;
            words.set(key,{voice:0,bed:0,draws:0});
        }
        const w=words.get(key);
        w.voice+=f.master && Math.max(...f.master)===0?0:voice**2;
        w.bed+=bed**2;
        w.draws++;
    }
    const levels=[];
    for (const [word,w] of words) {
        if (!w.draws) {missing=true;continue;}
        const voice=Math.sqrt(w.voice/w.draws),background=Math.sqrt(w.bed/w.draws);
        levels.push({word,voice,background,clear:voice>background && voice>audible});
    }
    return {indexed,levels,missing:missing || !levels.length,masked:levels.some(w=>!w.clear)};
}

function speechTiming(p,window,onset,heard,clip,failed) {
    p.timingStart=settings.voiceTimingStart;
    if (p.timingStart!=='audibleWords' || !heard) return failed('no reading: audible speech picture');
    const start=window.find(f=>f.mouthOpen===true);
    if (window.some(f=>typeof f.mouthOpen!=='boolean')) failed('no reading: mouth shape');
    else if (!start) failed('mouth never speaks');
    else if (window.every(f=>f.mouthOpen)) failed('mouth held open throughout');
    else {
        p.mouthFrame=start.frame;
        p.mouthLagMs=start.audio*1000-onset;
        if (Math.abs(p.mouthLagMs)>settings.soundFrameMs) failed('mouth out of sync');
    }
    const caption=window.find(f=>f.card===p.what && f.captionShown===true);
    p.captionFrame=caption?.frame;
    if (typeof heard.captionShown!=='boolean') failed('no reading: caption visibility');
    else if (!heard.captionShown || heard.card!==p.what) failed('caption late or missing at speech onset');
    p.edges=clip?.edges;
    if (![p.edges?.first,p.edges?.last].every(Number.isFinite)) failed('no reading: recording edges');
    // Relative -60 dB, independent of the absolute -60 dBFS onset threshold.
    else if (Math.max(p.edges.first,p.edges.last)>10**(-60/20)) failed('recording may be cut off');
}

export default function check(run,spec) {
    const {frames}=run,issues=[],promises=[],starts=[];
    for (const [i,f] of frames.entries()) {
        if (!hasLevels(f) || !Number.isFinite(f.audio)) issues.push('no reading: mix or audio clock');
        if (!Array.isArray(f.starts) || !Array.isArray(f.requests)) issues.push('no reading: mixer or cue log');
        for (const s of f.starts??[]) starts.push({...s,frame:f.frame,ms:f.ms+(s.at-f.audio)*1000});
        if (f.playing && f.line && (!frames[i-1]?.playing || f.line!==frames[i-1].line))
            promises.push({what:f.line,voice:true,frame:f.frame,ms:f.ms,audio:f.audio});
        for (const c of f.requests??[]) promises.push({...c,what:c.command+':'+c.file,frame:f.frame,
            ms:c.at,audio:f.audio+(c.at-f.ms)/1000,pose:f.pose,...location(f,c)});
    }
    if (!promises.length) issues.push('no reading: promised sound');
    const placedCues=new Map();
    for (const p of promises) {
        const failed=reason=>issues.push(p.what+' '+reason);
        const s=starts.find(x=>!x.used && x.what===p.what && x.bus===(p.voice?'voice':'effects'));
        if (!s) {failed('no reading: missing or wrong start');continue;}
        s.used=true;
        p.lagMs=s.ms-p.ms;
        if (!Number.isFinite(p.lagMs)) failed('no reading: cue or start time');
        // Source start times are rounded and can lead postrender by a draw
        // (src/audio/mixer.ts:404). The isolated onset decides SND-1.
        const spatial=p.pan || p.source || p.command===placed;
        const window=[];
        for (const f of frames) {
            if (f.frame<(p.voice?p.frame:s.frame)) continue;
            if (p.voice ? f.line!==p.what || !f.playing : f.ms>=s.ms+(spatial?stereoMs:settings.effectsMs)) break;
            if (hasLevels(f)) window.push(f);
        }
        const level=f=>p.voice?f.voice:Math.max(...f.effects);
        const clip=f=>f.clips?.find(c=>c.what===s.what && c.at===s.at);
        const source=window.map(clip).find(Boolean);
        const isolated=run.liveCapture || window.some(f=>f.clips);
        const onset=Math.min(...window.map(clip).map(c=>c?.onset).filter(Number.isFinite));
        const output=window.find(f=>level(f)>(isolated?0:audible) && Math.max(...f.master)>0 &&
            (!isolated || Number.isFinite(clip(f)?.onset) &&
                (clip(f).peakRms===undefined || clip(f).peakRms>audible)));
        p.busPeak=Math.max(0,...window.map(level));
        p.masterPeak=Math.max(0,...window.map(f=>Math.max(...f.master)));
        if (!output) {
            if (isolated && !source) failed('no reading: isolated source');
            failed('silent');
        } else {
            const heard=isolated?frames.find(f=>f.audio*1000>=onset):output;
            p.heardFrame=heard?.frame;
            p.audibleLagMs=isolated?onset-p.audio*1000:output.ms-p.ms;
            if (p.voice && (run.liveCapture || window.some(f=>'mouthOpen' in f || 'captionShown' in f))) {
                speechTiming(p,window,onset,heard,source,failed);
            } else {
                if (p.voice) p.timingStart='legacy line-only diagnostic';
                if (Math.abs(p.audibleLagMs)>settings.soundFrameMs ||
                    !isolated && Math.abs(p.lagMs)>settings.soundFrameMs) failed('audible onset out of sync');
            }
        }
        if (p.voice) {
            p.words=wordLevels(window,run.liveCapture);
            if (p.words.missing) failed('no reading: word or background mix');
            if (p.words.masked) failed('voice masked');
        }
        if (spatial) {
            if (!Number.isFinite(p.distance) || !p.expectedSide) {
                failed('no reading: independent source side or distance');
                continue;
            }
            const energy=[0,1].map(k=>window.reduce((acc,f)=>acc+f.effects[k]**2,0));
            p.channelEnergy=energy;
            if ((energy[1]-energy[0])*p.expectedSide<=0) failed('wrong louder side');
            p.level=Math.sqrt((energy[0]+energy[1])/Math.max(1,window.length));
            if (!placedCues.has(p.command)) placedCues.set(p.command,[]);
            placedCues.get(p.command).push(p);
        }
    }
    if (run.requireClock && (!promises.some(p=>p.voice) || !placedCues.has(placed)))
        issues.push('no reading: opening speech or placed clock');
    if (run.liveCapture && run.requireClock)
        for (const id of ['town.3.01','town.3.02']) if (!promises.some(p=>p.voice && p.what===id))
            issues.push('no reading: opening line '+id);
    for (const [command,cues] of placedCues) {
        const far=cues.find(p=>!p.pose || p.pose==='far');
        const turned=cues.find(p=>(!p.pose || p.pose==='turned') && p.expectedSide===-far?.expectedSide);
        const near=cues.find(p=>(!p.pose || p.pose==='near') && p.expectedSide===turned?.expectedSide && p.distance<turned.distance);
        if (!far || !turned || !near) issues.push('no reading: '+command+' mirrored views and approach');
        else {
            near.approachGain=near.level-turned.level;
            if (!(near.approachGain>0)) issues.push(command+' no increase on approach');
        }
    }
    if (run.speechUnfinished) issues.push('no reading: complete final line');
    if (run.misses?.length) issues.push('Missing recordings: '+run.misses.join(', '));
    return result(spec,run,{promises,starts,misses:run.misses,frames:frames.length,
        masking:'Compare voice to beds and effects. Confirm words and cue identity by ear.'},issues,frames);
}
