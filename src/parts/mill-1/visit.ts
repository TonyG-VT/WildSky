import type { Shell } from '../../game/shell.ts';
import type { Sky } from '../../world/sky/sky.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { PartRun } from '../part.ts';
import { setNextPlace } from '../../core/next-place.ts';
import { lineWaitMs } from '../../audio/cues.ts';
import { ORIN_FIRST_STRIKE_S, ORIN_STRIKE_S } from '../../game/morning/sounds.ts';
import words from '../../game/morning/lines.json';
import { openMill } from './checkpoint.ts';
import { controls } from './controls.ts';
import { fitApron, workshopFor } from './host.ts';
import { isTimed, type MillAction, type MillState, type Phase } from './lesson.ts';
import { millSpeech } from './lines.ts';
import { createMillStage, directCast, views } from '../../game/morning/windmill-parts.ts';
import { movement, station, type Stand } from './travel.ts';

const effects: Partial<Record<MillAction['type'],string>> = {
    stone:'brace-board-lay', align:'brace-slide-block', crawler:'gearling-tap', tie:'tassel-tie-thread',
    take:'brace-pickup', down:'rope-slide', rack:'brace-pickup', block:'brace-slide-block',
    lay:'brace-board-lay', pinch:'peg-pinch', basket:'basket-hoist', return:'basket-hoist',
    raise:'gearling-hold-brace', first:'bolt-tighten', second:'bolt-tighten', unfasten:'brace-return-peg',
    crank:'crank-turn', brake:'gauge-lamp-set', release:'brake-release', stub:'brace-tap'
};
const duration: Partial<Record<Phase,number>> = {
    workers: 9, rope: 2.55, slide: 2.8, climb: 3.4, lift: 2.45, hoist: 4.25,
    lower: 4.25, rotate: 3.4, scan: 1.05, clock: ORIN_STRIKE_S
};
export function delay(s: MillState) {
    return s.phase==='clock' && !s.strokes ? ORIN_FIRST_STRIKE_S : duration[s.phase] ?? 0;
}

export async function visit(shell: Shell, sky: Sky, island: StoryIsland, run: PartRun) {
    const session = await openMill(shell.save,shell.params.seed,run.resumed);
    let s = session.state;
    const start: Stand = s.phase==='guess' && s.lines[0]==='6.01'
        ? [-95.20,12.1,-48, -90] : station(s);
    const current = shell.places.current() === 'part.island' && workshopFor(shell);
    if (!current || run.resumed) {
        await island.walk({position:[start[0],start[1],start[2]], facing:start[3]});
    } else {
        const p = current.player.getPosition();
        if (Math.hypot(p.x-start[0],p.y-start[1],p.z-start[2]) < 5)
            start.splice(0,3,p.x,p.y,p.z);
        else await island.walk({position:[start[0],start[1],start[2]], facing:start[3]});
    }
    const mounted = workshopFor(shell);
    if (!mounted) throw new Error('Haven has no workshop');
    const host = mounted;
    host.activate(true);
    const releaseFloor = fitApron(host.world);
    const stage = await createMillStage(shell,host.root,sky);
    const camera = views(shell,host,stage.point);
    const cast = directCast(host,stage.point);
    const speech = millSpeech(shell,camera.speaker);
    let live = true, busy = false, talking = false, finishing = false;
    let clock = 0, time = 0, frame = 0, away = false, leaveBoard = false;
    let preview: MillState | null = null;
    let deliveryVoiced = false;
    let speakAfter = 0;
    let contact: number | undefined;
    const cueLog: {at:number;command:string}[] = [];
    const path = movement(host,start,()=>{ preview = null; });
    host.takeControl = path.takeControl;
    host.step = path.step;
    const ui = controls(shell,camera,submit,next=>{preview=next; draw(0);},back);
    const cue = (command: string, scale = 1) => {
        if (!shell.cues.cue(command)) return;
        speakAfter = Math.max(speakAfter, shell.clock.now + lineWaitMs(command));
        cueLog.push({at:shell.clock.now,command});
        void shell.cues.play(command,{scale});
    };
    const fail = (err: unknown) => { if (live) shell.onError(String(err)); };
    function aim() {
        const [x,y,z] = station(s);
        setNextPlace({id:s.braces===3?'brake':'mill-1', label:s.braces===3?words.stops.brake:words.visits['mill-morning'],
            pos:[x,y,z],radius:1.1});
    }
    function back() {
        if (!live || !path.roaming() || away) return;
        path.approach(station(s),()=>{
            if (leaveBoard && !busy && !s.lines.length && s.level===0 && !s.cargo && !isTimed(s.phase))
                submit({type:'replay'});
            leaveBoard=false;
        });
    }
    function sounds(before: MillState, a: MillAction) {
        const command = effects[a.type];
        if (command) cue(command);
        if (before.lit < s.lit) cue('gauge-lamp-light');
        if (before.strokes < s.strokes) cue('orin-clock-chime',.57);
        if (!before.running && s.running) cue('mill-start-smooth');
        if (s.phase==='workers' && (before.workers!==s.workers || before.phase!=='workers')) {
            cue('gearling-fold'); cue('basket-hoist',.7);
        }
        if (before.phase!==s.phase && s.phase==='recount') cue('brake-grab');
        if (before.phase!==s.phase && s.phase==='result') cue('gauge-success');
        if (before.braces<s.braces || before.bars<s.bars) cue('brace-fit');
        if (s.miss && !before.miss) cue(s.miss==='long'?'brace-long-jam':'brace-short-swing');
        if (!before.branch && s.branch) cue('tree-grow');
        if (!before.beads && s.beads) { cue('thread-light'); cue('beads-roll-on'); }
    }
    function finish() {
        if (!live || finishing) return;
        finishing = true;
        void Promise.resolve(run.finished()).then(result=>{
            if (live && result===false) {finishing=false; draw(0);}
        }).catch(err=>{finishing=false;fail(err);});
    }
    function submit(a: MillAction) {
        if (!live || busy || path.busy() || shell.clock.paused || talking || finishing) return;
        if (s.phase==='done') { finish(); return; }
        busy = true;
        const before = s;
        void session.act(a).then(next=>{
            if (!live) return;
            busy=false;
            if (before===next) { draw(0); return; }
            s=next;
            if (s.phase!==before.phase || s.lines[0]!==before.lines[0] || s.workers!==before.workers ||
                s.passed!==before.passed || s.strokes!==before.strokes) {
                time = 0;
                // Anchor the series to a single game time to avoid accumulating
                // a frame of write latency on every chime.
                if (s.phase==='clock' && !s.lines.length && !before.strokes && !s.strokes)
                    clock = shell.clock.now;
            }
            if (s.phase!==before.phase || a.type==='frame') path.follow(s,before,a);
            host.running = s.running;
            aim();
            sounds(before,a);
            draw(0);
            if (s.phase==='done') finish();
        }).catch(err=>{ busy=false;fail(err); });
    }
    function draw(dt: number) {
        if (!live) return;
        const distance = Math.hypot(path.here()[0]+95.1,path.here()[2]+47.6);
        away = path.roaming() && distance>6.4 && !s.running;
        speech.pause(away);
        const walking = path.busy();
        const free = path.roaming();
        const atBoard = Math.hypot(path.here()[0]+97.5,path.here()[2]+49.14);
        if (free && atBoard>2.2 && s.level===0 && !s.cargo && !isTimed(s.phase)) leaveBoard=true;
        if (free && leaveBoard && atBoard<.96 && !s.lines.length) back();
        if (!away && (!walking || s.phase==='climb' || s.phase==='slide')) time += dt;
        const fraction = delay(s) ? Math.min(1,time/delay(s)) : 0;
        const work=path.work();
        stage.update(preview??s,dt,fraction,host.player,work);
        camera.draw(s,walking,free,work,path.here()[3]);
        contact = cast(s,dt,walking||free,work,time);
        speech.update();
        const settle = (s.phase==='second' && time<.74) || (s.phase==='swing' && time<.4) || (s.phase==='inspect' && time<1.45)
            || (['basket','return','raise','insert'].includes(s.phase) && time<.68)
            || (s.phase==='result' && time<1);
        ui.render(s,busy||walking||settle||finishing,free,!away);
        frame++;
        if (away || walking || busy || talking || finishing || shell.clock.paused) return;
        if (s.lines[0]==='6.90' && deliveryVoiced) {
            // Last bead leaves at 1.7 seconds and travels for 3.6 seconds.
            if (time>=5.55) submit({type:'next'});
        } else if (s.lines.length) {
            // Let the wheel start and the seventh strike ring out. The stroke
            // schedule and its durable checkpoint never wait for speech.
            if (shell.clock.now < speakAfter) return;
            talking = true;
            void speech.say(s.lines[0]).then(()=>{
                talking=false;
                if (s.lines[0]==='6.90') deliveryVoiced=true;
                else if (live) submit({type:'next'});
            }).catch(fail);
        } else if (isTimed(s.phase) && (s.phase==='clock'
            ? shell.clock.now-clock >= 1000*(ORIN_FIRST_STRIKE_S+ORIN_STRIKE_S*s.strokes)
            : fraction===1)) submit({type:'next'});
    }
    if (s.phase==='clock') clock=shell.clock.now-1000*ORIN_STRIKE_S*s.strokes;
    if (s.phase==='climb' || s.phase==='slide') path.follow(s);
    if (s.phase==='guess') path.approach(station(s));
    host.running=s.running;
    aim();
    const off = shell.clock.on('tick',({dt})=>draw(dt/1000));
    draw(0);
    return {
        start() { if (s.phase==='done') finish(); },
        read:()=>({state:s,busy:busy||talking||path.busy(), talking, time, frame, contact, work:path.work(), here:path.here(), eye:camera.eye(),
            ...ui.read(), cues:cueLog, now:shell.clock.now}),
        stop() {
            if (!live) return;
            live=false;
            off();
            speech.stop();
            ui.close();
            camera.close();
            session.close();
            stage.destroy();
            host.clearPose?.();
            host.clearPose=undefined;
            host.takeControl=undefined;
            host.step=undefined;
            host.activate(false);
            releaseFloor();
            setNextPlace(null);
        }
    };
}
