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
    game.morning.place([-64,0,6.2],180);
    for (let i=0;i<settings.actionWaitDraws && !game.town.state().beaPromptVisible;i++) await game.waitFrames(1);
    const before=game.town.state(),frames=[],followUp=[],mix=meters(game);
    const startsSince=cursor(game.sound().started);
    let input;
    const click=e=>{
        if (!e.target.closest(reply)) return;
        if (input) {input.repeat=true;return;}
        input={frame:ctx.draw(),ms:game.now(),received:performance.now(),audio:game.audioTime(),binding:'click',
            shown:game.town.state().beaPromptVisible,trusted:e.isTrusted,contact:[e.clientX,e.clientY]};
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
            frames.push({...sample,wall,starts,sound,tapRms:clip?.rms??(sound?null:0),
                tapLagMs:clip?.onset==null?null:clip.onset-input.audio*1000,
                masterRms:Math.max(...levels.master),effectRms:Math.max(...levels.effects),
                change:input.shown && !state.beaPromptVisible && !document.querySelector(reply)?.getClientRects().length,
                reaction:sample.scaleTips>before.stage.scaleTips || sample.speaking==='town.3.10c'});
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
        ![f.sound,f.change,f.reaction].every(v=>typeof v==='boolean')))
        issues.push('no reading: tap level, mix or visible response');
    if (!input?.accepted || !input.shown) issues.push('Binding did not commit');
    if (input?.early || input?.repeat || run.effects!==1) issues.push('Lost or duplicate effect');
    if (!followUp?.length || typeof run.stored!=='boolean' || typeof run.saved!=='boolean' ||
        typeof followUp.at(-1)?.saved!=='boolean') issues.push('no reading: completed save and follow-up');
    else if (!run.saved || !run.stored || !followUp.at(-1).saved) {
        if (followUp.at(-1).playing || followUp.at(-1).speaking) issues.push('no reading: reply unfinished');
        else issues.push('Missing saved answer');
    }
    for (const channel of ['sound','change','reaction']) {
        const f=frames.find(f=>f[channel] && (channel!=='sound' ||
            f.tapRms>0 && f.masterRms>0 && (f.effectRms===undefined || f.effectRms>0)));
        if (!f || !input) {
            issues.push('Missing '+channel+(channel==='sound'?' or silent tap':''));
            continue;
        }
        const dt=f.wall!=null?f.wall-input.received:f.ms-input.ms,draws=f.frame-input.frame;
        response[channel]={draws,ms:dt};
        if (!(dt>=0 && dt<=16.67 && draws>=0 && draws<=1)) issues.push('Late or early '+channel);
        if (channel==='sound' && f.wall!=null) {
            response.sound.tapLagMs=f.tapLagMs;
            if (!Number.isFinite(f.tapLagMs)) issues.push('no reading: audible tap onset');
            else if (f.tapLagMs<0 || f.tapLagMs>16.67) issues.push('Late or early tap onset');
        }
    }
    return result(spec,run,{input,response,effects:run.effects,saved:run.saved,stored:run.stored,followUp},issues,frames);
}
