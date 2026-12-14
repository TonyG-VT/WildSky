// Haven way-in 25.2.0 at identity. Retire the original frame above the planks.
// Keep a private mesh for each mixed material so other instances of the world
// still own their complete index buffers.
const retired = new WeakMap();

function keepDeckTriangles(mi, stat, meshPositions) {
    const mesh=mi.mesh, positions=meshPositions(mesh), indices=[];
    mesh.getIndices(indices);
    const m=mi.node.getWorldTransform().data;
    const y=i=>positions[i*3]*m[1]+positions[i*3+1]*m[5]+positions[i*3+2]*m[9]+m[13];
    const ground=[];
    for(let k=0;k<indices.length;k+=3) {
        const a=indices[k], b=indices[k+1], c=indices[k+2];
        // The planks peak at .116 m, the post starts at .140 m.
        if(Math.max(y(a),y(b),y(c))<.130) ground.push(a,b,c);
    }
    stat.triangles=indices.length/3;
    stat.kept=ground.length/3;
    if(!ground.length) return false;
    const vb=mesh.vertexBuffer, ib=mesh.indexBuffer[0];
    const copy=new mesh.constructor(mesh.device);
    copy.vertexBuffer=new vb.constructor(mesh.device,vb.format,vb.numVertices,{data:vb.storage.slice(0)});
    copy.indexBuffer[0]=new ib.constructor(mesh.device,ib.format,ground.length);
    copy.indexBuffer[0].writeData(ground,ground.length);
    copy.primitive[0]={...mesh.primitive[0],base:0,count:ground.length};
    copy.aabb=mesh.aabb.clone();
    mi.mesh=copy;
    return true;
}

export function hideLegacy(wayIn, meshPositions) {
    if(retired.has(wayIn)) return retired.get(wayIn);
    const hidden=[], kept=[];
    wayIn.syncHierarchy();
    for(const rc of wayIn.findComponents('render')) {
        const name=rc.entity.name;
        if (/collision|keepout/i.test(name)) continue;
        if (/^chalk_(board_|bucket_)/.test(name)) {
            // Layout 94a398c moves and enlarges the slate, including its chalk bucket.
            for (const mi of rc.meshInstances) mi.visible=false;
            rc.enabled=false;
            hidden.push({name});
            continue;
        }
        if (name === 'dock_lights_glass_and_cages') {
            // One separate transparent primitive in this batch is the old roost lens.
            // Check every vertex in world space before hiding it. Leave pier lights alone.
            for (const mi of rc.meshInstances) {
                const m=mi.node.getWorldTransform().data;
                const pos=meshPositions(mi.mesh);
                let atRoost=pos.length>0;
                for(let i=0;atRoost && i<pos.length;i+=3) {
                    const axis=j=>pos[i]*m[j]+pos[i+1]*m[4+j]+pos[i+2]*m[8+j]+m[12+j];
                    atRoost=Math.abs(axis(0)-1.92)<.12 && Math.abs(axis(1)-.97)<.17 && Math.abs(axis(2)+.18)<.12;
                }
                if(atRoost) mi.visible=false;
                (atRoost?hidden:kept).push({name,material:mi.material.name,vertices:pos.length/3});
            }
            continue;
        }
        if (!/^roost[._-]/i.test(name)) continue;
        for (const mi of rc.meshInstances) {
            const min=mi.aabb.getMin().clone(), max=mi.aabb.getMax().clone();
            const stat={name:name.replace(/^roost_p[^_]+_/,'old.pads.'),lo:[min.x,min.y,min.z],hi:[max.x,max.y,max.z]};
            if (/^roost[._]yard/.test(name) || max.y<.130) {
                kept.push(stat);
                continue;
            }
            // The stone footings extend into the deck and are separate from
            // the kerb stones. They leave as a whole with the old frame.
            if (min.y>=.130 || /stone|base|foot/i.test(name) || !keepDeckTriangles(mi,stat,meshPositions)) {
                mi.visible=false;
            }
            hidden.push(stat);
        }
        if (rc.meshInstances.length && rc.meshInstances.every(mi=>!mi.visible)) rc.enabled=false;
    }
    const stats={hidden,kept};
    retired.set(wayIn,stats);
    return stats;
}

// The last chime has no number and no hand target. The lesson owns timing,
// sound and the accepted-ten event. Changing the chalk leaves the clapper alone.
const restingPositions = new WeakMap();
export function setRoostChime(roost, struck) {
    const clapper = roost.findByName('chime.clapper');
    if (!clapper) throw Error('Missing roost node chime.clapper');
    if (!restingPositions.has(clapper)) restingPositions.set(clapper, clapper.getLocalPosition().clone());
    const home = restingPositions.get(clapper);
    clapper.setLocalPosition(home.x - (struck ? 0.124 : 0), home.y, home.z);
}

export function showRoostState(roost, cover, chalk) {
    for (const [group, states, selected] of [
        ['cover', ['open', 'dropped'], cover],
        ['chalk', ['blank', '3', '4', '5', '8', '10'], String(chalk)],
    ]) {
        if (!states.includes(selected)) throw Error('Invalid roost ' + group + ' state');
        for (const value of states) {
            const name = group + '.' + value;
            const part = roost.findByName(name);
            if (!part) throw Error('Missing roost node ' + name);
            part.enabled = value === selected;
        }
    }
    // A compressed mesh can live below its named collision parent.
    for (const node of roost.find(n => n.name.endsWith('.collision'))) node.enabled = false;
}
