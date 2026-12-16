// One live check per lab invocation. Serve the exact site on loopback first.
// node test/checks/play.mjs NUMBER OUTPUT_DIR SITE MANIFEST
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
import {installInspector} from '../../checks/adapter.mjs';
import registry from '../../checks/registry.json' with {type:'json'};

const [number,out,site,manifest]=process.argv.slice(2);
const spec=registry.checks.find(c=>c.live===Number(number));
if (!manifest || !spec) throw Error('Expected check 1–10, output directory, served site and its manifest');
const {compareSite}=await import(join(homedir(),'.claude/skills/build-checks/scripts/site_manifest.mjs'));
const identity=compareSite(JSON.parse(readFileSync(manifest)),site);
if (!identity.ok) throw Error('Manifest does not match served folder');
const check=await import('../../checks/'+spec.file);
const route=check.route??{part:'town'};
const address='http://127.0.0.1:5491';
const errors=[];
const browser=await chromium.launch({headless:true,channel:'chromium',args:['--mute-audio']});
try {
    const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1,hasTouch:spec.live===9});
    page.on('pageerror',err=>errors.push(err.message));
    await page.addInitScript({content:'globalThis.__liveInspector=('+installInspector.toString()+')();'});
    // Test modules stay outside the site, served only inside this Playwright page.
    const modules=new Set([...registry.checks.filter(c=>c.live).map(c=>c.file),'adapter.mjs','motion/reader.mjs','settings.mjs']);
    await page.route(address+'/__probe/**',r=>{
        const file=new URL(r.request().url()).pathname.slice('/__probe/'.length);
        return modules.has(file)?r.fulfill({path:join('checks',file),contentType:'text/javascript'}):r.abort();
    });
    const input=new URLSearchParams({seed:'41'});
    if (!route.persist) input.set('fresh','1');
    if (!route.real) input.set('still','1');
    if (route.part) input.set('part',route.part);
    const url=address+'/?'+input;
    async function ready() {
        await page.waitForFunction(()=>globalThis.__game?.ready,null,{timeout:90000});
        if ([1,2,7,9].includes(spec.live)) await page.addScriptTag({path:'node_modules/playcanvas/build/playcanvas.js'});
        await page.evaluate(async file=>{
            const adapter=await import('/__probe/adapter.mjs');
            const task=await import('/__probe/'+file);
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
    const run=check.play?await check.play({page,collect,ready,loadMs}):await collect();
    run.errors=[...errors,...run.errors];
    run.fingerprint=identity.fingerprint;
    const row=check.default(run,spec);
    row.result.capture={url,build:run.build,device:run.device,loadMs,gpuLoad:process.env.HEAVY_GPU_LOAD??null};
    const line=[row.id,row.status,row.result.why].join(' — ').replaceAll('\n',' ');
    mkdirSync(out,{recursive:true});
    writeFileSync(join(out,row.id+'.json'),JSON.stringify(row,null,2)+'\n');
    writeFileSync(join(out,row.id+'.txt'),line+'\n');
    console.log(line);
    process.exitCode=row.status==='pass'?0:1;
} finally { await browser.close(); }
