import test from 'node:test';
import assert from 'node:assert/strict';
import * as pc from 'playcanvas';
import registry from '../../checks/registry.json' with {type:'json'};
import speaker,{capture} from '../../checks/live/speaker.mjs';

const spec=n=>registry.checks.find(c=>c.live===n);
const line='town.3.01';
const pair={[line]:{speaker:'tassel',listener:'rafi'}};
const reply='town.3.02';
const exchange={...pair,[reply]:{speaker:'rafi',listener:'tassel'}};

// Real engine vectors, ray and triangle. The stand-in picker returns the IDs
// left after cutouts and animation. Both blockers have solid rest triangles.
function stage(t,{turn,hidden,leaf,skin,far}={}) {
    const lens={enabled:true,entity:{enabled:true},nearClip:.1,farClip:100,fov:55,
        camera:{calculateTransform:null,updateFrustum(){}}};
    const wall={vertexBuffer:{format:{elements:[{name:'POSITION'}]}},
        getPositions(a){a.push(-1,-1,1,1,-1,1,0,1,1);return 3;},getIndices(a){a.push(0,1,2);}};
    function mesh(id,name,owner) {
        const node={name,getWorldTransform:()=>new pc.Mat4(),isDescendantOf:n=>owner===n};
        return {id,node,pick:false,visible:true,mesh:wall,material:{blendType:pc.BLEND_NONE},
            aabb:new pc.BoundingBox(new pc.Vec3(0,0,1),pc.Vec3.ONE)};
    }
    function actor(name,z,direction,id) {
        const body={name,enabled:true,forward:new pc.Vec3(0,0,direction),
            getPosition:()=>new pc.Vec3(0,0,z),findByName:()=>null};
        const head=mesh(id,'head',body);
        head.node.getPosition=body.getPosition;
        body.findByName=key=>key==='head'||key==='tail.20'?head.node:null;
        body.findComponents=()=>[{meshInstances:[head]}];
        return body;
    }
    const tassel=actor('tassel',0,-1,1),rafi=actor('Rafi',far?27:2,1,2);
    const leaves=mesh(3,'Leaves'),skinBody=mesh(4,'Skinned blocker');
    leaves.material.alphaTest=.5;
    skinBody.skinInstance={};
    const meshes=[tassel,rafi].map(a=>a.findComponents()[0].meshInstances[0]);
    if (leaf) meshes.push(leaves);
    if (skin) meshes.push(skinBody);
    const root={find:fn=>[tassel,rafi].filter(fn),findByName:()=>null,findComponents:()=>[lens]};
    const app={root,scene:{layers:{layerList:[{meshInstances:meshes}]}},graphicsDevice:{}};
    let frame=-1;
    class Picker {
        constructor(_,w,h) {
            const buffer=()=>({width:w,height:h,colorBuffer:{read:async()=>new Uint8Array(w*h*4)}});
            this.renderTarget=buffer(); this.renderTargetDepth=buffer();
        }
        prepare() {
            const ids=new Uint8Array(this.renderTarget.width*this.renderTarget.height*4).fill(255);
            const put=(slot,m)=>{if(m.pick) ids.set([0,0,m.id,0],slot*4);};
            if (ids.length===4) {
                // A material with a transparent texel and a mesh posed out
                // of the way both leave a clear pixel. Opaque controls block.
                if (leaf==='solid') put(0,leaves);
                if (skin==='solid') put(0,skinBody);
            } else {
                if (frame!==hidden) put(0,meshes[0]);
                put(1,meshes[1]);
            }
            this.mapping=new Map(meshes.map(m=>[m.id,m]));
            this.renderTarget.colorBuffer.read=async()=>ids;
        }
    }
    const original=globalThis.pc;
    globalThis.pc={...pc,Picker};
    t.after(()=>{globalThis.pc=original;});
    return {app,step:async read=>{
        frame++;
        rafi.forward.z=frame===turn?-1:1;
        const active=frame>0 && frame<=90?line:frame===92?reply:null;
        const f={frame,ms:frame*1000/60,line:frame===91?line:active,playing:!!active,speaker:exchange[active]?.speaker};
        const answer=await read(f);
        assert.equal(lens.camera.calculateTransform,null);
        assert.equal(lens.farClip,100);
        assert.equal(lens.fov,55);
        assert.ok(meshes.every(m=>!m.pick));
        return answer;
    }};
}

test('F4 · check every draw of a declared line, including a single hidden speaker and a turned listener',async t=>{
    const run=await capture(stage(t,{hidden:31,turn:32}),pair);
    assert.equal(run.frames.length,90);
    assert.equal(run.frames[30].speakerFace,0);
    assert.ok(run.frames[31].listenerDot<0);
    const result=speaker(run,spec(2));
    assert.match(result.result.why,/missing speaker/);
    assert.match(result.result.why,/listener turned away/);
});

test('F11 · leaf cutouts and posed blockers use drawn pixels, with solid controls',async t=>{
    for (const fault of ['leaf','skin']) {
        const through=await capture(stage(t,{[fault]:'clear'}),exchange);
        assert.equal(through.frames[0].clear,true);
        assert.equal(speaker(through,spec(2)).status,'pass');
        const blocked=await capture(stage(t,{[fault]:'solid'}),exchange);
        assert.match(speaker(blocked,spec(2)).result.why,/line of sight/);
    }
});


test('F1 · a declared answer only counts when the listener actually speaks next',async t=>{
    const distant={...exchange,[line]:{...pair[line],reason:'scaffold',reply}};
    const answered=await capture(stage(t,{far:true}),distant);
    assert.equal(answered.frames[0].reply,reply);
    assert.equal(answered.frames[0].farCall,true);
    const missed=await capture(stage(t,{far:true}),{[line]:distant[line]});
    assert.equal(missed.frames[0].reply,null);
    assert.match(speaker(missed,spec(2)).result.why,/unanswered/);
});
