import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {meters,cursor} from './sound.mjs';

export const route={real:true,persist:true};
const reply='[data-reply="bea-who-me"]';

export async function play({page,collect}) {
    await page.keyboard.press('Shift');
    await page.waitForFunction(()=>!!window.__game.soundTaps());
    const {shown}=await collect('arm');
    if (shown) await page.locator(reply).click();
    return collect();
}

// Listen before clicking. A frame can be drawn before Playwright's click
// promise resolves. FBK-1/P3 times the receipt in this page.
export async function arm(ctx) {
    const {game}=ctx;
    await game.run.jump('town');
    // Bea's approach in test/browser/part-town.browser.test.ts:156–168.
    game.morning.place([-64,0,6.2],180);
    for (let i=0;i<settings.actionWaitDraws && !game.town.state().beaPromptVisible;i++) await game.waitFrames(1);
    const before=game.town.state(),frames=[],followUp=[],mix=meters(game);
    const startsSince=cursor(game.sound().started);
    let input;
    const click=e=>{
        if (!e.target.closest(reply)) return;
        if (input) {input.repeat=true;return;}
        // Read in capture phase, before prompt.ts:30–37 hides the button
        // and invokes the reply. A premature effect can predate the click.
        const received=performance.now(),audio=game.audioTime(),state=game.town.state();
        const early=!state.beaPromptVisible || !state.save.bea.alonePrompted || state.save.bea.aloneAnswered ||
            state.stage.scaleTips!==before.stage.scaleTips ||
            state.spoken.slice(before.spoken.length).some(s=>s.line==='town.3.10b');
        input={frame:ctx.draw(),ms:game.now(),received,audio,binding:'click',early,scaleTips:state.stage.scaleTips,
            shown:state.beaPromptVisible,trusted:e.isTrusted,contact:[e.clientX,e.clientY]};
    };
    const draw=app=>{
        if (app!==ctx.app || !input) return;
        const wall=performance.now(),f=ctx.context(),state=game.town.state();
        const sample={frame:f.frame,ms:f.ms,event:f.event,line:f.line,playing:f.playing,
            speaking:state.speaking,scaleTips:state.stage.scaleTips,saved:state.save.bea.aloneAnswered};
        const starts=startsSince(game.sound().started),levels=mix.read(starts);
        if (frames.length<settings.actionDraws) {
            const clip=levels.clips.find(s=>s.what.startsWith('screen-tap:'));
            const sound=starts.some(s=>s.what.startsWith('screen-tap:')) || !!clip;
            frames.push({...sample,wall,starts,sound,tapRms:clip?.peakRms??(sound?null:0),
                tapLagMs:clip?.onset==null?null:clip.onset-input.audio*1000,
                masterRms:Math.max(...levels.master),effectRms:Math.max(...levels.effects),
                change:input.shown && !state.beaPromptVisible && !document.querySelector(reply)?.getClientRects().length,
                reaction:sample.scaleTips>input.scaleTips || sample.speaking==='town.3.10c'});
        }
        followUp.push(sample);
    };
    window.addEventListener('click',click,true);
    ctx.inspector.listeners.add(draw);
    ctx.answer={before,frames,followUp,get input(){return input;},close(){
        window.removeEventListener('click',click,true);
        ctx.inspector.listeners.delete(draw);
        mix.close();
    }};
    return {shown:before.beaPromptVisible};
}

export async function capture(ctx) {
    const {game,answer}=ctx,{before,input,frames,followUp}=answer;
    try {
        for (let i=0;input && i<settings.actionWaitDraws;i++) {
            if (followUp.at(-1)?.saved && frames.length>=settings.actionDraws) break;
            await game.waitFrames(1);
        }
        await game.save.settled();
        const state=game.town.state(),stored=(await game.save.stored())?.sections?.town?.bea?.aloneAnswered;
        const effects=state.spoken.slice(before.spoken.length).filter(s=>s.line==='town.3.10b').length;
        if (input) input.accepted=!state.beaPromptVisible && effects>0;
        return {frames,input,effects,followUp,saved:state.save.bea.aloneAnswered,stored};
    } finally {answer.close();}
}

export default function check(run,spec) {
    const {input,frames,followUp}=run,issues=[],response={};
    if (input?.binding!=='click' || !input.trusted || !Number.isFinite(input.frame) || !Number.isFinite(input.ms))
        issues.push('no reading: trusted binding or page receipt');
    if (frames.some(f=>!Number.isFinite(f.tapRms) || !Number.isFinite(f.masterRms) ||
        (run.liveCapture && !Number.isFinite(f.effectRms)) ||
        ![f.sound,f.change,f.reaction].every(v=>typeof v==='boolean')))
        issues.push('no reading: tap level, mix or visible response');
    if (!input?.accepted || !input.shown) issues.push('Binding did not commit');
    if (input?.early) issues.push('Early reply or effect before the prompt was ready');
    if (input?.repeat || run.effects!==1) issues.push('Lost or duplicate effect');
    // shared.ts:379–390 tips once before the prompt on a fresh visit.
    // Old captures recorded only that route. Live checks must measure the
    // count at receipt, then see exactly one more (shared.ts:279–292).
    const tips=[...frames,...(followUp??[])].map(f=>f.scaleTips);
    const baseline=input?.scaleTips??1;
    if (run.liveCapture && (typeof input?.early!=='boolean' || !Number.isSafeInteger(input?.scaleTips) ||
        !tips.every(Number.isSafeInteger))) issues.push('no reading: prompt eligibility or scale tips');
    else if (tips.some(Number.isSafeInteger)) {
        if (tips.some(t=>t>baseline+1)) issues.push('Lost or duplicate scale tip');
        else if (tips.at(-1)!==baseline+1) issues.push('Missing scale tip');
    }
    if (!followUp?.length || typeof run.stored!=='boolean' || typeof run.saved!=='boolean' ||
        typeof followUp.at(-1)?.saved!=='boolean') issues.push('no reading: completed save and follow-up');
    else if (!run.saved || !run.stored || !followUp.at(-1).saved) {
        if (followUp.at(-1).playing || followUp.at(-1).speaking) issues.push('no reading: reply unfinished');
        else issues.push('Missing saved answer');
    }
    for (const channel of ['sound','change','reaction']) {
        // follow-sound/READY.md:59. Use the isolated tap's loudest 1 ms
        // bin. The effects bus can also be carrying an unrelated cue.
        const f=frames.find(f=>f[channel] && (channel!=='sound' ||
            f.tapRms>settings.audibleRms && f.masterRms>0 && (f.effectRms===undefined || f.effectRms>0)));
        if (!f || !input) {
            issues.push('Missing '+channel+(channel==='sound'?' or silent tap':''));
            continue;
        }
        const dt=f.wall!=null?f.wall-input.received:f.ms-input.ms,draws=f.frame-input.frame;
        response[channel]={draws,ms:dt};
        // FBK-1, standards.md:161, times every response from page receipt.
        if (!(dt>=0 && dt<=settings.soundFrameMs && draws>=0 && draws<=1)) issues.push('Late or early '+channel);
        if (channel==='sound' && f.wall!=null) {
            response.sound.tapLagMs=f.tapLagMs;
            if (!Number.isFinite(f.tapLagMs)) issues.push('no reading: audible tap onset');
            else if (f.tapLagMs<0 || f.tapLagMs>settings.soundFrameMs) issues.push('Late or early tap onset');
        }
    }
    return result(spec,run,{input,response,effects:run.effects,saved:run.saved,stored:run.stored,followUp},issues,frames);
}
