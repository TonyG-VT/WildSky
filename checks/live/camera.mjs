import {result} from '../adapter.mjs';
import {viewReader} from './named.mjs';

export async function play({page,collect}) {
    // Advance to the scripted glance. Sample its entrance and then steer.
    const before=await collect('glance');
    await page.keyboard.down('w');
    try {
        const after=await collect('capture');
        return {...after,frames:[...before.frames,...after.frames],inputMs:before.frames.at(-1).ms};
    } finally { await page.keyboard.up('w'); }
}
async function sample(ctx,count) {
    const view=viewReader(ctx.app,globalThis.pc,true), frames=[];
    for (let i=0;i<count;i++) frames.push(await ctx.step(async f=>{
        const {stats,actors}=await view(f), boy=actors.boy;
        const [x,,z]=f.camera.forward, [u,,v]=boy?.forward??[];
        const angle=Math.atan2(Math.abs(x*v-z*u),x*u+z*v)*180/Math.PI;
        return {frame:f.frame,ms:f.ms,event:f.event,camera:f.camera,glance:f.glance,weight:f.weight,
            position:boy?.position,angle,...stats.boy};
    }));
    return {frames};
}
export async function glance(ctx) {
    for (let i=0;i<100 && ctx.game.captions().line!=='town.3.03';i++) {
        await ctx.game.advance(250);
        await ctx.game.waitFrames(1);
    }
    return sample(ctx,52);
}
export async function capture(ctx) { return sample(ctx,116); }

export default function check(run,spec) {
    const {frames,inputMs}=run,issues=[];
    if (!Number.isFinite(inputMs) || frames.some(f=>!Number.isFinite(f.fraction) || f.fraction<0 || f.fraction>1 ||
        !Number.isFinite(f.angle) || !Number.isFinite(f.weight) || f.glance===undefined))
        issues.push('no reading: player mask, heading or help timing');
    const visible=frames.filter(f=>f.fraction>=.3).length;
    const hidden=frames.filter(f=>!(f.fraction>0)).length;
    if (hidden) issues.push(hidden+' fully hidden or unmeasured draws');
    if (frames.some(f=>f.clipped)) issues.push('Incomplete isolated player mask');
    if (visible<.995*frames.length) issues.push('Player below 30% too often');
    const start=frames.find(f=>f.glance);
    const after=frames.filter(f=>f.ms>inputMs);
    const atInput=frames.filter(f=>f.ms<=inputMs).at(-1);
    const returning=after.find(f=>!f.glance || f.weight<atInput?.weight);
    const settled=after.find(f=>!f.glance && f.angle<=5);
    if (start) {
        if (!settled || settled.ms-start.ms>8000) issues.push('No settled return in the observed help window');
        if (atInput?.glance && (!returning || returning!==after[0])) issues.push('Movement did not start return immediately');
        if (frames.some(f=>f.skippable===false || f.controls===false)) issues.push('Help cannot be interrupted');
    } else if (inputMs!=null) issues.push('Help was not observed');
    return result(spec,run,{draws:frames.length,visible,hidden,ratio:visible/frames.length,
        helpMs:settled && start?settled.ms-start.ms:null,inputMs,
        firstReturnMs:returning?returning.ms-inputMs:null,settledMs:settled?settled.ms-inputMs:null},issues,frames);
}
