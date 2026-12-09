// Run with Node 22.18+ and --preserve-symlinks so the shared runner resolves this lane's models.
//   node --preserve-symlinks engine-tests/gearling-models-a/prove.mjs crawler all
// Separate steps: check, pictures, size, cost (native pixel stress), mobile (tablet settings) and film.
// A check on the lite copy: node --preserve-symlinks engine-tests/gearling-models-a/prove.mjs rover check lite
// Library setup for a fresh checkout: library use each ID in this folder's library.lock.json here.
// GEARLING_ENGINE may point at a checkout of the digger's engine-tests/gearlings directory.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import sharp from 'sharp';

if (!process.execArgv.includes('--preserve-symlinks')) throw new Error('Use node --preserve-symlinks.');
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const runs = path.join(os.homedir(), 'ai-runs/aetherwild-demo');
const siblings = path.dirname(repo);
const mergedEngine = path.join(repo, 'engine-tests/gearlings');
const shared = process.env.GEARLING_ENGINE || (fs.existsSync(path.join(mergedEngine, 'run.mjs')) ? mergedEngine
    : path.join(siblings, 'aetherwild-gearling-digger/engine-tests/gearlings'));
const [slug, step = 'all', copy = 'web'] = process.argv.slice(2);
if (!['plain','web','lite'].includes(copy)) throw Error('The copy must be plain, web or lite.');
const names = { crawler: [1, 'Rock crawler'], tractor: [3, 'Tow tractor'], rover: [7, 'Six-wheeled rover'], standin: [0, 'Test model'] };
if (!Object.hasOwn(names, slug) || !['setup', 'all', 'check', 'pictures', 'preview', 'size', 'cost', 'mobile', 'film'].includes(step)) {
    throw new Error('Name a model and one of setup, all, check, pictures, size, cost or film.');
}
const [id, title] = names[slug];
const source = slug === 'standin' ? path.join(shared, 'models/standin') : path.join(mergedEngine, 'models', slug);
const mounted = path.join(here, 'models', slug);
// Set separate proof and gallery destinations when checking a revision.
const proofRoot = path.join(runs, 'look/gearlings-3d/work/gearling-models-a/proof');
const proof = path.join(process.env.GEARLING_PROOF_DIR || proofRoot, slug);
const show = process.env.GEARLING_REVIEW_DIR || path.join(runs, 'look/gearlings-3d/for-user/gearling-models-a');
const cut = path.join(runs, 'look/gearlings-v2/work/cut');
const padReport = path.join(proofRoot,'roost-pads-v9.json');
function ensurePadReport() {
    if (fs.existsSync(padReport)) return;
    fs.mkdirSync(path.dirname(padReport), { recursive: true });
    const world = path.join(os.homedir(),'ai-runs/aetherwild-world/way-in');
    const args=[path.join(world,'scripts/check_game_pads6.mjs'),path.join(world,'way-in-v8.glb'),path.join(world,'way-in-v9.glb'),path.join(world,'game/web-v9/way-in-high.glb'),padReport];
    const r=spawnSync(process.execPath,args,{encoding:'utf8',timeout:120000});
    if(r.status!==0) throw Error('Could not measure the world pads: '+r.stderr);
}
const picture = path.join(cut, 'C-body-' + id + '.png');
const block = path.join(cut, 'C-block.png');
const hash = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const write = (name, data) => fs.writeFileSync(path.join(proof, name + '.json'), JSON.stringify(data, null, 2) + '\n');
function link(target, at) {
    try { fs.symlinkSync(target, at); }
    catch (e) { if (e.code !== 'EEXIST' || fs.readlinkSync(at) !== target) throw e; }
}
for (const dir of [mounted, proof, show]) fs.mkdirSync(dir, { recursive: true });
for (const name of ['run.mjs', 'film.mjs', 'page']) link(path.join(shared, name), path.join(here, name));
for (const name of [slug+'.plain.glb', slug+'.glb', slug+'.lite.glb', 'rig-map.json']) link(path.join(source, name), path.join(mounted, name));
const rig = JSON.parse(fs.readFileSync(path.join(mounted, 'rig-map.json')));
const referenceName = rig.look?.reference || 'reference.png';
if (path.basename(referenceName) !== referenceName) throw Error('Expected a model-local reference.');
if (slug === 'standin') link(path.join(source, 'reference.png'),path.join(mounted,referenceName));
else {
    const flatten = (p, w, h) => sharp(p).flatten({ background: '#deddd9' }).resize(w,h,{fit:'contain',background:'#deddd9'}).png().toBuffer();
    const [a,b] = await Promise.all([flatten(picture,420,340),flatten(block,420,310)]);
    await sharp({create:{width:440,height:697,channels:3,background:'#deddd9'}}).composite([
        {input:a,left:10,top:12},{input:b,left:10,top:369}
    ]).png().toFile(path.join(mounted,referenceName));
}
const glob = path.join(os.homedir(), '.claude/skills');
const pcSize = path.join(glob, 'prop-modeling/scripts/pc_size_check.mjs');
const dims = rig.size_working_m;
const spec = { id: slug, what: title + ' at rest, with its cowl and working fittings.', size_m: dims,
    tolerance: {relative:0.012, absolute_m:0.003}, pivot:'floor', pivot_note:'Root on the floor midway between the sides. Fittings can extend farther at one end.',
    sources:[{kind:'game-scale',covers:['width','height','depth'],what:'The working model in authored metres; cowl near 0.40 m above the wheel contact plane.',source:'Look C body size chart, and the working dimensions independently evaluated by Blender in rig-map.json.'},
        {kind:'choice',covers:['width','height','depth'],what:'Axle spacing and fittings reproduce the approved working silhouette.',why:'The drawing defines cowl height; each type has its own tool and running gear.'}],
    derivation:'Full outside dimensions computed from all visible vertices in Blender and checked against drawn engine pixels and Rafi at 1.10 m. The physical 20 cm block is checked in the fold pose.',
    reference:{height_m:1.1,what:'Rafi (Aetherwild)'} };
fs.writeFileSync(path.join(mounted, slug+'.size.json'), JSON.stringify(spec,null,2)+'\n');
if (step === 'setup') process.exit(0);
const { openPage, modelInfo, frames, runPart, loadavg } = await import('./run.mjs');
const flags = step === 'all' ? new Set(['check','pictures','size','film','cost','mobile']) : new Set([step]);
const escaped = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function svgHeader(width, titleText, tag) {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="74"><rect width="100%" height="100%" fill="#eeeae2"/><text x="24" y="48" font-family="Helvetica Neue,Helvetica,sans-serif" font-weight="600" font-size="32" fill="#272720">${escaped(titleText)}</text><text x="${width-25}" y="46" text-anchor="end" font-family="Helvetica Neue,Helvetica,sans-serif" font-size="21" fill="#57554d">${escaped(tag)}</text></svg>`);
}
// Keep the unmodified day lighting for the game-distance and cost checks. For the close-ups, a
// neutral inspection stage opens the shadows around the brass spokes and the recessed eyes.
async function studioLight(s) {
    await s.page.evaluate(async () => {
        const pc = await import('playcanvas');
        const {app, camera, ground, sun} = window.__gt.internals();
        if (app.root.findByName('review-fill')) return;
        app.scene.skyboxIntensity = 1.35;
        camera.camera.clearColor = new pc.Color(.78,.77,.75);
        const floor = ground.render.meshInstances[0].material;
        floor.diffuse.set(.67,.66,.645); floor.update();
        sun.light.intensity = 1.35;
        const fill = new pc.Entity('review-fill');
        fill.addComponent('light',{type:'directional',color:new pc.Color(1,.97,.93),intensity:1.0,castShadows:false});
        fill.setEulerAngles(45,-130,12); app.root.addChild(fill);
        const rim = new pc.Entity('review-rim');
        rim.addComponent('light',{type:'directional',color:new pc.Color(.84,.91,1),intensity:.72,castShadows:false});
        rim.setEulerAngles(-55,28,-20); app.root.addChild(rim);
    });
}
async function shot(s, args) {
    await runPart(s.page,'pose',args);
    await frames(s.page,3);
    return s.page.screenshot({type:'png'});
}
async function board(engine, ref, titleText, tag, filename) {
    const left = await sharp(ref).flatten({background:'#deddd9'}).resize(444,490,{fit:'contain',background:'#deddd9'}).toBuffer();
    const right = await sharp(engine).resize(836,490,{fit:'cover',position:'centre'}).png().toBuffer();
    const caption = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="43"><rect width="100%" height="100%" fill="#eeeae2"/><g fill="#373731" font-family="Helvetica Neue,Helvetica,sans-serif" font-size="19"><text x="20" y="28">Approved drawing</text><text x="464" y="28">In the game engine</text></g></svg>');
    await sharp({create:{width:1280,height:607,channels:3,background:'#eeeae2'}}).composite([
        {input:svgHeader(1280,titleText,tag),top:0,left:0},{input:left,top:74,left:0},
        {input:right,top:74,left:444},{input:caption,top:564,left:0}]).jpeg({quality:92}).toFile(path.join(show,filename));
}
function cmd(args) {
    const p = spawnSync(process.execPath,args,{encoding:'utf8',cwd:repo,timeout:600000,maxBuffer:16*1024*1024});
    return {status:p.status,signal:p.signal,tail:(p.stdout+'\n'+p.stderr).trim().split('\n').slice(-12)};
}
async function inPage(tier, width, height, uncapped, fn) {
    const s = await openPage({model:slug,copy:tier,width,height,extraArgs:uncapped?['--disable-gpu-vsync','--disable-frame-rate-limit']:[]});
    try {
        if (!s.state.ready || !s.state.device?.isWebGPU) throw Error(JSON.stringify(s.state));
        const result = await fn(s);
        const errors = await s.page.evaluate(()=>window.__gt.errors);
        if (s.outside.length || s.missing.length || errors.length || s.consoleErrors.length) {
            throw Error(JSON.stringify({outside:s.outside,missing:s.missing,errors,console:s.consoleErrors}));
        }
        return result;
    } finally { await s.browser.close(); }
}
if (['check','preview','pictures','size','film'].some(x=>flags.has(x))) {
    await inPage(copy,1920,1080,false, async (s)=>{
        const data = await runPart(s.page,'load');
        data.health = {device:s.state.device, browser:s.browser.version(), modelBytes:modelInfo(slug,copy).bytes,sha256:hash(modelInfo(slug,copy).file)};
        if(copy !== 'plain' && id && (!data.extensionsUsed.includes('EXT_meshopt_compression') || !data.extensionsUsed.includes('KHR_texture_basisu'))) throw Error('The web copy lacks its geometry or texture codec.');
        write('load-'+copy,data);
        if(flags.has('check')) {
            const checks=await runPart(s.page,'checks');
            write('checks-'+copy,checks);
            if(id) {
                ensurePadReport();
                const { mechanics } = await import('./mechanics.mjs');
                const m=await mechanics(modelInfo(slug,copy).file,rig,padReport);
                write('mechanics-'+copy,m);
                if (m.beyondCube.count || m.folded.size.some(v=>Math.abs(v-.2)>.002)) throw Error('Occupied folded model exceeds its 20 cm cube.');
                const hooks=m.clipJointExcursions.clasp;
                if (!hooks['hook.L']?.maxTurnDegrees || !hooks['hook.R']?.maxTurnDegrees) throw Error('Clasp animation does not turn both hooks.');
                if(!Object.keys(m.clipJointExcursions[rig.skill]||{}).length) throw Error('The skill does not move any joints.');
            }
            if(!checks.allPass) throw Error(checks.summary.filter(x=>x.startsWith('FAIL')).join('\n'));
        }
        if(flags.has('preview')) {
            await s.page.addStyleTag({content:'#label,#note{display:none!important}'});
            await studioLight(s);
            const image=await shot(s,{camera:'close',yaw:-38,pitch:19,still:true});
            await sharp(image).resize(1100).jpeg({quality:90}).toFile(path.join(proof,'working-preview.jpg'));
        }
        if (flags.has('pictures')) {
            await s.page.addStyleTag({content:'#label,#note{display:none!important}'});
            const game=await shot(s,{camera:'game',yaw:30,still:true});
            await studioLight(s);
            const close=await shot(s,{camera:'close',yaw:-38,pitch:19,still:true});
            const folded=await shot(s,{camera:'close',yaw:-38,pitch:19,fold:1,box:'block',still:true});
            const skill=await shot(s,{camera:'close',yaw:-145,pitch:19,clip:rig.skill,t:(rig.clips[rig.skill]?.length||1)*.50,still:true});
            await board(close,picture,title,'Working body',slug+'-01-working-body.jpg');
            await board(game,picture,title,'Game camera · '+Number(data.gameCamera.distance.toFixed(2))+' m',slug+'-02-game-distance.jpg');
            await board(folded,block,title,'Folded for the roost',slug+'-03-folded-block.jpg');
            await board(skill,picture,title,({crawler:'Winch',tractor:'Tow reel',rover:'Cargo bed'})[slug],slug+'-04-working-tool.jpg');
        }
        if (flags.has('size')) {
            const views={};
            for(const state of ['working','block']) {
                const result=await runPart(s.page,'size',{state,view:'front'});
                await frames(s.page,3);
                const png=await s.page.screenshot({type:'png'});
                await sharp(png).resize(1280).jpeg({quality:90}).toFile(path.join(proof,state+'-beside-rafi.jpg'));
                views[state]={bounds:result.box,rafi:result.rafi};
            }
            write('size-'+copy,views);
            if(id) {
                const [working,folded]=await Promise.all(['working','block'].map(async part=>sharp(path.join(proof,part+'-beside-rafi.jpg')).extract({left:235,top:0,width:810,height:720}).resize(640,570).jpeg().toBuffer()));
                await sharp({create:{width:1280,height:644,channels:3,background:'#eeeae2'}}).composite([
                    {input:svgHeader(1280,title+' beside Rafi','Working and folded · Rafi is 1.10 m tall'),top:0,left:0},
                    {input:working,top:74,left:0},{input:folded,top:74,left:640}
                ]).jpeg({quality:92}).toFile(path.join(show,slug+'-06-beside-rafi.jpg'));
            }
        }
        if(flags.has('film')) {
            await studioLight(s);
            await s.page.addStyleTag({content:`#label{display:block!important;font-size:25px!important;color:#241f1a!important;text-shadow:0 1px 3px #fff!important}#note{display:none!important}body>div:has(>img){background:#deddd9!important}body>div:has(>img)>div{font-size:0!important}body>div:has(>img)>div::after{content:'Approved drawing · Look C';color:#34302a;font-size:23px}`});
            const {makeFilm}=await import('./film.mjs');
            const res=await makeFilm(s,'turntable',{model:slug,copy,out:proof},modelInfo(slug,copy));
            res.modelSha256=hash(modelInfo(slug,copy).file);
            write('turntable-'+copy,res);
            if(!res.shakePass) throw Error('Turntable shake check failed; see proof.');
            fs.copyFileSync(path.join(proof,'films/turntable.mp4'),path.join(show,slug+'-05-turntable-and-fold.mp4'));
        }
    });
}
if (flags.has('size')) {
    const args=[pcSize,'--glb',modelInfo(slug,copy).file,'--spec',path.join(mounted,slug+'.size.json'),'--engine',path.join(repo,'node_modules/playcanvas'),'--playwright',repo,'--out',path.join(proof,'pc-size-'+copy),'--device','webgpu','--name',slug];
    if(copy!=='plain') args.push('--meshopt',path.join(repo,'node_modules/meshoptimizer/meshopt_decoder.mjs'),'--basis',path.join(repo,'public/vendor/basis'));
    const check=cmd(args);write('pc-size-'+copy,check);
    console.log('pc_size_check',check);
    if(check.status!==0) throw Error('pc_size_check failed.');
}
for (const profile of ['cost', 'mobile'].filter(name => flags.has(name))) {
    const mobile = profile === 'mobile';
    const width=mobile?1080:2160,height=mobile?810:1620;
    const readings=await inPage('lite',width,height,true,async s=>{
        if(mobile) {
            // The shared page fixes its shadow range in each frame. Apply the game's low-tier
            // values to the proof page before its fresh boot. The game and its assets are untouched.
            await s.page.route('**/page/main.js',async route=>{
                let module=fs.readFileSync(path.join(shared,'page/main.js'),'utf8');
                const before=module;
                module=module.replace('samples: 4,','samples: 1,').replace(/^const GAME_SHADOW = .*;$/m,
                    "const GAME_SHADOW = {resolution:1024,cascades:2,distribution:.6,type:pc.SHADOW_PCF3_16F,distance:120,bias:.25,normalBias:.06,blend:0,from:'src/world/sky/light.ts low'};");
                if(module===before || !module.includes('samples: 1,') || !module.includes("light.ts low'")) throw Error('Shared stage changed; verify low settings.');
                await route.fulfill({contentType:'text/javascript',body:module});
            });
            await s.page.reload();
            await s.page.waitForFunction(()=>window.__gt?.ready||window.__gt?.failed,null,{timeout:240000});
            const state=await s.page.evaluate(()=>({ready:window.__gt.ready,device:window.__gt.device,errors:window.__gt.errors}));
            if(!state.ready || state.device?.samples!==1) throw Error('Low-tier boot: '+JSON.stringify(state));
            s.state=state;
        }
        const data=await runPart(s.page,'load');
        const series=[];
        for(const count of [1,10]) for(let sample=0;sample<3;sample++) {
            const load=loadavg();
            const r=await runPart(s.page,'cost',{count,seconds:2.5});
            series.push({...r,loadavg:load});
        }
        return {device:s.state.device,viewport:[width,height],copy:'lite',modelSha256:hash(modelInfo(slug,'lite').file),bytes:modelInfo(slug,'lite').bytes,triangles:data.engine.triangles,series};
    });
    const ratios=[25,40];
    readings.ipadEstimate = [1,10].map(count=>{
        const a=readings.series.filter(r=>r.count===count);
        const g=a.map(r=>r.gpuMsP50).sort((x,y)=>x-y);
        return {count,macGpuMsP50AcrossThree:[g[0],g[2]],macGpuMsMedian:g[1],estimatedA12GpuMsRange:ratios.map(r=>Number((g[1]*r).toFixed(1)))};
    });
    readings.caveat='Apple M5 Max measured at 2160 × 1620. A12 GPU estimate uses the published 25×–40× range in playcanvas-web/references/older-device-estimates.md; this does not establish physical iPad performance or whole-game memory use.';
    if(mobile) readings.caveat='Apple M5 Max at 1080 × 810 (DPR 1), one MSAA sample and two 1024 PCF3 shadow cascades, matching src/main.ts, src/world/sky/tone.ts and light.ts low. Drawn on the Gearling-only stage. A12 values are estimates using the studio 25×–40× multiplier, not device readings.';
    write(mobile?'cost-game-low':'cost-lite-mac',readings);
}
