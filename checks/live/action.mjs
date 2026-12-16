import {result} from '../adapter.mjs';

export async function play({page,collect}) {
    await page.keyboard.press('Shift');
    return collect();
}

export async function capture(ctx) {
    const {game}=ctx;
    const early=game.town.answerBea();
    game.morning.place([-64,0,6.2],180);
    for (let i=0;i<20 && !game.town.state().beaPromptVisible;i++) {
        await game.advance(600);
        await game.waitFrames(1);
    }
    const before=game.town.state(), start=game.sound().started.length;
    const input={frame:ctx.draw(),ms:game.now(),binding:'town.answerBea',shown:before.beaPromptVisible,early};
    input.accepted=game.town.answerBea();
    input.repeat=game.town.answerBea();
    const frames=[];
    for (let i=0;i<8;i++) frames.push(await ctx.step(f=>{
        const state=game.town.state(), starts=game.sound().started.slice(start);
        return {frame:f.frame,ms:f.ms,event:f.event,line:f.line,starts,
            sound:starts.some(s=>s.what.startsWith('screen-tap:') || s.what==='town.3.10b'),
            change:input.shown && !state.beaPromptVisible,
            reaction:state.stage.scaleTips>before.stage.scaleTips || state.speaking==='town.3.10c',
            scaleTips:state.stage.scaleTips};
    }));
    for (let i=0;i<20 && !game.town.state().save.bea.aloneAnswered;i++) await game.advance(800);
    const state=game.town.state();
    return {frames,input,effects:state.spoken.slice(before.spoken.length).filter(s=>s.line==='town.3.10b').length,
        saved:state.save.bea.aloneAnswered};
}

export default function check(run,spec) {
    const {input,frames}=run,issues=[],response={};
    if (!input?.binding || !Number.isFinite(input.frame) || !Number.isFinite(input.ms))
        issues.push('no reading: binding or page receipt');
    if (frames.some(f=>!Number.isFinite(f.tapRms) || !Number.isFinite(f.masterRms) ||
        ![f.sound,f.change,f.reaction].every(v=>typeof v==='boolean')))
        issues.push('no reading: tap level, mix or visible response');
    if (!input?.accepted || !input.shown) issues.push('Binding did not commit');
    if (input?.early || input?.repeat || run.effects!==1 || !run.saved) issues.push('Lost or duplicate effect');
    for (const channel of ['sound','change','reaction']) {
        const f=frames.find(f=>f[channel]);
        if (!f || !input) { issues.push('Missing '+channel); continue; }
        const dt=f.ms-input.ms,draws=f.frame-input.frame;
        response[channel]={draws,ms:dt};
        if (!(dt>=0 && dt<=16.67 && draws>=0 && draws<=1)) issues.push('Late or early '+channel);
    }
    for (const e of run.events??[]) if (e.kind==='beat.enter') {
        const channels=e.applications.map(a=>a.channel);
        if (e.applications.some(a=>a.event!==e.id) || channels.length!==new Set(channels).size ||
            ['camera','animation','sound','caption','input'].some(c=>!channels.includes(c))) issues.push('Unmatched applications on '+e.id);
    }
    return result(spec,run,{input,response,effects:run.effects,saved:run.saved},issues,frames);
}
