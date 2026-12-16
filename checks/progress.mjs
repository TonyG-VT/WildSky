import {result} from '../test/checks/support/adapter.mjs';
import {settings} from '../test/checks/support/settings.mjs';
import {viewReader} from './named.mjs';

// No explicit part on the URL. A reload must go through Keep playing,
// not a second test jump (src/main.ts).
export const route={persist:true};
const crew=['lift','rover','lamp','crawler','flyer','hopper','digger','tractor','grabber','paddleboat'];
const pad=id=>'pad.'+String(crew.indexOf(id)+1).padStart(2,'0');
const roost=save=>save?.sections?.gearlingLessons?.state?.roost;
function perches(app) {
    const seats=[];
    for (const n of app.root.find(n=>n.enabled && /^(roost|waiting)\./.test(n.name))) {
        const id=n.name.split('.')[1],p=n.getLocalPosition();
        if (!crew.includes(id)) continue;
        // src/parts/roost/stage-crew.ts pad(), in the stage's local frame
        for (let i=0;i<crew.length;i++) {
            if (Math.hypot(p.x-(i%5-2)*.64,p.y-(i<5?1.2:.4),p.z+.274)<settings.perchToleranceM)
                seats.push({gearlingId:id,padId:pad(crew[i]),node:n.name});
        }
    }
    return seats;
}
export async function capture(ctx,previous) {
    const {game,app}=ctx;
    const priorCredits=previous??roost(game.save.read())?.acceptedArrivalIds??[];
    if (!previous) await game.run.jump('roost');
    const view=viewReader(app,globalThis.pc);
    const frame=await ctx.step(async f=>{
        const data=game.roost?.read(), state=data?.state;
        const chalk=app.root.find(n=>n.enabled && /^chalk\.(blank|3|4|5|8|10)$/.test(n.name));
        const seats=perches(app);
        const marks=app.root.find(n=>n.enabled && /^tick\.\d+$/.test(n.name)).map(n=>n.name);
        const {stats}=await view(f);
        const bodies=seats.map(s=>({...s,pixels:stats[s.node]?.pixels}));
        return {frame:f.frame,ms:f.ms,event:f.event,phase:data?.phase,seats:state?.seats,board:state?.board,
            chalk:chalk.map(n=>Number(n.name.split('.')[1])||0),perches:bodies,marks,
            total:bodies.every(b=>Number.isFinite(b.pixels))?bodies.filter(b=>b.pixels>0).length:null};
    });
    await game.save.settled();
    const stored=await game.save.stored(), saved=roost(stored), credits=saved?.acceptedArrivalIds;
    // This route starts with a clean profile. lesson.ts:124 accepts one
    // arrival containing the first three bodies before the first count.
    const arrivals=credits?.filter(id=>!priorCredits.includes(id)).map(id=>({
        id,visible:frame.total===frame.seats && frame.seats>0,bodies:frame.perches.map(s=>s.gearlingId)
    }));
    return {priorCredits,frames:[{...frame,credits,arrivals,saved:saved?.seats,
        counted:stored?.sections?.roostCount?.counted??false,resumed:game.run.state().resumed}]};
}
export async function play({page,collect,ready}) {
    const first=await collect();
    await page.reload({waitUntil:'domcontentloaded'});
    await ready();
    const next=await collect('capture',first.frames[0].credits??[]);
    return {...first,route:'roost',frames:[...first.frames,...next.frames],
        events:[...first.events,...next.events],runnerAttached:first.runnerAttached||next.runnerAttached,
        errors:[...first.errors,...next.errors]};
}
const unique=a=>new Set(a).size===a.length;
export default function check(run,spec) {
    const issues=[],frames=run.frames??[];
    for (const f of frames) {
        const n=f.seats;
        if (![f.credits,f.marks,f.chalk,f.perches,f.saved].every(Array.isArray) ||
            !Number.isInteger(n) || !Number.isInteger(f.board)) {
            issues.push('no reading: credits, marks, board, seats, perches or save');
            continue;
        }
        // lesson.ts:130. Until counted the slate is blank. For isolated
        // snapshots from the old adapter, no count event means pre-count.
        const board=n>=10?10:n>=8?8:n>=5?5:f.counted?n:0;
        if (n<0 || n>crew.length || f.board!==board || f.chalk.length!==1 || f.chalk[0]!==board)
            issues.push('Board and credited group disagree');
        if (f.total!=null && f.total!==n) issues.push('Shown total differs from home count');
        for (const [kind,seats] of [['perch',f.perches],['save',f.saved]]) {
            if (seats.length!==n || !unique(seats.map(s=>s.gearlingId)) ||
                seats.some(s=>s.padId!==pad(s.gearlingId) || !crew.slice(0,n).includes(s.gearlingId)))
                issues.push(kind+' identities or count differ');
        }
        if (!unique(f.credits) || !unique(f.marks)) issues.push('Duplicate credit');
        if (f.arrivals?.some(a=>!a.visible)) issues.push('Off-screen credit');
    }
    if (run.route==='roost') {
        const [first,second]=frames;
        if (!first?.arrivals?.length || !Array.isArray(second?.arrivals) ||
            frames.some(f=>!Number.isInteger(f.total) || typeof f.counted!=='boolean'))
            issues.push('no reading: first arrival, counted state, visible total or reload');
        if (!second?.resumed) issues.push('No resumed roost after reload');
        if (run.priorCredits?.length!==0 || first?.arrivals?.length!==1 ||
            first?.arrivals?.[0]?.id!=='roost.held-on' || first?.seats!==3 ||
            first?.credits?.length!==1 || first.credits[0]!=='roost.held-on' ||
            second?.credits?.length!==1 || second.credits[0]!=='roost.held-on' || second.seats!==first?.seats)
            issues.push('Arrival credit changed or missing across reload');
        if (second?.arrivals?.length) issues.push('Duplicate arrival on reload');
    }
    return result(spec,run,{counts:frames.map(f=>[f.board,f.seats,f.perches?.length,f.saved?.length]),
        priorCredits:run.priorCredits,arrivals:frames.reduce((n,f)=>n+(f.arrivals?.length??0),0)},issues,frames);
}
