// Reusable real-pointer driver for a still-clock page that has reached mill-1.
// The opening bot owns its browser, timeouts and checks. The standalone proof
// driver adds alternate attempts, reloads, a careful pace and frame capture.
import assert from 'node:assert/strict';

export async function playMill(page, {
    step: check = (_, action) => action(),
    observe = () => false,
    misses = false, offers = false, careful = false, movie = false,
    advance, now
} = {}) {
    const contacts=[], log=[], events=[];
    let inputs=0, time=0;
    const read=()=>page.evaluate(()=>window.__game.mill?.read());
    const elapsed=now ?? (()=>time);
    const step=advance ?? (async ms=>{
        await page.evaluate(async n=>{
            const g=window.__game;
            g.advance(n);
            await g.save.settled();
        },ms);
        time+=ms;
    });
    await page.waitForFunction(()=>window.__game.mill?.read());
    let stalled=0, prev='',lastAction='',repeated=0;
    const seenLines=new Set();
    let i=0;
    async function tick(){
        const ms=elapsed();
        const m=await read();
        if(!m) return false;
        const s=m.state, line=s.lines[0], p=s.phase;
        if(m.contact!=null) contacts.push({at:ms,phase:p,work:m.work,distance:m.contact});
        const id=[s.job,s.sum,p,s.tries,s.level,s.strokes,s.passed,s.rings.length,line,s.workers,s.choice,
            s.starts.join(','),s.sag,s.cloth,s.bend,s.oldPeg,s.touches.length].join('/');
        if(prev===id) { if(ms-stalled>35000) throw Error('No progress '+id); }
        else {
            stalled=ms;prev=id;
            log.push({at:ms,phase:p,line,job:s.job,sum:s.sum,strokes:s.strokes,here:m.here,shot:m.shot});
            if(line) seenLines.add(line);
            if(i++%15===0 || p==='clock') console.log((ms/1000).toFixed(1),p,s.job,s.sum,line??'',s.strokes);
        }
        if(await observe(m)) return true;
        if(m.busy || !m.targets.length || line) {await step(movie?100:careful?120:320);return true;}
        if(p==='done') {await step(100);return true;}
        const ids=m.targets.map(t=>t.id);
        let key=p;
        if (p==='guess') key='guess0';
        if (p==='align') key='align'+s.starts.findIndex(Boolean);
        if (['hook','stretch','pinch'].includes(p)) {
            if (s.oldPeg) key='clearPeg';
            else if(s.cloth) key='liftCloth';
            else if(s.bend) key='straighten';
            else if(s.sag) key='tighten';
        }
        if (p==='rack') {
            let cm=s.target;
            if (misses && s.tries===0 && [1,2,4,5].includes(s.job)) cm+=[2,4].includes(s.job)?-5:5;
            if (offers && !s.tries && [1,2,3,5].includes(s.job)) cm-=5;
            key='rack'+s.rack.indexOf(cm);
        }
        if (p==='brake') {
            const n=s.dark+s.pale;
            const wanted=offers && !s.tries && [0,4].includes(s.sum) ? n-1 : misses && s.sum===0 && s.tries<2 ? 6+2*s.tries : n;
            key=s.touches.length<n ? 'count'+s.touches.length : s.rings.length<wanted ? 'lamp'+s.rings.length : 'pull';
        }
        if(p==='woodOffer'||p==='sumOffer') key=p+'1';
        if(p==='recount' && s.touches.length<s.dark+s.pale) key='count'+s.touches.length;
        const item=m.targets.find(t=>t.id===key);
        assert.ok(item,'missing '+key+' in '+ids+' at '+id);
        if (key+id===lastAction) {if(++repeated>3) throw Error('Unreachable target '+key+' '+id);}
        else {repeated=0;lastAction=key+id;}
        const think=['guess','rack','inspect','hook','stretch','pinch','result'].includes(p)?2700:
            p==='brake'?890:1460;
        if (careful) await step(think);
        let {x,y}=item;
        if (['hook','stretch','pinch'].includes(key)) x=m.drag.origin.x+(key==='hook'?.3:s.target)*m.drag.scale;
        const under = await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('button')?.dataset.mill,{x,y});
        assert.equal(under,key,'blocked '+key+' '+JSON.stringify({x,y,under,id,items:m.targets}));
        events.push({at:elapsed(),key,x,y});
        const string = key==='stretch';
        if (key==='block' || key==='groove' || key.startsWith('align') || string) {
            // A 100 ms pointer cadence held the cord for two extra film frames
            // on every move. Keep the full drag time and sample each frame.
            const duration = string ? 1000 : 800;
            const moves = movie ? duration*30/1000 : duration/100;
            const start = string ? m.drag.origin.x+2 : x;
            const end = string ? x : x-20.8*m.drag.scale;
            await page.mouse.move(start,y);
            await page.mouse.down();
            for (let k=1;k<=moves;k++) {
                await page.mouse.move(start+(end-start)*k/moves,y);
                if (careful) await step(duration/moves);
            }
            await page.mouse.up();
        } else await page.mouse.click(x,y);
        inputs++;
        await step(careful?260:100);
        return true;
    }

    // Bound each block separately so the spine's per-step watchdog still
    // covers a stall in any individual task, even during the long lesson.
    let active=true;
    while (active && elapsed()<45*60*1000) {
        const start=elapsed(), at=log.at(-1);
        await check('Mill '+(at?.phase ?? 'start')+' at '+Math.floor(start/1000)+'s',async()=>{
            do { active=await tick(); } while(active && elapsed()-start<20000);
        });
    }
    assert.ok(!active,'Mill did not finish within 45 game minutes');
    assert.ok(log.some(e=>e.strokes===6) && log.some(e=>e.strokes===7),'missing sixth or seventh strike');
    return {contacts,log,events,inputs,lines:[...seenLines]};
}
