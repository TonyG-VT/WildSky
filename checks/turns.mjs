import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {meters,cursor,hasLevels} from './sound.mjs';
import {cast} from '../test/checks/support/motion/reader.mjs';
export {route,play} from './sound.mjs';

// Owner's Slow choice, STG-4 (standards.md:470,563). Compare the two
// audible edges at -40 dBFS on the audio clock, never the caption gap.
const threshold=10**(-40/20),slowMs=1290;

function attention(nodes,speaker,listener) {
    const find=id=>nodes.find(n=>n.name.toLowerCase()===id);
    const from=find(speaker),to=find(listener);
    if (!from?.enabled || !to?.enabled) return {listener};
    const direction=to.getPosition().clone().sub(from.getPosition());
    direction.y=0;
    if (!direction.length()) return {listener};
    return {listener,listenerDot:to.forward.dot(direction.normalize()),facing:[to.forward.x,to.forward.z]};
}

export async function capture(ctx) {
    const {app,game}=ctx,frames=[],mix=meters(game);
    const startsSince=cursor(game.sound().started);
    const listeners={'town.3.01':'rafi','town.3.02':'tassel','town.3.03':'skywright'};
    let nodes=[],latest;
    const draw=a=>{
        if (a!==app || !game.morning.read()) return;
        const f=ctx.context(),starts=startsSince(game.sound().started),levels=mix.read(starts);
        const clips=levels.clips.filter(c=>c.bus==='voice'),prev=frames.at(-1);
        if (f.playing && prev?.line!==f.line) nodes=cast(app.root);
        const gaze=attention(nodes,f.speaker,listeners[f.line]);
        const entry=ctx.log.current();
        const cut=entry?.kind==='release' && latest!==entry.id && !entry.keepClip;
        latest=entry?.id;
        const cards=[...document.querySelectorAll('.aw-caption[data-shown="true"]')].filter(c=>c.getClientRects().length);
        const card=cards[0];
        const cardSlide=card?new DOMMatrixReadOnly(getComputedStyle(card).transform).m42:null;
        const reaction=gaze.facing && prev?.listener===gaze.listener && prev.facing ?
            gaze.listenerDot>prev.listenerDot && gaze.facing.some((v,k)=>v!==prev.facing[k]):false;
        frames.push({...f,...gaze,reaction,cut,voiceRms:levels.voice,audio:game.audioTime(),
            cards:cards.length,cardSlide,cardTop:card?.getBoundingClientRect().top,
            voices:clips.filter(c=>c.rms>threshold).length,clips,
            background:Math.hypot(levels.beds,...levels.effects),
            buried:hasLevels(levels)?levels.voice>threshold && Math.max(...levels.master)===0:null,
            starts:starts.filter(s=>s.bus==='voice')});
    };
    ctx.inspector.listeners.add(draw);
    try {
        await game.run.jump('town');
        for (let i=0;i<settings.turnDraws;i++) {
            await game.waitFrames(1);
            const last=frames.at(-1);
            if (last?.line==='town.3.03' && last.voiceRms>threshold) break;
        }
        return {frames,expected:['town.3.01','town.3.02','town.3.03']};
    } finally {ctx.inspector.listeners.delete(draw);mix.close();}
}

export default function check(run,spec) {
    const issues=[],turns=[],frames=run.frames;
    let turn,previous,last,sounding;
    for (const f of frames) {
        const starts=f.starts??[];
        if (!Number.isFinite(f.voiceRms) || !Number.isFinite(f.audio) || !Array.isArray(f.starts))
            issues.push('no reading: voice level, clock or starts');
        if (![f.voices,f.cards].every(n=>Number.isInteger(n) && n>=0) ||
            ![f.cut,f.choice,f.buried,f.playing].every(v=>typeof v==='boolean'))
            issues.push('no reading: voice count, captions, choice, cut or masking');
        const line=f.playing?f.line:null;
        if (f.playing && (!line || f.card!==line || !f.cards || !Number.isFinite(f.listenerDot) ||
            typeof f.reaction!=='boolean')) issues.push('no reading: active line, caption or listener reaction');
        if (line && f.listenerDot<=0) issues.push(line+' listener turned away');
        // Bound the end of each audible run by its first quiet draw.
        // Subsequent pauses belong to the current turn, never its predecessor.
        if (sounding && (f.voiceRms<=threshold || line!==sounding.line)) {
            sounding.heardThroughMs=f.audio*1000;
            sounding=null;
        }
        if (turn && turn.line!==line) {
            const signal=run.events?.find(e=>e.event && e.event===turn.event && e.cause==='line.ended');
            if (run.runnerAttached && !signal && !f.cut) issues.push('no reading: runner line end '+turn.line);
            turn.endMs=signal?.ms??f.ms;
            turn.endSource=signal?'line.ended':'first draw no longer playing';
            if (last?.cardSlide>0) issues.push('Caption moved throughout '+turn.line);
            turn.endFrame=f.frame;
            previous=turn;
            turn=null;
        }
        if (line && !turn) {
            turn={line,frame:f.frame,ms:f.ms,event:f.event,peak:0,starts:0,listener:f.listener,reaction:false};
            if (previous) {
                turn.gapMs=f.ms-previous.endMs;
                if (previous.listener && previous.listener===f.speaker) previous.reaction=true;
            }
            turns.push(turn);
        }
        if (turn) {
            turn.peak=Math.max(turn.peak,f.voiceRms);
            turn.reaction ||= f.reaction;
            turn.starts+=starts.length;
            if (turn.gapMs<0 || turn.starts>1 ||
                starts.some(s=>previous && f.ms+(s.at-f.audio)*1000<previous.endMs-16.67))
                issues.push('Overlapping voice starts near '+line);
            if (starts.some(s=>s.what!==line)) issues.push('Wrong voice on '+line);
            if (f.clips && starts.some(s=>!f.clips.some(c=>c.what===s.what && c.at===s.at)))
                issues.push('no reading: isolated voice '+line);
            if (f.voiceRms>threshold && (f.clips?f.clips.some(c=>c.what===line && c.rms>0):true)) {
                turn.firstAudioMs??=f.audio*1000;
                if (f.voiceRms>f.background) turn.clear=true;
                turn.heardThroughMs=f.audio*1000;
                sounding=turn;
            }
            if (!Number.isFinite(f.cardTop) || !Number.isFinite(f.cardSlide))
                issues.push('no reading: caption position or entry transform');
            if (Number.isFinite(f.cardTop)) {
                // Discount the measured CSS transform only while it enters,
                // still testing the card's layout during the transition.
                const top=Math.round(f.cardTop-(f.cardSlide??0));
                turn.cardTop??=top;
                if (top!==turn.cardTop || f.cardSlide<0 ||
                    (f.cardSlide && f.ms-turn.ms>settings.captionEntryMs) ||
                    (last?.line===line && f.cardSlide>last.cardSlide)) issues.push('Caption moved within '+line);
            }
        } else if (starts.length) issues.push('Voice starts without a turn');
        if (f.voices>1 || f.cards>1) issues.push('Stacked lines');
        if (f.cards && f.choice) issues.push('Caption and choice share a draw');
        if (f.buried || f.cut && (f.cards || f.playing || f.voices)) issues.push('Buried cue or incomplete cut');
        last=f;
    }
    if (turns.length<2) issues.push('no reading: no hand-off between speakers');
    for (const id of run.expected??[]) if (!turns.some(t=>t.line===id))
        issues.push('no reading: turn '+id);
    for (const [i,t] of turns.entries()) {
        if (!t.starts || !Number.isFinite(t.firstAudioMs)) issues.push('no reading: '+t.line+' voice start or measured voice');
        if (t.endMs!=null && !t.clear) issues.push(t.line+' buried or no reading: background mix');
        if (!i) continue;
        const before=turns[i-1];
        if (!before.reaction) issues.push('No listener reaction to '+before.line);
        t.audibleGapMs=t.firstAudioMs-before.heardThroughMs;
        if (!Number.isFinite(t.audibleGapMs)) issues.push('no reading: audible hand-off');
        else if (t.audibleGapMs<slowMs) issues.push('Below slow talk pace before '+t.line);
    }
    const paired=turns.filter(t=>t.endMs!=null);
    if (!paired.length) issues.push('no reading: observed end');
    return result(spec,run,{turns,closed:paired.length},issues,frames);
}
