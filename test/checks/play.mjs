// One live check per lab invocation. Serve the exact site on loopback first.
// node test/checks/play.mjs NUMBER OUTPUT_DIR SITE MANIFEST
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {installInspector} from './support/adapter.mjs';
import {settings} from './support/settings.mjs';
import registry from '../../checks/registry.json' with {type:'json'};

export function address(env=process.env) {
    const port=env.PORT||'5491';
    if (!/^\d+$/.test(port) || Number(port)<1 || Number(port)>65535) throw Error('Invalid PORT');
    return 'http://127.0.0.1:'+Number(port);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await main();

// The two decks declare centre pitch and box width in their constructors.
// Read those declarations independently of the measured edges. A changed
// or missing constructor is undeclared, never an inferred allowance.
export function deckDeclarations() {
    const read=path=>readFileSync(new URL('../../src/'+path,import.meta.url),'utf8');
    const spacing=match=>match && +match[1]>=+match[2] ?
        +match[1]*1000-match[2]*1000 : null;
    return {
        brake:spacing(read('game/morning/workshop.ts').match(
            /make\(\s*root,\s*['"]Deck board['"],\s*['"]box['"],[^,]+,\s*[-.\d]+\s*\+\s*i\s*\*\s*([.\d]+),\s*[-.\d]+,\s*[-.\d]+,\s*([.\d]+),/)),
        roost:spacing(read('parts/roost/stage-furniture.ts').match(
            /box\(['"]deck\.plank\.['"]\s*\+\s*i,[^;]*?\[\s*[-.\d]+\s*\+\s*i\s*\*\s*([.\d]+),[^\]]+\],\s*\[\s*([.\d]+),/))
    };
}

// A second top-level page in its own browser context. Do not install
// game hooks, navigate, render content or drive its clock. Record the
// complete time series so the empty-page result can be checked offline.
async function startControl(browser) {
    const empty=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
    await empty.evaluate(()=>{
        const sample=globalThis.control={url:location.href,visible:!document.hidden,
            started:performance.timeOrigin+performance.now(),times:[]};
        document.addEventListener('visibilitychange',()=>{sample.visible &&= !document.hidden;});
        function frame(ms) {
            sample.times.push(ms);
            globalThis.next=requestAnimationFrame(frame);
        }
        globalThis.next=requestAnimationFrame(frame);
    });
    return async()=>empty.evaluate(()=>{
        cancelAnimationFrame(globalThis.next);
        return {...globalThis.control,ended:performance.timeOrigin+performance.now()};
    });
}

export function withControl(row,empty) {
    const times=empty?.times??[];
    const dt=times.slice(1).map((t,i)=>t-times[i]);
    const valid=empty?.visible && dt.length && dt.every(t=>Number.isFinite(t) && t>0);
    const under=ms=>valid?dt.filter(t=>t<ms).length/dt.length:null;
    // The same TIE-3 lines as memory.mjs, 01/standards.md:525–526.
    const under17=under(17),under20=under(20);
    const settled=!!valid && under17>=.95 && under20>=.99;
    row.result.captureControl={...empty,intervals:dt.length,under17,under20,settled};
    if (!valid || !settled && row.status!=='pass') {
        row.status='unsettled';
        row.result.observations=row.result.why;
        row.result.why=valid?settings.underLoad:'no reading: empty page';
    }
    return row;
}

// Director, 17 Dec 09:50 and 10:33. Use the saved Start route for 18.
// Stand still or hold W through the first draw owned by Jerk. Both use
// the normal live-1 capture before Shake, with the same pointing limits.
async function walkToJerk(page, ready, steer) {
    const {stretchReach}=await import('../browser/stretch-reach.ts');
    const read=file=>JSON.parse(readFileSync('content/story/'+file+'.json','utf8'));
    const files=Object.fromEntries(read('run').parts.slice(0,5).map(({id})=>[id+'.json',read('beats/'+id)]));
    const saved=stretchReach('town.walk/Path',files);
    await page.waitForFunction(()=>globalThis.__game?.ready,null,{timeout:90000});
    await page.evaluate(async roughStretch=>{
        const {save}=window.__game;
        const {key}=window.__game.direction.saveState();
        await save.write({look:'look-1',sections:{...save.read().sections,[key]:roughStretch}});
        await save.settled();
    },saved);
    // A browser reload auto-resumes. A new visit offers Keep playing.
    await page.goto(page.url(),{waitUntil:'domcontentloaded'});
    await ready();
    await page.locator('.aw-start-go').click();
    await page.waitForFunction(()=>window.__game.direction.state().current==='town.walk',null,{timeout:90000});
    if (steer) await page.keyboard.down('w');
    try {
        return await page.evaluate(async steer=>{
            const {ctx}=globalThis.__liveJob;
            const steps=[];
            for (let i=0;i<180;i++) {
                const step=await ctx.step(({ms,beat,frame,camera})=>{
                    const {steering,follow,at,moving}=ctx.game.direction.state();
                    return {ms,beat,frame,camera,steering,follow,at,moving};
                });
                steps.push(step);
                if (step.beat==='Jerk' && steps.at(-2)?.beat==='Jerk') break;
            }
            const i=steps.findIndex(s=>s.beat==='Jerk');
            if (i<1 || steps[i-1].beat!=='Path' || steps[i+1]?.beat!=='Jerk' ||
                !steps.slice(i-1,i+2).every(s=>steer ? s.steering && s.follow && s.moving :
                    s.steering===false && s.moving===false))
                throw Error('Unexpected movement through Jerk '+JSON.stringify(steps.slice(-3)));
            return steps;
        },steer);
    } finally { if (steer) await page.keyboard.up('w'); }
}

// Check 1's plain route (the Game Director, 17 Dec 2026, 5:33 PM). walkToJerk has already
// reached town.walk/Path by the saved Start route, standing; 3.01 is measured there. Then the
// saved Start route to town.mara/Kick and Keep playing, the same way, for 3.04 and 3.05.
async function plainRoute(page,ready,collect,hill) {
    const at=visit=>Object.fromEntries(Object.entries(hill).filter(([,m])=>m.visit===visit));
    const walk=await collect('capture',at('town.walk'));
    const mara=await reachSaved(page,ready,'town.mara/Kick');
    const scaffold=await collect('capture',at('town.mara'));
    return {...scaffold,frames:[...walk.frames,...scaffold.frames],expected:[...walk.expected,...scaffold.expected],
        complete:walk.complete && scaffold.complete,events:[...walk.events,...scaffold.events],
        errors:[...walk.errors,...scaffold.errors],legs:{walkFrames:walk.frames.length,mara}};
}

// Write the saved Start route to DESTINATION (visit/beat), reload, press Keep playing and wait
// until the stretch is in that visit.
async function reachSaved(page,ready,destination) {
    const {stretchReach}=await import('../browser/stretch-reach.ts');
    const read=file=>JSON.parse(readFileSync('content/story/'+file+'.json','utf8'));
    const files=Object.fromEntries(read('run').parts.slice(0,5).map(({id})=>[id+'.json',read('beats/'+id)]));
    const saved=stretchReach(destination,files);
    await page.evaluate(async roughStretch=>{
        const {save}=window.__game;
        const {key}=window.__game.direction.saveState();
        await save.write({look:'look-1',sections:{...save.read().sections,[key]:roughStretch}});
        await save.settled();
    },saved);
    await page.goto(page.url(),{waitUntil:'domcontentloaded'});
    await ready();
    const button=await page.locator('.aw-start-go').innerText();
    await page.locator('.aw-start-go').click();
    const visit=destination.split('/')[0];
    await page.waitForFunction(v=>window.__game.direction.state().current===v,visit,{timeout:90000});
    const state=await page.evaluate(()=>{const s=window.__game.direction.state(); return {current:s.current,at:s.at};});
    return {destination,button,state};
}

async function main() {
    const [number,out,site,manifest,variant]=process.argv.slice(2);
    if (variant && (number!=='1' || !/^--(steer|stand)(-proposed)?$/.test(variant)))
        throw Error('Only live-1 accepts --stand or --steer, optionally suffixed with -proposed');
    const spec=registry.checks.find(c=>c.live===Number(number));
    if (!manifest || !spec) throw Error('Expected check 1–10, output directory, served site and its manifest');
    const {compareSite}=await import(join(homedir(),'.claude/skills/build-checks/scripts/site_manifest.mjs'));
    const identity=compareSite(JSON.parse(readFileSync(manifest)),site);
    if (!identity.ok) throw Error('Manifest does not match served folder');
    const check=await import('../../checks/'+spec.file);
    // Check 1's plain route arrives the real way, like the four: 3.01 on the town walk, then 3.04
    // and 3.05 in town.mara (the Game Director, 17 Dec 2026, 5:33 PM). The direct ?part=town start
    // runs the old town part, which no player reaches: a resume lands on the real arrival
    // (~/ai-runs/aetherwild-demo/phase2-2026-12-16/hill-check1/resume-1048ad63). A direct-entry
    // test is listed for later (registry live-1, missing), outside this check.
    const plain=spec.live===1 && !variant;
    const route=variant||plain?{persist:true}:check.route??{part:'town'};
    const origin=address();
    const errors=[];
    const browser=await chromium.launch({headless:true,channel:'chromium',args:['--mute-audio']});
    try {
        const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1,hasTouch:spec.live===9});
        page.on('pageerror',err=>errors.push(err.message));
        await page.addInitScript({content:'globalThis.__liveInspector=('+installInspector.toString()+')('+[4,5].includes(spec.live)+');'});
        // Test modules stay outside the site, served only inside this Playwright page.
        const modules=new Set([...registry.checks.filter(c=>c.live).map(c=>'checks/'+c.file),...registry.support]);
        await page.route(origin+'/__probe/**',r=>{
            const file=new URL(r.request().url()).pathname.slice('/__probe/'.length);
            return modules.has(file)?r.fulfill({path:file,contentType:'text/javascript'}):r.abort();
        });
        const input=new URLSearchParams({seed:'41'});
        if (!route.persist) input.set('fresh','1');
        if (!route.real) input.set('still','1');
        if (route.part) input.set('part',route.part);
        const proposed=variant?.endsWith('-proposed');
        if (proposed) input.set('lines','proposed');
        const url=origin+'/?'+input;
        async function ready() {
            await page.waitForFunction(()=>globalThis.__game?.ready,null,{timeout:90000});
            if ([1,2,7,9].includes(spec.live)) await page.addScriptTag({path:'node_modules/playcanvas/build/playcanvas.js'});
            await page.evaluate(async file=>{
                const adapter=await import('/__probe/test/checks/support/adapter.mjs');
                const task=await import('/__probe/checks/'+file);
                const ctx=adapter.observe(window.__game,globalThis.__liveInspector);
                globalThis.__liveJob={task,ctx};
            },spec.file);
        }
        const began=performance.now();
        await page.goto(url,{waitUntil:'domcontentloaded'});
        const steering=variant||plain?await walkToJerk(page,ready,!!variant?.startsWith('--steer')):undefined;
        if (!variant && !plain) await ready();
        const loadMs=performance.now()-began;
        const collect=async (method='capture',arg)=>page.evaluate(async ({method,arg})=>{
            const {task,ctx}=globalThis.__liveJob;
            const data=await task[method](ctx,arg);
            return {...data,events:ctx.log.events,runnerAttached:ctx.log.attached,errors:ctx.game.errors,build:ctx.game.build,device:ctx.game.device().type};
        },{method,arg});
        const stopControl=route.real && await startControl(browser);
        // Rafi refers back to the mill with "It's" at the very first word.
        const mentions=variant?{
            [proposed?'3.01-b':'3.01']:{target:'windmill_sails',word:'windmill'},
            '3.02':{target:'windmill_sails',word:'it'}
        }:undefined;
        const run=check.play?await check.play({page,collect,ready,loadMs,decks:spec.live===5?deckDeclarations():null}):
            plain?await plainRoute(page,ready,collect,check.hill):await collect('capture',mentions);
        const control=stopControl && await stopControl();
        run.errors=[...errors,...run.errors];
        run.liveCapture=true;
        run.fingerprint=identity.fingerprint;
        if (spec.live===10 && process.env.DOCK_TRACE)
            run.dock=JSON.parse(readFileSync(process.env.DOCK_TRACE,'utf8'));
        const row=check.default(run,spec);
        if (route.real) withControl(row,control);
        row.result.capture={url,variant,steering,legs:run.legs,build:run.build,device:run.device,loadMs,gpuLoad:process.env.HEAVY_GPU_LOAD??null};
        const line=[row.id,row.status,row.result.why].join(' — ').replaceAll('\n',' ');
        mkdirSync(out,{recursive:true});
        writeFileSync(join(out,row.id+'.json'),JSON.stringify(row,null,2)+'\n');
        writeFileSync(join(out,row.id+'.txt'),line+'\n');
        console.log(line);
        process.exitCode=row.status==='pass'?0:row.status==='unsettled'?2:1;
    } finally { await browser.close(); }
}
