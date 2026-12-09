import { openDir } from '../../studio-skills/build-checks/scripts/serve_dir.mjs';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
const out=process.argv[2];
if (!out) throw new Error('Pass an output folder');
await mkdir(out,{recursive:true});
const site=await openDir({dir:resolve(import.meta.dirname,'dist'),width:480,height:480,channel:'chrome',
    args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist','--use-angle=metal']});
try {
    const p=await site.open('/?look=face&film=1',{waitFor:'() => window.childMoves?.ready || window.childMoves?.error'});
    const status=await p.evaluate(()=>({error:window.childMoves.error,webgpu:window.childMoves.webgpu,clips:window.childMoves.clips}));
    if(status.error || !status.webgpu) throw new Error(status.error || 'WebGPU unavailable');
    const tiles=[];
    for (const [i,c] of status.clips.entries()) {
        await p.evaluate(id=>window.childMoves.select(id,'face'),c.id);
        for (const [k,t] of [.08,.35,.55,.78].entries()) {
            await p.evaluate(f=>window.childMoves.at(f),Math.round((c.frames-1)*t));
            const shot=await p.screenshot({type:'jpeg'});
            tiles.push({input:await sharp(shot).resize(200,200).jpeg().toBuffer(),left:(i%2*4+k)*200,top:Math.floor(i/2)*200});
        }
    }
    await writeFile(resolve(out,'poses.jpg'),await sharp({create:{width:1600,height:1000,channels:3,background:'#eee'}}).composite(tiles).jpeg().toBuffer());
} finally { await site.close(); }
