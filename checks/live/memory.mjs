import {settings} from '../settings.mjs';
import {result} from '../adapter.mjs';
export const route={real:true,persist:true};

function state(game,stored) {
    const town=game.town?.state()?.save;
    const progress=s=>s && {orin:s.orin?.alone,bea:s.bea?.aloneAnswered,prompt:s.bea?.alonePrompted,
        scaffold:s.scaffoldSoloCount};
    return {saveKind:game.save.kind,part:game.run.state().current,resumed:game.run.state().resumed,
        progress:progress(town),stored:progress(stored?.sections?.town),
        credits:stored?.sections?.gearlingLessons?.state?.roost?.acceptedArrivalIds??[]};
}

export async function capture(ctx) {
    const {game,app}=ctx;
    await game.run.jump('town');
    game.morning.place([-78,0,11.5],-90);
    const frames=[];
    // frameupdate is real time before the game clock clamps a long draw.
    const tick=dt=>frames.push({frame:ctx.draw()+1,ms:game.now(),dt});
    app.on('frameupdate',tick);
    const start=game.now();
    try {
        while (game.now()-start<settings.memoryMaxMs && frames.length<settings.memoryDraws) {
            await game.waitFrames(1);
            if (game.now()-start>=settings.memoryMinMs && game.town.state().save.orin.alone) break;
        }
    } finally {app.off('frameupdate',tick);}
    await game.save.settled();
    return {frames,before:state(game,await game.save.stored())};
}

export async function resume(ctx) {
    await ctx.game.waitFrames(2);
    await ctx.game.save.settled();
    return {after:state(ctx.game,await ctx.game.save.stored()),resumeFrame:ctx.draw(),resumeMs:ctx.game.now()};
}

export async function play({page,collect,ready,loadMs}) {
    await page.keyboard.press('Shift');
    const before=await collect();
    const start=performance.now();
    await page.reload({waitUntil:'domcontentloaded'});
    await ready();
    const reloadMs=performance.now()-start;
    const after=await collect('resume');
    return {...before,...after,loadMs,reloadMs,events:[...before.events,...after.events],
        errors:[...before.errors,...after.errors],conditions:'Cold Chromium diagnostic'};
}

export default function check(run,spec) {
    const {before,after,frames}=run,issues=[];
    const times=frames.map(f=>f.dt).sort((a,b)=>a-b);
    const under=ms=>times.filter(t=>t<ms).length/times.length;
    const fps=times.length*1000/times.reduce((sum,t)=>sum+t,0);
    const p=q=>times[Math.ceil(q*times.length)-1];
    if (!times.every(t=>t>0 && Number.isFinite(t)) || !Number.isFinite(fps)) issues.push('no reading: frame timings');
    if (under(17)<.95 || under(20)<.99) issues.push('Frame rate or slow-frame share below target');
    const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    if (![before,after].every(s=>s?.part && s.progress && s.stored && Array.isArray(s.credits)) ||
        typeof after?.resumed!=='boolean') issues.push('no reading: progress, credits or restored visit');
    if (!before?.progress?.orin || !after?.resumed || !before.part || before.part!==after.part ||
        !eq(before.progress,before.stored) || !eq(before.progress,after.progress) || !eq(after.progress,after.stored))
        issues.push('Completed visit missing or changed across reload');
    if (!Array.isArray(after?.credits) || !eq(before?.credits,after.credits) ||
        new Set(after.credits).size!==after.credits.length) issues.push('Lost or duplicate reward');
    if (![run.loadMs,run.reloadMs].every(t=>Number.isFinite(t) && t>=0)) issues.push('no reading: load or reload time');
    return result(spec,run,{fps,under17:under(17),under20:under(20),p50:p(.5),p95:p(.95),p99:p(.99),
        conditions:run.conditions,loadMs:run.loadMs,reloadMs:run.reloadMs,before,after,
        resumeFrame:run.resumeFrame,resumeMs:run.resumeMs},issues,frames);
}
