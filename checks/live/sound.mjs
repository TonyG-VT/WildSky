import {result} from '../adapter.mjs';

export const route={real:true};
export async function play({page,collect}) {
    // Wake the game's own mixer with an ordinary key before entering town.
    await page.keyboard.press('Shift');
    await page.waitForFunction(()=>!!window.__game.soundTaps());
    return collect();
}

export function meters(game) {
    const taps=game.soundTaps();
    if (!taps) throw Error('No live mix to read');
    const clean=[],context=taps.master.context;
    function attach(node,out=0) {
        const analyser=context.createAnalyser();
        analyser.fftSize=1024;
        node.connect(analyser,out);
        clean.push(()=>node.disconnect(analyser));
        const buffer=new Float32Array(analyser.fftSize);
        return ()=>{
            analyser.getFloatTimeDomainData(buffer);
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
    return {read:()=>({master:master.map(fn=>fn()),effects:effects.map(fn=>fn()),voice:voice(),beds:beds()}),
        close:()=>clean.reverse().forEach(fn=>fn())};
}

export async function capture(ctx) {
    const {game}=ctx,mix=meters(game),frames=[];
    let last=game.sound().started.length,requests=game.cues.report().played.length;
    const onDraw=app=>{
        if (app!==ctx.app || !game.morning.read()) return;
        const f=ctx.context(),sound=game.sound(),played=game.cues.report().played;
        frames.push({...f,audio:game.audioTime(),...mix.read(),starts:sound.started.slice(last),requests:played.slice(requests)});
        last=sound.started.length;
        requests=played.length;
    };
    ctx.inspector.listeners.add(onDraw);
    try {
        await game.run.jump('town');
        const t=game.now();
        while (game.now()-t<5500 && frames.length<600) await game.waitFrames(1);
        return {frames,misses:game.sound().misses};
    } finally {ctx.inspector.listeners.delete(onDraw);mix.close();}
}

// Each promise consumes a separate start. Keep audio seconds separate from
// game milliseconds. A nonzero master alone could be just the music bed.
export function hasLevels(f) {
    const level=n=>Number.isFinite(n) && n>=0;
    const pair=a=>Array.isArray(a) && a.length===2 && a.every(level);
    return level(f.voice) && level(f.beds) && pair(f.effects) && pair(f.master);
}

export default function check(run,spec) {
    const {frames}=run,issues=[],promises=[],starts=[];
    for (const [i,f] of frames.entries()) {
        if (!hasLevels(f) || !Number.isFinite(f.audio)) issues.push('no reading: mix or audio clock');
        if (!Array.isArray(f.starts) || !Array.isArray(f.requests)) issues.push('no reading: mixer or cue log');
        for (const s of f.starts??[]) starts.push({...s,frame:f.frame,ms:f.ms+(s.at-f.audio)*1000});
        if (f.line && f.line!==frames[i-1]?.line) promises.push({what:f.line,voice:true,frame:f.frame,ms:f.ms});
        for (const c of f.requests??[]) promises.push({...c,what:c.command+':'+c.file,frame:f.frame,ms:c.at});
    }
    if (!promises.length) issues.push('No promised sound observed');
    for (const p of promises) {
        const failed=reason=>issues.push(p.what+' '+reason);
        const s=starts.find(x=>!x.used && x.what===p.what && (!p.voice || x.bus==='voice'));
        if (!s) {failed('missing or wrong start');continue;}
        s.used=true;
        p.lagMs=s.ms-p.ms;
        if (Math.abs(s.frame-p.frame)>1 || Math.abs(p.lagMs)>16.67) failed('out of sync');
        const window=frames.filter(f=>f.frame>=s.frame && (p.voice?f.line===p.what:f.ms<=s.ms+100));
        const peak=fn=>Math.max(0,...window.map(fn));
        p.busPeak=peak(f=>p.voice?f.voice:Math.max(...(f.effects??[])));
        p.masterPeak=peak(f=>Math.max(...(f.master??[])));
        if (!p.busPeak || !p.masterPeak || window.some(f=>f.masked)) failed('silent or masked');
        if (p.pan && (!Number.isFinite(p.expectedSide) || !Number.isFinite(p.approachGain)))
            failed('no reading: independent source side or approach');
        if (p.pan && window.length) {
            const energy=[0,1].map(k=>window.reduce((acc,f)=>acc+f.effects?.[k]**2,0));
            p.channelEnergy=energy;
            if ((energy[1]-energy[0])*p.expectedSide<=0) failed('wrong louder side');
        }
        if (p.approachGain!=null && !(p.approachGain>0)) failed('no increase on approach');
    }
    if (run.misses?.length) issues.push('Missing recordings: '+run.misses.join(', '));
    return result(spec,run,{promises,starts,misses:run.misses,frames:frames.length,
        masking:'Verify words and cue identity by ear. Shared buses cannot isolate simultaneous sounds.'},issues,frames);
}
