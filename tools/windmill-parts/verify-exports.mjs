/** Validate local origin, units, image payloads, named interaction furniture, and copied payloads. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import validator from 'gltf-validator';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const game=path.join(root,'public/morning-assets/windmill-parts');
const piece=path.join(os.homedir(),'ai-runs/aetherwild-world/windmill');
const manifest=JSON.parse(await fs.readFile(path.join(game,'manifest.json'),'utf8'));
assert.equal(Object.keys(manifest.parts).length,8);
assert.equal(manifest.placements.length,9);
assert.equal(manifest.schema,'aetherwild-props-manifest/1');
assert.equal(manifest.props.length,8);
assert.equal(new Set(manifest.props.map(p=>p.id)).size,8);
const canonical = manifest.props.find(p=>p.id==='flume-slat-slots');
assert(canonical && canonical.files.web_glb === manifest.parts['flume-slots'].file);

const placements=Object.fromEntries(manifest.placements.map(x=>[x.id,x]));
const report={status:'self-check',sourceMaster:'windmill-v2.blend',assets:{},bytes:0,triangles:0};
for (const [id,entry] of Object.entries(manifest.parts)) {
    const [bytes,origin]=await Promise.all([fs.readFile(path.join(game,entry.file)),
        fs.readFile(path.join(piece,'game/visit-parts-r1',entry.file))]);
    assert(bytes.equals(origin),id);
    const sha=createHash('sha256').update(bytes).digest('hex');
    assert.equal(sha,entry.sha256);
    const catalog=manifest.props.find(p=>p.files.web_glb===entry.file);
    assert(catalog && catalog.files.web_sha256===sha && catalog.files.web_bytes===bytes.length,id);
    assert.deepEqual(catalog.size_m,entry.size_m);
    const j=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
    assert.equal(j.asset.version,'2.0');
    assert(j.scenes.length===1 && j.scenes[0].nodes.length===1);
    const rootNode=j.nodes[j.scenes[0].nodes[0]];
    assert.equal(rootNode.name,id);
    assert.deepEqual(rootNode.translation??[0,0,0],[0,0,0]);
    assert(!j.animations?.length);
    assert(j.images.every(x=>!x.uri && x.bufferView!=null));
    const result=await validator.validateBytes(bytes,{maxIssues:999});
    assert.equal(result.issues.numErrors,0,JSON.stringify(result.issues.messages));
    let triangles=0;
    for(const mesh of j.meshes) for(const p of mesh.primitives) {
        assert.equal(p.mode??4,4);
        const m=j.materials[p.material];
        assert(m);
        assert(p.attributes.NORMAL!=null && p.attributes.COLOR_0!=null,mesh.name);
        if(m.name!=='wm_spring_sedge_and_moss') {
            assert(m.pbrMetallicRoughness?.baseColorTexture && m.normalTexture && m.pbrMetallicRoughness.metallicRoughnessTexture, m.name);
        }
        triangles+=j.accessors[p.indices].count/3;
    }
    assert(Number.isInteger(triangles));
    const ids=j.nodes.map(n=>n.name);
    if(manifest.bolt_spans[id])for(const n of [...manifest.bolt_spans[id].start_nodes,...manifest.bolt_spans[id].end_nodes])assert(ids.includes(n));
    if(id.startsWith('flume-slat-')) {
        const slot=manifest.flume_slots[id.slice(-1)];
        assert(Math.abs(entry.size_m.width-slot.nominal_m) < .002);
        assert(ids.includes('grip_slat_'+id.slice(-1)));
    }
    report.assets[id]={bytes:bytes.length,sha256:sha,triangles,materials:j.materials.length,
        ...entry.size_m,errors:0,warnings:result.issues.numWarnings,
        warningTypes:[...new Set(result.issues.messages.filter(m=>m.severity===1).map(m=>m.code))]};
    report.bytes+=bytes.length;report.triangles+=triangles;
}
const slotBytes=await fs.readFile(path.join(game,'flume-slots.glb'));
const slotJson=JSON.parse(slotBytes.subarray(20,20+slotBytes.readUInt32LE(12)));
for(const [key,info] of Object.entries(manifest.flume_slots)) {
    const node=slotJson.nodes.find(n=>n.name===info.seat_node);
    const p=placements['flume-slots'].position;
    const placed=placements['flume-slat-'+key].position;
    // The socket parent is the local ship-ready assembly root, whose transform is identity.
    const rootId=slotJson.scenes[0].nodes[0];
    assert(slotJson.nodes[rootId].children.includes(slotJson.nodes.indexOf(node)));
    const err=Math.max(...placed.map((x,i)=>Math.abs(x-p[i]-node.translation[i])));
    assert(err<.00002,`slat ${key} displaced by ${err}`);
}
await fs.writeFile(path.join(piece,'visit-parts-r1/export-self-check.json'),JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,count:Object.keys(report.assets).length,triangles:report.triangles,bytes:report.bytes}));
