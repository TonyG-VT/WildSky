// Stand and reach locations are from the 03 / 04 layouts, in Haven metres.
// Each journey is started by a child action. Free travel uses the island walker.
import type { Point3 } from '../../core/child-pose.ts';
import type { WalkFrame } from '../../game/morning/island-walk.mjs';
import type { MillHost } from './host.ts';
import type { MillAction, MillState } from './lesson.ts';
import { ease, mix, ROPE_FOOT, ROPE_TOP, slot } from './stage-geometry.ts';

export type Stand = [number, number, number, number];
const rack: Stand = [-97.52,12.1,-49.105,180];
const cleat: Stand = [-96.02,12.1,-48,90];
const send: Stand = [-96.23,12.1,-48.49,180];
const drive: Stand = [-96.87,12.1,-48.815,90];
const foot: Stand = [-92.09,12.019,-44.77,180];
const midway: Stand = [-91.85,15.025,-45.88,180];
const top: Stand = [-92.6,18,-47.13,180];
const dial: Stand = [-91.395,18,-46.34,0];
const handle: Stand = [-93.38,18,-46.35,0];
const load: Stand = [-95.583,12.10,-49.2135,90];
const carrierHandle: Stand = [-94.187,18,-48.7835,-90];
const unload: Stand = [-94.187,18,-49.0265,-90];
export type WorkPose = { action: 'load'|'pullCarrier'|'unload'|'parkCarrier'|'swing'; progress: number };
type WorkStop = { at: Stand; work: Exclude<WorkPose['action'], 'swing'>; sidestep?: boolean };

// The free end swings around the first stud. Step out alongside that arc.
export function alongside(s: MillState, fraction: number): Stand {
    const length=(s.rack[s.choice] ?? s.target)/100;
    const [x,,z]=slot(s);
    const advance=ease(fraction);
    const yaw=ease(fraction*2);
    const tip=x+length*Math.cos((1-advance)*Math.min(55*Math.PI/180,Math.asin(Math.min(1,.945/length))));
    return [tip+mix(length===1?.175:.23,.315,yaw),18,z+mix(length===1?.32:.31,.31,yaw),mix(-70,-100,yaw)];
}

export function station(s: MillState): Stand {
    const [x,,z] = slot(s);
    switch (s.phase) {
        case 'crawler': case 'rope': case 'tie': return cleat;
        case 'take': return [-96.82,12.1,-49.31,180];
        case 'workers': case 'basket': case 'hoist': return drive;
        case 'ladder': case 'climb': return s.level === 1 ? midway : foot;
        case 'rack': case 'block': case 'groove': case 'lay': case 'send': return [-97.53,12.1,-49.361,180];
        case 'guess': case 'stone': case 'align': return rack;
        case 'down': case 'slide': return [...ROPE_TOP,180];
        case 'raise': case 'lift': return [-93.465,18,-48.6935,90];
        case 'crank': case 'rotate': return [-92.93,18,-48.86,180];
        case 'frame': return [-92.84,18,-48.04,180];
        case 'first': return [-91.91,18,-48.287,104];
        case 'swing': return alongside(s,0);
        case 'second': return alongside(s,1);
        case 'return': case 'lower': return [-93.48,18,-49.12,-90];
        case 'hatch': return top;
        case 'brake': return dial;
        case 'scan': case 'result': case 'recount': case 'sumOffer': case 'release':
        case 'clock': case 'payoff': case 'done': return handle;
        default: return [x+.35,18,z+.36,180];
    }
}

type Leg = { start: Stand; end: Stand; duration: number; climb: boolean; sidestep?: boolean; work?:WorkPose['action']; swing?:MillState };
export function route(from: Stand, to: Stand): Stand[] {
    const [x,y,z] = from;
    const [tx,ty,tz] = to;
    const near = Math.hypot(x-tx,y-ty,z-tz) < .04;
    if (near) return [];
    if (y < 14 && ty < 14) {
        if (x < -94.3 && tx > -94.3) {
            return [[-96.02,12.1,-48.13,90],[-96.02,12.1,-46.1,0],[-95.2,12.1,-45.05,45],
                [-94.68,12,-44.78,90], to];
        }
        if (x > -94.3 && tx < -94.3) return [[-95.2,12.1,-45.05,-90],[-96.02,12.1,-46.1,180],cleat,to];
        if (z < -50 && tx < -96.2) return [[-96,12.1,-49.42,-90],to];
    }
    if (y >= 17.8 && ty >= 17.8) {
        // Cross on the north side of the hatch. Never cut the diagonal between
        // lever and control, even when returning to the dial for another load.
        if (tz > -47 || z > -47) return [[x,18,-47.13,180],[tx,18,-47.13,tx<x?-90:90],to];
        if (tz < -50) return [[-93.49,18,-47.55,-90],[-93.49,18,-49.74,180],to];
        if (tx > -91.5 && x < -91.7) return [[x,18,-47.48,0],[tx,18,-47.48,90],to];
    }
    return [to];
}

export function movement(host: MillHost, initial: Stand, leave: () => void) {
    let here: Stand = [...initial];
    let legs: Leg[] = [];
    let elapsed = 0;
    let roaming = false;
    let work: WorkPose | undefined;
    let completed: (() => void) | undefined;
    function travel(points: (Stand | WorkStop)[], then?: () => void) {
        roaming = false;
        let start = here;
        elapsed = 0;
        legs = [];
        work = undefined;
        for (const point of points) {
            const end = Array.isArray(point) ? point : point.at;
            const distance = Math.hypot(end[0]-start[0],end[1]-start[1],end[2]-start[2]);
            const climb = Math.abs(end[1]-start[1]) > .6;
            if (distance > .015) {
                const speed = climb ? (end[1] < start[1] && distance > 4 ? 2.35 : .91) : 1.47;
                const sidestep = !Array.isArray(point) && !!point.sidestep;
                legs.push({ start, end, duration: Math.max(.22, distance/speed), climb, sidestep });
            }
            if (!Array.isArray(point)) {
                const action = point.work;
                const duration = action === 'pullCarrier' || action === 'parkCarrier' ? 2.45 : 2.15;
                // Approach with the first mechanism at rest. Each subsequent
                // step keeps the previous mechanism at its stop until contact.
                work ??= { action, progress: 0 };
                legs.push({ start:end, end, duration, climb:false, work:action });
            }
            start = end;
        }
        completed = then;
        if (!legs.length) { completed = undefined; then?.(); }
    }
    function follow(s: MillState, before?: MillState, action?: MillAction) {
        if (s.phase === 'climb') {
            travel(s.level === 0
                ? [...route(here,foot),[-92.09,15.025,-45.02,180],midway]
                // The upper rungs run across z -46.05. Climb the north face
                // looking south, then step north to clear the open hatch.
                : [[-92.66,15.018,-46.38,0],[-92.62,18,-46.38,0],top]);
        } else if (s.phase === 'slide') {
            travel([...route(here,[...ROPE_TOP,180]),[...ROPE_FOOT,180],[-95.88,12.1,-49.48,-110]]);
        } else if (s.phase === 'ladder' && s.level === 0 && before?.phase !== 'ladder') {
            // Wait at the basket until the child chooses the ladder.
        } else if (s.phase === 'down' || s.phase === 'hatch') {
            // Leave the comparison in sight until the child chooses to leave.
        } else if (action?.type === 'send') {
            travel([[-96,12.1,-49.33,90],{at:load,work:'load'},send]);
        } else if ((s.phase==='raise' || s.phase==='insert' || s.phase==='return') && s.cargo && !s.slip) {
            // 03 views 45–52. Stay on the landing, facing west. Use the left
            // hand for both handle strokes and the right for the timber. On
            // a return the same grips put the timber back on the carrier.
            travel([[-93.53,18,-47.42,-90],[-93.53,18,carrierHandle[2],-90],
                {at:carrierHandle,work:'pullCarrier'},
                {at:unload,work:'unload',sidestep:true},
                {at:carrierHandle,work:'parkCarrier',sidestep:true},
                [-93.53,18,carrierHandle[2],90],station(s)]);
        } else if (s.phase==='second' && before?.phase==='swing') {
            travel([]);
            work={action:'swing',progress:0};
            legs.push({start:here,end:station(s),duration:1.35,climb:false,work:'swing',swing:s});
        }
        else if (action?.type === 'pull') travel(route(here, handle));
        else if (action?.type === 'frame') {
            travel([[-92.84,18.93,-48.18,180],[-92.84,18,-48.04,180],station(s)]);
        } else if (s.phase !== before?.phase || roaming) travel(route(here,station(s)));
    }
    // Put the island controller at the visible feet before sampling the
    // first input. Otherwise an interrupted approach jumps to its origin.
    function takeControl() {
        if (roaming || legs.some(l => l.climb || l.work)) return false;
        legs = [];
        completed = undefined;
        work = undefined;
        roaming = true;
        host.restoreWalk([here[0],here[1],here[2]],here[3]);
        leave();
        return true;
    }
    function step(dt: number, frame: WalkFrame, walking: boolean): WalkFrame {
        if (walking && !roaming) takeControl();
        if (roaming) {
            here = [...frame.child.position,frame.child.facing];
            return frame;
        }
        const leg = legs[0];
        const velocity: Point3 = [0,0,0];
        if (leg) {
            elapsed += dt;
            // The 147th fixed tick of a handle stroke can be a few floating
            // point units short of 2.45 seconds.
            const u = leg.work && elapsed >= leg.duration - 1e-10 ? 1 : Math.min(1,elapsed/leg.duration);
            const t = u*u*(3-2*u);
            const {start:a,end:b} = leg;
            const xyz: Point3 = [0,0,0];
            for (let i=0; i<3; i++) {
                xyz[i] = a[i] + (b[i]-a[i])*t;
                velocity[i] = (b[i]-a[i])*6*u*(1-u)/leg.duration;
            }
            const yaw = leg.climb || leg.sidestep ? b[3] : Math.atan2(b[0]-a[0],b[2]-a[2])*180/Math.PI;
            const turn = (v: number, w: number, f: number) => v + ((w-v+540)%360-180)*Math.min(1,Math.max(0,f));
            if (leg.work) work={action:leg.work,progress:u};
            here = leg.swing ? alongside(leg.swing,u) : leg.work ? b : [...xyz,turn(turn(a[3],yaw,u*4),b[3],u*4-3)];
            if (u === 1) {
                here = b;
                legs.shift();
                elapsed = 0;
                if (!legs.length) {
                    host.restoreWalk([b[0],b[1],b[2]],b[3]);
                    const done = completed;
                    completed = undefined;
                    done?.();
                }
            }
        }
        const position: Point3 = [here[0],here[1],here[2]];
        const climb = leg?.climb ?? false;
        return { ...frame, drawn: position, child: {
            position, facing: here[3], mode: climb ? 'climb' : 'ground',
            velocity, grounded: !climb, jumping: false, onStairs: false, carried: null
        }};
    }
    return { step, follow, takeControl, here: () => here, work: () => work, roaming: () => roaming, busy: () => legs.length > 0,
        approach: (dest: Stand, done?: () => void) => travel(route(here,dest),done) };
}
