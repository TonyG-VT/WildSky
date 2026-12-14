// Run from the game root on the heavy queue after building. No action injection.
// Click the projected wood, point at a position on the cord, drag to the stop.
// Use a real empty IndexedDB profile (no fresh=1) for the reload check.
import assert from 'node:assert/strict';
import { mkdirSync, statfsSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { builtPage } from './built-page.ts';
import { playMill } from './part-mill-1-inputs.mjs';
import { playOpening } from './part-mill-1-start.mjs';
import { createFilm } from './part-mill-1-film.mjs';

const args = process.argv.slice(2);
const out = resolve(process.env.MILL_OUT || 'engine-tests/staging/parts/mill-1');
mkdirSync(out,{recursive:true});
const movie = args.includes('film'), reload = args.includes('reload');
const shots = args.includes('shots'), misses = args.includes('misses'), careful = args.includes('careful') || movie;
const spine=args.includes('spine'), offers=args.includes('offers');
const fps = 30;
const space = () => {const d=statfsSync(out); assert.ok(d.bavail*d.bsize>=46*1024**3,'disk space');};

async function play(tier) {
    space();
    const site = await builtPage({touch:true,viewport: movie ? {width: 960,height:540} : {width:1920,height:1080}});
    const pictures = new Set(), errors = [];
    const query = spine?'?still=1&tier='+tier+'&seed=41':'?'+(reload?'':'fresh=1&')+'part=mill-1&still=1&seed=41&tier='+tier+(tier==='low'?'&graphics=webgl2':'');
    let film, page, ms = 0, frames = 0, restored = 0;
    const tag = [tier,...args.filter(x=>x!==tier)].join('-');
    const read = () => page.evaluate(()=>window.__game.mill?.read());
    const ready = async () => {
        await page.waitForFunction(()=>window.__game.mill?.read() || window.__game.errors.length,undefined,{timeout:100000});
        const {device,errors} = await page.evaluate(()=>({device:window.__game.device(),errors:window.__game.errors}));
        assert.deepEqual(errors,[]);
        assert.equal(device.isWebGPU,tier==='high');
    };
    async function step(n) {
        if (film) {
            for(let f=0; f<Math.max(1,Math.round(n*fps/1000)); f++) {
                if(frames++%300===0) space();
                await page.evaluate(async dt=>{window.__game.advance(dt);await window.__game.waitFrames(1);},1000/fps);
                await film.frame();
                ms += 1000/fps;
            }
        } else {
            await page.evaluate(async dt=>{ window.__game.advance(dt); await window.__game.save.settled(); },n);
            ms+=n;
        }
    }
    async function picture(name) {
        const extra = offers && /^(6-(woodOffer|sumOffer)|6j-spare-9|6k-(load|result)-[56])$/.test(name);
        if((!shots && !extra) || pictures.has(name)) return;
        pictures.add(name);
        await page.evaluate(()=>window.__game.waitFrames(2));
        await page.screenshot({path:join(out,name+'.jpg'),type:'jpeg',quality:93});
    }
    async function restore(m) {
        const before=await page.evaluate(async()=>{await window.__game.save.settled();return (await window.__game.save.stored()).sections['mill-1'];});
        assert.equal(before.phase,m.state.phase);
        await page.reload({waitUntil:'load'});
        await ready();
        assert.equal(await page.evaluate(()=>window.__game.run.state().resumed),true,'ordinary reload must resume');
        const after=(await read()).state;
        assert.deepEqual(after,before,'mid-part resume');
        restored++;
        console.log('restored',after.phase,after.job,after.strokes);
    }
    try {
        site.context.on('console', msg=>{if(msg.type()==='error') errors.push(msg.text().slice(0,350));});
        page=await site.open(query);
        if (spine) await playOpening(page);
        await ready();
        // The part parameter is a presenter jump, even on a browser refresh.
        // Drop it once the real player has reached the mill to test Continue.
        if (reload) await page.evaluate(()=>{
            const url=new URL(location.href);
            url.searchParams.delete('part');
            history.replaceState(null,'',url);
        });
        await page.mouse.click(12,115);
        if(movie) film=await createFilm(page,join(out,'mill-1'),fps);
        async function observe(m) {
            const s=m.state, line=s.lines[0], p=s.phase;
            if(m.talking && ['6.09','6.25','6.26','6.33','6.34','6.46','6.70','6.71'].includes(line)) {
                const [x,,z,yaw]=m.here;
                const dx=x-m.eye[0], dz=z-m.eye[2], r=yaw*Math.PI/180;
                const behind=(dx*Math.sin(r)+dz*Math.cos(r))/Math.hypot(dx,dz);
                assert.ok(behind>.985,'Movement invitation before the camera returned at '+line);
                if(m.time>.42) await picture('6-prompt-'+line.slice(2));
            }
            const shot = {'6.02':'6a-sails','6.04':'6a-mara','6.16':'6b-aligned','6.62':'6g-slack','6.43':'6d-same-length',
                '6.48':'6e-short','6.56':'6f-long','6.68':'6h-jam','6.69':'6h-net','6.83':'6k-seven',
                '6.85':'6l-turn','6.87':'6l-clock','6.88':'6l-water','6.89a':'6l-branch','6.90':'6l-beads'}[line];
            if(shot && m.talking && m.time>.4 && (line!=='6.90'||m.time>1.3) && (line!=='6.87'||m.time>2)) await picture(shot);
            if (m.work && m.work.progress>0 && m.work.progress<1) {
                const threshold={load:.48,unload:.45,swing:.44,pullCarrier:.40,parkCarrier:.40}[m.work.action];
                if(m.work.progress>=threshold) {
                    const prefix=p==='return'?'6d-return-':'6d-contact-';
                    await picture(prefix+m.work.action);
                }
            }
            if(p==='slide' && m.here[1]<16 && m.here[1]>14) await picture('6c-slide');
            if(p==='lift' && m.time>1.3) await picture('6d-lift');
            if(p==='scan' && s.passed===3) await picture('6k-pickup');
            if(p==='hoist' && m.time>1.8) await picture('6d-cargo');
            if(p==='climb' && m.here[1]>16 && m.here[1]<17.4) await picture('6c-ladder');
            if(p==='climb' && m.here[1]>13 && m.here[1]<14.4) await picture('6c-lower-ladder');
            if(p==='rope' && m.time>1.4) await picture('6b-rope');
            if(p==='workers' && m.time>2.1) await picture('6c-worker-'+s.workers);
            if(reload && ((!restored && p==='pinch' && s.job===2 && !m.busy) ||
                    (restored===1 && s.strokes===4 && !m.busy) || (restored===2 && line==='6.87'))) {
                await restore(m); return true;
            }
            if(m.busy || !m.targets.length || line) return false;
            if (p==='guess') await picture('6b-guess');
            if (p==='tie') await picture('6b-tie');
            if (p==='stub') await picture('6c-stub');
            if (p==='pinch' && !s.job && !s.sag) await picture('6c-peg');
            if (p==='send') await picture('6d-send');
            if (p==='swing') await picture('6d-swing');
            if (p==='insert') await picture('6h-insert');
            if (p==='frame') await picture('6i-frame');
            if (p==='crank') await picture('6h-crank');
            if (p==='release') await picture('6l-release');
            if (p==='pinch' && s.job===3 && s.sag) await picture('6h-slack');
            if (p==='hatch') await picture('6k-hatch');
            if (p==='take') await picture('6c-string');
            if (p==='first') await picture('6d-first-bolt');
            if (p==='rack') await picture('6d-rack');
            if (p==='hook' && s.job<=5) await picture(['6c-hook','6h-frame','6h-old-mark','6h-top','6i-post','6j-cloth'][s.job]);
            if (p==='hook' && s.job>=6) await picture('6j-spare-'+s.job);
            if (p==='brake' && !s.rings.length) await picture('6k-load-'+s.sum);
            if (p==='recount') await picture('6k-recount-'+s.rings.length);
            if (p==='inspect') await picture('6-'+s.kind+'-'+s.miss);
            if (p==='result') await picture('6k-result-'+s.sum);
            if (p==='woodOffer'||p==='sumOffer') await picture('6-'+p);
            return false;
        }
        const {inputs,events,lines,log,contacts} = await playMill(page,{
            misses, offers, careful, movie, observe, advance:step, now:()=>ms
        });
        await page.locator('.aw-ending').waitFor({timeout:10000});
        if (film) await step(1800);
        const final=await page.evaluate(async()=>{
            const g=window.__game;await g.save.settled();
            const save=await g.save.stored();
            return {run:save.sections.run,mill:save.sections['mill-1'],errors:g.errors,place:save.place,voices:g.millVoice()};
        });
        assert.equal(final.place,'demo-end');
        assert.equal(final.run.current,null);
        assert.equal(final.mill.phase,'done');
        assert.equal(final.mill.strokes,7);
        assert.equal(final.mill.beads,10);
        assert.equal(final.mill.branch,true);
        assert.equal(final.mill.braces,3);
        assert.equal(final.mill.bars,3);
        assert.ok(final.mill.sums.length>=5 && final.mill.wood.length>=5);
        for(const action of ['load','pullCarrier','unload','parkCarrier','swing']) {
            const samples=contacts.filter(c=>c.work?.action===action);
            assert.ok(samples.length, 'Missing hand contact at '+action);
            assert.ok(samples.every(c=>c.distance<.001), 'Grip missed by 1 mm at '+action);
        }
        if(reload)assert.equal(restored,3);
        if(offers) {
            assert.ok(log.some(e=>e.job===8));
            assert.ok(log.some(e=>e.sum===5));
            for(const p of ['sumOffer','woodOffer']) assert.ok(log.some(e=>e.phase===p),p);
        }
        await picture('6l-end');
        const filmReport=film ? await film.finish() : null;
        if (filmReport) {
            assert.ok(filmReport.voices>0,'no recorded speech in film');
            assert.equal(filmReport.chimes.length,7,'clock sound count');
        }
        if (spine) {
            assert.deepEqual(final.run.done,['pick','ferry','way-in','town','roost','bakery-1','mill-1']);
            await page.locator('.aw-ending').getByRole('button',{name:'Keep playing'}).click();
            await page.locator('.morning-ui[data-phase="explore"]').waitFor();
            const island=()=>page.evaluate(()=>window.__game.morning.read());
            const kept=await island(), from=kept.movement.child.position;
            assert.ok(kept.millTurning);
            await page.keyboard.down('w');
            try {await step(350);} finally {await page.keyboard.up('w');}
            const to=(await island()).movement.child.position;
            assert.ok(Math.hypot(to[0]-from[0],to[2]-from[2])>.1);
            await page.reload();
            await page.locator('.aw-ending').waitFor();
            assert.deepEqual(await page.evaluate(()=>window.__game.save.read().sections['mill-1']),final.mill);
        }
        const issues=[...final.errors,...errors,...site.pageErrors,...site.missing,...site.outside];
        assert.deepEqual(issues,[]);
        const report={tier,inputs,restored,seconds:ms/1000,pictures:[...pictures],filmReport,lines,
            final,events,log,contacts};
        writeFileSync(join(out,tag+'.json'),JSON.stringify(report,null,2));
        console.log('PASS',tier,inputs,'inputs',restored,'reloads',ms/1000,'game seconds',pictures.size,'pictures',lines.length,'lines');
    } catch(e) {
        if(page && !page.isClosed()) {
            console.error(await page.evaluate(()=>{const g=window.__game,m=g?.mill?.read();return {
                errors:g?.errors,problem:g?.problem(),phase:m?.state.phase,job:m?.state.job,lines:m?.state.lines,
                targets:m?.targets,shot:m?.shot,here:m?.here,time:m?.time,run:g?.run?.state()};}).catch(()=>null));
            await page.screenshot({path:join(out,tag+'-failure.jpg')}).catch(()=>{});
        }
        console.error(errors,site.pageErrors,site.missing,site.outside);
        throw e;
    } finally {await site.close();}
}
for (const tier of args.includes('low')?['low']:args.includes('high')||movie||reload?['high']:['high','low']) await play(tier);
