import {settings} from '../test/checks/support/settings.mjs';
import {result} from '../test/checks/support/adapter.mjs';
import {motionReadings} from '../test/checks/support/motion/reader.mjs';

export async function capture(ctx) {
    const {game,bodyReader}=ctx;
    // The opening town cast plus all ten ordinary followers. Preserve raw
    // samples in the page until the peaks and their timestamps are known.
    await game.morning.testGearlings(10);
    const frames=[];
    for (let i=0;i<settings.bodyDraws;i++) frames.push(await ctx.step(f=>({...f,bodies:bodyReader()})));
    return {tracks:motionReadings(frames),required:['boy','person','gearling','tassel'],followers:10};
}

export default function check(run,spec) {
    const tracks=run.tracks??motionReadings(run.frames), issues=[];
    const counts={};
    for (const t of tracks) {
        counts[t.kind]=(counts[t.kind]??0)+1;
        if (!(t.samples>1 && t.spanMs>0 && t.joints>0)) issues.push('no reading: '+t.id+' incomplete pose sequence');
        for (const field of t.missing??[]) issues.push('no reading: '+t.id+' '+field);
        if (Object.keys(t.faults).length) issues.push(t.id+' '+Object.keys(t.faults).join(', '));
    }
    for (const kind of run.required??[]) if (!counts[kind]) issues.push('no reading: '+kind);
    if ((counts.gearling??0)<run.followers) issues.push('no reading: incomplete crew');
    for (const event of run.events??[]) if (event.applications?.some(a=>a.standin)) issues.push('Stand-in on '+event.id);
    return result(spec,run,{counts,failedBodies:tracks.filter(t=>Object.keys(t.faults).length).length},issues,tracks);
}
