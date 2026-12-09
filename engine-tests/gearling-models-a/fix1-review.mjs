// node --preserve-symlinks engine-tests/gearling-models-a/fix1-review.mjs crawler before
// Use compare, film, webkit and engine for frozen revised files. Use sample to inspect a plain work in progress.
// This reuses the PlayCanvas Gearling page mounted by prove.mjs setup. No web server is started.
// Rebuild the first-build still with before, then run compare, film, webkit, engine and verify.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import sharp from 'sharp';
import { MonotoneCurve } from './library/rh-camera-curve/camera-curve.mjs';
import { measure } from './library/rh-camera-motion/camera-motion.mjs';
import { here,work,gallery,asset,hash,refPath,bodies,firstCommit,withStage,reviewLight,part } from './fix1-stage.mjs';
const [slug,task,variant='web']=process.argv.slice(2);
if (!Object.hasOwn(bodies,slug) || !['before','compare','sample','film','webkit','engine','verify','block'].includes(task)) throw Error('Use an existing body with before, compare, sample, film, webkit, engine, block or verify.');
const [,title,tool] = bodies[slug];
const dir=path.join(work,slug);
fs.mkdirSync(dir,{recursive:true});fs.mkdirSync(gallery,{recursive:true});
const write=(name,obj)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(obj,null,2)+'\n');
const cream='#efede8',ink='#34302b';
const look={crawler:{yaw:-50,target:[0,.176,.006],distance:1.99},tractor:{yaw:-42,target:[0,.179,.006],distance:1.98},rover:{yaw:-44,target:[0,.164,-.012],distance:1.95}}[slug];
const camera={camera:'close',pitch:12,fov:19.2,...look};
function label(width,height,text,{size=26,x=20,y=height*.69,bg=cream,weight=500}={}) {
    return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="${bg}"/><text x="${x}" y="${y}" font-family="Helvetica Neue,Helvetica,Arial,sans-serif" font-weight="${weight}" font-size="${size}" fill="${ink}">${text}</text></svg>`);
}
async function shot(page,cam,time=.23,aim=null) {
    await part(page,'pose',{...cam,clip:'idle',t:time,still:true});
    const view=await part(page,'cam',{...cam,shadowDistance:2.85});
    // Keep the held breathing pose and let the eye joints settle on a target with the lids open.
    await part(page,'act',{autoGlances:false,autoBlinks:false,still:false,look:aim});
    for(let i=0;i<9;i++) await part(page,'step',{});
    const state=await page.evaluate(()=>window.__gt.internals().gs[0].state());
    return {image:await page.screenshot({type:'png'}),view,state};
}
async function compositions(after,face,sample=false) {
    const dest=sample?dir:gallery;
    const prefix=sample?'sample-':slug+'-';
    const before=path.join(dir,'first-working.png');
    const approved=await sharp(refPath(slug)).flatten({background:'#eae9e6'}).resize(424,357,{fit:'contain',background:'#eae9e6'}).png().toBuffer();
    const render=buf=>sharp(buf).resize(424,357,{fit:'cover'}).png().toBuffer();
    const panels=await Promise.all([Promise.resolve(approved),render(before),render(after)]);
    const labels=['Look C','First build','Revised build'];
    await sharp({create:{width:1280,height:451,channels:3,background:cream}}).composite([
        {input:label(1280,53,title+' under studio light',{size:30,x:16,y:37,weight:600}),left:0,top:0},
        ...panels.map((input,i)=>({input,left:i*428,top:53})),
        ...labels.map((text,i)=>({input:label(424,41,text,{size:21,x:15,y:29}),left:i*428,top:410}))
    ]).jpeg({quality:94}).toFile(path.join(dest,prefix+'01-look-c-first-and-revised.jpg'));
    const crop=await sharp(face).resize(1120,714,{fit:'cover',position:'centre'}).png().toBuffer();
    await sharp({create:{width:1120,height:771,channels:3,background:cream}}).composite([{input:crop,left:0,top:0},
        {input:label(1120,57,title+' looking up · open eyes under studio light',{size:27}),left:0,top:714}])
        .jpeg({quality:94}).toFile(path.join(dest,prefix+'02-open-eyes.jpg'));
}
if(task==='before'||task==='compare'||task==='sample'){
    const first=task==='before';
    const expected=hash(asset(slug,slug+'.glb',true));
    if (task==='compare' && hash(asset(slug,slug+'.glb'))===expected) throw Error('The revised and first build are identical.');
    await withStage(slug,{first,copy:task==='sample'?variant:'web'},async(page,meta)=>{
        await reviewLight(page);
        const full=await shot(page,camera);
        const note={...meta,rig:undefined,camera:full.view,state:full.state,light:'Procedural studio HDR softboxes, diffuse floor and upper-left sun. No change to asset materials.'};
        if(first){await fs.promises.writeFile(path.join(dir,'first-working.png'),full.image);write('first-build',note);return;}
        const before=JSON.parse(fs.readFileSync(path.join(dir,'first-build.json')));
        if(before.modelHash!==expected || JSON.stringify(before.camera.position)!==JSON.stringify(note.camera.position) || before.camera.fov!==note.camera.fov) throw Error('First and revised camera/file do not match.');
        const I=await part(page,'info');
        const faceCam={camera:'face',yaw:-8,pitch:9,fov:39,distance:Math.max(.305,I.eyeSpread*2.65),
            target:I.eyesMid.map((v,i)=>v+[0,-.012,-.006][i])};
        const face=await shot(page,faceCam,.27,[I.eyesMid[0]-.018,I.eyesMid[1]+.035,I.eyesMid[2]+.7]);
        await compositions(full.image,face.image,task==='sample');
        write(task==='sample'?'sample-pictures':'pictures',{...note,face:face.view,faceState:face.state,matchTo:firstCommit,reference:refPath(slug)});
    });
}
if(task==='webkit'){
    await withStage(slug,{copy:'lite',browserName:'webkit',low:true,width:1080,height:810},async(page,meta)=>{
        const checks=await part(page,'checks');
        await part(page,'act',{play:{clip:'drive',fade:0}});
        for(let i=0;i<12;i++) await part(page,'step');
        const drive=await page.evaluate(()=>window.__gt.internals().gs[0].state());
        write('webkit-lite',{...meta,rig:undefined,checks,drive,limitations:'Native macOS WebKit on the M5 Max. Device fit and memory still need physical iPad verification.'});
        if(!checks.allPass || !drive.layers.some(layer=>layer.name==='drive' && layer.t>=.38)) throw Error(JSON.stringify({checks:checks.summary,drive}));
    });
}
if(task==='film'){
    const fps=30;
    await withStage(slug,{width:1920,height:1080},async(page,meta)=>{
        const baseline=hash(asset(slug,slug+'.glb',true));
        if(meta.modelHash===baseline) throw Error('Refusing a revised film made from the first build.');
        await reviewLight(page);
        await part(page,'stage',{count:1});
        const I=await part(page,'info');
        await part(page,'panel',{on:true,src:'/models/'+slug+'/look-c.png',caption:'Look C · '+title});
        await page.addStyleTag({content:`body>div:has(>img){background:#e9e8e5!important}body>div:has(>img)>div{font:500 26px Helvetica,Arial!important;color:#35342e!important}#label{display:block!important;top:22px!important;left:26px!important;color:#35342e!important;font:600 29px Helvetica,Arial!important;text-shadow:0 1px 3px #eee!important}#note{display:none!important}`});
        const toolTime=6.1,foldTime=toolTime+I.clips[meta.rig.skill].engineLength+.42;
        const claspTime=foldTime+I.clips.fold.engineLength+.26;
        const releaseTime=claspTime+I.clips.clasp.engineLength+.23;
        const unfoldTime=releaseTime+I.clips.unclasp.engineLength+.25;
        const happyTime=unfoldTime+I.clips.unfold.engineLength+.18;
        const end=happyTime+I.clips.happy.engineLength+.45;
        const face=I.eyesMid.map((v,i)=>v+[0,-.012,-.010][i]);
        const body=look.target, block=[0,.102,0], side=slug==='crawler'?-81:-129;
        const keys=[
            [0,face,-9,10,Math.max(.34,I.eyeSpread*2.9)],
            [1.55,face,-12,10,Math.max(.36,I.eyeSpread*3.0)],
            [3.8,body,-37,19,1.02],[5.3,body,side+31,21,1.055],
            [toolTime+.5,body,side,22,1.03],[foldTime,body,side-10,21,.99],
            [claspTime,block,-71,17,.60],[releaseTime,block,-68,17,.51],[unfoldTime-.12,block,-64,17,.56],
            [happyTime,body,-28,16,1.10],[end-.40,body,-22,15,1.10],[end,body,-21,15,1.10]
        ];
        const times=keys.map(k=>k[0]);
        const curve=values=>new MonotoneCurve(times,values);
        const aim=[0,1,2].map(axis=>curve(keys.map(k=>k[1][axis])));
        const yaw=curve(keys.map(k=>k[2])),pitch=curve(keys.map(k=>k[3])),distance=curve(keys.map(k=>Math.log(k[4])));
        const radius=await page.evaluate(()=>{const g=window.__gt.internals().gs[0];return Math.min(...[...g.nodes.entries()].filter(([n])=>n.startsWith('wheel.')).map(([,n])=>n.getPosition().y));});
        const cycle=meta.rig.drive?.distance_m_per_cycle||2*Math.PI*radius;
        const travel=.52;
        const smooth=x=>{const v=Math.max(0,Math.min(1,x));return v*v*(3-2*v);};
        const frameAt=t=>Math.round(t*fps);
        const ff=spawn('/opt/homebrew/bin/ffmpeg',['-y','-loglevel','error','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','-',
            '-c:v','libx264','-preset','fast','-crf','18','-pix_fmt','yuv420p','-movflags','+faststart',path.join(dir,'face-tool-and-fold.mp4')],{stdio:['pipe','ignore','pipe']});
        let ffError='';ff.stderr.on('data',s=>{ffError+=s;});
        const closed=new Promise((resolve,reject)=>{ff.on('close',resolve);ff.on('error',reject);});
        const poses=[],states=[];
        const steps=[
            [0,'Looking around',{play:{clip:'idle',fade:0},autoBlinks:false,autoGlances:false,still:false,look:[face[0]-.07,face[1]+.05,face[2]+.65]}],
            [.57,null,{look:[face[0]+.13,face[1]+.10,face[2]+.50],dart:.16}],
            [.94,null,{blink:true}],
            [1.46,null,{look:[face[0]-.07,face[1]+.035,face[2]+.66],dart:.20}],
            [2.4,'Rolling forward',{look:null}],
            [5.38,'Standing still',{play:{clip:'hold',fade:.15}}],
            [toolTime,tool,{play:{clip:meta.rig.skill,fade:.13,loop:false}}],
            [foldTime,'Folding for the roost',{play:{clip:'fold',fade:.15}}],
            [claspTime,'Closing the brass clasp',{play:{clip:'clasp',fade:0}}],
            [releaseTime,'Releasing the clasp',{play:{clip:'unclasp',fade:0}}],
            [unfoldTime,'Unfolding',{play:{clip:'unfold',fade:0}}],
            [happyTime,'Happy to see you',{play:{clip:'happy',fade:.15},look:'camera'}],
            [happyTime+I.clips.happy.engineLength,null,{play:{clip:'idle',fade:.16},look:'camera'}]
        ];
        try{
            for(let i=0;i<frameAt(end);i++){
                const t=i/fps;
                const u=smooth((t-2.4)/(5.38-2.4)),z=travel*u;
                const p=aim.map(c=>c.at(t));p[2]+=z;
                const cam={target:p,yaw:yaw.at(t),pitch:pitch.at(t),distance:Math.exp(distance.at(t)),fov:38};
                const active=steps.filter(s=>frameAt(s[0])===i);
                const acts=active.map(s=>s[2]);
                if(t>=2.4&&t<5.38) acts.push({hold:{clip:'drive',t:(z/cycle*I.clips.drive.engineLength)%I.clips.drive.engineLength}});
                const cap=active.find(s=>s[1])?.[1];
                const r=await page.evaluate(async({z,cam,acts,cap})=>{
                    const g=window.__gt.internals().gs[0];
                    g.entity.setPosition(0,0,z);
                    const r=await window.__gt.run('step',{cam,acts,...(cap?{label:cap}:{})});
                    const q=g.need('hook.L').getLocalRotation();
                    return {...r,state:g.state(),hook:[q.x,q.y,q.z,q.w]};
                },{z,cam,acts,cap});
                poses.push(r.pose);
                states.push({t,rootZ:z,layers:r.state.layers,eyes:r.state.eyes,blink:r.state.blink,hook:r.hook});
                const frame=await page.screenshot({type:'jpeg',quality:91});
                if(!ff.stdin.write(frame)) await new Promise(r=>ff.stdin.once('drain',r));
            }
        }finally{ff.stdin.end();}
        if(await closed!==0) throw Error(ffError);
        const video=path.join(dir,'face-tool-and-fold.mp4'),skills=path.join(os.homedir(),'.claude/skills/build-checks/scripts');
        const sh=spawnSync(path.join(os.homedir(),'.local/opt/coacd-1.0.14/bin/python'),['-I',path.join(skills,'shake.py'),video,'--json'],{encoding:'utf8',timeout:300000});
        const strip=spawnSync('/opt/homebrew/bin/python3',['-I',path.join(skills,'frames.py'),'strip',video,'0',String(end),String(16/end),
            path.join(dir,'film-strip.jpg'),'--grid','4x4','--cell','400:225'],{encoding:'utf8',timeout:180000});
        const verdict=JSON.parse(sh.stdout);const motion=measure(poses);
        const peakBlink=Math.max(...states.map(s=>s.blink)),lastBlink=states[frameAt(1.5)].blink;
        const hookStart=states[frameAt(claspTime)-1].hook;
        const hookSwing=Math.max(...states.slice(frameAt(claspTime),frameAt(unfoldTime)).map(s=>
            2*Math.acos(Math.min(1,Math.abs(s.hook.reduce((total,v,i)=>total+v*hookStart[i],0))))*180/Math.PI));
        const happyPlayed=states.some(s=>s.layers.some(l=>l.name==='happy'&&l.weight>.9&&l.t>.15));
        write('film-motion',{poses,states});
        write('film',{slug,modelHash:meta.modelHash,videoSha256:hash(fs.readFileSync(video)),file:path.basename(video),width:1920,height:1080,frames:poses.length,
            fps,seconds:poses.length/fps,peakBlink,lastBlink,hookSwingDegrees:hookSwing,happyPlayed,driveTravelMetres:travel,distancePerWheelCycle:cycle,
            timeline:steps.filter(s=>s[1]).map(s=>[s[0],s[1]]),shake:verdict,shakePass:sh.status===0,cameraCuts:motion.cuts.length,
            highestCameraTurnPerFrame:motion.worst.turn?.value,highestCameraJoltMetres:motion.worst.jolt?.value,stripExit:strip.status});
        if(sh.status!==0||motion.cuts.length||peakBlink<.95||lastBlink>.001||hookSwing<5||!happyPlayed||strip.status!==0) throw Error('Film checks failed. See '+dir+'/film.json');
        fs.copyFileSync(video,path.join(gallery,slug+'-03-face-tool-and-fold.mp4'));
    });
}

if(task==='engine'){
    const jobs=[['check','plain'],['check','web'],['check','lite'],['size','web'],['mobile','lite']];
    for(const [step,copy] of jobs){
        const r=spawnSync(process.execPath,['--preserve-symlinks',path.join(here,'prove.mjs'),slug,step,copy],
            {encoding:'utf8',timeout:300000,env:{...process.env,GEARLING_PROOF_DIR:work,GEARLING_REVIEW_DIR:path.join(work,'rafi')}});
        const log=(r.stdout||'')+(r.stderr||'');
        if(r.status!==0) throw Error(step+' '+copy+' failed: '+log.slice(-2000));
    }
}
if(task==='verify'){
    const read=file=>JSON.parse(fs.readFileSync(path.join(dir,file+'.json')));
    const check=(v,msg)=>{if(!v) throw Error(slug+': '+msg);};
    const variants={};
    const rig=JSON.parse(asset(slug,'rig-map.json'));
    for(const copy of ['plain','web','lite']){
        const loaded=read('load-'+copy),checks=read('checks-'+copy),motion=read('mechanics-'+copy);
        const name=slug+({plain:'.plain.glb',web:'.glb',lite:'.lite.glb'}[copy]);
        const sha=hash(asset(slug,name));
        check(loaded.health.sha256===sha && checks.passed===15 && checks.allPass,'engine checks or file fingerprint');
        check(!motion.beyondCube.count && motion.folded.size.every(v=>Math.abs(v-.2)<.002),'occupied folded box');
        const blink=checks.items.find(c=>c.check==='blink');
        check(blink.clip.lidPeakShareOfShut.every(v=>v>=.95) && blink.shareOfShutAtPeak.every(v=>v>=.95),'complete authored and runtime blinks');
        const skillMotion=motion.clipJointExcursions[rig.skill];
        const movingTool={crawler:'grapnel',tractor:'tow-hook',rover:'cowl'}[slug];
        check(skillMotion[movingTool]?.maxMoveMm>1,'moving working tool');
        const range=motion.foldSupportSamples.map(s=>s.lowestMm);
        variants[copy]={sha256:sha,triangles:loaded.engine.triangles,bytes:loaded.health.modelBytes,checks:checks.passed,
            blinkClipLidPeakShare:blink.clip.lidPeakShareOfShut,runtimeLidPeak:blink.shareOfShutAtPeak,foldedMetres:motion.folded.size,
            foldFloorRangeMm:[Math.min(...range),Math.max(...range)],fitsAllPadsFrom:motion.allSupportsInsideFrom,
            toolMotion:skillMotion};
    }
    const wk=read('webkit-lite'),cost=read('cost-game-low'),photos=read('pictures'),vid=read('film'),base=read('first-build'),sizing=read('pc-size-web/'+slug),rafi=read('size-web');
    check(wk.modelHash===variants.lite.sha256 && wk.checks.passed===15 && wk.checks.allPass,'WebKit lite');
    check(cost.modelSha256===variants.lite.sha256 && cost.series.length===6,'tablet-profile timings');
    check(sizing.ok && rafi.working.rafi.restHeight_m===1.1,'scale alongside Rafi');
    const parked=read('folded-block');
    check(parked.modelHash===variants.web.sha256,'folded review picture fingerprint');
    check(photos.modelHash===variants.web.sha256 && vid.modelHash===photos.modelHash && vid.shakePass && vid.peakBlink>=.95 && vid.lastBlink<=.001 && vid.hookSwingDegrees>5 && vid.happyPlayed,'review asset, blink or film shake');
    check(base.modelHash===hash(asset(slug,slug+'.glb',true)) && JSON.stringify(base.camera)===JSON.stringify(photos.camera),'matched camera');
    const results={};
    for(const suffix of ['01-look-c-first-and-revised.jpg','02-open-eyes.jpg','03-face-tool-and-fold.mp4']){
        const file=path.join(gallery,slug+'-'+suffix),buffer=fs.readFileSync(file);
        if(suffix.endsWith('.jpg')){
            const {width,height}=await sharp(buffer).metadata();
            check(width<=1280,'oversized picture');
            results[path.basename(file)]={width,height,sha256:hash(buffer)};
        }else{
            const r=spawnSync('/opt/homebrew/bin/ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,codec_name,avg_frame_rate,nb_frames','-of','json',file],{encoding:'utf8'});
            const stream=JSON.parse(r.stdout).streams[0];
            check(r.status===0 && stream.avg_frame_rate==='30/1' && Number(stream.nb_frames)===vid.frames && hash(buffer)===vid.videoSha256,'review movie');
            results[path.basename(file)]={...stream,sha256:vid.videoSha256,seconds:vid.seconds,shake:vid.shake[0],highestCameraTurnPerFrame:vid.highestCameraTurnPerFrame};
        }
    }
    write('verified',{body:slug,firstCommit,firstHash:base.modelHash,rigHash:hash(asset(slug,'rig-map.json')),variants,
        webkit:{version:wk.browser,device:wk.device,passed:wk.checks.passed,drive:wk.drive.layers},
        filmMotion:{blinkPeak:vid.peakBlink,returnedOpen:vid.lastBlink===0,claspSwingDegrees:vid.hookSwingDegrees,happyPlayed:vid.happyPlayed},
        workingCamera:photos.camera,firstCamera:base.camera,parkedReview:'folded-block.jpg',cost:cost.ipadEstimate,performanceScope:cost.caveat,
        sizeCheck:sizing.ok,rafiHeight:rafi.working.rafi.restHeight_m,working:rafi.working.bounds.size,folded:rafi.block.bounds.size,review:results});
}
if(task==='block'){
    await withStage(slug,{copy:variant,width:850,height:740},async(page,meta)=>{
        const previous=path.join(dir,'folded-block.json');
        if(fs.existsSync(previous)){
            const previousHash=JSON.parse(fs.readFileSync(previous)).modelHash;
            if(previousHash!==meta.modelHash){
                const saved=path.join(dir,'block-'+previousHash.slice(0,12));
                fs.mkdirSync(saved,{recursive:true});
                for(const name of ['folded-block.json','folded-block.jpg','folded-material-check.jpg']){
                    if(!fs.existsSync(path.join(saved,name))) fs.copyFileSync(path.join(dir,name),path.join(saved,name));
                }
            }
        }
        await reviewLight(page);
        const camera={camera:'close',target:[0,.10,0],distance:.53,pitch:17,yaw:-63,fov:38,fold:1,still:true};
        await part(page,'pose',camera);
        const panels=[];
        for(const mode of ['Studio light','No cast shadows or screen AO','No material AO','Plain matte material','Unlit colour texture']){
            if(mode!=='Studio light') await page.evaluate(async which=>{
                const pc=await import('playcanvas');
                const {sun,cframe,gs}=window.__gt.internals();
                const materials=new Set(gs[0].model.findComponents('render').flatMap(r=>r.meshInstances.map(mi=>mi.material)));
                if(which==='No cast shadows or screen AO'){sun.light.castShadows=false;cframe.ssao.type=pc.SSAOTYPE_NONE;cframe.update();}
                if(which==='No material AO') for(const m of materials){m.aoMap=null;m.update();}
                if(which==='Plain matte material') for(const r of gs[0].model.findComponents('render')) for(const mi of r.meshInstances){
                    const m=new pc.StandardMaterial();m.diffuse.set(.65,.65,.65);m.gloss=.1;m.update();
                    mi.originalForReview=mi.material;mi.material=m;
                }
                if(which==='Unlit colour texture') for(const r of gs[0].model.findComponents('render')) for(const mi of r.meshInstances){
                    const orig=mi.originalForReview, m=new pc.StandardMaterial();
                    m.useLighting=false;m.diffuse.set(0,0,0);m.emissive.set(1,1,1);m.emissiveMap=orig.diffuseMap;
                    m.emissiveMapUv=orig.diffuseMapUv;m.update();mi.material=m;
                }
                return [...materials].map(m=>m.name);
            },mode);
            await part(page,'step');await part(page,'step');
            const buf=await page.screenshot({type:'png'});
            if(mode==='Studio light') await sharp(buf).jpeg({quality:94}).toFile(path.join(dir,'folded-block.jpg'));
            panels.push({input:await sharp(buf).resize(320,278).png().toBuffer(),top:0,left:panels.length/2*320});
            panels.push({input:label(320,35,mode,{x:8,size:16}),left:panels.at(-1).left,top:278});
        }
        await sharp({create:{width:1600,height:313,channels:3,background:cream}}).composite(panels).jpeg({quality:95}).toFile(path.join(dir,'folded-material-check.jpg'));
        write('folded-block',{modelHash:meta.modelHash,camera,light:'Studio HDR with soft upper-left key and contact shadows.'});
    });
}
