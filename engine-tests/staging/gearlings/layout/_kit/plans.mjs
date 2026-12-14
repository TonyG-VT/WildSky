import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const fmt = x => x.toFixed(4);
const loc = xyz => xyz.map(fmt).join(', ');
export async function writeGuides(dir) {
    const data = JSON.parse(fs.readFileSync(path.join(dir,'asks.json'),'utf8'));
    const rows = data.asks.flatMap(ask => ask.reaches.map(r => ({...r,ask:ask.id})));
    const header = [
        '# ' + data.spot + ' · reach table',
        '',
        'Metres in world coordinates (x east, y up, z south). The side is the working hand. Each row has its own foot position, yaw from +Z toward +X in degrees, and shoulder drop for crouching. The distance includes height and is measured before leaning. Pass uses the unrounded 3D distance. A star marks the contact shown in that frame.',
        '',
        '| Ask | Piece | Hand | Feet | Yaw | Drop | Shoulder | Contact | Action | Distance | Limit | Result |',
        '|---|---|---|---|---:|---:|---|---|---|---:|---:|---|',
    ];
    for (const ask of data.asks) for (const r of ask.reaches) {
        const cells = [ask.id, r.id + (ask.boy?.contact === r.id ? ' ★' : ''), r.side,
            loc(r.stand.pos),r.stand.yaw,fmt(r.stand.drop), loc(r.shoulder), loc(r.point),
            r.kind,fmt(r.dist3d),fmt(r.limit),r.pass ? 'PASS · ' + (r.dist3d <= r.easy ? 'arm' : 'lean') : 'FAIL'];
        header.push('| ' + cells.join(' | ') + ' |');
    }
    header.push('', rows.filter(r => r.pass).length+' of '+rows.length+' pass. See `asks.json` for the exact geometry and camera for each frame.', '');
    header.push('## Camera positions', '', '| Ask | View | Eye | Aim |', '|---|---|---|---|');
    for (const ask of data.asks) for (const c of ask.camera.dual ?? [ask.camera]) {
        if (c.name !== 'caption-band') header.push('| ' + [ask.id, c.name || 'main', loc(c.eye), loc(c.aim)].join(' | ') + ' |');
    }
    header.push('');
    fs.writeFileSync(path.join(dir,'reach-table.md'),header.join('\n'));
    await overview(dir,data);
}

// Each panel is a separate top projection. Split different floors and distant
// search sites instead of superimposing the 12 m and 18 m stands on one image.
import { fileURLToPath } from 'node:url';
import { Quat, Vec3 } from 'playcanvas';
import { geometry } from './contacts.mjs';

const ink = '#18374b', slate = '#496474', teal = '#007e76', coral = '#ce4b24', blue = '#2565ae';
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const label = (x,y,str,size=16,color=ink,bold=400,anchor='start') =>
    `<text x="${x}" y="${y}" fill="${color}" font-size="${size}" font-weight="${bold}" text-anchor="${anchor}">${esc(str)}</text>`;
const rect = (x,y,w,h,fill,attrs='') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${attrs}/>`;
const circle = ([x,y],r,fill,attrs='') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${attrs}/>`;
const line = ([x,y],[u,v],color,width=1,attrs='') =>
    `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${color}" stroke-width="${width}" ${attrs}/>`;
const unique = (a, key) => Array.from(new Map(a.map(i => [key(i),i])).values());
const xz = p => [p[0],p[2]];

function partsOf(ask) {
    return [...ask.props, ...ask.friends, ...ask.extras].filter(p => p.id && p.pos);
}
function footprint(p) {
    const {center,size} = geometry(p);
    if (!size) return [xz(center)];
    const q = new Quat().setFromEulerAngles(...(p.rot ?? [p.pitch||0,p.yaw||0,p.roll||0]));
    const verts = [];
    for (const x of [-.5,.5]) for (const y of [-.5,.5]) for (const z of [-.5,.5]) {
        const v = q.transformVector(new Vec3(size[0]*x,size[1]*y,size[2]*z));
        verts.push([center[0]+v.x,center[2]+v.z]);
    }
    function half(points) {
        const stack = [];
        for (const c of points) {
            while (stack.length > 1) {
                const a=stack.at(-2), b=stack.at(-1);
                if ((b[0]-a[0])*(c[1]-a[1]) > (c[0]-a[0])*(b[1]-a[1])) break;
                stack.pop();
            }
            stack.push(c);
        }
        stack.pop();
        return stack;
    }
    verts.sort(([x,z],[u,v])=>x-u || z-v);
    return [...half(verts),...half(verts.reverse())];
}

function panel(box, title, asks, options) {
    const [x,y,w,h] = box;
    const {view, keep, tags, contacts = () => true, zones = [], route = []} = options;
    const rows = unique(asks.flatMap(b => b.reaches).filter(contacts),
        r => JSON.stringify([xz(r.shoulder),xz(r.point),xz(r.stand.pos),r.kind]));
    const parts = unique(asks.flatMap(partsOf).filter(p=>keep.test(p.id)), p=>p.id);
    const world = parts.flatMap(footprint);
    for (const r of rows) {
        const [sx,sz]=xz(r.shoulder);
        world.push([sx-r.limit,sz-r.limit],[sx+r.limit,sz+r.limit],xz(r.stand.pos));
    }
    for (const z of zones) world.push([z.x0,z.z0],[z.x1,z.z1]);
    world.push(...route.map(xz));
    if (!world.length) throw Error('No geometry for '+title);
    const xs=world.map(p=>p[0]), zs=world.map(p=>p[1]);
    const minX=Math.min(...xs), maxX=Math.max(...xs), minZ=Math.min(...zs), maxZ=Math.max(...zs);
    const scale = Math.min((w-156)/(maxX-minX),(h-148)/(maxZ-minZ),460);
    const map = ([x0,z0]) => [x+w/2+(x0-(maxX+minX)/2)*scale, y+h/2+13+(z0-(maxZ+minZ)/2)*scale];
    let svg = rect(x,y,w,h,'#fbfcf9','rx="12" stroke="#b9cbd2" stroke-width="1.5"');
    svg+=label(x+22,y+31,title,21,ink,700);
    const unit = scale > 240 ? .5 : 1;
    svg+=line([x+w-22-unit*scale,y+25],[x+w-22,y+25],ink,3);
    svg+=label(x+w-30-unit*scale,y+31,unit+' m',14,slate,600,'end');
    for (let i = Math.ceil(minX/unit)*unit; i<=maxX; i+=unit) {
        const u=map([i,0])[0];
        svg+=line([u,y+62],[u,y+h-34],'#dbe6e6')+label(u,y+h-13,'x '+i,13,slate,500,'middle');
    }
    for (let j = Math.ceil(minZ/unit)*unit; j<=maxZ; j+=unit) {
        const v=map([0,j])[1];
        svg+=line([x+60,v],[x+w-20,v],'#dbe6e6')+label(x+8,v+5,'z '+j,13,slate,500);
    }
    // Report the exact camera even when its eye lies outside this detail panel.
    const shot = asks.find(a=>a.id.startsWith(view[0]+'-'));
    const cam = (shot.camera.dual ?? [shot.camera])[view[1] ?? 0];
    const coord = p => '('+xz(p).map(n=>n.toFixed(3)).join(', ')+')';
    svg+=label(x+22,y+55,'Camera '+view[0]+'   ·   '+coord(cam.eye)+'   →   '+coord(cam.aim)+'    (x, z)',15,blue,500);
    const anchors = [];
    for (const z of zones) {
        const [u,v]=map([Math.min(z.x0,z.x1),Math.min(z.z0,z.z1)]);
        const ww=Math.abs(z.x1-z.x0)*scale, hh=Math.abs(z.z1-z.z0)*scale;
        const hazard = /hatch/i.test(z.label);
        svg+=rect(u,v,ww,hh,hazard?'#f0ad95':'#cbe2dd',`fill-opacity=".45" stroke="${hazard?coral:teal}" stroke-dasharray="7 4" stroke-width="1.8"`);
        if (z.label) anchors.push([[u+ww/2,v+hh/2],z.label]);
    }
    for (const p of parts) {
        const hull=footprint(p).map(map);
        if (hull.length>1) {
            const fill = p.slug ? '#bfdbed' : '#e4ca98';
            svg+=`<polygon points="${hull.map(pt=>pt.join(',')).join(' ')}" fill="${fill}" fill-opacity=".66" stroke="#8b774f" stroke-width="1.2"/>`;
        } else svg+=circle(hull[0],5,ink);
    }
    for (let i=1; i<route.length; i++)
        svg+=line(map(xz(route[i-1])),map(xz(route[i])),blue,4,'stroke-dasharray="10 5"');
    // Co-located shoulders share a ring on plan even if the contact heights differ.
    const rings = unique(rows, r=>JSON.stringify([xz(r.shoulder),r.kind]));
    const alpha = Math.min(.72, 7 / rings.length);
    for (const r of rings) {
        const p=map(xz(r.shoulder));
        svg+=circle(p,scale*r.limit,'none',`stroke="${blue}" stroke-width="1.6" stroke-opacity="${alpha}" stroke-dasharray="6 4"`);
        svg+=circle(p,scale*r.easy,'none',`stroke="${teal}" stroke-width="1.6" stroke-opacity="${alpha}"`);
    }
    const busy = [];
    for (const r of rows) {
        const [a,b,c] = [r.stand.pos,r.shoulder,r.point].map(p=>map(xz(p)));
        svg+=line(a,b,slate,2)+line(b,c,coral,2.4);
        svg+=rect(a[0]-4,a[1]-4,8,8,ink,'stroke="white" stroke-width="1"')+
            circle(b,4,'white',`stroke="${teal}" stroke-width="2"`)+
            circle(c,4.8,coral,'stroke="white" stroke-width="1.4"');
        for (const [u,v] of [a,b,c]) busy.push([u-7,v-7,14,14]);
    }
    for (const [match,caption] of tags) {
        const row=rows.find(r=>match.test(r.id));
        const part=parts.find(p=>match.test(p.id));
        if (row || part) anchors.push([map(xz(row?.point ?? part.pos)),caption]);
    }
    // Centre each label on the closest free slot, keeping all leaders tied to
    // the selected piece. No handwritten world-space coordinates in this drawing.
    for (const [[u,v],str] of anchors) {
        const ww=str.length*8.4+24, hh=25;
        const vacant = (l,t) => l>x+55 && t>y+60 && l+ww<x+w-10 && t+hh<y+h-29 &&
            !busy.some(([i,j,k,m])=>l+ww+4>i && i+k+4>l && t+hh+4>j && j+m+4>t);
        let slot;
        for(let d=24; !slot && d<Math.max(w,h); d+=13) {
            for(const offset of [0,1,-1,2,-2,3,-3,4,-4,5,-5,6]) {
                const a=offset*Math.PI/6;
                const l=u+(d+ww/2)*Math.sin(a)-ww/2, t=v-(d+hh/2)*Math.cos(a)-hh/2;
                if(vacant(l,t)) {slot=[l,t]; break;}
            }
        }
        if (!slot) throw Error('No space for '+str);
        const [l,t]=slot;
        svg+=line([u,v],[l+ww/2,t+hh/2],ink,1.3)+rect(l,t,ww,hh,ink,'rx="4"');
        svg+=label(l+ww/2,t+18,str,15,'white',600,'middle');
        busy.push([l,t,ww,hh]);
    }
    return svg;
}

function drawings({spot,asks,plan:{zones=[],route=[]}}) {
    const left=[32,109,930,850], top=[980,109,908,422], bottom=[980,548,908,411];
    const upper = asks.filter(b=>b.reaches.some(r=>r.stand.pos[1]===18));
    if (spot.startsWith('02')) {
        const yard=asks.filter(a=>!/^0[89]-|^1[23]-/.test(a.id));
        return [
            panel([32,109,1130,535],'The yard · two rows of five pads',yard,{
                contacts:r=>!r.id.startsWith('bell.'),
                view:['01'], keep:/^(deck.base|rack\.|bell\.|pad\..*\.empty|whistle\.prop|slate\.face|watch\.|fence\.|climb\.lip|chime\.bell|waiting\.hopper|line\.(tractor|rusty|grabber)|waiting\.boat|flyer\.open)/,
                tags:[[/^bell\.3$/,'Bells'],[/flyer\.open/,'Flyer fold'],[/line\.grabber/,'Next grabber'],[/waiting\.boat/,'Next boat'],
                    [/pad\.1\./,'Pads 1 / 6'],[/pad\.2\./,'2 / 7'],[/pad\.3\./,'3 / 8'],[/pad\.4\./,'4 / 9'],[/pad\.5\./,'5 / 10'],
                    [/watch\.grabber/,'Grabber'],[/watch\.boat/,'Boat'],[/slate\.face/,'Slate'],[/whistle\.prop/,'Whistle'],
                    [/waiting\.hopper/,'Waiting hopper'],[/line\.rusty/,'Rusty'],[/line\.tractor/,'Tractor'],[/climb\.lip/,'Lip'],[/chime\.bell/,'Final bell']],
            }),
            panel([1180,109,708,535],'Numbered bells · two heights',yard,{
                view:['06',1], keep:/^(rack\.|bell\.)/, contacts:r=>r.id.startsWith('bell.'),
                tags:Array.from({length:5},(_,i)=>[new RegExp('^bell[.]'+(1+i)+'$'),(1+i)+' / '+(6+i)]),
            }),
            panel([32,662,900,297],'Bakery roof · release the snags',asks.filter(a=>/roof/.test(a.id)),{
                view:['08'], keep:/^roof\.(crawler|flyer)/,tags:[[/crawler\.snag$/,'Crawler cord'],[/flyer\.snag$/,'Flyer cord']],
            }),
            panel([950,662,938,297],'Pier · barrel travel',asks.filter(a=>/barrel/.test(a.id)),{
                view:['12'], keep:/^pier\.barrel\.(base|push)/,tags:[[/push/,'Push'],[/base/,'Barrel at stop']],
            }),
        ];
    }
    if (spot.startsWith('03')) {
        const lower=asks.filter(b=>b.reaches.some(r=>r.stand.pos[1] < 16));
        return [
            panel(left,'Lower apron · example rack and transfer',lower.filter(a=>!/^1[1-5]-rack/.test(a.id)),{
                view:['01'], keep:/^(loading\.platform|wood\.rack|rack\.bar\.|basket\.tread$|high\.post|tie\.knot|cargo\.cage\.floor|travel\.control|send\.|tractor|pair\.table|pair\.stone|boy\.string)/,
                zones:zones.filter(z=>!z.label.includes('Landing')),
                tags:[[/wood\.rack\.stop/,'Stop'],[/rack\.bar/,'Six grips'],[/boy\.string\.mark/,'String mark'],
                    [/travel\.control\.lever/,'Travel'],[/send\.button/,'Send'],[/basket\.tread/,'Tread'],[/pair\.stone/,'Stone'],
                    [/high\.post/,'Post'],[/tie\.knot/,'Tie'],[/loading\.platform/,'Separate platform']],
            }),
            panel(top,'Upper landing · pinned sail and cargo stop',upper.filter(a=>!a.props.some(p=>p.id.startsWith('frame.post'))),{
                view:['03'], keep:/^(lift\.shorter|grabber|raise\.|bolt\.|sail\.canvas|route\.post|upper\.threshold|cargo\.cage\.floor|cloth\.tab)/,
                contacts:r=>!/(climb|practice|old|slack)/.test(r.id),
                tags:[[/raise\.button/,'Raise'],[/lift\.shorter/,'Lift'],[/bolt\.1/,'Hinge'],[/bolt\.2/,'Far pin'],
                    [/cargo\.wood/,'Unload'],[/sail\.canvas/,'Pinned sail'],[/route\.post/,'Post'],[/cloth\.tab/,'Cloth']],
            }),
            panel(bottom,'Climbing frame · three repairs and practice',upper.filter(a=>a.props.some(p=>p.id.startsWith('frame.post'))),{
                view:['32'], keep:/^(frame\.post|climb\.|practice\.|old\.peg|slack\.knot|net\.rail)/,
                tags:[[/climb\.1\.1$/,'Start'],[/old\.peg/,'Old peg'],[/slack/,'Slack'],[/climb\.1\.2$/,'Far pins'],
                    [/practice\.2\.2$/,'Practice'],[/net\.rail/,'Catch net']],
            }),
        ];
    }
    if (spot.startsWith('04')) return [
        panel(left,'Landing · walk around the open hatch',asks,{
            view:['01',1], keep:/^(brake\.(bench\.top|dial\.(face|grip)|lever\.grip)|lamp\.bay|spare\.)/,
            zones,route,tags:[[/brake\.dial\.grip/,'Dial'],[/brake\.lever\.grip/,'Brake']],
        }),
        panel(top,'Brake · grip through full throw',asks,{
            view:['05',1], keep:/^brake\.lever/, contacts:r=>r.id.startsWith('brake.lever'),
            tags:[[/lever\.grip/,'Grip'],[/lever\.hinge/,'Pivot']],
        }),
        panel(bottom,'Spare rail · loading positions',asks,{
            view:['02'], keep:/^spare\./, contacts:r=>r.id.startsWith('spare.'),
            tags:[[/spare\.dark\.1/,'Dark'],[/spare\.pale\.1/,'Pale']],
        }),
    ];
    return [];
}

async function overview(dir,data) {
    const panels=drawings(data);
    if (!panels.length) return;
    const k=data.kit;
    const title={'02':'Rafi’s roost','03':'Mara’s wood','04':'Mara’s brake'}[data.spot.slice(0,2)];
    const m=n=>n.toFixed(3);
    const svg=[
        '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" font-family="Helvetica,Arial,sans-serif">',
        rect(0,0,1920,1080,'#edf2f2'),rect(0,0,1920,87,ink),
        label(38,55,data.spot.slice(0,2)+'   /   '+title,35,'#fff',700),
        label(1880,38,'WORK SPOTS     /     NORTH   −Z     ·     EAST   +X     /     METRES',17,'#96dcd6',700,'end'),
        label(1880,66,'Combined positions from '+data.asks.length+' frames     ·     Heights and shot coordinates in asks.json',16,'#fff',500,'end'),
        ...panels,rect(0,981,1920,99,ink),
        rect(44,1006,12,12,'#fff'),label(68,1019,'Feet',17,'#fff'),
        circle([160,1012],6,'white','stroke="#3bd2b1" stroke-width="3"'),label(179,1019,'Working shoulder',17,'#fff'),
        circle([355,1012],7,'#fc8c55'),label(374,1019,'Contact',17,'#fff'),
        line([480,1012],[520,1012],'#3bd2b1',3),label(533,1019,'Arm',17,'#fff'),
        line([615,1012],[655,1012],'#81b6ff',3,'stroke-dasharray="7 4"'),label(669,1019,'Lean',17,'#fff'),
        label(40,1056,'Rings show radii at shoulder height. The reach table includes height changes and crouching.',18,'#c6d8e7'),
        label(1878,1019,'Tap    '+m(k.easyTap)+'  /  '+m(k.leanTap)+' m          Grip    '+m(k.easyGrip)+'  /  '+m(k.leanGrip)+' m',20,'#fff',700,'end'),
        label(1878,1056,'Overlapping positions share rings. See reach-table.md for each stop.',17,'#c6d8e7',500,'end'),
        '</svg>',
    ].join('');
    await sharp(Buffer.from(svg)).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toFile(path.join(dir,'top-down.jpg'));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    for (const dir of process.argv.slice(2)) await writeGuides(dir);
}
