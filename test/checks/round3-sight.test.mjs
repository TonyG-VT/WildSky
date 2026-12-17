import test from 'node:test';
import assert from 'node:assert/strict';
import * as pc from 'playcanvas';
import registry from '../../checks/registry.json' with {type:'json'};
import named,{viewReader} from '../../checks/named.mjs';
import camera from '../../checks/camera.mjs';
import speaker from '../../checks/speaker.mjs';

const spec=n=>registry.checks.find(r=>r.live===n);
const frame={frame:1,ms:1000/60,line:'town.3.01'};

// Stage the town's paired sleeve and hand (props.ts:76–79) and the separate
// skinned tail attached by joint identity (tassel.ts:164–188). No Point mesh.
function stage() {
    const pos=(x=0,y=0,z=0)=>new pc.Vec3(x,y,z);
    const node=(name,p=pos())=>({name,enabled:true,getPosition:()=>p,forward:pos(0,0,-1)});
    const render=meshInstances=>()=>[{meshInstances}];
    const sleeve={id:1,node:node('sleeve')},hand={id:2,node:node('hand',pos(0,0,1))};
    const otherSleeve={id:3,node:node('sleeve',pos(1))},other={id:4,node:node('hand',pos(1,0,-1))};
    const rafi={...node('Rafi'),findComponents:render([sleeve,hand,otherSleeve,other])};
    const body=node('body'),tip={...node('tail.20'),parent:node('tail.19',pos(0,0,-1)),up:pos(0,0,1)};
    const tassel={...node('tassel'),findByName:n=>n==='tail.20'?tip:n==='body'?body:null,
        findComponents:render([])};
    const yarn={id:5,node:node('tail'),skinInstance:{bones:[tip]}};
    const mill={id:6,node:node('sails'),aabb:new pc.BoundingBox(pos(0,0,4),pc.Vec3.ONE)};
    const boyMesh={id:7,node:node('body'),aabb:new pc.BoundingBox(pos(0,2,4),pc.Vec3.ONE)};
    const boy={...node('Skywright'),findComponents:render([boyMesh])};
    const lens={enabled:true,entity:{enabled:true},nearClip:.1,farClip:50,fov:55,
        camera:{updateFrustum(){},worldToScreen:p=>pos(160,90-p.y*90)}};
    const root={find:fn=>[rafi,tassel,boy].filter(fn),findComponents:()=>[lens],
        findByName:n=>n==='sails'?{findComponents:render([mill])}:null};
    const layerList=[{meshInstances:[sleeve,hand,otherSleeve,other,yarn,mill,boyMesh]}];
    const app={root,graphicsDevice:{},scene:{layers:{layerList}}};
    const visible=new Set([2,4,5,6,7]);
    const samples=new Map([[2,[10,10]],[4,[20,10]],[5,[160,90]],[6,[10,170]],[7,[120,80]]]);
    class Picker {
        constructor(app,w,h,depth) { this.solo=!depth; this.resize(w,h); }
        resize(w,h) {
            this.renderTarget={width:w,height:h,colorBuffer:{read:async()=>this.ids}};
            this.renderTargetDepth={width:w,height:h,colorBuffer:{read:async()=>new Uint8Array(w*h*4)}};
        }
        prepare() {
            const {width:w,height:h}=this.renderTarget;
            this.ids=new Uint8Array(w*h*4).fill(255);
            for (const m of layerList[0].meshInstances) {
                if (!m.pick || !visible.has(m.id)) continue;
                let [x,y]=samples.get(m.id);
                const set=(x,y)=>this.ids.set([0,0,m.id,0],4*(y*w+x));
                if (this.solo) {
                    for (let row=Math.max(0,h/2-200);row<=h/2;row++) set(w/2,row);
                } else set(x,y);
            }
        }
    }
    const view=viewReader(app,{...pc,Picker}),solo=viewReader(app,{...pc,Picker},true);
    return {view,solo,tip,visible,samples,lens};
}

test('2 · each town hand needs its own visible sample and aim from its sleeve',async()=>{
    const {view,visible}=stage();
    const read=async()=> (await view(frame,'sails')).pointing.rafi;
    const good=await read();
    assert.ok(good?.aimed && good.pixels);
    visible.delete(2); // The second hand remains visible but points away.
    const blocked=await read();
    assert.ok(blocked && !(blocked.aimed && blocked.pixels));
});

test('2 · Tassel’s tail is a separate skinned mesh and tail.20 supplies its aim',async()=>{
    const {view,tip,visible,samples}=stage();
    const read=async()=> (await view(frame,'sails')).pointing.tassel;
    const good=await read();
    assert.ok(good?.aimed && good.pixels);
    tip.up.z=-1;
    assert.equal((await read()).aimed,false);
    tip.up.z=1;
    samples.set(5,[10,10]); // tail root visible, tip covered
    assert.equal((await read()).pixels,0);
    visible.delete(5);
    assert.equal((await read()).pixels,0);
});

test('12 · read all four card edges on the draw, including a shifted card',async t=>{
    const {view,samples}=stage();
    const {document,innerWidth,innerHeight}=globalThis;
    Object.assign(globalThis,{innerWidth:1920,innerHeight:1080});
    const box={left:30,right:90,top:990,bottom:1035};
    globalThis.document={querySelector:()=>({getBoundingClientRect:()=>box,checkVisibility:()=>true})};
    t.after(()=>Object.assign(globalThis,{document,innerWidth,innerHeight}));
    const read=async()=> (await view({...frame,cardTop:box.top},'sails')).stats.sails;
    assert.equal((await read()).covered,1);
    samples.set(6,[160,170]); // beside the card
    assert.equal((await read()).pixels,1);
    samples.set(6,[10,179]); // below it
    assert.equal((await read()).pixels,1);
});

test('14 · zero target pixels means absent, while visible pixels with no depth need a reading',()=>{
    const rows=[0,1].map(i=>({...frame,frame:i,ms:i*1000/60,target:'sails',speaking:!!i,
        named:true,pointingHand:true,pixels:0,depthM:null}));
    const why=()=>named({frames:rows},spec(1)).result.why;
    assert.match(why(),/lack visible pixels/);
    assert.doesNotMatch(why(),/no reading/);
    rows[1].pixels=100;
    assert.match(why(),/no reading.*depth/);
});

test('14 · a measured unanswered call differs from missing distance or reply evidence',()=>{
    const call={...frame,line:'town.3.03',speaker:'mara',listener:'boy',speakerFace:1,listenerFace:1,speakerDot:1,
        listenerDot:1,clear:true,distanceM:27,farCall:true,reason:'scaffold',reply:null};
    const why=()=>speaker({frames:[call]},spec(2)).result.why;
    assert.match(why(),/unanswered/);
    assert.doesNotMatch(why(),/no reading/);
    delete call.reply;
    assert.match(why(),/no reading/);
});

test('14 · registered drag with zero yaw is a measured fault',()=>{
    const row={...frame,fraction:1,angle:0,glance:null,weight:0,position:[0,0,0]};
    const glance={...row,glance:'mara',weight:1,frame:0,ms:0};
    const frames=[glance,{...row,position:[1,0,0]}];
    const run={route:'help',frames,automatic:frames,inputMs:0,
        touch:[{...row,held:true,lookYaw:0,behind:0},{...row,held:false,ms:row.ms+2000,touchMoving:true,behind:1}]};
    const why=()=>camera(run,spec(9)).result.why;
    assert.match(why(),/drag/);
    assert.doesNotMatch(why(),/no reading/);
    delete run.touch[0].lookYaw;
    assert.match(why(),/no reading/);
});

test('16 · every reply in the hill map is the listener’s next line',async()=>{
    const {hill}=await import('../../checks/speaker.mjs');
    assert.ok(hill);
    const lines=Object.keys(hill);
    for (const [i,id] of lines.entries()) {
        const call=hill[id];
        if (!call.reply) continue;
        assert.equal(call.reply,lines[i+1]);
        assert.equal(hill[call.reply].speaker,call.listener);
    }
    assert.equal(hill['town.3.04'].reply,'town.3.05');
});

test('18 · close player fits a larger reference on this draw at unchanged sample pitch',async()=>{
    const {solo,lens}=stage();
    const {boy}=(await solo(frame)).stats;
    assert.equal(boy.clipped,false);
    assert.equal(boy.full,201);
    assert.equal(boy.fraction,1/201);
    assert.equal(lens.fov,55);
});
