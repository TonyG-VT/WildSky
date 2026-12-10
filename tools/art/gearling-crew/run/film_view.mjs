// film_view.mjs: the films' and pictures' camera for one Gearling, from its design picture's camera.
//   node tools/art/gearling-crew/run/film_view.mjs BODY.clips.glb CAMERA.json OUT.json --rig RIG-MAP.json   (from the lane's root)
// CAMERA.json is calibrate_camera.py's file. OUT.json holds the design picture's direction, lens and target in the
// test page's terms (run.mjs --view), a distance from which the whole idle fits the film's left three quarters
// (1440 x 1080), and a longer distance for each clip that reaches further (`clipDistances`).
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const argv=process.argv.slice(2), ri=argv.indexOf('--rig');
const rig=ri>=0?JSON.parse(fs.readFileSync(argv.splice(ri,2)[1],'utf8')):null;
const [file,cameraPath,out]=argv;
const load=async name=>import(pathToFileURL(path.resolve('engine-tests/gearlings/page/lib',name)));
const {parseGlb}=await load('glb.js'),{skinFile,skinnedParts}=await load('skin.js');
const bytes=fs.readFileSync(file),glb=await parseGlb(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
const parts=skinnedParts(glb), root=glb.byName.get(rig?.root??'gearling.02').index;
const camera=JSON.parse(fs.readFileSync(cameraPath,'utf8')), mat=camera.cam_to_world;
const tanY=(camera.height??800)/2/camera.focal_px, tanX=tanY*1440/1080;
const tight={};
for(const [name,clip] of glb.animations){
    let minimum=0;
    const frames=Math.ceil(clip.duration*4);
    for(let i=0;i<=frames;i++){
        const pose=glb.pose(name,Math.min(clip.duration,i/4));
        for(const {pos:v} of skinFile(glb,parts,pose,root))for(let k=0;k<v.length;k+=3){
            const x=v[k]-camera.target[0],y=-v[k+2]-camera.target[1],z=v[k+1]-camera.target[2];
            const u=x*mat[0][0]+y*mat[1][0]+z*mat[2][0];
            const h=x*mat[0][1]+y*mat[1][1]+z*mat[2][1];
            const depthToViewer=x*mat[0][2]+y*mat[1][2]+z*mat[2][2];
            minimum=Math.max(minimum, depthToViewer+Math.max(Math.abs(u)/(.90*tanX),Math.abs(h)/(.84*tanY)));
        }
    }
    tight[name]=Math.ceil(minimum*100)/100;
}
const distance=Math.max(camera.distance_m,tight.idle);
const clipDistances=Object.fromEntries(Object.entries(tight).filter(([,d])=>d>distance).map(([n,d])=>[n,Math.ceil(d*1.025*100)/100]));
const view={yaw:-camera.yaw_deg_from_front_toward_negative_x,pitch:camera.elevation_deg,fov:Math.atan(tanY)*360/Math.PI,distance,target:[camera.target[0],camera.target[2],-camera.target[1]],clipDistances};
fs.writeFileSync(out,JSON.stringify(view,null,2)+'\n');
console.log(JSON.stringify(view));
