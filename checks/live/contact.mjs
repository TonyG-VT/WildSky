import {result} from '../adapter.mjs';
import {motionReadings} from '../motion/reader.mjs';

export async function play({page,collect}) {
    await page.keyboard.down('w');
    try { return await collect(); } finally { await page.keyboard.up('w'); }
}

export async function capture(ctx) {
    await ctx.game.morning.testGearlings(10);
    const frames=[];
    // Town's held apple and hand are both spheres (town/stage.ts and
    // morning/props.ts). Measure their signed surface gap in world space.
    const apple=ctx.app.root.findByName('held apple');
    const hands=apple?.parent.find(n=>n.name==='hand')??[];
    const radius=n=>n.getWorldTransform().getScale().x/2;
    for (let i=0;i<75;i++) frames.push(await ctx.step(f=>{
        const grips=[];
        if (apple?.enabled && hands.length) {
            const gap=Math.min(...hands.map(n=>n.getPosition().distance(apple.getPosition())-radius(n)-radius(apple)));
            grips.push({part:'Bea hand to held apple',mm:gap*1000});
        }
        return {frame:f.frame,ms:f.ms,event:f.event,grips,bodies:ctx.bodyReader()};
    }));
    // The bank is partly below zero. The hook's 40 m cast ends at
    // zero, so also measure the roost with a known positive support.
    // End the first track before the jump to avoid scoring a teleport.
    const tracks=motionReadings(frames);
    await ctx.game.run.jump('roost');
    const yard=[];
    for (let i=0;i<24;i++) yard.push(await ctx.step(f=>({
        frame:f.frame,ms:f.ms,event:f.event,bodies:ctx.bodyReader()
    })));
    return {tracks:[...tracks,...motionReadings(yard)],frames:frames.map(({bodies,...f})=>f)};
}

export default function check(run,spec) {
    const tracks=run.tracks??motionReadings(run.frames),issues=[];
    let grips=0,seams=0;
    for (const t of tracks) {
        for (const [k,peak] of Object.entries(t.faults)) {
            if (/hover|slide|sink/i.test(k)) issues.push(t.id+' '+k+' '+peak.value.toFixed(5));
        }
        if (t.kind==='boy' && (!t.driftMm || t.firstBoots?.length!==2 ||
            t.firstBoots.some(b=>!b.vertices))) issues.push('Missing loaded boot readings');
    }
    for (const f of run.frames) {
        for (const g of f.grips??[]) {
            grips++;
            if (!(g.mm>=-1 && g.mm<=3)) issues.push('Grip outside -1 to 3 mm at '+g.part);
        }
        for (const seam of f.seams??[]) {
            seams++;
            if (!(seam.mm<=1)) issues.push('Seam gap over 1 mm at '+seam.part);
        }
        if (f.penetrationMm>2 || f.solidCrossed) issues.push('Surface penetration or solid crossing');
        if (f.pop || f.stepM>f.maxStepM) issues.push('Travel discontinuity');
    }
    if (!tracks.length && !grips && !seams) issues.push('No contact data');
    return result(spec,run,{actors:tracks.length,grips,seams,measuredWheels:tracks.filter(t=>t.wheelSlipMmPerTick).length},
        issues,[...tracks,...run.frames.map(({bodies,...f})=>f)]);
}
