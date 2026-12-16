import {result} from '../adapter.mjs';
import {meters} from './sound.mjs';
import {cast} from '../motion/reader.mjs';
export {route,play} from './sound.mjs';

export async function capture(ctx) {
    const {app,game}=ctx,frames=[],mix=meters(game);
    let last=game.sound().started.length,castNow;
    const draw=a=>{
        if (a!==app || !game.morning.read()) return;
        const f=ctx.context(),s=game.sound().started;
        if (!castNow?.length) castNow=cast(app.root);
        const facing=castNow.map(n=>[n.name,n.forward.x,n.forward.z]);
        frames.push({...f,voiceRms:mix.read().voice,audio:game.audioTime(),facing,
            starts:s.slice(last).filter(s=>s.bus==='voice')});
        last=s.length;
    };
    ctx.inspector.listeners.add(draw);
    try {
        await game.run.jump('town');
        const t=game.now();
        while (game.now()-t<15000 && frames.length<1500) {
            await game.waitFrames(1);
            if (frames.at(-1)?.line==='town.3.03') break;
        }
        return {frames};
    } finally {ctx.inspector.listeners.delete(draw);mix.close();}
}

export default function check(run,spec) {
    const issues=[],turns=[],frames=run.frames;
    let turn,previous;
    for (const f of frames) {
        if (!Number.isFinite(f.voiceRms) || !Number.isFinite(f.audio) || !Array.isArray(f.starts))
            issues.push('no reading: voice level, clock or starts');
        if (![f.voices,f.cards].every(n=>Number.isInteger(n) && n>=0) ||
            ![f.cut,f.choice,f.buried,f.playing].every(v=>typeof v==='boolean'))
            issues.push('no reading: voice count, captions, choice, cut or masking');
        const line=f.playing ? f.line : null;
        if (f.playing && (!line || !f.card || !Number.isFinite(f.listenerDot)))
            issues.push('no reading: active line, caption or listener');
        if (turn && turn.line!==line) {
            const signal=run.events?.find(e=>e.event && e.event===turn.event && e.cause==='line.ended');
            turn.endMs=signal?.ms??f.ms;
            turn.endFrame=f.frame;
            turn.endSource=signal?'line.ended':'first draw no longer playing';
            previous=turn;
            turn=null;
        }
        if (line && !turn) {
            turn={line,frame:f.frame,ms:f.ms,event:f.event,peak:0,starts:0};
            if (previous) turn.gapMs=f.ms-previous.endMs;
            turns.push(turn);
        }
        if (turn) {
            turn.peak=Math.max(turn.peak,f.voiceRms);
            turn.starts+=(f.starts??[]).length;
            if (turn.gapMs<0 || (f.starts??[]).length>1 || turn.starts>1 ||
                (f.starts??[]).some(s=>previous && (f.ms+(s.at-f.audio)*1000)<previous.endMs-16.67))
                issues.push('Overlapping voice starts near '+line);
        }
        if (f.voices>1 || f.cards>1) issues.push('Stacked lines');
        if (f.card && f.choice) issues.push('Caption and choice share a draw');
        if (f.card && turn) {
            if (!Number.isFinite(f.cardTop)) issues.push('No measured caption position');
            else {
                turn.cardTop??=f.cardTop;
                if (turn.cardTop!==f.cardTop) issues.push('Caption moved within '+line);
            }
        }
        if (f.buried || f.cut && (f.card || f.playing)) issues.push('Buried cue or incomplete cut');
    }
    if (turns.length<2) issues.push('No complete hand-off between speakers');
    for (const t of turns.filter(t=>t.endMs!=null)) {
        if (!t.starts || !(t.peak>0)) issues.push(t.line+' lacks a voice start or measured voice');
    }
    const paired=turns.filter(t=>t.endMs!=null);
    if (!paired.length) issues.push('No observed end');
    return result(spec,run,{turns,closed:paired.length},issues,frames);
}
