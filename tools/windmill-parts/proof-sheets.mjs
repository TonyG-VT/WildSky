/** Typeset the requested individual pictures and collect the same views for Fable. */
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import sharp from 'sharp';

const world = path.join(os.homedir(),'ai-runs/aetherwild-world');
const work = path.join(world,'windmill/visit-parts-r1');
const source = path.join(work,'final-renders');
const output = path.join(world,'team/windmill-parts/pics');
const names = {
    'mara-rack':'Mara’s rack', 'stone-pier':'Stone pier', 'spring-mound':'Spring mound',
    'flume-slots':'Flume slat slots', 'flume-brace-seat':'Under-flume brace seat',
    'flume-slat-a':'Flume slat A · five blocks', 'flume-slat-b':'Flume slat B · six blocks',
    'flume-slat-c':'Flume slat C · four blocks',
};
const places = {windmill:'The windmill and spring', 'rack-and-pier':'Mara’s rack, sorting rail and stone pier',
    flume:'The upper flume repair bay', spring:'The spring’s measuring spot', 'under-flume':'The lower brace seat'};
const directions = {front:'Front',side:'Right side',back:'Back','three-quarter':'Three-quarter'};
const bg = '#e9e5db', dark = '#263b38', ink = '#263733';
const font = 'Helvetica Neue,Arial,sans-serif';
const svg = (width,height,body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${body}</svg>`);
const txt = (x,y,s,size,fill=ink,weight=400,anchor='start') => `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${font}" font-size="${size}" font-weight="${weight}" fill="${fill}">${s}</text>`;
const rect = (x,y,w,h,fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
const canvas = (w,h,background=bg) => sharp({create:{width:w,height:h,channels:3,background}});
const save = async (img,name) => img.jpeg({quality:92,chromaSubsampling:'4:4:4'}).toFile(path.join(output,name+'.jpg'));
const measures = {assets:{}};
for (const f of (await fs.readdir(source)).filter(f=>/^gallery-measures.*\.json$/.test(f))) {
    Object.assign(measures.assets,JSON.parse(await fs.readFile(path.join(source,f),'utf8')).assets);
}
for(const [id,title] of Object.entries(names)) {
    const asset=measures.assets[id];
    if (!asset) throw new Error('Missing render measurements for '+id);
    const cards=[];
    for(const [i,[dir,label]] of Object.entries(directions).entries()) {
        const stem=id+'--'+dir, frame=path.join(source,stem+'.jpg');
        const width=asset.views[dir].orthoWidth_m;
        const bar=Math.round(900*.20/width);
        const footer=svg(900,50, rect(0,0,900,50,dark)+txt(20,32,'Rafi · 1.10 m',19,'#fff')+txt(876-bar-10,31,'20 cm',16,'#fff',400,'end')+rect(876-bar,25,bar,2,'#fff')+rect(876-bar,20,2,11,'#fff')+rect(875,20,2,11,'#fff'));
        const head=svg(900,51,rect(0,0,900,51,bg)+txt(20,34,title,25,ink,600)+txt(880,33,label,20,ink,400,'end'));
        await save(canvas(900,701).composite([{input:head,top:0,left:0},{input:frame,top:51,left:0},{input:footer,top:651,left:0}]),stem);
        const card=await sharp(path.join(output,stem+'.jpg')).resize({width:610}).toBuffer();
        cards.push({input:card,left:24+(i%2)*622,top:77+Math.floor(i/2)*492});
    }
    await save(canvas(1280,1057).composite([{input:svg(1280,66,txt(24,45,title,35,ink,600)+txt(1254,44,'Windmill · Round 1',20,ink,400,'end')),left:0,top:0},...cards]),id+'--four-views');
}
for (const [key,title] of Object.entries(places)) {
    const cards=[];
    for (const [i,state] of ['before','after'].entries()) {
        const stem='site-'+key+'--'+state,frame=path.join(source,stem+'.jpg');
        const head=svg(1120,59,rect(0,0,1120,59,bg)+txt(23,40,title,30,ink,600)+txt(1095,39,state==='before'?'Before':'Round 1',24,ink,400,'end'));
        await save(canvas(1120,779).composite([{input:head,left:0,top:0},{input:frame,left:0,top:59}]),stem);
        const reduced=await sharp(frame).resize(624,401).toBuffer();
        cards.push({input:reduced,left:12+i*632,top:88});
    }
    const head=svg(1280,88,txt(14,34,title,27,ink,600)+txt(1260,33,'Matched camera and daylight',17,ink,400,'end')+txt(14,76,'Before',20,ink,500)+txt(646,76,'Round 1',20,ink,500));
    await save(canvas(1280,502).composite([{input:head,top:0,left:0},...cards]),'site-'+key+'--comparison');
}
const flumeStates=['open','after'];
const pair=[];
for(const [i,state] of flumeStates.entries()) {
    const file=path.join(source,'site-flume--'+state+'.jpg');
    pair.push({input:await sharp(file).resize(624,401).toBuffer(),left:12+i*632,top:88});
}
const header=svg(1280,88,txt(14,35,'The flume’s three slat seats',29,ink,600)+txt(14,76,'Open',20)+txt(646,76,'Slats seated',20));
await save(canvas(1280,502).composite([{input:header,top:0,left:0},...pair]),'flume--open-and-fitted');
const overview=[];
for(const [i,[id,label]] of Object.entries(names).entries()) {
    const card=await sharp(path.join(source,id+'--three-quarter.jpg')).resize(300,200).toBuffer();
    const x=16+(i%4)*316, y=90+Math.floor(i/4)*248;
    overview.push({input:card,left:x,top:y},{input:svg(300,38,txt(0,25,label,17,ink,500)),left:x,top:y+200});
}
const legend=svg(1280,85,txt(16,43,'Mara’s windmill',36,ink,600)+txt(17,73,'Round 1  ·  Game models beside Rafi (1.10 m)',20)+txt(1263,42,'Highwind Haven',22,ink,400,'end'));
await save(canvas(1280,584).composite([{input:legend,left:0,top:0},...overview]),'round-1-parts');
