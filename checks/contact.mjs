import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {deckSeams,motionReadings} from '../test/checks/support/motion/reader.mjs';

export async function play({page,collect,decks}) {
    await page.keyboard.down('w');
    try { return await collect('capture',decks); } finally { await page.keyboard.up('w'); }
}

export async function capture(ctx,decks={}) {
    await ctx.game.morning.testGearlings(10);
    const frames=[];
    // Town's held apple and hand are both spheres (town/stage.ts and
    // morning/props.ts). Measure their signed surface gap in world space.
    const apple=ctx.app.root.findByName('held apple');
    const hands=apple?.parent.find(n=>n.name==='hand')??[];
    const radius=n=>n.getWorldTransform().getScale().x/2;
    for (let i=0;i<settings.walkDraws;i++) frames.push(await ctx.step(f=>{
        const grips=[];
        if (apple?.enabled && hands.length) {
            const gap=Math.min(...hands.map(n=>n.getPosition().distance(apple.getPosition())-radius(n)-radius(apple)));
            grips.push({part:'Bea hand to held apple',mm:gap*1000});
        }
        return {frame:f.frame,ms:f.ms,event:f.event,grips,bodies:ctx.bodyReader(),
            ...(i===0 && {seams:deckSeams(ctx.app.root,decks?.brake)})};
    }));
    // End the first track before the jump to avoid scoring a teleport.
    const tracks=motionReadings(frames);
    await ctx.game.run.jump('roost');
    const yard=[];
    for (let i=0;i<settings.roostDraws;i++) yard.push(await ctx.step(f=>({
        frame:f.frame,ms:f.ms,event:f.event,bodies:ctx.bodyReader()
    })));
    if (frames.length) frames[0].seams.push(...deckSeams(ctx.app.root,decks?.roost,'roost'));
    return {tracks:[...tracks,...motionReadings(yard)],frames:frames.map(({bodies,...f})=>f)};
}

export default function check(run,spec) {
    const frames=run.frames??[],tracks=run.tracks??motionReadings(frames),issues=[];
    const missing=field=>issues.push('no reading: '+field);
    let grips=0,seams=0;
    for (const t of tracks) {
        for (const field of t.missing??[]) missing(t.id+' '+field);
        for (const [k,peak] of Object.entries(t.faults)) {
            if (/hover|slide|sink|discontinuity/i.test(k)) issues.push(t.id+' '+k+' '+peak.value.toFixed(5));
        }
        if (t.kind==='boy' && (!t.driftMm || t.firstBoots?.length!==2 ||
            t.firstBoots.some(b=>!b.vertices))) missing('loaded boot measurements for '+t.id);
    }
    for (const f of frames) {
        for (const g of f.grips??[]) {
            if (!Number.isFinite(g.mm)) missing('grip distance');
            else if (g.mm < -1 || g.mm>3) issues.push('Grip outside -1 to 3 mm at '+g.part);
            grips++;
        }
        for (const seam of f.seams??[]) {
            if (!Number.isFinite(seam.mm)) missing('seam distance');
            else if (seam.edge==='long' && Number.isFinite(seam.declaredMm) && seam.declaredMm>0) {
                if (Math.abs(seam.mm-seam.declaredMm)>settings.seamToleranceMm)
                    issues.push('Plank spacing outside '+seam.declaredMm+' ±1 mm at '+seam.part);
            } else if (seam.mm>settings.seamToleranceMm) issues.push('Seam gap over 1 mm at '+seam.part);
            seams++;
        }
    }
    const measuredWheels=tracks.filter(t=>Number.isFinite(t.wheelSlipMmPerTick?.value)).length;
    // A live capture carries the compressed tracks from both visits. Raw
    // frames can also describe a single contact, e.g. a lab boot trace.
    if (run.tracks) {
        if (!grips || frames.some(f=>!f.grips?.length)) missing('grip on the town walk');
        if (!seams) missing('deck seam');
        if (!measuredWheels) missing('loaded wheel interval');
        if (!tracks.some(t=>t.kind==='boy' && t.stepMm?.value>0)) missing('walking boot travel');
    }
    if (!tracks.length && !grips && !seams) missing('contacts');
    return result(spec,run,{actors:tracks.length,grips,seams,measuredWheels},
        issues,[...tracks,...frames.map(({bodies,...f})=>f)]);
}
