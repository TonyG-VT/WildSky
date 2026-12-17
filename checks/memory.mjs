import {settings} from '../test/checks/support/settings.mjs';
import {result} from '../test/checks/support/adapter.mjs';
export const route={real:true,persist:true};

function state(game,stored) {
    const town=game.town?.state()?.save;
    const progress=s=>s && {orin:s.orin?.alone,bea:s.bea?.aloneAnswered,prompt:s.bea?.alonePrompted,
        scaffold:s.scaffoldSoloCount};
    return {saveKind:game.save.kind,part:game.run.state().current,resumed:game.run.state().resumed,
        progress:progress(town),stored:progress(stored?.sections?.town),
        credits:stored?.sections?.gearlingLessons?.state?.roost?.acceptedArrivalIds};
}

export async function capture(ctx) {
    const {game,app}=ctx;
    // Entering the roost accepts roost.held-on (lesson.ts), a real
    // idempotent reward. Re-enter it before and after the town checkpoint.
    await game.run.jump('roost');
    await game.save.settled();
    const checkpoint=()=>({frame:ctx.draw(),ms:game.now(),paused:game.paused(),
        credits:game.save.read().sections?.gearlingLessons?.state?.roost?.acceptedArrivalIds});
    const pause=[];
    // Use the town browser test's two-draw observation window here and
    // on resume (test/browser/part-town.browser.test.ts:71,118).
    game.pause();
    try {
        pause.push(checkpoint());
        await game.waitFrames(2);
        pause.push(checkpoint());
    } finally {game.resume();}
    await game.run.jump('roost');
    await game.save.settled();
    const replay=checkpoint();
    await game.run.jump('town');
    // Orin's approach in test/browser/part-town.browser.test.ts:109–115.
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
    return {route:"persistence",pause,replay,frames,before:state(game,await game.save.stored())};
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

// The town visit never plays the ferry. World measures a separate story
// route with Chrome Display::FrameDisplayed (12-stutter-r2/NUMBERS.md:28).
function readDock(run,gap,issues) {
    const trace=run.dock;
    if (trace===undefined) return {status:'no reading',reason:'no World story trace'};
    const fingerprint=trace?.fingerprint??trace?.site?.fingerprint;
    const sameSite=typeof fingerprint==='string' && fingerprint.length>0 && fingerprint===run.fingerprint;
    const missing=reason=>{
        issues.push('no reading: dock '+reason);
        return {status:'no reading',reason,fingerprint};
    };
    // A detached trace without a seal can exercise the interval rule in
    // isolation. It cannot supply a verdict for a live or identified build.
    if ((run.liveCapture || run.build || fingerprint!=null) && !sameSite)
        return missing('site fingerprint missing or different from the visit');
    const {name,tier,device,marks,display}=trace??{};
    const playing=marks?.playing;
    if (name!=='story' || !tier || !device || !Number.isFinite(playing) ||
        !Array.isArray(display) || display.some((t,i)=>!Number.isFinite(t) || (i && t<=display[i-1])) ||
        !(display.at(-2)>=playing)) return missing('World story display intervals after playing');
    const tenth=t=>Math.round(t*10)/10;
    const gaps=[], used=new Set();
    let crossing;
    for (let i=1;i<display.length;i++) {
        const startMs=tenth(display[i-1]-playing), dt=tenth(display[i]-display[i-1]);
        if (display[i-1]<playing) {
            if (display[i]>=playing) crossing={startMs,dt};
            continue;
        }
        if (dt<=gap.missAboveMs) continue;
        // The WebGL2 window covers both starts (287.5 and 287.9 ms,
        // NUMBERS.md:199,272). The Director's 19:53 rule allows no padding.
        const match=gap.windows.find(w=>tier===gap.tier && device===w.device && !used.has(w) &&
            startMs>=w.startMs && tenth(startMs+dt)<=w.endMs && dt<=w.peakMs);
        if (match) {
            used.add(match);
            gaps.push({status:'KNOWN',startMs,dt,what:gap.what,source:gap.source});
        } else {
            gaps.push({status:'fail',startMs,dt});
            issues.push('Dock interval at +'+startMs+' ms lasted '+dt+' ms');
        }
    }
    if (sameSite && !crossing) return missing('crossing interval at playing');
    const status=gaps.some(g=>g.status==='fail')?'fail':sameSite?'pass':'timing replay only';
    return {status,fingerprint,sameSite,tier,device,playing,display,crossing,gaps};
}

export default function check(run,spec) {
    const {before,after,frames}=run,issues=[];
    const times=frames.map(f=>f.dt).sort((a,b)=>a-b);
    const under=ms=>times.filter(t=>t<ms).length/times.length;
    const fps=times.length*1000/times.reduce((sum,t)=>sum+t,0);
    const p=q=>times[Math.ceil(q*times.length)-1];
    if (!times.every(t=>t>0 && Number.isFinite(t)) || !Number.isFinite(fps)) issues.push('no reading: frame timings');
    // TIE-3, standards.md:525. The town visit is a short diagnostic.
    if (under(17)<.95 || under(20)<.99) issues.push('Frame rate or slow-frame share below target');
    const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    if (![before,after].every(s=>s?.part && s.progress && s.stored && Array.isArray(s.credits)) ||
        typeof after?.resumed!=='boolean') issues.push('no reading: progress, credits or restored visit');
    if (!before?.progress?.orin || !after?.resumed || !before.part || before.part!==after.part ||
        !eq(before.progress,before.stored) || !eq(before.progress,after.progress) || !eq(after.progress,after.stored))
        issues.push('Completed visit missing or changed across reload');
    if (!Array.isArray(after?.credits) || !eq(before?.credits,after.credits) ||
        new Set(after.credits).size!==after.credits.length) issues.push('Lost or duplicate reward');
    if (run.route==='persistence') {
        const {pause,replay}=run, [start,end]=pause??[];
        if (!before?.credits?.length || !start?.credits?.length || !end?.credits?.length ||
            !replay?.credits || !Number.isFinite(start.ms) || !Number.isFinite(end.ms) ||
            !(end.frame>start.frame) || !Number.isFinite(replay.ms) || !Number.isFinite(replay.frame))
            issues.push('no reading: pause, replay or earned arrival credit');
        else {
            if (!start.paused || !end.paused || end.ms!==start.ms || !eq(start.credits,end.credits))
                issues.push('Clock or reward changed during pause');
            if (replay.paused || !eq(end.credits,replay.credits) || !eq(replay.credits,before.credits))
                issues.push('Reward lost or duplicated on replay');
        }
    }
    if (![run.loadMs,run.reloadMs].every(t=>Number.isFinite(t) && t>=0)) issues.push('no reading: load or reload time');
    const dock=readDock(run,spec.known[0],issues);
    const verdict=result(spec,run,{dock,fps,under17:under(17),under20:under(20),p50:p(.5),p95:p(.95),p99:p(.99),
        pause:run.pause,replay:run.replay,conditions:run.conditions,loadMs:run.loadMs,reloadMs:run.reloadMs,before,after,
        resumeFrame:run.resumeFrame,resumeMs:run.resumeMs},issues,frames);
    if (run.dock===undefined) verdict.result.why+=' / no reading: dock ('+dock.reason+')';
    else if (dock.sameSite===false) verdict.result.why+=' / Dock timing replay only, site unverified';
    const known=dock.gaps?.filter(g=>g.status==='KNOWN');
    if (known?.length) verdict.result.why+=' / KNOWN '+known[0].what+' '+
        known.map(g=>'+'+g.startMs+' ms for '+g.dt+' ms').join(', ')+' — '+known[0].source;
    return verdict;
}
