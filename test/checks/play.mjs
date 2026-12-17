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

async function main() {
    const [number,out,site,manifest]=process.argv.slice(2);
    const spec=registry.checks.find(c=>c.live===Number(number));
    if (!manifest || !spec) throw Error('Expected check 1–10, output directory, served site and its manifest');
    const {compareSite}=await import(join(homedir(),'.claude/skills/build-checks/scripts/site_manifest.mjs'));
    const identity=compareSite(JSON.parse(readFileSync(manifest)),site);
    if (!identity.ok) throw Error('Manifest does not match served folder');
    const check=await import('../../checks/'+spec.file);
    const route=check.route??{part:'town'};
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
        await ready();
        const loadMs=performance.now()-began;
        const collect=async (method='capture',arg)=>page.evaluate(async ({method,arg})=>{
            const {task,ctx}=globalThis.__liveJob;
            const data=await task[method](ctx,arg);
            return {...data,events:ctx.log.events,runnerAttached:ctx.log.attached,errors:ctx.game.errors,build:ctx.game.build,device:ctx.game.device().type};
        },{method,arg});
        const stopControl=route.real && await startControl(browser);
        const run=check.play?await check.play({page,collect,ready,loadMs,decks:spec.live===5?deckDeclarations():null}):await collect();
        const control=stopControl && await stopControl();
        run.errors=[...errors,...run.errors];
        run.liveCapture=true;
        run.fingerprint=identity.fingerprint;
        if (spec.live===10 && process.env.DOCK_TRACE)
            run.dock=JSON.parse(readFileSync(process.env.DOCK_TRACE,'utf8'));
        const row=check.default(run,spec);
        if (route.real) withControl(row,control);
        row.result.capture={url,build:run.build,device:run.device,loadMs,gpuLoad:process.env.HEAVY_GPU_LOAD??null};
        const line=[row.id,row.status,row.result.why].join(' — ').replaceAll('\n',' ');
        mkdirSync(out,{recursive:true});
        writeFileSync(join(out,row.id+'.json'),JSON.stringify(row,null,2)+'\n');
        writeFileSync(join(out,row.id+'.txt'),line+'\n');
        console.log(line);
        process.exitCode=row.status==='pass'?0:row.status==='unsettled'?2:1;
    } finally { await browser.close(); }
}
