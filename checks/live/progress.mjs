import {result} from '../adapter.mjs';
export const route={part:'roost'};

// Slugs and pad coordinates from parts/roost/lesson.ts and stage-crew.ts.
// The first three arrivals precede the count. A covered group retains its
// own subtotal, so the chalk need not equal the number of occupied seats.
const crew=['lift','rover','lamp','crawler','flyer','hopper','digger','tractor','grabber','paddleboat'];
function perches(app) {
    const seats=[];
    for (const n of app.root.find(n=>n.enabled && /^(roost|waiting)\./.test(n.name))) {
        const id=n.name.split('.')[1],p=n.getLocalPosition();
        if (!crew.includes(id)) continue;
        for (let i=0;i<10;i++) {
            if (Math.hypot(p.x-(i%5-2)*.64,p.y-(i<5?1.2:.4),p.z+.274)<.000001)
                seats.push({gearlingId:id,padId:'pad.'+String(i+1).padStart(2,'0')});
        }
    }
    return seats;
}
export async function capture(ctx) {
    const {game,app}=ctx,frames=[];
    for (let i=0;i<3;i++) {
        const f=await ctx.step(f=>{
            const {state,phase}=game.roost.read();
            const chalk=app.root.find(n=>n.enabled && /^chalk\.(blank|3|4|5|8|10)$/.test(n.name));
            return {frame:f.frame,ms:f.ms,event:f.event,phase,seats:state.seats,board:state.board,
                chalk:chalk.map(n=>Number(n.name.split('.')[1])||0),perches:perches(app),
                marks:app.root.find(n=>n.enabled && /^tick\.\d+$/.test(n.name)).map(n=>n.name)};
        },100);
        await game.save.settled();
        const state=(await game.save.stored())?.sections?.gearlingLessons?.state;
        frames.push({...f,saved:state?.roost?.seats,credits:state?.roost?.acceptedArrivalIds});
    }
    return {frames};
}

const unique=a=>new Set(a).size===a.length;
export default function check(run,spec) {
    const issues=[];
    for (const f of run.frames) {
        const n=f.seats;
        if (![f.credits,f.marks,f.chalk,f.perches,f.saved].every(Array.isArray) ||
            !Number.isInteger(n) || !Number.isInteger(f.board)) {
            issues.push('no reading: credits, marks, board, seats, perches or save');
            continue;
        }
        const board=n>=10?10:n>=8?8:n>=5?5:n===3 && f.board===0?0:n;
        if (!Number.isInteger(n) || n<0 || n>crew.length || f.board!==board ||
            f.chalk.length!==1 || f.chalk[0]!==board) issues.push('Board and credited group disagree');
        if (f.total!=null && f.total!==n) issues.push('Shown total differs from home count');
        for (const [kind,seats] of [['perch',f.perches],['save',f.saved]]) {
            if (!seats || seats.length!==n || !unique(seats.map(s=>s.gearlingId)) ||
                seats.some(s=>s.padId!=='pad.'+String(crew.indexOf(s.gearlingId)+1).padStart(2,'0') ||
                    !crew.slice(0,n).includes(s.gearlingId))) issues.push(kind+' identities or count differ');
        }
        if (!unique(f.credits??[]) || !unique(f.marks??[])) issues.push('Duplicate credit');
        if (f.arrivals?.some(a=>!a.visible)) issues.push('Off-screen credit');
    }
    return result(spec,run,{counts:run.frames.map(f=>[f.board,f.seats,f.perches?.length,f.saved?.length]),
        arrivals:run.frames.reduce((n,f)=>n+(f.arrivals?.length??0),0)},issues,run.frames);
}
