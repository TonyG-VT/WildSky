// Install before AppBase.init(). The postrender listener is registered
// before the town restores its temporary camera. No game patch or frame pump.
import {cast, motionReader} from './motion/reader.mjs';

export function installInspector(expectCollision=false) {
    const key=Symbol.for('playcanvas.inspector'), previous=globalThis[key];
    const apps=previous?.playcanvasApps ?? new Map();
    const listeners=new Set();
    function attach(app) {
        app.on('postrender',()=>{ for (const read of listeners) read(app); });
    }
    for (const app of apps.keys()) attach(app);
    globalThis[key]={
        playcanvasApps:apps,
        register(app,info){ apps.set(app,info); attach(app); previous?.register?.(app,info); },
        unregister(app){ apps.delete(app); previous?.unregister?.(app); }
    };
    const inspector={apps,listeners,expectCollision};
    // The loader reads window.Ammo in script.onload (movement-world.ts:22).
    // Observe the original factory promise before that handler. No extra
    // heap, game patch or call to a private server.
    if (expectCollision) {
        let observed;
        document.addEventListener('load',e=>{
            const factory=globalThis.Ammo;
            if (e.target.tagName!=='SCRIPT' || typeof factory!=='function' || factory===observed) return;
            observed=globalThis.Ammo=function(...args) {
                const loading=factory.apply(this,args);
                loading.then(module=>{ inspector.ammo=module; },()=>{});
                return loading;
            };
        },true);
    }
    return inspector;
}

// The runner replaces its hook on scene changes. Keep history on attachment
// and subscribe synchronously so there is no gap at the first beat.
export function directionLog(game) {
    const events=[];
    let source,off,entry,attached=false;
    function receive(e) {
        events.push(e);
        if (e.applications) entry=e;
    }
    return {
        events,
        get attached(){return attached;},
        current(){
            if (source!==game.direction) {
                off?.();
                source=game.direction;
                if (source) attached=true;
                entry=undefined;
                source?.events().forEach(receive);
                off=source?.subscribe(receive);
            }
            return entry;
        },
        close(){ off?.(); }
    };
}

const vec = p=>[p.x,p.y,p.z];
export function drawContext(app,game,log,frame) {
    const event=log.current(), cap=game.captions(), town=game.town?.state?.();
    const camera=app.root.findComponents('camera').find(c=>c.enabled && c.entity.enabled);
    const cardTop=cap.showing && town?.stage?.mounted ? game.town.measureFraming('mara')?.captionTopPx : null;
    return {frame,ms:game.now(),event:event?.id,beat:event?.beat,line:cap.line??event?.line,speaker:cap.speaker,playing:cap.playing,
        card:cap.showing?cap.line:null,cardTop:cardTop??null,choice:town?.beaPromptVisible??false,
        glance:town?.stage?.activeGlance,weight:town?.stage?.glanceWeight,
        camera:camera && {position:vec(camera.entity.getPosition()),forward:vec(camera.entity.forward),fov:camera.fov}};
}

// A read-only build-checks v1 adapter. The stage supplies page geometry
// (drawn boxes, never collider boxes) and the current sheet declarations.
// Refuse to declare a level checked when that evidence is absent.
export function installDefaults(game,inspector,stage) {
    const log=directionLog(game), events=[];
    let last, previousLine, lastSound=[], serial=0, current, tracking;
    function record(kind,fields) { events.push({...fields,seq:++serial,t:game.now()/1000,kind}); }
    const scan=(app)=>{
        if (!game.ready) return;
        const entry=log.current(), cap=game.captions();
        const moment=game.run?.state().current??game.place();
        if (moment!==last) record('moment',{id:moment});
        last=moment;
        if (previousLine!==cap.line) {
            if (previousLine) record('line-end',{id:previousLine});
            if (cap.line) record('line-start',{id:cap.line,speaker:cap.speaker,text:cap.words.join(' ')});
        }
        previousLine=cap.line;
        const sound=game.sound().started, tail=lastSound.at(-1);
        const start=tail?sound.findLastIndex(s=>s.at===tail.at && s.what===tail.what)+1:0;
        for (const s of sound.slice(start)) record('sound',{id:s.what,bus:s.bus,file:stage.soundFile?.(s.what)});
        lastSound=sound;
        const bodies=cast(app.root);
        const scene=stage.draw(app,entry,bodies);
        const lens=app.root.findComponents('camera').find(c=>c.enabled && c.entity.enabled)?.entity;
        current={t:game.now()/1000,moment,resume_moment:game.save.read().sections?.run?.current??moment,
            w:innerWidth,h:innerHeight,camera:lens && {pos:vec(lens.getPosition()),target:vec(lens.getPosition().clone().add(lens.forward))},
            line:cap.line?{id:cap.line,speaker:cap.speaker,text:cap.words.join(' '),playing:cap.playing}:null,
            ...scene.frame};
        tracking=scene.track;
        for (const event of scene.events??[]) record(event.kind,event);
    };
    inspector.listeners.add(scan);
    window.__checks={version:1,get ready(){return game.ready && !!current;},errors:()=>game.errors.slice(),
        declared:()=>{
            const declaration=stage.declared();
            return {...declaration,moments:[...new Set([declaration.first,...game.run.parts().map(p=>p.id),
                ...(declaration.moments??[])])]};
        },
        frame:()=>current,track:()=>tracking,state:()=>game.save.read(),events:since=>events.filter(e=>e.seq>since)};
    return ()=>{inspector.listeners.delete(scan);log.close();};
}

export function result(spec,run,reading,issues,evidence) {
    if (!evidence.length || evidence.some(f=>!Number.isFinite(f.frame) || !Number.isFinite(f.ms)))
        issues.push('no reading: observed frames or game clock');
    const entries=run.events?.filter(e=>['beat.enter','preview','preview.ended'].includes(e.kind))??[];
    if (run.runnerAttached && !entries.some(e=>e.kind==='beat.enter')) issues.push('no reading: runner beat history');
    for (const beat of entries) {
        const channels=['camera','animation','sound','caption','input'];
        if (!beat.id || !Number.isFinite(beat.ms) || !Number.isInteger(beat.draw) ||
            beat.applications?.length!==channels.length ||
            channels.some(c=>!beat.applications.some(a=>a.channel===c && a.event===beat.id))) {
            issues.push('no reading: runner applications for '+beat.id);
        }
    }
    if (run.errors?.length) issues.push(...run.errors.map(e=>'Game or capture error: '+e));
    const failures=[...new Set(issues)];
    return {id:spec.id,version:spec.version,fingerprint:run.fingerprint,status:failures.length?'fail':'pass',
        result:{reading,limit:spec.limit,source:spec.source,evidence,
            why:failures.length?failures.join(' / '):'Within the measured limit on this route',
            runnerEvents:run.events??[],watcher:spec.watcher}};
}

// Browser reads are timestamped synchronously. A GPU read can finish after
// postrender but the next step waits for that specific promise.
export function observe(game,inspector) {
    const app=[...inspector.apps.keys()].at(-1);
    if (!app) throw Error('No PlayCanvas app announced to inspector');
    const log=directionLog(game);
    log.current();
    let draw=0, pending;
    function onDraw(a) {
        if (a!==app) return;
        draw++;
        log.current();
        if (!pending) return;
        const {read,resolve,reject}=pending;
        pending=null;
        try { resolve(read(drawContext(app,game,log,draw))); } catch(e) { reject(e); }
    }
    inspector.listeners.add(onDraw);
    return {game,app,log,inspector,bodyReader:motionReader(app,game,inspector),
        draw:()=>draw,context:()=>drawContext(app,game,log,draw),
        async step(read,ms=1000/60) {
            if (pending) throw Error('Await the preceding draw');
            if (ms) await game.advance(ms);
            return new Promise((resolve,reject)=>{ pending={read,resolve,reject}; });
        },
        close(){inspector.listeners.delete(onDraw);log.close();}
    };
}
