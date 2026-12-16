import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';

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
const audible=10**(-60/20);
const stereoMs=300;
const placed='orin-clock-click';

export function meters(game) {
    const taps=game.soundTaps();
    if (!taps) throw Error('no reading: live mix');
    const clean=[],context=taps.master.context;
    function attach(node,out=0) {
        const analyser=context.createAnalyser();
        analyser.fftSize=2048;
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
        const t={};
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
            if (t) t.start=s;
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
                if (rms>audible) t.onset=Math.min(t.onset??Infinity,ms);
            }
            clips.push({...t.start,rms:Math.sqrt(sum/buf.length),onset:t.onset});
        }
        for (let i=tracks.length-1;i>=0;i--) if (tracks[i].ended) tracks.splice(i,1);
        return {master:master.map(fn=>fn()),effects:effects.map(fn=>fn()),voice:voice(),beds:beds(),clips};
    }
    return {read,close:()=>clean.reverse().forEach(fn=>fn())};
}

export async function capture(ctx) {
    const {game}=ctx,mix=meters(game),frames=[];
    const startsSince=cursor(game.sound().started),requestsSince=cursor(game.cues.report().played);
    let pose='opening';
    const onDraw=app=>{
        if (app!==ctx.app) return;
        const world=game.morning.read();
        if (!world) return;
        const f=ctx.context(),starts=startsSince(game.sound().started);
        const requests=requestsSince(game.cues.report().played).map(c=>
            c.command===placed && world.clockTower ? {...c,source:[world.clockTower[0],0,world.clockTower[1]]}:c);
        frames.push({...f,pose,audio:game.audioTime(),...mix.read(starts),starts,requests,listener:world.position});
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
        if (tower) for (const [label,distance,yaw] of [['far',18,90],['turned',18,-90],['near',6,-90]]) {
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
        return {frames,requireClock:true,misses:[...game.sound().misses,...game.cues.report().misses]};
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
        if (Math.abs(s.frame-p.frame)>1 || Math.abs(p.lagMs)>16.67) failed('logged out of sync');
        const spatial=p.pan || p.source || p.command===placed;
        const window=[];
        for (const f of frames) {
            if (f.frame<s.frame) continue;
            if (p.voice ? f.line!==p.what && f.frame>p.frame : f.ms>=s.ms+(spatial?stereoMs:settings.effectsMs)) break;
            if (hasLevels(f)) window.push(f);
        }
        const level=f=>p.voice?f.voice:Math.max(...f.effects);
        const clip=f=>f.clips?.find(c=>c.what===s.what && c.at===s.at);
        const heard=window.find(f=>level(f)>audible && Math.max(...f.master)>0 &&
            (f.clips===undefined || Number.isFinite(clip(f)?.onset)));
        p.busPeak=Math.max(0,...window.map(level));
        p.masterPeak=Math.max(0,...window.map(f=>Math.max(...f.master)));
        if (!heard) {
            if (window.some(f=>f.clips) && !window.some(clip)) failed('no reading: isolated source');
            failed('silent');
        } else {
            p.audibleLagMs=clip(heard)?.onset!=null?clip(heard).onset-p.audio*1000:heard.ms-p.ms;
            if (Math.abs(p.audibleLagMs)>16.67 || Math.abs(heard.frame-p.frame)>1) failed('audible onset out of sync');
        }
        if (p.voice && !window.some(f=>level(f)>Math.hypot(f.beds,...f.effects))) failed('voice masked');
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
    if (run.misses?.length) issues.push('Missing recordings: '+run.misses.join(', '));
    return result(spec,run,{promises,starts,misses:run.misses,frames:frames.length,
        masking:'Compare voice to beds and effects. Confirm words and cue identity by ear.'},issues,frames);
}
