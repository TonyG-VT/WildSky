// Local review stage for both generations of the same body. Its only inputs are the game,
// the digger's test page, the checked-in first build and the revised model files.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { chromium, webkit } from 'playwright';
export const here = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(here, '../..');
export const runs = path.join(os.homedir(), 'ai-runs/aetherwild-demo');
const base = path.join(runs, 'look/gearlings-3d');
export const work = path.join(base, 'work/gearling-models-a/fix1/proof');
export const gallery = path.join(base, 'for-user/gearling-models-a/fix1');
export const firstCommit = '9b00d013995400c92e16451daac41b75f88fc2bd';
export const bodies = {crawler: [1,'Rock crawler','Climbing winch'], tractor: [3,'Tow tractor','Tow reel'], rover: [7,'Six-wheeled rover','Cargo bed']};
export const hash = b => createHash('sha256').update(b).digest('hex');
export const part = (page, name, args = {}) => page.evaluate(([p,a]) => window.__gt.run(p,a), [name,args]);
export function asset(slug, name, first = false) {
    const file = 'engine-tests/gearlings/models/' + slug + '/' + name;
    return first ? execFileSync('git',['show',firstCommit+':'+file],{cwd:repo,maxBuffer:32*1024*1024})
        : fs.readFileSync(path.join(repo,file));
}
export const refPath = slug => path.join(runs,'look/gearlings-v2/work/cut','C-body-'+bodies[slug][0]+'.png');
const routes = {
    page:path.join(here,'page'),engine:path.join(repo,'node_modules/playcanvas/build'),
    clock:path.join(here,'library/rh-game-clock'),library:path.join(here,'library'),
    meshopt:path.join(repo,'node_modules/meshoptimizer'),vendor:path.join(repo,'public/vendor')
};
const mime = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.ts':'text/javascript','.wasm':'application/wasm','.glb':'model/gltf-binary','.json':'application/json','.png':'image/png','.hdr':'application/octet-stream'};
export async function withStage(slug, {copy='web',first=false, browserName='chromium',width=1100,height=900,low=false}, action) {
    const name = slug + ({plain:'.plain.glb',web:'.glb',lite:'.lite.glb'}[copy]);
    const model = asset(slug,name,first), rig = asset(slug,'rig-map.json',first);
    const files = new Map([[name,model],['rig-map.json',rig],['look-c.png',fs.readFileSync(refPath(slug))]]);
    const browser = browserName === 'webkit' ? await webkit.launch({headless:true}) :
        await chromium.launch({headless:true,channel:'chromium',args:['--enable-unsafe-webgpu']});
    try {
        const context = await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
        const issues = [], fetches = [];
        await context.route('**/*',async route => {
            const u = new URL(route.request().url());
            if (u.protocol==='blob:' || u.protocol==='data:') return route.continue();
            if (u.origin!=='http://localhost') {issues.push('Outside origin '+u.origin); return route.abort();}
            const [,prefix,...rest] = decodeURIComponent(u.pathname).split('/');
            let bytes;
            if (prefix==='models' && rest.length===2 && rest[0]===slug) bytes=files.get(rest[1]);
            else if (routes[prefix]) {
                const root=routes[prefix], file=path.resolve(root,...rest);
                if (file.startsWith(root+path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
                    bytes=fs.readFileSync(file);
                    if (file.endsWith('.ts')) bytes=stripTypeScriptTypes(bytes.toString());
                    if (low && u.pathname==='/page/main.js') {
                        const text=bytes.toString().replace('samples: 4,','samples: 1,').replace(/^const GAME_SHADOW = .*;$/m,
                            "const GAME_SHADOW = {resolution:1024,cascades:2,distribution:.6,type:pc.SHADOW_PCF3_16F,distance:120,bias:.25,normalBias:.06,blend:0,from:'game low'};");
                        if (!text.includes('samples: 1,') || !text.includes("from:'game low'")) throw Error('Low-tier settings changed in the shared page.');
                        bytes=text;
                    }
                }
            }
            if (!bytes) {issues.push('Missing '+u.pathname); return route.fulfill({status:404,body:'Missing'});}
            if (u.pathname.endsWith('.glb')) fetches.push(u.pathname);
            return route.fulfill({contentType:mime[path.extname(u.pathname)]||'application/octet-stream',body:bytes,
                headers:{'cache-control':'no-store','cross-origin-opener-policy':'same-origin','cross-origin-embedder-policy':'require-corp','cross-origin-resource-policy':'same-origin'}});
        });
        const page=await context.newPage();
        page.on('pageerror',e=>issues.push(e.message));
        page.on('console',m=>{if(m.type()==='error') issues.push(m.text());});
        await page.goto('http://localhost/page/index.html?model='+slug+'&copy='+copy);
        await page.waitForFunction(()=>window.__gt?.ready||window.__gt?.failed,null,{timeout:180000});
        const state=await page.evaluate(()=>({ready:window.__gt.ready,device:window.__gt.device,errors:window.__gt.errors}));
        if(!state.ready || !state.device.isWebGPU || (low && state.device.samples!==1)) throw Error(JSON.stringify(state));
        const result=await action(page,{modelHash:hash(model),rigHash:hash(rig),file:name,bytes:model.length,firstCommit:first?firstCommit:null,
            browser:browser.version(),browserName,viewport:[width,height],dpr:1,device:state.device,rig:JSON.parse(rig)});
        issues.push(...await page.evaluate(()=>window.__gt.errors));
        if(issues.length || !fetches.some(f=>f==='/models/'+slug+'/'+name)) throw Error(JSON.stringify({issues,fetches}));
        return result;
    } finally {await browser.close();}
}

// A pair of broad softboxes, a narrow cool rim and a dim studio floor are represented in
// an HDR lighting map. PlayCanvas filters it for the actual material roughness of each part.
export async function reviewLight(page) {
    await page.evaluate(async()=>{
        const pc=await import('playcanvas');
        const {app,device,ground,sun,camera,cframe}=window.__gt.internals();
        const width=256,height=128,image=new Float32Array(width*height*4);
        const smooth=(a,b,x)=>{const v=Math.max(0,Math.min(1,(x-a)/(b-a)));return v*v*(3-2*v);};
        const cards=[[-.82,.73,.62,.47,[3.0,2.91,2.75]],[.82,.42,.27,.43,[1.75,1.83,1.93]],[2.72,.59,.56,.48,[2.15,2.15,2.12]]];
        for(let y=0;y<height;y++) for(let x=0;x<width;x++){
            const az=((x+.5)/width-.5)*Math.PI*2,el=(.5-(y+.5)/height)*Math.PI;
            const base=.34+.055*smooth(-.23,.45,el);
            const rgb=[base,base*.99,base*.98];
            for(const [yaw,pitch,w,h,color] of cards){
                const da=Math.abs(Math.atan2(Math.sin(az-yaw),Math.cos(az-yaw)));
                const strength=(1-smooth(w*.73,w,da))*(1-smooth(h*.69,h,Math.abs(el-pitch)));
                color.forEach((v,c)=>{rgb[c]+=strength*v;});
            }
            image.set([...rgb,1],4*(y*width+x));
        }
        const tex=new pc.Texture(device,{name:'Softbox reflections',width,height,format:pc.PIXELFORMAT_RGBA32F,projection:pc.TEXTUREPROJECTION_EQUIRECT,
            mipmaps:false,minFilter:pc.FILTER_NEAREST,magFilter:pc.FILTER_NEAREST,levels:[image]});
        tex.upload();
        const lighting=pc.EnvLighting.generateLightingSource(tex);
        app.scene.envAtlas=pc.EnvLighting.generateAtlas(lighting);
        app.scene.skyboxIntensity=1.05;
        const floor=ground.render.meshInstances[0].material;
        floor.diffuse.set(.675,.686,.699); floor.gloss=0; floor.update();
        camera.camera.clearColor=new pc.Color(.698,.706,.715);
        const toward=new pc.Vec3(.55,-.82,-.42).normalize();
        sun.setRotation(new pc.Quat().setFromDirections(new pc.Vec3(0,-1,0),toward));
        sun.light.color=new pc.Color(1,.985,.96); sun.light.intensity=.90; sun.light.shadowIntensity=.72;
        sun.light.shadowType=pc.SHADOW_PCSS_32F; sun.light.penumbraSize=.42; sun.light.shadowSamples=32; sun.light.shadowBlockerSamples=20;
        cframe.ssao.type=pc.SSAOTYPE_COMBINE; cframe.ssao.radius=.16; cframe.ssao.samples=20; cframe.ssao.intensity=.75; cframe.ssao.power=2.0; cframe.update();
        const fill=new pc.Entity('review fill');
        fill.addComponent('light',{type:'directional',color:new pc.Color(.96,.98,1),intensity:.32,castShadows:false});
        fill.setRotation(new pc.Quat().setFromDirections(new pc.Vec3(0,-1,0),new pc.Vec3(-.6,-.22,-.8).normalize()));
        app.root.addChild(fill);
    });
    await page.addStyleTag({content:'#label,#note{display:none!important}'});
}
