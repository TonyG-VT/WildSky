// Work in metres in the game's X/Z plane. Each component is a union of actual projected triangles.
export function createPorchMask(document) {
    const size=4, cells=new Map();
    const key=(x,z)=>(x+2048)*4096+z+2048;
    for(const component of document.components) {
        for(const loop of component.polygons) {
            const xs=loop.map(p=>p[0]), zs=loop.map(p=>p[1]);
            const bounds=[Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs)];
            const item={loop,bounds,component};
            for(let ix=Math.floor(bounds[0]/size);ix<=Math.floor(bounds[2]/size);ix++) {
                for(let iz=Math.floor(bounds[1]/size);iz<=Math.floor(bounds[3]/size);iz++) {
                    const k=key(ix,iz);if(!cells.has(k))cells.set(k,[]);
                    cells.get(k).push(item);
                }
            }
        }
    }
    function overlaps(x0,z0,x1,z1) {
        for(let ix=Math.floor(x0/size);ix<=Math.floor(x1/size);ix++)
            for(let iz=Math.floor(z0/size);iz<=Math.floor(z1/size);iz++)
                if(cells.has(key(ix,iz)))return true;
        return false;
    }
    function match(x,z,radius=0) {
        for(let ix=Math.floor((x-radius)/size);ix<=Math.floor((x+radius)/size);ix++) {
            for(let iz=Math.floor((z-radius)/size);iz<=Math.floor((z+radius)/size);iz++) {
                const items=cells.get(key(ix,iz)); if(!items)continue;
                for(const {loop,bounds:b,component} of items) {
                    if(x<b[0]-radius||z<b[1]-radius||x>b[2]+radius||z>b[3]+radius)continue;
                    let inside=false;
                    for(let j=loop.length-1,i=0;i<loop.length;j=i++) {
                        const [ax,az]=loop[j], [bx,bz]=loop[i],dx=bx-ax,dz=bz-az;
                        const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
                        if((x-ax-t*dx)**2+(z-az-t*dz)**2<=radius*radius+1e-16)return component;
                        if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
                    }
                    if(inside)return component;
                }
            }
        }
        return null;
    }
    return {overlaps,match};
}

// Bounds all rotations of the shader's arc, per-blade foot spread and distance-scaled width.
// The maximum blade count discount and retained-rank width are from shader.ts. No pose sampling.
export function shaderReach(group,i) {
    const data=group.data,o=i*24, view=new DataView(data.buffer,data.byteOffset+o,24);
    const length=view.getFloat32(12,true),stalk=data[o+22]>127;
    const width=Math.max(data[o+17]/255*.05*1.18,stalk?.012:0);
    const farWidth=(.15+.85/Math.sqrt(.05))*Math.sqrt(3);
    return (length>.16?.042:.024)+1.10*length+width*.5*farWidth*(stalk?2.3:1.015)+.00005;
}

export function filterPorchTurf(result,mask,options={}) {
    const animated=options.animatedMargin??false;
    let removed=0,stalks=0,tall=0,short=0;
    const tiles=[];
    for(const tile of result.tiles) {
        const margin=animated?Math.max(0,...tile.groups.map(g=>g.longest))*1.10+.51:0;
        if(!mask.overlaps(tile.x0-margin,tile.z0-margin,tile.x0+tile.size+margin,tile.z0+tile.size+margin)){
            tiles.push(tile); continue;
        }
        const groups=[];
        for(const group of tile.groups){
            const d=group.data, view=new DataView(d.buffer,d.byteOffset,d.byteLength), drop=[];
            for(let i=0;i<group.count;i++) {
                const o=i*24,x=view.getFloat32(o,true),z=view.getFloat32(o+8,true);
                const hit=mask.match(x,z,animated?shaderReach(group,i):0);
                if(!hit)continue;
                drop.push(i);removed++;if(group.tall)tall++;else short++;if(d[o+22]>127)stalks++;
                options.onRemove?.(hit,i,group);
            }
            if(!drop.length){groups.push(group);continue;}
            const count=group.count-drop.length;
            if(!count)continue;
            const data=new Uint8Array(count*24);let j=0,k=0,minY=Infinity,maxY=-Infinity,longest=0;
            for(let i=0;i<group.count;i++){
                if(i===drop[k]){k++;continue;}
                const o=i*24,y=view.getFloat32(o+4,true),length=view.getFloat32(o+12,true);
                minY=Math.min(minY,y);maxY=Math.max(maxY,y+length);longest=Math.max(longest,length);
                data.set(d.subarray(o,o+24),24*j++);
            }
            groups.push({...group,data,count,minY,maxY,longest});
        }
        if(groups.length)tiles.push({...tile,groups});
    }
    return {...result,tiles,blades:result.blades-removed,stalks:result.stalks-stalks,
      tall:result.tall-tall,short:result.short-short};
}
