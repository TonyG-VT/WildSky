import type { Point } from './stage-geometry.ts';
import type { Shell } from '../../game/shell.ts';
import { sayFirstGroup } from '../../ui/say-first.ts';
import words from '../../game/morning/lines.json';
import { isTimed, markedLength, pointFor, type MillAction, type MillState } from './lesson.ts';
import { slot, STOP, Z } from './stage-geometry.ts';
import type { Pixel, views } from '../../game/morning/windmill-parts.ts';
import './work.css';

type Lens = ReturnType<typeof views>;
type Hit = { id: string; act: MillAction; center: Pixel; el: HTMLButtonElement };
const icons = {
    up: 'M6 19L16 9l10 10M16 9v17', back:'M12 7L4 15l8 8M4 15h15a8 8 0 0 1 8 8',
    hook:'M17 4v17a6 6 0 1 1-12 0l1-5 4 5M13 4h8',
    drag:'M9 10l-6 6 6 6M3 16h26M23 10l6 6-6 6',
    go:'M7 16h18M18 8l8 8-8 8', check:'M5 16l7 7L27 8',
    no:'M7 7l18 18M25 7L7 25', down:'M6 13l10 10 10-10M16 23V6',
    tie:'M8 7a10 10 0 1 0 16 12C25 14 17 9 13 13s3 9 7 4L27 5',
    see:'M3 16Q16 0 29 16Q16 32 3 16M20 16a4 4 0 1 0-8 0 4 4 0 1 0 8 0',
    pivot:'M6 21a11 11 0 0 1 19-10M25 4v8h-8M7 27h18',
    help:'M9 10c0-9 15-9 15 0 0 6-8 5-8 10M16 26v.4',
    hand:'M10 16V6a2 2 0 0 1 4 0v8V4a2 2 0 0 1 4 0v10-8a2 2 0 0 1 4 0v10-6a2 2 0 0 1 4 0v10q-1 9-9 9-5 0-8-5l-5-8q0-4 4-2l2 2',
};
type Icon = keyof typeof icons;
const icon = (id: Icon) => '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="'+icons[id]+'"/></svg>';
const action = words.actions;

export function controls(shell: Shell, camera: Lens, submit: (a: MillAction) => void,
    preview: (s: MillState | null, fraction?: number) => void, resume: () => void) {
    const root = document.createElement('section');
    root.className = 'mill-work';
    const tray = document.createElement('div');
    tray.className = 'mill-tray';
    document.body.append(root);
    const targets = new Map<string, Hit>();
    const events = new AbortController();
    let group = sayFirstGroup();
    let last: MillState | undefined, key = '';
    let held = false;
    let drag: { scale: number; origin: Pixel } | null = null;
    function clear() {
        group.dispose();
        group = sayFirstGroup({ reading: () => shell.settings.current().readAloud });
        tray.replaceChildren();
        root.replaceChildren(tray);
        targets.clear();
        drag = null;
    }
    function hit(id: string, act: MillAction, label: string, glyph: Icon | null, center?: Pixel | null, kind = '') {
        const el = document.createElement('button');
        el.type = 'button';
        el.dataset['mill'] = id;
        el.setAttribute('aria-label',label);
        const onObject = center && center.x>14 && center.x<innerWidth-14 && center.y>14 && center.y<innerHeight-14;
        el.className = (onObject ? 'mill-contact ' : 'mill-key ')+kind;
        if (glyph) el.innerHTML = icon(glyph);
        if (onObject) {
            el.style.left = center.x+'px';
            el.style.top = center.y+'px';
            root.append(el);
        } else {
            if (!kind.includes('icon')) el.append(document.createTextNode(label));
            tray.append(el);
        }
        const item = {id,act,el,center:center ?? {x:0,y:0}};
        targets.set(id,item);
        return item;
    }
    function button(id: string, act: MillAction, label: string, glyph: Icon | null, center?: Pixel | null, kind = '') {
        const item = hit(id,act,label,glyph,center,kind);
        const recording = label===action.help ? 'ui.ask-tassel.01' : label===words.stops.brake ? 'ui.stop.brake.01' : null;
        group.add(item.el,{ say: () => shell.sound.sayWord(recording,label),
            act: () => { if (!shell.clock.paused) id === 'resume' ? resume() : submit(act); } });
        return item.el;
    }
    function measure(start: Point) {
        const a = camera.project(start), b = camera.project([start[0]+1,start[1],start[2]]);
        if (!a || !b) throw new Error('Measuring surface outside the work view');
        drag = {origin:a, scale:(b.x-a.x)/100};
        return drag;
    }
    function slider(s: MillState, id: string, a: MillAction, center: Pixel, width: number, label: string,
        offset: number | null, draw: (v: number) => Partial<MillState>, height=52) {
        const item = hit(id,a,label,null,center,'slider');
        const el = item.el;
        el.style.width = Math.max(42,width)+'px';
        el.style.height = height+'px';
        const { origin, scale } = drag!;
        let start = 0, value = 0, active: number | null = null;
        const change = (ev: PointerEvent) => {
            const cm = offset === null ? (ev.clientX-origin.x)/scale : offset+(ev.clientX-start)/scale;
            value = Math.max(0,Math.min(a.type==='hook'?15:offset===null?145:35,Math.round(cm*10)/10));
            preview({...s,...draw(value)});
        };
        el.onpointerdown = ev => {
            if (shell.clock.paused || ev.button!==0 || held) return;
            ev.preventDefault();
            active = ev.pointerId;
            held = true;
            el.setPointerCapture(active);
            start = ev.clientX;
            change(ev);
        };
        el.onpointermove = ev => { if (active === ev.pointerId) change(ev); };
        const end = (ev: PointerEvent) => {
            if (active !== ev.pointerId) return;
            held = false;
            active = null;
            preview(null);
            if (ev.type==='pointerup' && !shell.clock.paused) submit({...a,value});
        };
        el.onpointerup = el.onpointercancel = el.onlostpointercapture = end;
        return el;
    }
    const xy = (pos: Point) => camera.project(pos)!;
    function precision(s: MillState) {
        const [x,y,z] = slot(s);
        const {scale,origin} = measure([x,y,z]);
        const area = (cm: number) => ({x:origin.x+scale*cm, y:origin.y});
        const p = s.phase;
        if (p === 'stub') button('stub',{type:'stub'},'Pull that broken bit off the bolt first.', 'hand',camera.point('stub'));
        if (p === 'hook' || p === 'stub') {
            const mid = p === 'stub' ? 12 : 6;
            const el = slider(s,'hook',{type:'hook'},area(mid),scale*(p==='stub'?6:17),'Hook it on this bolt.',null,v=>({hook:v}));
            el.classList.add('socket');
        }
        if (p==='stretch' || p==='pinch') {
            const pin = p==='pinch';
            const type = pin ? 'pinch' : 'stretch';
            const label = pin ? 'Pinch the peg on here?' : 'Stretch it across to the other bolt.';
            const el = slider(s,type,{type},area(68),137*scale,label,null,
                v=>pin?s.oldPeg?{}:{peg:markedLength(s,v)}:{reach:Math.min(s.cloth?s.target-10:145,v)},78);
            el.classList.add('string');
            if (pin) {
                if (s.sag) button('tighten',{type:'tighten'},'Pull it tight','drag', {x:area(s.reach*.5).x,y:origin.y+89});
                if (s.oldPeg || s.sag || s.bend) button('pinMark',{type:'pinch'},'Pinch the peg on here?','check',null,'icon');
                const adjust = slider(s,'stretchAgain',{type:'stretch'}, {x:area(68).x,y:origin.y-62},137*scale,
                    'Stretch it across to the other bolt.',null,v=>({reach:v}),40);
                adjust.classList.add('adjust');
                adjust.innerHTML=icon('drag');
                adjust.style.setProperty('--at', Math.min(98,Math.max(2,s.reach/1.37))+'%');
            }
        }
        if (s.cloth) button('liftCloth',{type:'liftCloth'},"What's under the sail cloth?",'up',camera.point('cloth'));
        if (s.oldPeg) button('clearPeg',{type:'clearPeg'},'Is that your old mark?','up',camera.point('oldPeg'));
        if (s.bend) button('straighten',{type:'straighten'},'Is it straight all the way?','up',camera.point('post'));
        if (s.job && !s.lucky) button('skipString',{type:'skipString'},action.back,'down',null,'icon');
    }
    function compare(s: MillState) {
        const phase = s.phase;
        if (phase==='align') {
            for (const i of [0,1]) {
                const z = i===0 ? -49.455 : -49.62;
                const {scale} = measure([STOP,12.7685,z]);
                const cm = i===0 ? 90 : 100;
                const p = xy([STOP+(s.starts[i]+cm*.5)/100,12.7685,z]);
                const el = slider(s,'align'+i,{type:'align',index:i},p,cm*scale,action.align,s.starts[i],
                    v=>({starts:s.starts.map((n,j)=>i===j?v:n)}),Math.min(62,innerHeight*.075));
                if (s.starts[i]) el.classList.add('slide-left');
            }
            return;
        }
        for (const [i,n] of s.rack.entries()) {
            const pos: Point = [STOP,12.575+i*.107,Z];
            const {scale} = measure(pos);
            const chosen = i===s.choice;
            const at = xy([pos[0]+(n/2+(chosen?s.offset:0))/100,pos[1],pos[2]]);
            const h = Math.max(24,scale*9.8);
            if (chosen) {
                const el = slider(s,'block',{type:'block'},at,n*scale,'Slide it to the block?',s.offset,v=>({offset:v}),h);
                if (s.offset && phase==='block') el.classList.add('slide-left');
            } else {
                const el = button('rack'+i,{type:'rack',value:i},action.takeBrace,null,at,'stock');
                el.style.width = n*scale+'px';
                el.style.height = h+'px';
            }
        }
        if (s.choice>=0 && phase!=='block' && s.peg>0) {
            const {origin,scale} = measure([STOP,13.236,Z]);
            const offset = s.stringOffset<0 ? 14 : s.stringOffset;
            const el = slider(s,'groove',{type:'groove'}, {x:origin.x+(offset+20)*scale,y:origin.y},54*scale,
                'Hook your string here, by the block.',offset,v=>({stringOffset:v}),Math.max(34,10*scale));
            if (phase==='groove') el.classList.add('slide-left');
            if (phase==='lay') button('lay',{type:'lay'},'Lay it along the brace.','go',
                {x:origin.x+(offset+s.peg)*scale,y:origin.y});
        }
        if (phase==='send' || (s.job && s.choice>=0)) button('send',{type:'send'},'Send','up');
        button('back',{type:'back'},'Measure the slot again?', 'back',null,'icon');
    }
    function render(s: MillState, waiting: boolean, free: boolean, near: boolean) {
        const shot = camera.current();
        const next = [shot,innerWidth,innerHeight,waiting,free,near].join('/');
        if (held || (last===s && next===key)) return;
        clear();
        last=s; key=next;
        root.dataset['view']=shot;
        root.dataset['phase']=s.phase;
        root.classList.toggle('mill-easier',s.easier);
        if (free) {
            if (near) button('resume',{type:'next'},action.next,'go');
            return;
        }
        const guide = pointFor(s);
        const spot = guide && camera.point(guide);
        if (spot && ['joint','inspect','bars','rack','split'].includes(shot)) {
            const marker = document.createElement('span');
            marker.className='mill-pointer';
            marker.setAttribute('aria-hidden','true');
            marker.style.left=spot.x+'px';
            marker.style.top=spot.y+'px';
            root.append(marker);
        }
        if (waiting || s.lines.length || isTimed(s.phase)) return;
        const p = s.phase;
        const object = (name: string,label: string,glyph: Icon,kind='') => button(p,{type:p},label,glyph,camera.point(name),kind);
        if (p==='guess') {
            for (const i of [0,1]) button('guess'+i,{type:p,value:i},'Which of these two is longer?',null,camera.point('guess'+i),'pick');
        } else if (p==='stone') object('stone','Take the stone away.','hand');
        else if (p==='crawler') object('crawler','Tap this little one to take the rope over that post.','up');
        else if (p==='tie') object('tie','Now tie this end here.','tie');
        else if (p==='take') {
            object('take','Here, take my string.','hand');
            button('ladder',{type:'ladder'},action.climb,'up');
        } else if (p==='ladder') {
            const point = camera.project(s.level ? [-92.6,16.7,-46.7] : [-92.09,13.4,-45.25]);
            button(p,{type:p},action.climb,'up',point);
        } else if (p==='align' || ['rack','block','groove','lay','send'].includes(p)) compare(s);
        else if (['stub','hook','stretch','pinch'].includes(p)) precision(s);
        else if (p==='down') {
            button(p,{type:p},action.back,'down',camera.project([-93.74,19,-50.25]));
            button('back',{type:'back'},'Measure the slot again?','back',null,'icon');
        } else if (p==='basket') object('lever','Send it up in the basket.','up');
        else if (p==='raise') button(p,{type:p},'Raise','up');
        else if (p==='first' || p==='unfasten') object('bolt1',p==='first'?action.releaseFit:action.return,'pivot');
        else if (p==='swing') {
            const end=object('tip',action.hold,'up');
            let grip: {x:number;y:number;id:number} | null=null;
            end.onpointerdown=e=>{
                if (e.button!==0 || shell.clock.paused || grip) return;
                grip={x:e.clientX,y:e.clientY,id:e.pointerId};
                end.setPointerCapture(e.pointerId);
            };
            end.onpointerup=end.onpointercancel=end.onlostpointercapture=e=>{
                if (!grip || grip.id!==e.pointerId) return;
                const moved=Math.hypot(grip.x-e.clientX,grip.y-e.clientY);
                grip=null;
                if (e.type==='pointerup' && moved<16) return;
                const bolt=camera.point('bolt2');
                if (e.type!=='pointerup' || !bolt || Math.hypot(bolt.x-e.clientX,bolt.y-e.clientY)>48)
                    submit({type:'slip'});
            };
        }
        else if (p==='second') object('bolt2',action.releaseFit,'pivot');
        else if (p==='insert') object('wood',action.trial,'hand');
        else if (p==='inspect') object('tip',words.feedback.rack,'see');
        else if (p==='return') button(p,{type:p},action.return,'back');
        else if (p==='crank') object('crank',action.next,'pivot');
        else if (p==='frame') object('frame',action.climb,'up');
        else if (p==='hatch') object('knob',words.stops.brake,'go');
        else if (p==='brake' || p==='recount') {
            for (let i=0;i<s.dark+s.pale;i++)
                button('count'+i,{type:'count',value:i},action.count,s.touches.includes(i)?'check':null,camera.point('brace'+i),'count');
            if (p==='brake') {
                for (let i=0;i<10;i++) button('lamp'+i,{type:p,value:i},'Get that many lamps ready.',null,camera.point('lamp'+i),'lamp');
                button('pull',{type:'pull'},action.brake,'down',camera.point('grip'));
            } else button(p,{type:p},'Count them again?','back');
        } else if (p==='release') object('grip',action.brake,'down');
        else if (p==='woodOffer' || p==='sumOffer') {
            for (const v of [1,0]) button(p+v,{type:p,value:v},'Want to try that one again?',v?'check':'no',null,'icon');
        } else if (p==='result' || p==='done') button(p,{type:p},action.next,'go');
        if (s.level>=2 && s.braces<3 && ['deck','fit'].includes(shot))
            button('early',{type:'pull'},action.brake,'down',null,'icon');
        if (s.offerEasier) {
            for (const v of [1,0]) button('easier'+v,{type:'easier',value:v},action.help,v?'see':'no',null,'icon');
        }
        if (['joint','rack','inspect','bars','split'].includes(shot) && p!=='result' && p!=='release')
            button('help',{type:'help'},action.help,'help',null,'ask');
    }
    window.addEventListener('keydown',ev=>{
        if (ev.code!=='KeyE'||ev.repeat||shell.clock.paused||ev.ctrlKey||ev.altKey||ev.metaKey) return;
        const valid = [...targets.values()].filter(t=>!['early','help','back','skipString'].includes(t.id));
        if (valid.length===1 && !valid[0].el.classList.contains('slider')) {
            ev.preventDefault();
            ev.stopImmediatePropagation();
            valid[0].el.click();
        }
    }, {capture:true,signal:events.signal});
    return { render, read:()=>({ shot:camera.current(), drag, targets:[...targets.values()].map(t=>{
        const rect = t.el.getBoundingClientRect();
        return {id:t.id,x:rect.x+rect.width/2,y:rect.y+rect.height/2,w:rect.width,h:rect.height};
    })}), close() { events.abort(); group.dispose(); root.remove(); } };
}
