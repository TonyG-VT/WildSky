import type { Part, PartRun } from '../part.ts';
import { readChildPose, type Point3 } from '../../core/child-pose.ts';
import { setNextPlace, getNextPlace } from '../../core/next-place.ts';
import type { StoryIsland } from '../../game/morning/story.ts';
import type { Shell } from '../../game/shell.ts';
import { controls, type Pick } from './controls.ts';
import { createDialogue, line, registerDialogue } from './lines.ts';
import { crew, groups, openLesson, type Trial, type Site } from './lesson.ts';
import { flightPoint, neutralTake, nextObject } from './guidance.ts';
import { stageReach, whistleSeconds } from './stage-reach.ts';
import { createStage } from './stage.ts';
import { createHunt } from './hunt.ts';
import { cameraViews } from './view.ts';
import { watchTravel } from './travel-view.ts';
import { roostSound } from './sound.ts';
import { shareHuntWithPlum } from './plum.ts';
import { BAKERY_SPOTS } from '../bakery-1/logic.ts';
import { aimFor, atHome, bakery, barrel, collected, distance, siteOf, sites, snag, spots, trellis, waiting, yard } from './trail.ts';

type Phase = 'intro'|'count'|'first'|'searchReply'|'hunt'|'roof'|'hopper'|'pair'|'last'|'victory'|'recount'|'drawing'|'drawReply'|'loan'|'leave';
type Story = {
    version: 1; phase: Phase; heard: string[]; variants: Record<string,number>;
    search: number | null; sketch: number | null; whistle: boolean; workers: string[];
    bank: string; roofCleared: boolean; bell: boolean;
};
const numbers = Array.from({length: 10}, (_,i) => i+1);
const start: Point3 = [-1.98, .06, 1.53];
const names = { roof: "Plum’s bakery", pier: 'the pier', grass: 'the long grass', home: 'Rafi’s roost' };
const actors = { plum: [BAKERY_SPOTS.plum.pos[0], 2.15, BAKERY_SPOTS.plum.pos[2]], orin: [-62, 2, -7], bea: [-64, 2, 5.45] } as const;
const reply = (n: number) => '4.' + n;

async function visit(shell: Shell, island: StoryIsland, run: PartRun, loading: AbortSignal) {
    const from = shell.save.safeSpot();
    const previous = shell.save.section('roostStory') as Story | undefined;
    const bank = shell.save.section('wayIn') as { reply?: string; metRafi?: boolean } | undefined;
    const story: Story = previous?.version === 1 ? structuredClone(previous) : {
        version: 1, phase: 'intro', heard: [], variants: {}, search: null, sketch: null, whistle: false,
        workers: [], bank: bank?.reply ?? '', roofCleared: false, bell: false
    };
    const lesson = await openLesson(shell.save);
    if (loading.aborted) return;
    // The package returns deep snapshots. Share one within a synchronous render,
    // never across an awaited save.
    let frame: ReturnType<typeof lesson.read> | undefined;
    const read = () => frame ?? lesson.read();
    const resume = run.resumed && previous && from?.place === 'part.island';
    const entry: Point3 = resume ? [from.x, from.y, from.z] : [...start];
    const shareHunt = shareHuntWithPlum();
    const first = read();
    shareHunt(first, entry, first.bellRung);
    await island.walk({ position: entry, facing: resume ? from.yaw : 180 });
    if (loading.aborted) return;
    const stage = await createStage(shell,loading);
    if (loading.aborted) { stage.destroy(); return; }
    const effects = roostSound(shell);
    const reach = stageReach(shell,stage);
    function releaseStage() { reach.destroy(); effects.close(); stage.destroy(); }
    const hunt = await createHunt(shell, stage, read(), effects).catch(error => {
        releaseStage();
        throw error;
    });
    if (loading.aborted) { hunt.close(); releaseStage(); return; }
    const view = cameraViews(shell);
    const lifetime = new AbortController();
    const signal = lifetime.signal;
    const travelling = watchTravel(shell, signal);
    const here = () => readChildPose()?.position ?? entry;
    const home = () => atHome(here());
    const log: { id:string; key:string; words:string; speaker:string; n?:number; variant:number; at:number }[] = [];
    const began = shell.clock.now;
    let submitted = false, focus = '', focusAt: Point3 | undefined, easierUntil = 0;
    let current = '', busy = false, shot = '', requested = '', preview = '', bell = 0;
    let idle = 0, offered = false, declined = false, help = 0, guide = '', reminder = false;
    let route: Site | 'home' | null = null;
    let replyAt: Point3 = [...here()];
    let recount: number[] = [], chalk: number[] = [];
    let comparison = 0, walkingAway = false;
    let directing = false;
    let listeningForPads = false;
    const pickedPads = new Set<number>();
    let yardMs = 0;
    const tassel = shell.stage.app.root.findByName('tassel');
    let plumUntil = 0;
    const dialogue = createDialogue(shell, who => {
        const [x,y,z] = here();
        const t = tassel?.getPosition();
        const point: Point3 = who === 'boy' ? reach.point()
            : who === 'tassel' ? (t ? [t.x,t.y+.4,t.z] : [x+.6,y+1.8,z])
            : who === 'rafi' ? stage.point('rafi') : [...actors[who]];
        if (who === 'rafi') point[1] += .27;
        const p = stage.project(point);
        return p.visible && p.y < innerHeight*.83 ? p : null;
    }, (id, cue) => {
        plumUntil = shell.clock.now + cue.seconds * 1000;
        log.push({ id, key:cue.line, speaker:cue.speaker, words:cue.text, variant:0, at:shell.clock.now });
    });
    const ui = controls(stage, choose);
    const guard = () => { if (signal.aborted) throw signal.reason; };
    const reachFor = async (key: string) => { const seconds = reach.tap(key); if (seconds) await pause(seconds * 1000); };
    const pause = async (ms: number) => { guard(); await shell.clock.wait(ms, {signal,label:'roost'}); };
    function request(task?: () => Promise<void>) {
        if (busy || signal.aborted) return;
        busy = true;
        idle = 0;
        void runTurn(task);
    }
    async function runTurn(task?: () => Promise<void>) {
        try {
            if (task) await task();
            // A child may tap ahead while the previous number or Rafi's
            // reminder is playing. Finish each delivery in touch order.
            for (const n of pickedPads) {
                guard();
                if (!home() || (story.phase !== 'count' && story.phase !== 'recount')) break;
                await touch(n);
                pickedPads.delete(n);
            }
        } catch (e) {
            if (!signal.aborted) shell.onError('roost: ' + String(e));
        } finally {
            listeningForPads = false;
            pickedPads.clear();
            busy = false;
            idle = 0;
            if (!signal.aborted) render(0);
        }
    }
    // Persist the narrative separately. An unfinished choice can be reopened without
    // changing the saved attempts, reserved seats or other parts' story flags.
    async function save(phase: Phase = story.phase) {
        guard();
        story.phase = phase;
        const value = structuredClone(story);
        await new Promise<void>((resolve, reject) => {
            const write = async () => {
                try {
                    guard();
                    await shell.save.setSection('roostStory', value, { commitOnly: true, onRetry: write });
                    resolve();
                } catch (error) {
                    if (signal.aborted || shell.save.health().state !== 'write-failed') reject(error);
                }
            };
            void write();
        });
    }
    async function say(id: string, n?: number, vary = false) {
        guard();
        if (plumUntil > shell.clock.now) await pause(plumUntil - shell.clock.now);
        const turn = vary ? story.variants[id] ?? 0 : 0;
        const variant = id === '4.40' ? neutralTake(turn) : turn;
        if (vary) story.variants[id] = turn+1;
        const text = line(id,n,variant);
        // Let the island draw the rear view before giving walking directions.
        directing = id === '4.01' || id === '4.T11' || id === '4.61';
        if (directing) await pause(50);
        current = id;
        log.push({id, key:text.caption.id, speaker:text.speaker, words:text.words, n, variant, at:shell.clock.now});
        await dialogue.say(id,n,variant);
        current = '';
        directing = false;
        await pause(230);
    }
    // Keep queued arrivals and feedback at Rafi's if the child steps away.
    // The free camera, map, movement and climb controls continue to run.
    async function waitForReturn() {
        while (!home()) await pause(160);
    }
    // Count only time spent watching the shelf. The world clock and the
    // child's movement continue even if a landing stops halfway through.
    async function watch(ms: number) {
        const end = yardMs + ms;
        await waitForReturn();
        while (end - yardMs > .01) {
            await pause(end - yardMs);
            await waitForReturn();
        }
    }
    async function once(id: string, n?: number) {
        if (story.heard.includes(id)) return;
        if (story.phase !== 'leave') await waitForReturn();
        await say(id,n);
        story.heard.push(id);
        await save();
    }
    function resetHints() {
        offered = declined = false;
        guide = focus = '';
        easierUntil = 0;
        help = 0;
        stage.mark([]);
    }
    function restore() {
        const s = read();
        for (const n of numbers) {
            if (n <= s.seats) stage.friend(n,'seat');
            else if (s.yard.includes(siteOf(n))) {
                const line = n <= 5 ? s.board >= 3 : n === 6 ? s.seats === 5 : s.seats >= 6;
                stage.friend(n,!line ? 'yard' : n >= 9 && s.seats < 8 ? 'fence' : 'line');
            }
        }
        stage.show(s.board, s.seats >= 6 && s.seats < 10);
        stage.mark(s.touches);
        stage.whistle(!story.whistle);
        stage.drawing(story.phase === 'drawReply');
        if (story.phase === 'drawReply') stage.gesture('draw');
    }
    function markRoute() {
        const s = read();
        const free = story.phase === 'hunt' || story.phase === 'searchReply' || !home();
        const options = sites.filter(site => !collected(s,site));
        let target = route ?? (waiting(s).length ? 'home' : options[0] ?? 'home');
        if (target !== 'home' && collected(s,target)) target = 'home';
        if (!free || (story.phase !== 'hunt' && story.phase !== 'searchReply')) target = 'home';
        let pos = target === 'home' ? yard : aimFor(target,s,here());
        const climbingUp = pos === trellis;
        const climbingDown = target === 'home' && collected(s, 'roof') && here()[1] > 3.3 && distance(here(),trellis) < 4;
        if (climbingDown) pos = [...BAKERY_SPOTS.roof.pos];
        if (target === 'home' && here()[0] > 7 && here()[2] > 7) pos = [6.1,0,13];
        if (story.phase === 'leave') pos = bakery;
        const radius = climbingUp || climbingDown ? .24 : 1.35;
        const old = getNextPlace();
        if (!free && story.phase !== 'leave') {
            if (old) setNextPlace(null);
        } else if (!old || old.radius !== radius || distance(pos,old.pos) > .05) {
            setNextPlace({id: 'roost.' + target, label: names[target], pos, radius});
        }
        return target;
    }
    function available() {
        const p = here();
        return numbers.slice(3).filter(n => !read().finds.includes(crew[n-1]) && (
            n < 6 ? p[1] > 3.35 && distance(p, spots[n]) < 2.4
                : n === 6 ? distance(p, barrel) < 1.82 && p[1] > .72
                    : distance(p,spots[n]) < 3.75));
    }
    async function find(n: number) {
        if (n <= 6) await reachFor(n === 6 ? 'barrel' : 'roof.'+n);
        await lesson.find(crew[n-1]);
        hunt.freed(n);
        if (n === 6) {
            effects.play('barrel-bang');
            await pause(1200);
        } else if (n <= 5) {
            effects.play('gearling-roof-down');
            story.roofCleared = collected(read(), 'roof');
        } else effects.play('long-grass-push');
        if (collected(read(), siteOf(n))) route = 'home';
        await save();
    }
    async function gather() {
        for (const site of waiting(read())) {
            if (site === 'pier' && hunt.crossing()) continue;
            await lesson.home(site);
            requested = 'wide';
            for (const gear of groups[site]) {
                const n = crew.indexOf(gear)+1;
                if (n > read().seats) stage.move(n,'yard',1.35);
            }
            await watch(1450);
        }
        for (const site of read().yard) {
            const id = reply(19+sites.indexOf(site));
            if (story.heard.includes(id)) continue;
            stage.gesture('board');
            await once(id);
            if (sites.slice(0,sites.indexOf(site)).some(other => !read().yard.includes(other))) await say('wait');
        }
        route = null;
        requested = '';
    }
    async function intro() {
        // Keep the walking view from entry through the wave and its save.
        // The first look at the pads follows the snore.
        stage.gesture('wave');
        if (!bank?.metRafi && !story.bank) await once('4.01');
        effects.play('gearling-idle',.42,.66);
        requested = 'count';
        await pause(1500);
        await once('4.02');
        stage.gesture('point');
        await once('4.03');
        await gather();
        requested = 'wide';
        await once('4.04');
        requested = 'count';
        // Let the shelf finish moving before Rafi invites the first tap.
        await pause(50);
        while (!view.settled()) await pause(50);
        listeningForPads = true;
        await once('4.05');
        stage.gesture('idle');
        await save('count');
        requested = '';
    }
    async function ringFinal() {
        if (await lesson.chime()) {
            stage.bell(0);
            effects.play('bell-ten',.7);
            await watch(1220);
            effects.play('horn-toot',.31);
        }
        story.bell = true;
    }
    async function victory() {
        await save('victory');
        requested = 'greetings';
        await ringFinal();
        await once('4.46');
        stage.show(10,false);
        effects.play('cover-throw');
        await once('4.47');
        await once('3.09');
        await once('3.12');
        requested = '';
        recount = [];
        await save('recount');
    }
    async function landing(n: number, exact: boolean) {
        guard();
        if (read().seats >= n) return;
        await waitForReturn();
        if (exact) await lesson.seat(n);
        const duration = n === 4 ? 3800 : n === 5 ? 2550 : 1550;
        stage.move(n,'seat',duration / 1000);
        effects.play(n === 6 ? 'spring-02' : 'gearling-fold',.32);
        await watch(duration);
        if (n === 10 && exact) await ringFinal();
        else effects.landing(n);
        if (n === 4) stage.show(4,false);
        if (n === 4 || n === 5) await say('4.23',n);
        await watch(270);
    }
    async function nextGroup() {
        const s = read();
        if (story.phase === 'hunt') resetHints();
        if (s.seats <= 4 && s.yard.includes('roof')) {
            await save('roof');
            requested = 'wide';
            if (s.seats === 3) {
                stage.move(4,'line'); stage.move(5,'line');
                stage.gesture('board');
                await once('4.22');
                stage.gesture('point');
                requested = 'pair';
                await landing(4,true);
            }
            requested = 'pair';
            stage.gesture('board');
            await landing(5,true);
            stage.show(5,false);
            effects.play('number-01');
            requested = 'board';
            await once('4.24',5);
            return nextGroup();
        }
        if (s.seats === 5 && s.yard.includes('pier')) {
            stage.move(6,'line');
            requested = 'wide';
            stage.gesture('board');
            await save('hopper');
            await say('4.25',undefined,true);
        } else if (s.seats === 6 && s.yard.includes('grass')) {
            await save('pair');
            requested = 'pair';
            stage.gesture('point');
            stage.jolt(true);
            effects.play('windmill-jerk');
            for (const n of [7,8,9,10]) stage.move(n, n < 9 ? 'line' : 'fence');
            await once('4.32');
            await once('4.33');
            await once('4.34');
        } else if (s.seats === 8 && s.yard.includes('grass')) {
            requested = 'pair';
            await save('last');
            stage.move(9,'line'); stage.move(10,'line');
            await once('4.44');
            await once('4.45');
        } else if (s.seats === 10) await victory();
        else await save('hunt');
        requested = '';
        stage.gesture('idle');
    }
    async function searchReply() {
        // Rafi is already writing on the east slate. Keep her and the three
        // marks in shot through the question, even when resuming after the pull.
        requested = 'wide';
        await once('4.12');
        replyAt = [...here()];
        await save('searchReply');
        requested = '';
    }
    async function submit(kind: 'hopper' | 'pull', choice: number) {
        // Leave the selected bell and chalk visible through any save retry.
        submitted = true;
        let attempt: Trial;
        try { attempt = await lesson[kind](choice,evidence()); }
        finally { submitted = false; }
        if (kind === 'hopper') await reachFor('hopper');
        await trial(attempt);
    }
    async function trial(result: Trial) {
        await waitForReturn();
        focus = guide = '';
        const {base, correct, land, cue, choice, hollow} = result;
        if (base !== 5) {
            await reachFor('rope');
            await waitForReturn();
            stage.bell(choice);
            effects.play('rope-slide');
            await watch(550);
        }
        bell = 0;
        preview = '';
        requested = base === 0 ? 'count' : 'pair';
        await watch(1260);
        if (base === 0) {
            if (correct) {
                requested = 'wide';
                stage.gesture('board');
                stage.show(3,false);
                effects.play('mark-01');
                await say('4.10',3);
            } else {
                comparison = choice;
                await watch(1550);
                if (cue) await say(cue,undefined,true);
                comparison = 0;
            }
        } else if (base === 5) {
            if (choice <= 10) await say('4.26', choice);
            if (correct) {
                await landing(6,true);
                stage.jolt(false);
                effects.play('wind-gust');
                await once('4.30');
                await waitForReturn();
                effects.play('cover-throw');
                stage.show(5,true);
                await once('+707');
            } else {
                stage.move(6,'line',2.25,choice <= 5 ? 'bump' : choice > 10 ? 'no-pad' : 'skip');
                await watch(1040);
                effects.play('rock-02');
                if (cue) await say(cue,undefined,true);
            }
            chalk = [];
        } else {
            for (const n of land) await landing(n,correct);
            for (let i=0; i<hollow; ++i) {
                effects.play('rock-01',.43,.74);
                await watch(690);
            }
            if (!land.length) comparison = choice;
            if (correct) { stage.show(base+2,true); effects.play('number-02'); }
            if (cue) await say(cue,undefined,true);
            await waitForReturn();
            comparison = 0;
            if (!correct) {
                for (const n of land) stage.move(n,'line',1.5);
                if (land.length) await watch(1550);
            }
        }
        await waitForReturn();
        await lesson.settle();
        resetHints();
        requested = '';
        if (correct) {
            if (base === 0) return searchReply();
            return nextGroup();
        }
        if (base === 0) {
            reminder = false;
            story.heard = story.heard.filter(id => id !== '4.07');
            await save('count');
        } else if (base === 5) {
            await save('hopper');
            await say('4.25',undefined,true);
        } else {
            if (base === 8 && read().misses > 1 && !read().bellRung) await say('pending',undefined,true);
            await save(base === 6 ? 'pair' : 'last');
            await say('4.42',undefined,true);
        }
        const s = read();
        if (s.specific) await say(s.specific,undefined,true);
        if (s.misses >= 2 || s.easier) offer();
    }
    async function drawing() {
        await save('drawing');
        const callback = ['2.14','2.15','2.16'].indexOf(story.bank);
        if (callback >= 0) await once(reply(48+callback));
        stage.gesture('draw');
        effects.play('mark-02');
        await once('4.51');
        stage.drawing(true);
        requested = 'drawing';
        await once('4.52');
        replyAt = [...here()];
        await save('drawReply');
        requested = '';
    }
    async function loan() {
        await save('loan');
        stage.drawing(false);
        // The tractor on the third lower pad starts the belt at the bridge.
        // Show Rafi pointing across the row before moving in to the hook.
        requested = 'pair';
        stage.gesture('lend');
        await watch(950);
        await once('4.60');
        requested = '';
    }
    async function answer(n: number) {
        const search = story.phase === 'searchReply';
        if (search) story.search = n;
        else story.sketch = n;
        preview = '';
        await save();
        if (n) await once(reply(n+3));
        if (n === 55) await once('4.59');
        if (search && !home()) await save('hunt');
        else if (search) await nextGroup();
        else await loan();
    }
    async function leave() {
        story.whistle = true;
        story.workers = ['crawler','tractor','lift','grabber'];
        stage.whistle(false);
        await save('leave');
        requested = 'wide';
        const [x,,z] = here();
        stage.move(4, [x+.72,.1,z], 1.45);
        await pause(1540);
        stage.gesture('wave');
        for (const [i,n] of [8,1,9].entries()) {
            stage.move(n, [-7.6-i*.84,.06,3.4 + i*.46], 5+i*.5);
        }
        await once('4.61');
        stage.gesture('point');
        await once('4.62');
        await once('4.63');
        await once('4.64');
        guard();
        while (await run.finished() === false) await pause(2000);
    }
    function offer() {
        if (!offered && !declined) { offered = true; effects.play('help-offer',1); }
    }
    function hintTarget() { return nextObject(story.phase,read(),chalk,recount); }
    function guideNext() { guide = focus = hintTarget(); }
    function point(dt: number) {
        const p = tassel && home() && focus ? flightPoint(stage,focus,read(),here()) : undefined;
        if (!p || !tassel) { focusAt = undefined; return; }
        // Companion flight updates first each tick. Borrow the displayed position
        // during the hint only. Its own rig still supplies wing and tail motion.
        const start = tassel.getPosition();
        focusAt ??= [start.x,start.y,start.z];
        const k = 1 - Math.exp(-6*dt);
        const to = [p[0]+.22, p[1]+.44+.045*Math.sin(shell.clock.now/240), p[2]+.25];
        for (let i=0; i<3; i++) focusAt[i] += (to[i]-focusAt[i])*k;
        tassel.setPosition(...focusAt);
    }
    async function ask() {
        offered = false;
        declined = true;
        const s = read();
        const which = story.phase;
        const thinking = s.specific ?? (s.excess ? '4.T06' :
            which === 'hopper' ? (s.misses ? '4.T03' : '4.T04') :
            s.seats >= 6 && s.seats < 10 ? '4.T05' : which === 'count' ? '4.T07' : '4.T02');
        const away = !home() || which === 'hunt';
        const steps = which === 'recount' ? recount.length < 5 ? 'top' : 'bottom'
            : which === 'hopper' && !chalk.length ? '4.T09' : '4.T10';
        const step = away ? '4.T11' :
            ['4.T01',thinking,'4.T08',steps,'4.T12'][Math.min(help,4)];
        if (!away && (s.easier || which === 'first')) easierUntil = shell.clock.now + 5600;
        if (!away) {
            await lesson.hint(step);
            help++;
        }
        if (step === '4.T08') { stage.mark(s.touches,true); effects.play('mark-03'); }
        if (step === '4.T11') guide = 'route.' + markRoute();
        else if (step === '4.T01' || step === '4.T02') focus = 'empty';
        else if (step === '4.T05') focus = 'pad.0';
        else if (step === '4.T03' || step === '4.T04') focus = 'board';
        else if (help >= 4) guideNext();
        else focus = hintTarget();
        if (which === 'first' && help >= 4) focus = 'pad.1';
        if (step !== '4.T08') await say(step,undefined,true);
    }
    function evidence() {
        return { child:[...here()], contacts:[...chalk], held:bell, order: [...read().touches],
            friends:numbers.map(n => [...stage.point(n)]), board:[...stage.point('board')], rope:[...stage.point('rope')] };
    }
    async function touch(n: number) {
        switch (story.phase) {
            case 'count': {
                await reachFor('pad.'+n);
                const count = await lesson.touch(n);
                if (!count) return;
                effects.play('gearling-tap');
                stage.mark(read().touches);
                if (help >= 5) guideNext();
                reminder = false;
                await say('4.06',count);
                if (count === 3) {
                    await once('4.07');
                    await save('first');
                }
                break;
            }
            case 'hopper': {
                if (n === 6) {
                    const value = chalk.length ? 5+chalk.length : 1;
                    await submit('hopper',value);
                } else if (chalk.length && chalk.length <= 6) {
                    chalk.push(n);
                    stage.mark(chalk.slice(1));
                    effects.play('mark-01');
                }
                break;
            }
            case 'pair':
            case 'last':
                await lesson.touch(n);
                stage.mark(read().touches);
                if (help >= 5) guideNext();
                effects.play('mark-04');
                break;
            case 'recount':
                if (recount.includes(n)) return;
                await reachFor('pad.'+n);
                recount.push(n);
                stage.mark(recount);
                if (help >= 5) guideNext();
                effects.play('gearling-tap');
                await say('4.06',recount.length);
                if (recount.length === 10) { resetHints(); await drawing(); }
                break;
        }
    }
    async function use(id: string) {
        const [command, value] = id.split('.');
        const n = Number(value);
        switch (command) {
            case 'ask':
                if (shell.settings.current().readAloud && preview !== 'ask') {
                    preview = 'ask'; void shell.sound.sayWord('ui.ask-tassel.01','Ask Tassel'); return;
                }
                preview = ''; return ask();
            case 'decline': offered = false; declined = true; return;
            case 'route': route = value as Site|'home'; guide = ''; return;
            case 'find': return find(n);
            case 'reply':
                if (preview === id) return answer(n);
                preview = id; return say(reply(n));
            case 'board':
                await reachFor('board');
                chalk = [0];
                stage.mark([]);
                if (help >= 4) guideNext();
                effects.play('mark-02');
                return say('4.26',5);
            case 'pad': return touch(n);
            case 'bell': {
                const confirm = preview === id;
                preview = id; bell = confirm ? n : 0;
                if (confirm) await reachFor(id);
                const opening = story.phase === 'first';
                await say(opening ? confirm ? '4.09' : '4.08' : confirm ? '4.36' : '4.35',n);
                // Let him step back before the next choice. At the work spot
                // his shoulder crosses the column beside the chosen plate.
                while (confirm && reach.active()) await pause(50);
                return;
            }
            case 'pull':
                if (bell) await submit('pull',bell);
                return;
            case 'whistle': {
                const approach = reach.tap('whistle');
                if (!approach) return;
                // Hold the cleared ring in the hand before stowing the pipe.
                await pause(1000 * (approach + whistleSeconds + .16));
                if (reach.lifted()) return leave();
                return;
            }
        }
    }
    function choose(id: string) {
        if (shell.clock.paused || !choices().some(p => p.id === id)) return;
        if (id.startsWith('pad.') && (listeningForPads || story.phase === 'count' || story.phase === 'recount')) {
            if (busy && !listeningForPads) return;
            const n = Number(id.slice(4));
            if (busy && (story.phase === 'recount' ? recount : read().touches).includes(n)) return;
            pickedPads.add(n);
            listeningForPads = true;
            if (!busy) request();
            return;
        }
        request(() => use(id));
    }
    function desiredView() {
        const pos = here();
        if (!home()) {
            // The barrel starts rolling 480 ms before the hopper moves.
            // Hold the pier view until the tracking shot starts in that same pose.
            if (hunt.crossing() && pos[0] > 24) return hunt.routeTime() > 0 ? 'spring' : 'pier';
            if (pos[1] > 3.3 && distance(pos,trellis)<3.2 && readChildPose()?.grounded &&
                (!collected(read(),'roof') || reach.active())) return 'roof';
            if (distance(pos,barrel) < 1.85 && !read().finds.includes('hopper')) return 'pier';
            if (distance(pos,[0,0,-19]) < 3.6 && !collected(read(),'grass')) return 'grass';
            return '';
        }
        if (requested) return requested;
        if (shell.clock.now < easierUntil) return story.phase === 'first' ? 'count' : 'pair';
        switch (story.phase) {
            case 'intro': return '';
            case 'first': return 'rack';
            case 'count': return 'count';
            case 'recount': return 'whole';
            case 'victory':
            case 'drawing': return 'greetings';
            case 'drawReply': return 'drawing';
            case 'loan': return 'loan';
            case 'hunt': return '';
            default: return 'wide';
        }
    }
    function choices() {
        const options: Pick[] = [];
        const phase = story.phase === 'intro' && listeningForPads ? 'count' : story.phase;
        const s = read();
        const add = (item:Pick) => options.push({...item,guided: item.guided || guide === item.id});
        const pad = (n: number, plain = false) => add({id:'pad.'+n, point:stage.point(n), chosen:pickedPads.has(n), style:plain ? 'plain' : '',
            size: phase === 'count' || phase === 'recount' ? Math.min(94,innerWidth/11) : Math.max(34, Math.min(65,innerWidth/25))});
        if (!home()) {
            for (const n of available()) add({id:'find.'+n, point:n <= 5 ? snag(n) : n === 6 ? [25.89,1.75,13.04] : stage.point(n)});
        } else if (phase === 'count') [1,2,3].forEach(n => pad(n));
        else if (phase === 'hopper') {
            add({id:'board',point:stage.point('board'),chosen:!!chalk.length, size:Math.max(56,innerHeight*.095)});
            if (chalk.length) numbers.slice(0,5).forEach(n => pad(n,true));
            pad(6);
        } else if (phase === 'first' || phase === 'pair' || phase === 'last') {
            if (phase !== 'first') {
                pad(0,true);
                numbers.slice(5,s.seats+2).forEach(n => pad(n,true));
            }
            const enlarged = phase === 'first';
            const size = enlarged ? Math.min(innerWidth*.086,innerHeight*.17) : Math.min(62,innerWidth*.032);
            for (const n of numbers) add({id:'bell.'+n,point:stage.point(`bell.${n}`),
                label:String(n),style:'plain',chosen:preview === 'bell.'+n,size});
            if (bell) add({id:'pull',point:stage.point('rope'),icon:'pull',style:'handle',size:Math.max(44,size*.78)});
        } else if (phase === 'recount') {
            numbers.forEach(n => pad(n,recount.includes(n)));
        } else if (phase === 'searchReply' || phase === 'drawReply') {
            for (const n of phase === 'searchReply' ? [13,14,15] : [53,54,55]) {
                add({id:'reply.'+n, text:line(reply(n)).words,chosen:preview === 'reply.'+n});
            }
        } else if (phase === 'loan') add({id:'whistle',point:stage.point('whistle'),size:innerHeight*.25});
        if ((phase === 'hunt' || !home()) && !busy) {
            const target = markRoute();
            for (const site of [...sites,'home'] as const) {
                if (site !== 'home' && collected(s,site)) continue;
                add({id:'route.'+site, icon:site, label:names[site], chosen:site === target});
            }
        }
        if (['count','first','hunt','hopper','pair','last','recount'].includes(phase)) {
            add({id:'ask',icon:'help',text:'Ask Tassel',style:'ask',guided:offered,chosen:preview==='ask'});
            if (offered) add({id:'decline',icon:'no',style:'decline'});
        }
        return options;
    }
    function render(dt:number) {
        const s = frame = lesson.read();
        const phase = story.phase;
        shareHunt(s, here(), s.bellRung);
        hunt.tick(dt,here(),s,phase === 'leave', markRoute() === 'roof');
        const onStage = home() || phase === 'leave';
        if (onStage) yardMs += dt * 1000;
        stage.tick(!onStage && (s.pending || requested) ? 0 : dt);
        const moving = travelling();
        if (moving) reach.cancel();
        else reach.tick(dt);
        point(dt);
        const wanted = desiredView();
        shot = moving || directing ? '' : wanted;
        view.tick(shot,dt,hunt.routeTime());
        if (!home()) pickedPads.clear();
        const accepting = listeningForPads && home() && (phase === 'intro' || phase === 'count' || phase === 'recount');
        const keep = accepting || !busy || submitted || ['4.08','4.35','4.06','4.26','4.13','4.14','4.15','4.53','4.54','4.55'].includes(current);
        const options = keep ? choices().filter(p => (!accepting || p.id.startsWith('pad.')) && !(moving && wanted && p.point)) : [];
        if (comparison) options.push({id:'compare',point:[0,1.87,0],text:String(comparison),style:'handle'});
        ui.show(options, (busy && !accepting) || !view.settled(), shot);
        frame = undefined;
    }
    function tick(dt: number) {
        render(dt);
        if (busy || dt <= 0 || signal.aborted) return;
        const phase = story.phase;
        const s = read();
        idle += dt;
        if ((phase === 'searchReply' || phase === 'drawReply') && distance(here(),replyAt)>1.25) {
            return request(() => answer(0));
        }
        if (!home() && !walkingAway) { walkingAway = true; lesson.walkAway(); }
        if (home()) walkingAway = false;
        const ready = phase === 'hunt' && (s.seats <= 4 && s.yard.includes('roof') ||
            s.seats === 5 && s.yard.includes('pier') || s.seats >= 6 && s.yard.includes('grass'));
        if (home() && (ready || waiting(s).some(site => site !== 'pier' || !hunt.crossing()))) {
            return request(async () => {
                await gather();
                if (phase === 'hunt') await nextGroup();
            });
        }
        if (phase === 'count' && home() && s.touches.length > 0 && s.touches.length < 3 && idle >= 4 && !reminder) {
            reminder = true;
            listeningForPads = true;
            return request(() => say('+0'));
        }
        if ((idle >= 20 || s.easier) && ['count','first','hunt','hopper','pair','last','recount'].includes(phase)) offer();
    }
    async function resumeVisit() {
        const s = read();
        if (s.pending) { await waitForReturn(); return trial(s.pending); }
        if (story.phase === 'intro') return intro();
        if (story.phase === 'count' && s.touches.length === 3) {
            await once('4.07');
            return save('first');
        }
        if (story.phase === 'first' && s.board) return searchReply();
        if (story.phase === 'first' && s.touches.length < 3) return save('count');
        if (story.phase === 'searchReply') {
            if (story.search !== null) return answer(story.search);
            return;
        }
        if (story.phase === 'drawReply') {
            if (story.sketch !== null) return answer(story.sketch);
            return;
        }
        if (story.phase === 'recount' || story.phase === 'count' || story.phase === 'first') return;
        if (story.phase === 'drawing') return drawing();
        if (story.phase === 'loan') return loan();
        if (story.phase === 'leave') return leave();
        if (story.phase === 'victory') return victory();
        if (home()) await gather();
        if (story.phase === 'roof' && s.seats === 5) await once('4.24',5);
        await nextGroup();
    }
    restore();
    const off = shell.clock.on('tick', ({dt}) => tick(dt/1000));
    const offQuit = shell.events.on('quit',async () => { await lesson.quit(); });
    request(resumeVisit);
    render(0);
    return {
        inspect: () => ({ phase:story.phase,busy,line:current,state:read(),position:here(),shot,
            log,sounds:effects.events,trace:hunt.trace,story,recount,bell,began,
            standins:stage.standins,temporary:stage.temporary, pickupMs:reach.pickupMs() }),
        close() {
            if (signal.aborted) return;
            lifetime.abort();
            off(); offQuit(); dialogue.stop(); ui.close();
            hunt.close(); releaseStage(); setNextPlace(null);
        }
    };
}

let shell: Shell, island: StoryIsland;
let active: Awaited<ReturnType<typeof visit>> | undefined;
export const part: Part = {
    id: 'roost', ownsNextPlace: true,
    setUp(host, _sky, morning) {
        if (!morning) throw new Error('The roost needs Haven');
        shell = host;
        island = morning;
        registerDialogue(shell);
        shell.hook('roost', { read: () => active?.inspect() ?? null });
    },
    async start(run) {
        // The shell can return to the title while the crew is still loading.
        // Release the run queue immediately and discard any late model arrivals.
        const loading = new AbortController();
        const quit = new Promise<undefined>(resolve => {
            loading.signal.addEventListener('abort', () => resolve(undefined), {once:true});
        });
        const off = shell.events.on('quit', () => loading.abort());
        try { active = await Promise.race([visit(shell,island,run,loading.signal), quit]); }
        finally { off(); }
    },
    async stop() { active?.close(); active = undefined; }
};
