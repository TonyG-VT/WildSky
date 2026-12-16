import {result} from '../adapter.mjs';
import {settings} from '../settings.mjs';
import {cast,positions} from '../motion/reader.mjs';
import {viewReader} from './named.mjs';

// Cast between faces, separately from the camera's two depth readings.
// Like morning/sight.ts, a box alone cannot hide a face behind an opening.
function sight(app,pc,from,to) {
    if (!from || !to) return {};
    const eye=n=>(n.findByName('eye.L.ball')??n.findByName('head')??n.findByName('Head')??n).getPosition().clone();
    const a=eye(from),b=eye(to),direction=b.clone().sub(a),distance=direction.length();
    const ray=new pc.Ray(a,direction.normalize()),hit=a.clone();
    const info={distanceM:distance,speakerDot:-from.forward.dot(direction),listenerDot:to.forward.dot(direction),clear:true};
    for (const layer of new Set(app.scene.layers.layerList)) for (const m of layer.meshInstances) {
        if (!m.visible || !m.mesh || m.material?.blendType!==pc.BLEND_NONE ||
            [from,to].some(n=>m.node===n || m.node.isDescendantOf(n)) || !m.aabb.intersectsRay(ray)) continue;
        const p=positions(m.mesh),indices=[],points=[];
        m.mesh.getIndices(indices);
        const world=m.node.getWorldTransform();
        for (let i=0;i<p.length;i+=3) points.push(world.transformPoint(new pc.Vec3(p[i],p[i+1],p[i+2])));
        for (let i=0;i+2<indices.length;i+=3) {
            const tri=new pc.Tri(points[indices[i]],points[indices[i+1]],points[indices[i+2]]);
            if (tri.intersectsRay(ray,hit) && hit.distance(a)<distance)
                return {...info,clear:false,blockedBy:m.node.name};
        }
    }
    return info;
}

export async function capture(ctx) {
    const view=viewReader(ctx.app,globalThis.pc),frames=[];
    // town/lines.ts 3.01 asks, 3.02 answers.
    const pair={'town.3.01':['tassel','rafi'],'town.3.02':['rafi','tassel']};
    for (let i=0;i<540 && frames.length<2;i++) {
        const row=await ctx.step(async f=>{
            if (!pair[f.line] || frames.at(-1)?.line===f.line) return null;
            const [speaker,listener]=pair[f.line];
            const nodes=cast(ctx.app.root);
            const find=name=>nodes.find(n=>n.name.toLowerCase()===name);
            const direct=sight(ctx.app,globalThis.pc,find(speaker),find(listener));
            const {stats,actors}=await view(f);
            return {...f,speaker,listener,source:actors[speaker],to:actors[listener],...direct,
                inEarshot:Number.isFinite(direct.distanceM)?direct.distanceM<=settings.earshotM:null,
                speakerFace:stats[speaker]?.face??0,listenerFace:stats[listener]?.face??0};
        });
        if (row) frames.push(row);
    }
    return {frames,expected:Object.keys(pair)};
}

export default function check(run,spec) {
    const issues=[],frames=run.frames;
    for (const id of run.expected??[]) if (!frames.some(f=>f.line===id)) issues.push('no reading: start '+id);
    for (const f of frames) {
        const add=s=>issues.push(f.line+' '+s);
        if (!Number.isFinite(f.speakerFace) || !Number.isFinite(f.listenerFace)) add('no reading: face pixels');
        if (!Number.isFinite(f.listenerDot) || !Number.isFinite(f.speakerDot)) add('no reading: facing');
        if (typeof f.clear!=='boolean') add('no reading: line of sight');
        if (!Number.isFinite(f.distanceM)) add('no reading: separation');
        if (!(f.speakerFace>0 && f.listenerFace>0)) add('missing speaker or listener face');
        if (!f.clear) add('blocked or unknown line of sight');
        if (!(f.listenerDot>0)) add('listener turned away');
        if (!(f.distanceM>0)) add('no measurable separation');
        if (f.distanceM>settings.earshotM || f.inEarshot===false || f.farCall) {
            if (!f.farCall || !f.reason || !f.reply) add('no reading: unanswered or unexplained distant call');
        }
    }
    return result(spec,run,{starts:frames.length,unseen:frames.filter(f=>!f.speakerFace||!f.listenerFace).length,
        distancesM:frames.map(f=>f.distanceM),earshotM:settings.earshotM},issues,frames);
}
