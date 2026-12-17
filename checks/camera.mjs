import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {viewReader} from './named.mjs';

// CAM-1–3, 01/standards.md:195–196,206–207,217–218 and camera/READY.md:40.
// The stepped reader advances 1000/60 ms per draw (support/adapter.mjs).
const helpMs=8000,dragMs=2000,tick=1000/60;
const settled=f=>!f.glance && f.angle<=5;

export async function play({page,collect,ready}) {
    const automatic=await collect('glance',true);
    // Replay the same opening. The W route must not truncate the idle one.
    await page.reload({waitUntil:'domcontentloaded'});
    await ready();
    const before=await collect('glance',false);
    await page.keyboard.down('w');
    let after;
    try { after=await collect(); } finally { await page.keyboard.up('w'); }

    // Chromium delivers touch pointers through walk-input.ts. Keep the
    // sideways thumb down after releasing the right-hand orbit. This is
    // the game's touch path. Repeat 1fac61a2 checks/camera.mjs:23–31
    // at its original 1920×1080 viewport (test/checks/play.mjs).
    const cdp=await page.context().newCDPSession(page);
    const send=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
    const left={x:350,y:650,id:1},right={x:1450,y:450,id:2};
    let held,touch;
    try {
        await send('touchStart',left,right);
        await send('touchMove',left,{...right,x:right.x+130});
        held=await collect('touch',1);
        await send('touchEnd');
        await send('touchStart',left);
        await send('touchMove',{...left,x:left.x+80});
        touch=await collect('touch',settings.touchDraws);
    } finally {await send('touchEnd');await cdp.detach();}
    return {...touch,route:'help',frames:[...before.frames,...after.frames],inputMs:before.frames.at(-1)?.ms,
        automatic:automatic.frames,touch:[...held.frames,...touch.frames],
        events:[...automatic.events,...touch.events],errors:[...automatic.errors,...touch.errors],
        runnerAttached:automatic.runnerAttached||touch.runnerAttached};
}

async function sample(ctx,count,untilSettled=false) {
    const view=viewReader(ctx.app,globalThis.pc,true), frames=[];
    for (let i=0;i<count;i++) {
        const row=await ctx.step(async f=>{
            const movement=ctx.game.morning.read()?.movement;
            const {stats,actors}=await view(f), boy=actors.boy;
            const [x,,z]=f.camera.forward, [u,,v]=boy?.forward??[];
            const angle=Math.atan2(Math.abs(x*v-z*u),x*u+z*v)*180/Math.PI;
            return {frame:f.frame,ms:f.ms,event:f.event,camera:f.camera,glance:f.glance,weight:f.weight,
                position:boy?.position,angle,...stats.boy,held:movement?.held,touchMoving:movement?.touchMoving,
                lookYaw:movement?.camera.lookYaw,behind:movement?.camera.behind};
        });
        frames.push(row);
        if (untilSettled && settled(row)) break;
    }
    return {frames};
}
export async function glance(ctx,automatic) {
    // Search at one game tick per draw so the start cannot be skipped.
    for (let i=0;i<settings.helpSearchDraws;i++) {
        if (await ctx.step(f=>!!f.glance)) break;
    }
    return sample(ctx,automatic?Math.ceil(helpMs/tick)+1:settings.helpLeadDraws,automatic);
}
export async function capture(ctx) { return sample(ctx,Math.ceil(helpMs/tick)+1,true); }
export async function touch(ctx,draws) { return sample(ctx,draws); }

export default function check(run,spec) {
    const {frames=[],inputMs,automatic=[],touch=[]}=run,issues=[];
    const evidence=[...automatic,...frames,...touch];
    if (!Number.isFinite(inputMs) || evidence.some(f=>!Number.isFinite(f.fraction) || f.fraction<0 || f.fraction>1 ||
        !Number.isFinite(f.angle) || !Number.isFinite(f.weight) || f.glance===undefined))
        issues.push('no reading: player mask, heading or help timing');
    const visible=evidence.filter(f=>f.fraction>=.3).length;
    const hidden=evidence.filter(f=>!(f.fraction>0)).length;
    if (hidden) issues.push(hidden+' fully hidden or unmeasured draws');
    if (evidence.some(f=>f.clipped)) issues.push('Incomplete isolated player mask');
    if ([automatic,frames,touch].some(rows=>rows.filter(f=>f.fraction>=.3).length<.995*rows.length))
        issues.push('Player below 30% too often');
    const start=frames.find(f=>f.glance);
    const after=frames.filter(f=>f.ms>inputMs);
    const atInput=frames.filter(f=>f.ms<=inputMs).at(-1);
    const returning=after.find(f=>!f.glance || f.weight<atInput?.weight);
    const back=after.find(settled);
    if (!start || !atInput?.glance || !after.length) issues.push('no reading: active help at movement input');
    if (!back || back.ms-start?.ms>helpMs) issues.push('No settled return in the observed help window');
    if (!returning || returning!==after[0]) issues.push('Movement did not start return immediately');
    const freeStart=automatic.find(f=>f.glance), freeEnd=automatic.find(f=>f.ms>freeStart?.ms && settled(f));
    const released=touch[0], follow=touch.slice(1).find(f=>f.behind!==released.behind);
    const delay=follow?.ms-released?.ms;
    if (run.route==='help') {
        if (!freeStart) issues.push('no reading: uninterrupted camera help');
        if (!freeEnd || freeEnd.ms-freeStart?.ms>helpMs) issues.push('Uninterrupted help exceeded 8 s or did not settle');
        if (!atInput?.position || after.some(f=>!f.position)) issues.push('no reading: player movement');
        else if (!after.some(f=>f.position[0]!==atInput.position[0] || f.position[2]!==atInput.position[2]))
            issues.push('Movement control had no effect');
        if (!released?.held || !Number.isFinite(released.lookYaw) ||
            touch.length<2 || touch.some(f=>!Number.isFinite(f.behind)) || touch.slice(1).some(f=>f.held) ||
            !touch.some(f=>f.touchMoving)) issues.push('no reading: touch drag or moving thumb');
        else if (released.lookYaw===0) issues.push('Touch drag did not turn the view');
        // 2 s may fall between two draws. The first change must be on
        // that boundary or its immediately following sample.
        // Bound the roundoff from accumulating one tick per sample.
        const rounding=Number.EPSILON*touch.length*follow?.ms;
        if (!follow || delay<dragMs-rounding || delay>dragMs+tick+rounding)
            issues.push('Touch follow did not start 2 s after drag');
    }
    return result(spec,run,{draws:evidence.length,visible,hidden,ratio:visible/evidence.length,
        helpMs:back && start?back.ms-start.ms:null,inputMs,
        firstReturnMs:returning?returning.ms-inputMs:null,settledMs:back?back.ms-inputMs:null,
        uninterruptedMs:freeEnd?freeEnd.ms-freeStart.ms:null,dragDelayMs:delay,
        samples:{automatic:automatic.length,keyboard:frames.length,touch:touch.length}},issues,evidence);
}
