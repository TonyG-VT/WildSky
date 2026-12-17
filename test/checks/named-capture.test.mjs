import test from 'node:test';
import assert from 'node:assert/strict';
import * as pc from 'playcanvas';
import registry from '../../checks/registry.json' with {type:'json'};
import named,{capture} from '../../checks/named.mjs';

const spec=registry.checks.find(c=>c.live===1);
const mentions={
    'town.3.05':{target:'windmill_sails',word:'windmill'},
    '1.05':{target:'Mist',word:'cloud',pointer:'captain gale'}
};

function stage(t,{hidePoint,missAim}={}) {
    const ids=new Uint8Array(320*180*4).fill(255);
    const depth=new Uint8Array(ids.length);
    const sails={id:1},cloud={id:2},hand={id:3,node:{name:'Point',
        up:new pc.Vec3(0,0,1),getPosition:()=>new pc.Vec3()}};
    for (const m of [sails,cloud]) m.aabb=new pc.BoundingBox(new pc.Vec3(0,0,2),pc.Vec3.ONE);
    const render=mesh=>({findComponents:()=>[{meshInstances:[mesh]}]});
    const actor=name=>({name,enabled:true,forward:new pc.Vec3(0,0,-1),
        getPosition:()=>new pc.Vec3(),...render(hand)});
    const lens={enabled:true,entity:{enabled:true},nearClip:.1,farClip:50,fov:55,camera:{updateFrustum(){}}};
    let frame=-1;
    const root={find:()=>[actor(frame<4?'Mara':'Captain Gale')],findComponents:()=>[lens],
        findByName:name=>name==='windmill_sails'?render(sails):name==='Mist'?render(cloud):null};
    const app={root,graphicsDevice:{},scene:{layers:{layerList:[{meshInstances:[hand,sails,cloud]}]}}};
    const target=buffer=>({width:320,height:180,colorBuffer:{read:async()=>buffer}});
    class Picker {
        renderTarget=target(ids);
        renderTargetDepth=target(depth);
        prepare() {
            ids.fill(255);
            for(let i=0;i<79;i++) {
                if (sails.pick) ids.set([0,0,1,0],4*i);
                if (cloud.pick) ids.set([0,0,2,0],4*(79+i));
            }
            if (hand.pick && frame!==hidePoint) ids.set([0,0,3,0],4*158);
        }
    }
    const old=globalThis.pc;
    globalThis.pc={...pc,Picker};
    t.after(()=>{globalThis.pc=old;});
    return {app,game:{captions:()=>({words:[frame<4?"windmill's":'cloud.'],lit:frame%4===2?0:-1})},
        step:read=>{
            frame++;
            hand.node.up.z=frame===missAim?-1:1;
            const line=frame<8 && frame%4?Object.keys(mentions)[frame<4?0:1]:null;
            return read({frame,ms:frame*1000/60,line,playing:!!line,speaker:frame<4?'mara':'gale'});
        }};
}

test('F12 · one pixel is a speck even with depth, a visible pointing hand and a lead',()=>{
    const frames=[0,1,2].map(frame=>({frame,ms:frame*1000/60,target:'windmill_sails',
        line:frame?'town.3.01':null,speaking:!!frame,pixels:1,depthM:12,pointingHand:true}));
    assert.equal(named({frames},spec).status,'fail');
    for (const f of frames) f.pixels=78;
    assert.match(named({frames},spec).result.why,/1080p area floor/);
    for (const f of frames) f.pixels=79; // camera/READY.md:103, smallest studied sails
    assert.equal(named({frames},spec).status,'pass');
});

test('F12 · distinct subjects, the highlighted name and the end of each spoken line',async t=>{
    const run=await capture(stage(t,{hidePoint:1}),mentions);
    assert.equal(named(run,spec).status,'pass');
    assert.deepEqual(run.frames.filter(f=>f.named).map(f=>f.target),['windmill_sails','windmill_sails','Mist','Mist']);
});

test('F1 · the picker must see the finger and its axis must meet the target',async t=>{
    for (const fault of [{hidePoint:6},{missAim:7}]) {
        const run=await capture(stage(t,fault),mentions);
        assert.equal(run.frames.filter(f=>f.named && f.pointingHand===false).length,1);
        assert.match(named(run,spec).result.why,/pointing hand/);
    }
});
